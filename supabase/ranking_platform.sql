begin;
create schema rp;
revoke all on schema rp from public, anon, authenticated;

create table rp.invitations (
  code_hash text primary key,
  email text not null,
  expires_at timestamptz not null default now() + interval '7 days',
  claimed_at timestamptz,
  revoked_at timestamptz
);
create table rp.profiles (
  owner uuid primary key references auth.users(id) on delete cascade,
  slug text unique not null,
  display text not null,
  logo text not null default ''
);
create table rp.rankings (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references rp.profiles(owner) on delete cascade,
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,80}$'),
  title text not null,
  unit text not null,
  category text not null,
  description text not null,
  scale integer not null check (scale in (5,10)),
  criteria jsonb not null,
  published boolean not null default false,
  locked boolean not null default false,
  updated_at timestamptz not null default now()
);
create index rp_rankings_owner on rp.rankings (owner);
create table rp.entries (
  id uuid primary key default gen_random_uuid(),
  ranking uuid not null references rp.rankings(id) on delete cascade,
  draft jsonb,
  live jsonb,
  first_published timestamptz
);
create index rp_entries_ranking on rp.entries (ranking);
create table rp.campaigns (
  ranking uuid primary key references rp.rankings(id) on delete cascade,
  brand text not null,
  copy text not null default '',
  url text not null default '',
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  approved_at timestamptz,
  active boolean not null default false
);
create table rp.daily_events (
  ranking uuid not null references rp.rankings(id) on delete cascade,
  day date not null,
  kind text not null,
  origin text not null,
  total integer not null default 1,
  primary key (ranking,day,kind,origin)
);
create table rp.event_receipts (
  id uuid primary key,
  ranking uuid not null references rp.rankings(id) on delete cascade,
  day date not null
);
create index rp_receipts_day on rp.event_receipts(day);

alter table rp.invitations enable row level security;
alter table rp.profiles enable row level security;
alter table rp.rankings enable row level security;
alter table rp.entries enable row level security;
alter table rp.campaigns enable row level security;
alter table rp.daily_events enable row level security;
alter table rp.event_receipts enable row level security;

create function rp.today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Madrid')::date
$$;
create function rp.valid_url(v text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(v,'') = '' or (length(v) <= 1500 and v ~ '^https?://[^[:space:]<>]+$')
$$;
create function rp.method_ok(value jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(value) is distinct from 'array' or jsonb_array_length(value) not between 1 and 10 then return false; end if;
  return (
    select count(*) = count(distinct lower(btrim(c.item->>'name')))
      and bool_and(coalesce(length(btrim(c.item->>'name')) between 1 and 80 and jsonb_typeof(c.item->'weight') = 'number' and c.item->>'weight' ~ '^([1-9][0-9]{0,2}|1000)$', false))
    from jsonb_array_elements(method_ok.value) as c(item)
  );
end $$;

create function public.rp_invite_check(email text,code text) returns boolean language sql stable security definer set search_path = '' as $$
  select length(code) between 32 and 128 and exists (
    select 1 from rp.invitations i where i.code_hash = encode(sha256(convert_to(code,'UTF8')),'hex')
    and i.email = lower(btrim(rp_invite_check.email))
    and i.expires_at > now() and i.claimed_at is null and i.revoked_at is null
  )
$$;

create function public.rp_claim(code text) returns boolean language plpgsql security definer set search_path = '' as $$
declare creator uuid := auth.uid();
declare account_email text := lower(auth.jwt()->>'email');
begin
  if creator is null or account_email is null then raise exception 'Inicia sesión con el email de la invitación.'; end if;
  if exists (select 1 from rp.profiles where owner=creator) then return true; end if;
  if length(code) not between 32 and 128 then raise exception 'Invitación no válida.'; end if;
  update rp.invitations set claimed_at=now() where code_hash=encode(sha256(convert_to(code,'UTF8')),'hex')
    and email=account_email and claimed_at is null and revoked_at is null and expires_at>now();
  if not found then raise exception 'Invitación caducada o no válida para ese email.'; end if;
  insert into rp.profiles(owner,slug,display) values(creator,'creador-'||substr(encode(sha256(uuid_send(creator)),'hex'),1,12),'Autor');
  return true;
end $$;

create function public.rp_workspace() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile',(select jsonb_build_object('display',p.display,'slug',p.slug,'logo',p.logo) from rp.profiles p where p.owner=auth.uid()),
    'rankings',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',r.id,'slug',r.slug,'title',r.title,'unit',r.unit,'category',r.category,'description',r.description,
        'scale',r.scale,'criteria',r.criteria,'locked',r.locked,'published',r.published,'entries',
        coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'draft',e.draft,
          'live',case when e.live is null then null else e.live||jsonb_build_object('firstPublished',e.first_published) end)
          order by e.first_published nulls last,e.id)
          from rp.entries e where e.ranking=r.id),'[]'::jsonb)
      ) order by r.updated_at desc,r.id) from rp.rankings r where r.owner=auth.uid()
    ),'[]'::jsonb)
  )
$$;

create function public.rp_write(operation text,payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare creator uuid := auth.uid();
declare rank_id uuid;
declare item_id uuid;
declare saved_entry jsonb;
declare rank_row rp.rankings%rowtype;
declare scores jsonb;
declare value text;
declare picture text;
declare publish boolean;
declare method jsonb;
declare grade integer;
begin
  if creator is null or not exists(select 1 from rp.profiles where owner=creator) then
    raise exception 'Esta cuenta necesita una invitación.';
  end if;
  if operation='profile' then
    value := btrim(payload->>'display');
    picture := coalesce(btrim(payload->>'logo'),'');
    if value is null or length(value) not between 1 and 80 or not rp.valid_url(picture) then
      raise exception 'Revisa el nombre y la URL del logotipo.';
    end if;
    update rp.profiles set display=value,logo=picture where owner=creator;
    return 'true'::jsonb;
  end if;
  rank_id := nullif(coalesce(case when operation in ('entry','remove') then payload->>'ranking' else payload->>'id' end,''),'')::uuid;
  if rank_id is not null then
    select * into rank_row from rp.rankings where id=rank_id and owner=creator for update;
    if not found then raise exception 'El ranking no está disponible.'; end if;
  end if;
  if operation='ranking' then
    value := btrim(payload->>'title');
    method := payload->'criteria';
    grade := (payload->>'scale')::integer;
    if value is null or length(value) not between 1 and 120 or coalesce(length(btrim(payload->>'unit')),0) not between 1 and 40
       or coalesce(length(payload->>'category'),0)>50 or coalesce(length(payload->>'description'),0)>500
       or grade is null or grade not in (5,10) or not rp.method_ok(method) then
      raise exception 'Revisa el título, la escala y los criterios.';
    end if;
    if rank_id is null then
      insert into rp.rankings(owner,slug,title,unit,category,description,scale,criteria)
        values(creator,payload->>'slug',value,btrim(payload->>'unit'),coalesce(payload->>'category',''),coalesce(payload->>'description',''),grade,method)
        returning id into rank_id;
    else
      if rank_row.locked and (method is distinct from rank_row.criteria or grade is distinct from rank_row.scale) then
        raise exception 'La metodología ya está fijada. Duplica el ranking para cambiarla.';
      end if;
      update rp.rankings set title=value,unit=btrim(payload->>'unit'),category=coalesce(payload->>'category',''),
        description=coalesce(payload->>'description',''),scale=grade,criteria=method,updated_at=now() where id=rank_id;
      if not rank_row.locked and (method is distinct from rank_row.criteria or grade is distinct from rank_row.scale) then
        update rp.entries set draft=jsonb_set(draft,'{ratings}',to_jsonb(array_fill(null::integer,array[jsonb_array_length(method)]))) where ranking=rank_id and draft is not null;
      end if;
    end if;
    return to_jsonb(rank_id);
  end if;
  if rank_id is null then raise exception 'Falta el ranking.'; end if;
  if operation='visibility' then
    publish := coalesce((payload->>'published')::boolean,false);
    if publish and not exists(select 1 from rp.entries where ranking=rank_id and live is not null) then
      raise exception 'Publica al menos una valoración.';
    end if;
    update rp.rankings set published=publish,updated_at=now() where id=rank_id;
    return 'true'::jsonb;
  end if;
  if operation='remove' then
    delete from rp.entries where id=(payload->>'id')::uuid and ranking=rank_id;
    if not found then raise exception 'La valoración no está disponible.'; end if;
    update rp.rankings set updated_at=now(),published=published and exists(select 1 from rp.entries where ranking=rank_id and live is not null) where id=rank_id;
    return 'true'::jsonb;
  end if;
  if operation='entry' then
    saved_entry := payload->'entry';
    scores := saved_entry->'ratings';
    publish := coalesce((payload->>'publish')::boolean,false);
    value := btrim(saved_entry->>'name');
    if value is null or length(value) not between 1 and 100 or coalesce(length(saved_entry->>'place'),0)>100
       or coalesce(length(saved_entry->>'note'),0)>500 or not rp.valid_url(saved_entry->>'url')
       or not rp.valid_url(saved_entry->>'photo') or jsonb_typeof(scores) is distinct from 'array' then
      raise exception 'Revisa los datos de la valoración.';
    end if;
    if jsonb_array_length(scores)<>jsonb_array_length(rank_row.criteria) then raise exception 'Revisa los criterios de esta valoración.'; end if;
    if exists (
      select 1 from jsonb_array_elements(scores) n
      where case
        when n = 'null'::jsonb then publish
        when jsonb_typeof(n) <> 'number' or n::text !~ '^[0-9]{1,2}$' then true
        else (n::text)::integer not between 1 and rank_row.scale
      end
    ) then raise exception 'Puntúa los criterios dentro de la escala.'; end if;
    item_id := nullif(saved_entry->>'id','')::uuid;
    saved_entry := jsonb_build_object('name',value,'place',coalesce(saved_entry->>'place',''),'note',coalesce(saved_entry->>'note',''),
      'url',coalesce(saved_entry->>'url',''),'photo',coalesce(saved_entry->>'photo',''),
      'linkKind',case when saved_entry->>'linkKind'='map' then 'map' else 'review' end,'ratings',scores);
    if item_id is null then
      insert into rp.entries(ranking,draft,live,first_published) values(rank_id,
        case when not publish then saved_entry end,case when publish then saved_entry end,case when publish then now() end)
      returning id into item_id;
    else
      update rp.entries set draft=case when publish then null else saved_entry end,live=case when publish then saved_entry else live end,
        first_published=case when publish then coalesce(first_published,now()) else first_published end
        where id=item_id and ranking=rank_id;
      if not found then raise exception 'La valoración no está disponible.'; end if;
    end if;
    if publish then
      update rp.rankings set locked=true,published=published or not locked,updated_at=now() where id=rank_id;
    end if;
    return to_jsonb(item_id);
  end if;
  raise exception 'Acción desconocida.';
end $$;

create function public.rp_public(lookup text,by_author boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if by_author then
    select jsonb_build_object('author',p.display,'logo',p.logo,'rankings',
      coalesce((select jsonb_agg(jsonb_build_object('slug',r.slug,'title',r.title,'category',r.category) order by r.updated_at desc)
      from rp.rankings r where r.owner=p.owner and r.published),'[]'::jsonb))
    into result from rp.profiles p where p.slug=lookup;
  else
    select jsonb_build_object('slug',r.slug,'author',p.display,'authorSlug',p.slug,'logo',p.logo,'title',r.title,'unit',r.unit,
      'category',r.category,'description',r.description,'scale',r.scale,'criteria',r.criteria,'updated',r.updated_at,
      'entries',coalesce((select jsonb_agg(e.live||jsonb_build_object('id',e.id,'firstPublished',e.first_published)
        order by e.first_published,e.id) from rp.entries e where e.ranking=r.id and e.live is not null),'[]'::jsonb),
      'campaign',(select jsonb_build_object('brand',c.brand,'copy',c.copy,'url',c.url,'from',to_char(c.date_from,'DD/MM/YYYY'),'to',to_char(c.date_to,'DD/MM/YYYY'))
        from rp.campaigns c where c.ranking=r.id and c.active and c.approved_at is not null and rp.today() between c.date_from and c.date_to))
    into result from rp.rankings r join rp.profiles p on p.owner=r.owner where r.slug=lookup and r.published;
  end if;
  return result;
end $$;

create function public.rp_event(slug text,kind text,event_id uuid,origin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare rank_id uuid;
declare event_day date := rp.today();
declare source text := case when origin in ('instagram','youtube','tiktok','facebook','whatsapp','newsletter','otro') then origin else 'directo' end;
begin
  if kind is null or kind not in ('view','map','review','sponsor_view','sponsor_click') or event_id is null then return false; end if;
  select r.id into rank_id from rp.rankings r where r.slug=rp_event.slug and r.published;
  if rank_id is null then return false; end if;
  if kind in ('sponsor_view','sponsor_click') and not exists(
    select 1 from rp.campaigns c where c.ranking=rank_id and c.active and c.approved_at is not null and event_day between c.date_from and c.date_to
  ) then return false; end if;
  insert into rp.event_receipts(id,ranking,day) values(event_id,rank_id,event_day) on conflict do nothing;
  if not found then return false; end if;
  insert into rp.daily_events(ranking,day,kind,origin) values(rank_id,event_day,kind,source)
    on conflict on constraint daily_events_pkey do update set total=rp.daily_events.total+1;
  return true;
end $$;

create function public.rp_metrics(ranking uuid,date_from date,date_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not exists(select 1 from rp.rankings r where r.id=ranking and r.owner=auth.uid()) then
    raise exception 'El informe no está disponible.';
  end if;
  if date_from is null or date_to is null or date_to < date_from or date_to-date_from > 366 then
    raise exception 'Elige un periodo de hasta un año.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('day',e.day,'kind',e.kind,'origin',e.origin,'total',e.total)
    order by e.day,e.kind,e.origin),'[]'::jsonb)
  into result from rp.daily_events e where e.ranking=rp_metrics.ranking and e.day between date_from and date_to;
  return result;
end $$;

revoke all on all tables in schema rp from public, anon, authenticated;
revoke all on all functions in schema rp from public, anon, authenticated;
revoke all on function public.rp_invite_check(text,text),public.rp_claim(text),public.rp_workspace(),
 public.rp_write(text,jsonb),public.rp_public(text,boolean),public.rp_event(text,text,uuid,text),
 public.rp_metrics(uuid,date,date) from public,anon,authenticated;
grant execute on function public.rp_invite_check(text,text),public.rp_public(text,boolean),
 public.rp_event(text,text,uuid,text) to anon,authenticated;
grant execute on function public.rp_claim(text),public.rp_workspace(),public.rp_write(text,jsonb),
 public.rp_metrics(uuid,date,date) to authenticated;
notify pgrst, 'reload schema';
commit;
