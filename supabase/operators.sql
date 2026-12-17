begin;
create table rp.operators (
  email text primary key check (email=lower(btrim(email)))
);
alter table rp.operators enable row level security;
revoke all on rp.operators from public,anon,authenticated;

create function public.rp_operator(action text,email text default null,code text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists(select 1 from rp.operators o where o.email=lower(auth.jwt()->>'email')) then
    if action='status' then return false; end if;
    raise exception 'Esta cuenta no gestiona invitaciones.';
  end if;
  if action='status' then return true; end if;
  if action='invite' then
    if coalesce(email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       or length(email)>254 or coalesce(code,'') !~ '^[0-9a-f]{64}$' then
      raise exception 'Revisa el email y el código de la invitación.';
    end if;
    update rp.invitations i set revoked_at=now() where i.email=lower(btrim(rp_operator.email))
      and i.claimed_at is null and i.revoked_at is null;
    insert into rp.invitations(code_hash,email) values(encode(sha256(convert_to(code,'UTF8')),'hex'),lower(btrim(email)));
    return true;
  end if;
  if action='revoke' then
    update rp.invitations i set revoked_at=now() where i.email=lower(btrim(rp_operator.email))
      and i.claimed_at is null and i.revoked_at is null;
    return found;
  end if;
  raise exception 'Acción desconocida.';
end $$;
revoke all on function public.rp_operator(text,text,text) from public,anon,authenticated;
grant execute on function public.rp_operator(text,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
