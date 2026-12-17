import { demos } from './demos.js';
import { ordered, score, validateMethod } from './scoring.js';
import { configuration as config } from './config.js';

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const fmt = value => Number(value).toLocaleString('es-ES', { maximumFractionDigits: 2 });
const enc = encodeURIComponent;
const configured = Boolean(config.supabaseUrl && config.publishableKey);
const storageKey = 'ranking-platform-session';
const state = { session: null, panel: null, active: null };
const notice = message => { status.textContent = message; status.classList.add('visible'); clearTimeout(notice.timer); notice.timer = setTimeout(() => status.classList.remove('visible'), 4200); };
const part = location.pathname.split('/').filter(Boolean);
const readStored = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const setSession = value => { state.session = value; value ? sessionStorage.setItem(storageKey, JSON.stringify(value)) : sessionStorage.removeItem(storageKey); };
const safeUrl = value => { try { const url = new URL(value); return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
const slugify = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55) || 'ranking';
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Madrid' }).format(new Date());
const heading = (label, title, copy = '') => '<p class="eyebrow">' + esc(label) + '</p><h1>' + esc(title) + '</h1>' + (copy ? '<p class="intro">' + esc(copy) + '</p>' : '');
const busy = async (form, action) => {
  const button = form.querySelector('button[type=submit]');
  if (button) button.disabled = true;
  try { await action(new FormData(form)); } catch (error) { notice(error.message); }
  finally { if (button) button.disabled = false; }
};
const copy = async url => { try { await navigator.clipboard.writeText(url); notice('Enlace copiado'); } catch { window.prompt('Copia este enlace', url); } };

async function request(path, { payload, token, method = 'POST' } = {}) {
  const response = await fetch(config.supabaseUrl + path, {
    method,
    headers: { apikey: config.publishableKey, 'content-type':'application/json', ...(token ? { Authorization:'Bearer ' + token } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message || result?.msg || result?.error_description || 'No se pudo completar la operación.');
  return result;
}
const rpc = (fn, payload, authenticated = false) => request('/rest/v1/rpc/rp_' + fn, {
  payload, token: authenticated ? state.session?.access_token : null
});
const auth = (path, payload) => request('/auth/v1/' + path, { payload });

function home() {
  app.innerHTML = `<section class="hero"><div class="wrap hero-grid">
    <div><p class="eyebrow"><span class="dot"></span> El estudio de rankings para creadores</p>
    <h1>Puntúa en el momento.<br><em>Comparte tu ranking.</em></h1>
    <p class="intro">Tus criterios, tus puntuaciones y un enlace que se actualiza con cada valoración.</p>
    <div class="actions"><a class="button" href="/demo/hamburguesas-madrid">Probar una demo <span>↗</span></a><a class="button outline" href="/panel">Entrar con invitación</a></div></div>
    <a class="feature" href="/demo/hamburguesas-madrid"><img src="/burger.webp" alt="Hamburguesa doble con queso y pan tostado"><div class="feature-cover"><span class="chip">Gastronomía</span><strong>Mis hamburguesas<br> de Madrid</strong><span>La Ruta Burger <b>↗</b></span></div></a>
  </div></section>
  <section class="wrap explore" id="experiencias"><div class="section-head"><div><p class="eyebrow">Prueba el editor</p><h2>Explora los rankings</h2></div><p>Tres ejemplos con datos ficticios.</p></div>
    <div class="demo-grid">${demos.map(card).join('')}</div>
  </section>`;
}
const card = demo => `<a class="demo-card ${demo.color}" href="/demo/${enc(demo.slug)}"><img src="${demo.image}" alt=""><div><span class="eyebrow">${esc(demo.category)}</span><strong>${esc(demo.title)}</strong><small>${esc(demo.author)}</small><b aria-hidden="true">↗</b></div></a>`;

function rankRows(rank, list, isDemo) {
  return ordered(rank.criteria, list, rank.scale).map(item => {
    const link = safeUrl(item.url);
    const photo = safeUrl(item.photo);
    return `<article class="rank-row"><div class="position">${String(item.position).padStart(2,'0')}</div>
      <div class="row-main"><h3>${esc(item.name)}</h3><span class="muted">${esc(item.place)}</span>${item.note ? `<p>${esc(item.note)}</p>` : ''}
      ${photo ? `<img class="entry-image" src="${esc(photo)}" alt="" loading="lazy">` : ''}
      <details><summary>Ver puntuación por criterio</summary><dl class="breakdown">${rank.criteria.map((criterion,i) => `<div><dt>${esc(criterion.name)}</dt><dd>${item.ratings[i]}/${rank.scale}</dd></div>`).join('')}</dl></details>
      ${link ? `<a class="text-link" ${isDemo ? '' : 'data-event="' + (item.linkKind === 'map' ? 'map' : 'review') + '"'} href="${esc(link)}" target="_blank" rel="noopener noreferrer">${item.linkKind === 'map' ? 'Abrir mapa' : 'Abrir reseña'} ↗</a>` : ''}</div>
      <div class="score"><strong>${fmt(item.score)}</strong><small>/ ${rank.scale}</small></div></article>`;
  }).join('') || '<p class="empty">Todavía no hay valoraciones publicadas.</p>';
}

function editorEntry(rank, data = {}) {
  const selected = data.ratings ?? [];
  return `<form class="entry-form">
    <div class="fields"><label>${esc(rank.unit || 'Elemento')}<input name="name" required maxlength="100" value="${esc(data.name)}" placeholder="Nombre del elemento"></label>
    <label>Local o modelo<input name="place" maxlength="100" value="${esc(data.place)}" placeholder="Opcional"></label></div>
    <label>Nota breve<textarea name="note" maxlength="500" placeholder="¿Qué destacarías?">${esc(data.note)}</textarea></label>
    ${rank.criteria.map((criterion, index) => `<fieldset class="rating"><legend>${esc(criterion.name)} <span>${fmt(100 * criterion.weight / rank.criteria.reduce((sum,c) => sum + c.weight,0))} %</span></legend>
      <div class="choices">${Array.from({ length:rank.scale }, (_,j) => `<label class="choice"><input type="radio" name="rating_${index}" value="${j+1}" ${selected[index]===j+1 ? 'checked' : ''}><span>${j+1}</span></label>`).join('')}</div></fieldset>`).join('')}
    <output class="score-preview">Selecciona los criterios para calcular la nota.</output>
    <details><summary>Enlace y foto</summary><div class="fields"><label>URL de mapa o reseña<input name="url" type="url" value="${esc(data.url)}" placeholder="https://"></label>
    <label>Tipo de enlace<select name="linkKind"><option value="review">Reseña</option><option value="map" ${data.linkKind==='map' ? 'selected' : ''}>Mapa</option></select></label>
    <label>URL de una foto<input name="photo" type="url" value="${esc(data.photo)}" placeholder="https://"></label></div></details>
    <div class="actions"><button type="submit" class="button publish">Publicar valoración</button><button type="button" class="button outline draft">Guardar borrador</button></div>
  </form>`;
}

function bindEntry(container, rank, existing, save, demo = false) {
  const form = container.querySelector('form');
  const get = () => {
    const data = new FormData(form);
    return { id: existing?.id, name: String(data.get('name')).trim(), place: String(data.get('place')).trim(),
      note: String(data.get('note')).trim(), url: String(data.get('url')).trim(), photo: String(data.get('photo')).trim(),
      linkKind: data.get('linkKind'), ratings: rank.criteria.map((_,i) => data.has('rating_'+i) ? Number(data.get('rating_'+i)) : null) };
  };
  const preview = () => {
    const value = get();
    const out = form.querySelector('output');
    try {
      const result = score(rank.criteria, value.ratings, rank.scale);
      const others = (rank.entries ?? []).map(item => item.live ? { ...item.live, id:item.id } : item)
        .filter(item => item.id !== value.id && item.ratings?.every(Number.isInteger) && item.ratings.length === rank.criteria.length);
      const candidate = 'vista-previa';
      const position = ordered(rank.criteria, [...others,{...value,id:candidate}],rank.scale).find(item => item.id === candidate).position;
      out.textContent = fmt(result) + ' / ' + rank.scale + ' · Puesto previsto ' + position;
    } catch { out.textContent = 'Selecciona los criterios para calcular la nota.'; }
  };
  form.addEventListener('change', preview);
  preview();
  form.addEventListener('submit', event => { event.preventDefault(); busy(form, async () => {
    const value = get(); score(rank.criteria,value.ratings,rank.scale); await save(value,true);
  }); });
  const draft = form.querySelector('.draft');
  if (demo) draft.remove();
  else draft.onclick = async () => {
    if (!form.reportValidity() || draft.disabled) return;
    draft.disabled = true;
    try { await save(get(),false); } catch (e) { notice(e.message); } finally { draft.disabled = false; }
  };
}

function publicRank(rank, isDemo) {
  let list = rank.entries ?? [];
  app.innerHTML = `<section class="detail-hero ${rank.color ?? 'real'}"><div class="wrap detail-inner">
      <a class="back" href="${isDemo ? '/#experiencias' : '/autor/'+enc(rank.authorSlug)}">← ${isDemo ? 'Todos los ejemplos' : 'Perfil del creador'}</a>
      ${heading(isDemo ? rank.category + ' · Demo ficticia' : (rank.category || 'Ranking'), rank.title, rank.description)}
      <div class="byline">${rank.logo && safeUrl(rank.logo) ? `<img src="${esc(safeUrl(rank.logo))}" alt="">` : `<span class="avatar">${esc(rank.initials ?? rank.author?.slice(0,2).toUpperCase())}</span>`} <strong>${esc(rank.author)}</strong>
      ${rank.updated ? `<span>Actualizado el ${esc(rank.updated.split('T')[0].split('-').reverse().join('/'))}</span>` : ''}</div>
      <div class="actions">${isDemo ? '<button class="button" id="try">Puntuar en la demo <span>↗</span></button>' : ''}<button id="copy" class="button outline">Copiar enlace</button></div>
    </div>${rank.image ? `<img class="detail-image" alt="" src="${rank.image}">` : ''}</section>
    <section class="wrap rank-layout"><div><div class="section-head"><h2>El ranking</h2><span class="muted" id="result-count"></span></div><div id="ranking-results"></div></div>
    <aside><div class="panel methodology"><p class="eyebrow">Metodología</p><h3>Cómo se puntúa</h3><p>Escala de 1 a ${rank.scale}. Cada nota se pondera según su criterio.</p>
    ${rank.criteria.map(c => `<div class="weight"><span>${esc(c.name)}</span><strong>${fmt(100*c.weight/rank.criteria.reduce((sum, item) => sum + item.weight,0))} %</strong></div>`).join('')}</div>
    ${rank.campaign ? `<div class="panel sponsor"><p class="eyebrow">${isDemo ? 'Patrocinado · Demo ficticia' : 'Patrocinado'}</p><h3>${esc(rank.campaign.brand)}</h3><p>${esc(rank.campaign.copy)}</p><small>${esc(rank.campaign.from)} — ${esc(rank.campaign.to)}</small>${safeUrl(rank.campaign.url) ? `<a class="text-link" data-event="sponsor_click" href="${esc(safeUrl(rank.campaign.url))}" target="_blank" rel="noopener noreferrer">Visitar patrocinador ↗</a>` : ''}</div>` : ''}
    ${isDemo ? `<div class="panel"><p class="eyebrow">Métricas simuladas</p><div class="mini-stats"><span><strong>${rank.metrics[0]}</strong> Vistas</span><span><strong>${rank.metrics[1]}</strong> Clics</span></div><button class="button outline small" id="sample-csv">Descargar CSV de ejemplo</button></div>` : ''}</aside></section>`;
  const event = kind => { if (!isDemo && !/bot|crawler|spider/i.test(navigator.userAgent)) rpc('event', { slug:rank.slug, kind, event_id:crypto.randomUUID(), origin: source() }).catch(() => {}); };
  const render = () => {
    document.querySelector('#ranking-results').innerHTML = rankRows(rank,list,isDemo);
    document.querySelector('#result-count').textContent = list.length + ' valoraciones';
    app.querySelectorAll('[data-event]').forEach(a => a.onclick = () => event(a.dataset.event));
  };
  render();
  document.querySelector('#copy').onclick = () => copy(location.origin + location.pathname);
  event('view');
  if (rank.campaign) event('sponsor_view');
  if (isDemo) {
    document.querySelector('#sample-csv').onclick = () => csv([['Datos ficticios','Vistas del ranking','Clics de fichas','Clics patrocinador'],[rank.title,...rank.metrics]],'ranking-demo.csv');
    document.querySelector('#try').onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = `<div class="dialog-body"><button class="icon close" aria-label="Cerrar">×</button><p class="eyebrow">Modo demo</p><h2>Puntuar ${esc(rank.unit.toLowerCase())}</h2><div class="form-area">${editorEntry(rank)}</div></div>`;
      document.body.append(dialog);
      dialog.querySelector('.close').onclick = () => dialog.close();
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
      bindEntry(dialog.querySelector('.form-area'), {...rank,entries:list}, null, async value => {
        list = [...list,{...value,id:crypto.randomUUID(),firstPublished:new Date().toISOString()}];
        dialog.close(); render(); document.querySelector('#ranking-results').scrollIntoView({block:'start'}); notice('Valoración añadida a esta demo.');
      }, true);
    };
  }
}

function source() {
  const utm = new URLSearchParams(location.search).get('utm_source')?.toLowerCase();
  const match = input => input?.match(/instagram|youtube|tiktok|facebook|whatsapp|newsletter/i)?.[0]?.toLowerCase();
  return match(utm) || match(document.referrer) || (document.referrer ? 'otro' : 'directo');
}

function csv(rows, filename) {
  const quoted = cell => {
    let v = String(cell ?? '');
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"','""') + '"';
  };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(quoted).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a'); link.href=url; link.download=filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function access() {
  const invite = new URLSearchParams(location.hash.slice(1)).get('invitacion') ?? new URLSearchParams(location.search).get('invitacion') ?? '';
  app.innerHTML = `<section class="wrap narrow">${heading('Área de creadores', 'Tu espacio de rankings', 'Accede con la cuenta de tu invitación.')}
    <div class="panel">${configured ? `<div class="tabs"><button class="button small outline" data-mode="login">Iniciar sesión</button><button class="button small outline" data-mode="signup">Usar invitación</button></div>
      <form id="access"><label>Email<input type="email" name="email" required autocomplete="email"></label>
      <label>Contraseña<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
      <label id="code-label">Código de invitación<input name="code" value="${esc(invite)}" autocomplete="off"></label>
      <button type="submit" class="button">Entrar</button></form>` :
      '<p>Acceso para creadores pendiente de conexión a Supabase.</p><a class="button" href="/demo/hamburguesas-madrid">Probar una demo</a>'}</div></section>`;
  if (!configured) return;
  const form = document.querySelector('#access');
  let mode = invite ? 'signup' : 'login';
  function switchMode(next) {
    mode = next;
    form.querySelector('#code-label').hidden = mode !== 'signup';
    form.elements.code.required = mode === 'signup';
    form.elements.password.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    form.querySelector('button').textContent = mode === 'signup' ? 'Crear cuenta' : 'Entrar';
    app.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.mode===mode)));
  }
  switchMode(mode);
  app.querySelectorAll('[data-mode]').forEach(button => button.onclick = () => switchMode(button.dataset.mode));
  form.onsubmit = e => { e.preventDefault(); busy(form, async input => {
    const email = String(input.get('email')).trim(); const password = input.get('password');
    if (mode === 'signup') {
      const code = String(input.get('code')).trim();
      if (!await rpc('invite_check',{ email,code })) throw new Error('Invitación caducada o no válida para ese email.');
      sessionStorage.setItem('ranking-pending-invite',code);
      const signUp = await auth('signup?redirect_to='+enc(location.origin+'/panel'),{email,password});
      if (!signUp.access_token) { notice('Confirma tu email y vuelve a entrar con tu contraseña.'); return; }
      setSession(signUp);
    } else {
      setSession(await auth('token?grant_type=password',{email,password}));
    }
    await loadPanel();
  }); };
}

async function loadPanel() {
  const code = sessionStorage.getItem('ranking-pending-invite');
  if (code) {
    try { await rpc('claim',{ code },true); sessionStorage.removeItem('ranking-pending-invite'); }
    catch (e) { notice(e.message); sessionStorage.removeItem('ranking-pending-invite'); }
  }
  state.panel = await rpc('workspace',{},true);
  state.panel.operator = await rpc('operator',{action:'status'},true).catch(()=>false);
  panel();
}

function panel() {
  const workspace = state.panel;
  if (!workspace?.profile) {
    app.innerHTML = `<section class="wrap narrow">${heading('Área de creadores','Activa tu invitación')}
    <form class="panel" id="claim"><label>Código de invitación<input name="code" required autocomplete="off"></label>
      <button type="submit" class="button">Activar acceso</button></form>
      <button class="button outline" id="logout">Cerrar sesión</button></section>`;
    document.querySelector('#logout').onclick = logout;
    const form = document.querySelector('#claim');
    form.onsubmit = e => { e.preventDefault(); busy(form, async data => {
      await rpc('claim',{code:String(data.get('code')).trim()}, true); await loadPanel();
    }); };
    return;
  }
  app.innerHTML = `<section class="wrap editor-page"><div class="section-head"><div>${heading('Área de creadores','Tus rankings')}</div>
  <div class="actions"><button id="new" class="button">Crear ranking</button><button class="button outline" id="logout">Salir</button></div></div>
  <div class="workspace"><aside><div class="panel"><h2>Rankings</h2><div class="ranking-links">${workspace.rankings.map(r => `<button class="list-button" data-select="${esc(r.id)}">${esc(r.title)} <small>${r.published ? 'Público' : 'Borrador'}</small></button>`).join('') || '<p>Aún no has creado un ranking.</p>'}</div></div>
  <form class="panel" id="profile"><h3>Tu perfil</h3><label>Nombre visible<input name="display" value="${esc(workspace.profile.display)}" maxlength="80" required></label>
  <label>URL de tu logotipo<input type="url" name="logo" value="${esc(workspace.profile.logo)}"></label><button class="button small outline" type="submit">Guardar perfil</button>
  <a class="text-link" href="/autor/${enc(workspace.profile.slug)}" target="_blank" rel="noopener">Ver perfil ↗</a></form>${workspace.operator ? '<form class="panel" id="invite-form"><h3>Invitar creadores</h3><label>Email<input type="email" name="email" required></label><button class="button small outline" type="submit">Generar enlace</button><button class="button small outline" type="button" id="revoke-invite">Revocar invitación pendiente</button><output id="invite-result"></output></form>' : ''}</aside><div id="work-area"></div></div></section>`;
  document.querySelector('#logout').onclick = logout;
  const inviteForm = document.querySelector('#invite-form');
  if (inviteForm) {
    const result = inviteForm.querySelector('output');
    inviteForm.onsubmit = e => { e.preventDefault(); busy(inviteForm,async data => {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
      await rpc('operator',{action:'invite',email:data.get('email'),code},true);
      const link = location.origin+'/panel#invitacion='+code;
      result.replaceChildren();
      const copyButton = document.createElement('button'); copyButton.type='button'; copyButton.className='button small'; copyButton.textContent='Copiar invitación'; copyButton.onclick=()=>copy(link);
      result.append(copyButton);
    }); };
    inviteForm.querySelector('#revoke-invite').onclick=()=>run(async()=>{
      if (!inviteForm.elements.email.reportValidity()) return;
      const changed = await rpc('operator',{action:'revoke',email:inviteForm.elements.email.value},true);
      result.replaceChildren(); notice(changed?'Invitación revocada.':'No había ninguna invitación pendiente.');
    });
  }
  const profile = document.querySelector('#profile');
  profile.onsubmit = e => { e.preventDefault(); busy(profile, async data => {
    await rpc('write',{operation:'profile',payload:Object.fromEntries(data)},true); await loadPanel(); notice('Perfil actualizado.');
  }); };
  document.querySelector('#new').onclick = () => { state.active = null; rankForm(); };
  app.querySelectorAll('[data-select]').forEach(button => button.onclick = () => { state.active = button.dataset.select; selectRank(); });
  if (state.active && workspace.rankings.some(r => r.id === state.active)) selectRank();
  else if (workspace.rankings.length) { state.active = workspace.rankings[0].id; selectRank(); }
  else rankForm();
}

async function logout() {
  const token = state.session?.access_token;
  setSession(null); state.panel = null; state.active = null;
  if (token) request('/auth/v1/logout?scope=local',{token}).catch(()=>{});
  history.replaceState(null,'','/panel'); access();
}

function rankForm(existing = {}) {
  const area = document.querySelector('#work-area');
  const defaults = existing.criteria ?? [{name:'Pan',weight:20},{name:'Carne',weight:40},{name:'Salsas',weight:15},{name:'Creatividad',weight:15},{name:'Presentación',weight:10}];
  const criterion = ({name='',weight=10}={}) => `<div class="criterion"><label>Criterio<input name="criterion" maxlength="80" value="${esc(name)}" required></label><label>Peso<input name="weight" type="number" min="1" max="1000" value="${weight}" required></label><output class="criterion-percent"></output><button type="button" class="icon remove-criterion" aria-label="Quitar criterio">×</button></div>`;
  area.innerHTML = `<form class="panel" id="rank-form"><h2>${existing.id ? 'Editar ranking' : 'Configura tu ranking'}</h2>
    <div class="fields"><label>Título<input name="title" maxlength="120" value="${esc(existing.title)}" required></label><label>Qué puntúas<input name="unit" maxlength="40" value="${esc(existing.unit ?? 'Hamburguesa')}" required></label>
    <label>Categoría<input name="category" maxlength="50" value="${esc(existing.category ?? 'Gastronomía')}"></label><label>Escala<select name="scale" ${existing.locked?'disabled':''}><option value="5">1 a 5</option><option value="10" ${existing.scale===10?'selected':''}>1 a 10</option></select></label></div>
    <label>Descripción<textarea name="description" maxlength="500">${esc(existing.description)}</textarea></label>
    <h3>Criterios y pesos</h3>${existing.locked ? '<p class="muted">La metodología se fijó al publicar la primera nota.</p>':''}
    <fieldset id="criteria" ${existing.locked?'disabled':''}>${defaults.map(criterion).join('')}</fieldset>
    ${existing.locked ? '' : '<button type="button" class="button small outline" id="add-criterion">+ Añadir criterio</button>'}
    <button class="button" type="submit">Guardar ranking</button></form>`;
  const form = document.querySelector('#rank-form');
  const box = form.querySelector('#criteria');
  const updatePercent = () => {
    const rows = [...box.querySelectorAll('.criterion')];
    const total = rows.reduce((sum,row) => sum + Number(row.querySelector('[name=weight]').value),0);
    for (const row of rows) {
      const value = Number(row.querySelector('[name=weight]').value);
      row.querySelector('output').textContent = total > 0 ? fmt(100*value/total)+' %' : '';
    }
  };
  box.oninput = updatePercent;
  box.onclick = e => { if (e.target.closest('.remove-criterion') && box.children.length > 1) { e.target.closest('.criterion').remove(); updatePercent(); } };
  const addCriterion = form.querySelector('#add-criterion');
  if (addCriterion) addCriterion.onclick = () => { if (box.children.length < 10) { box.insertAdjacentHTML('beforeend',criterion()); box.lastElementChild.querySelector('input').focus(); updatePercent(); } };
  updatePercent();
  form.onsubmit = e => { e.preventDefault(); busy(form, async data => {
    const criteria = existing.locked ? existing.criteria : data.getAll('criterion').map((name,i) => ({name:String(name).trim(),weight:Number(data.getAll('weight')[i])}));
    const scale = existing.locked ? existing.scale : Number(data.get('scale'));
    validateMethod(criteria,scale);
    const payload = { id:existing.id, title:data.get('title'), slug:existing.slug || slugify(data.get('title'))+'-'+crypto.randomUUID().slice(0,8),
      unit:data.get('unit'), category:data.get('category'), description:data.get('description'), scale, criteria };
    state.active = await rpc('write',{operation:'ranking',payload},true);
    await loadPanel(); notice('Ranking guardado.');
  }); };
}

function selectRank() {
  const rank = state.panel.rankings.find(r => r.id===state.active);
  if (!rank) { rankForm(); return; }
  const area = document.querySelector('#work-area');
  area.innerHTML = `<div class="panel"><p class="eyebrow">${rank.published ? 'Público' : 'Borrador'}</p><h2>${esc(rank.title)}</h2>
    <div class="actions"><button class="button" id="rate">Puntuar elemento</button><button class="button outline" id="edit">Editar ranking</button>
    <button class="button outline" id="duplicate">Duplicar metodología</button></div>
    ${rank.published ? `<div class="actions"><a class="text-link" href="/r/${enc(rank.slug)}" target="_blank" rel="noopener">Ver ranking ↗</a><button class="button small outline" id="share">Copiar enlace</button><button class="button small outline" id="toggle">Retirar página</button></div>` : (rank.entries.some(item => item.live) ? '<button class="button small outline" id="toggle">Publicar página</button>' : '')}</div>
    <div class="panel"><h3>Valoraciones</h3><div class="ranking-links">${rank.entries.map(entry => `<div class="entry-line"><button class="list-button" data-entry="${esc(entry.id)}">${esc(entry.draft?.name || entry.live?.name)} <small>${entry.live ? (entry.draft ? 'Cambios en borrador' : 'Publicada') : 'Borrador'}</small></button><button data-remove="${esc(entry.id)}" class="icon" aria-label="Retirar valoración">×</button></div>`).join('') || '<p>Añade una valoración para publicar el ranking.</p>'}</div></div>
    <div id="metrics"></div>`;
  document.querySelector('#rate').onclick = () => ratingForm(rank);
  document.querySelector('#edit').onclick = () => rankForm(rank);
  document.querySelector('#duplicate').onclick = () => rankForm({ title:rank.title+' · nueva versión', unit:rank.unit, category:rank.category, description:rank.description, criteria:rank.criteria, scale:rank.scale });
  const share = document.querySelector('#share');
  if (share) share.onclick = () => copy(location.origin+'/r/'+rank.slug);
  const toggle = document.querySelector('#toggle');
  if (toggle) toggle.onclick = () => run(async () => { await rpc('write',{operation:'visibility',payload:{id:rank.id,published:!rank.published}},true); await loadPanel(); });
  area.querySelectorAll('[data-entry]').forEach(button => button.onclick = () => {
    const entry = rank.entries.find(item => item.id===button.dataset.entry);
    ratingForm(rank,{...(entry.draft ?? entry.live),id:entry.id});
  });
  area.querySelectorAll('[data-remove]').forEach(button => button.onclick = () => {
    if (confirm('¿Retirar esta valoración?')) run(async () => {
      await rpc('write',{operation:'remove',payload:{ranking:rank.id,id:button.dataset.remove}},true); await loadPanel();
    });
  });
  metrics(rank);
}
const run = async action => { try { await action(); } catch(e) { notice(e.message); } };

function ratingForm(rank, value) {
  const area=document.querySelector('#work-area');
  area.innerHTML=`<div class="panel"><button class="button small outline" id="return">← Volver al ranking</button><h2>Puntuar ${esc(rank.unit.toLowerCase())}</h2><div id="entry-editor">${editorEntry(rank,value)}</div></div>`;
  document.querySelector('#return').onclick = selectRank;
  bindEntry(document.querySelector('#entry-editor'),rank,value,async (entry,publish) => {
    await rpc('write',{operation:'entry',payload:{ranking:rank.id,entry,publish}},true); await loadPanel();
    notice(publish?'Valoración publicada.':'Borrador guardado.');
  });
}

function metrics(rank) {
  const container = document.querySelector('#metrics');
  const start = new Date(Date.now()-29*86400000).toISOString().slice(0,10);
  container.innerHTML = `<form class="panel" id="analytics"><h3>Informe del ranking</h3><div class="fields"><label>Desde<input name="date_from" type="date" value="${start}" required></label><label>Hasta<input name="date_to" type="date" value="${today()}" required></label></div>
    <div class="actions"><button type="submit" class="button small outline">Ver métricas</button><button type="button" class="button small outline" id="download" disabled>Descargar CSV</button></div><div id="metric-data"></div></form>`;
  const form=container.querySelector('form');
  let last = [];
  const labels={view:'Vistas',map:'Mapas',review:'Reseñas',sponsor_view:'Impresiones de anuncio',sponsor_click:'Clics de anuncio'};
  const refresh = async data => {
    const dates = Object.fromEntries(data);
    last = await rpc('metrics',{ ranking:rank.id,...dates },true);
    const totals = Object.fromEntries(Object.keys(labels).map(key => [key,last.filter(row=>row.kind===key).reduce((sum,row)=>sum+Number(row.total),0)]));
    form.querySelector('#metric-data').innerHTML = '<div class="stats">'+Object.entries(labels).map(([key,label])=>`<div><strong>${totals[key]}</strong><span>${label}</span></div>`).join('')+'</div>';
    form.querySelector('#download').disabled = false;
  };
  form.onsubmit = e => { e.preventDefault(); busy(form,refresh); };
  form.querySelector('#download').onclick = () => {
    const dates = new FormData(form);
    csv([['Ranking','Desde','Hasta','Fecha','Acción','Origen','Total'],...(last.length ? last : [{day:'',kind:'',origin:'',total:0}]).map(row => [rank.title,dates.get('date_from'),dates.get('date_to'),row.day,labels[row.kind] ?? '',row.origin,row.total])],rank.slug+'.csv');
  };
  form.oninput = () => { form.querySelector('#download').disabled = true; };
  busy(form,refresh);
}

async function boot() {
  if (part[0] === 'demo') {
    const demo = demos.find(value => value.slug === part[1]);
    return demo ? publicRank(demo,true) : missing();
  }
  if (['r','autor'].includes(part[0])) {
    if (!configured) return missing();
    const data = await rpc('public',{ lookup:part[1] ?? '', by_author:part[0]==='autor' });
    if (!data) return missing();
    if (part[0]==='r') return publicRank(data,false);
    app.innerHTML = `<section class="wrap narrow">${heading('Perfil de creador',data.author)}<div class="demo-grid">${data.rankings.map(rank => `<a class="panel profile-card" href="/r/${enc(rank.slug)}"><strong>${esc(rank.title)}</strong><small>${esc(rank.category)}</small><span>Ver ranking ↗</span></a>`).join('') || '<p>Sin rankings publicados.</p>'}</div></section>`;
    return;
  }
  if (part[0]==='panel') {
    if (!configured) return access();
    const returned = new URLSearchParams(location.hash.slice(1));
    const invite = returned.get('invitacion');
    if (invite && /^[0-9a-f]{64}$/.test(invite)) sessionStorage.setItem('ranking-pending-invite',invite);
    if (returned.has('access_token')) {
      setSession({access_token:returned.get('access_token'),refresh_token:returned.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(returned.get('expires_in')||3600)});
      history.replaceState(null,'',location.pathname+location.search);
    } else state.session = readStored(storageKey);
    if (!state.session) return access();
    if ((state.session.expires_at ?? 0) <= Date.now()/1000+60) {
      try { setSession(await auth('token?grant_type=refresh_token',{refresh_token:state.session.refresh_token})); }
      catch { setSession(null); return access(); }
    }
    return loadPanel();
  }
  if (part.length) return missing();
  home();
}

function missing() { app.innerHTML='<section class="wrap narrow"><h1>Ranking no disponible</h1><a class="button" href="/">Volver al inicio</a></section>'; }
boot().catch(error => {
  app.innerHTML='<section class="wrap narrow"><h1>No se pudo abrir esta página</h1><a class="button" href="/">Volver al inicio</a></section>';
  notice(error.message);
});
