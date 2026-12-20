/* Fluxo de corrida: #buscar (destino) → #corrida (mapa real, categorias, pagamento); #mapa (marcar no mapa).
   Usa os serviços: Loc (GPS), Places (Nominatim), Routes (OSRM), MapView (Leaflet/OSM). */
(function(){
  const R = window.RIDE, S = window.Services, U = S.util, Loc = window.Loc, Places = window.Places, Routes = window.Routes, MV = window.MapView, Geo = window.Geo;
  const C = R.services;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  /* ---------- ícones (contorno, 24px) ---------- */
  const IC = {
    back:'<path d="M20 12H5M11 6l-6 6 6 6"/>', plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', pin:'<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    target:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    map:'<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
    home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>', work:'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    star:'<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.200 6.400 20.200l1.100-6.200L3 9.600l6.200-.9z"/>',
    flag:'<path d="M6 21V4M6 4h11l-2 4 2 4H6" fill="currentColor"/>', check:'<path d="M5 12.500l4.500 4.500L19 7"/>', pencil:'<path d="M4 20l4-1 11-11-3-3L5 16zM14 7l3 3"/>',
    cash:'<rect x="2.500" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.800"/>', pix:'<path d="M12 2.500l9.500 9.500-9.500 9.500L2.500 12z"/><path d="M8.500 12L12 8.500l3.500 3.500L12 15.500z"/>',
    card:'<rect x="2.500" y="5" width="19" height="14" rx="2"/><path d="M2.500 10h19M6 15h4"/>', wallet:'<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="16.500" cy="13.500" r="1.200"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', chev:'<path d="M9 5l7 7-7 7"/>'
  };
  const ic = (n, cls) => '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + IC[n] + '</svg>';
  document.querySelectorAll('#scr-search [data-i],#scr-ride [data-i],#scr-pick [data-i]').forEach(el => el.insertAdjacentHTML('afterbegin', ic(el.dataset.i)));

  const MOTO_SVG = '<svg viewBox="0 0 120 72" aria-hidden="true"><defs><linearGradient id="mg" x1="0" x2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#FFC400"/></linearGradient></defs>'
    + '<ellipse cx="60" cy="67" rx="46" ry="3" fill="#FFC400" opacity=".35"/>'
    + '<g fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="52" r="13" stroke="#fff3c4" stroke-width="4"/><circle cx="96" cy="52" r="13" stroke="#fff3c4" stroke-width="4"/>'
    + '<circle cx="24" cy="52" r="4" stroke="#FFC400" stroke-width="2"/><circle cx="96" cy="52" r="4" stroke="#FFC400" stroke-width="2"/>'
    + '<path d="M24 52L42 36h24l14 14M80 20l16 32M74 19h12" stroke="url(#mg)" stroke-width="4"/><path d="M42 50h24" stroke="#ffe08a" stroke-width="3"/></g>'
    + '<path d="M44 34c4-9 16-10 24-2l-4 7H46z" fill="#1a1a1a" stroke="#FFC400" stroke-width="2"/><path d="M26 33h20l-2 5H24z" fill="#fff3c4"/>'
    + '<path d="M84 24q7 2 7 9" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/></svg>';

  /* ---------- estado ---------- */
  const store = {
    get(k, d){ try{ const v = localStorage.getItem('97b:' + k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
    set(k, v){ try{ localStorage.setItem('97b:' + k, JSON.stringify(v)); }catch(e){} }
  };
  const st = {
    origin: null, originManual: false, stop: null, dest: null, showStop: false, active: 'dest',
    cat: 'moto', pay: 'dinheiro', define: null, favMode: false,
    home: store.get('home2', null), work: store.get('work2', null), favs: store.get('favs2', []),
    recents: []
  };
  /* Endereços de demonstração antigos (id "seed:") nunca aparecem como resultado de busca. */
  const isSeed = p => !!p && String(p.id || '').indexOf('seed:') === 0;
  /* Sem autenticação funcional nesta versão, não há histórico de endereços: registros antigos do
     armazenamento local ("recents2") não são lidos nem exibidos, e nada novo é gravado. Os dados salvos
     não são apagados. Favoritos, Casa e Trabalho continuam funcionando normalmente. */
  /* Comparação tolerante de nomes: ignora acentos, espaços, pontuação e o sufixo da cidade
     ("Shopping PátioMix Teixeira de Freitas" = "Shopping Pátio Mix") */
  const SUFFIX = [['brasil'], ['ba'], ['bahia'], ['teixeira', 'de', 'freitas']];
  function nameKey(s){
    const w = Places.norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    let cut = true;
    while(cut){
      cut = false;
      for(const sf of SUFFIX){
        if(w.length > sf.length && sf.every((x, i) => w[w.length - sf.length + i] === x)){ w.splice(w.length - sf.length); cut = true; }
      }
    }
    return w.join('');
  }
  const sameName = (a, b) => { const ka = nameKey(a), kb = nameKey(b); return !!ka && ka === kb; };
  const compact = s => Places.norm(s).replace(/[^a-z0-9]+/g, '');
  let cur = 'home', trip = null, view = {}, rows = [], tok = 0;

  const toast = $('toast'); let tt;
  const say = m => { toast.textContent = m; toast.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 2600); };
  window.__say = say;
  const hasXY = p => p && p.lat != null && p.lng != null;
  const errMsg = e => ({ network: 'Sem conexão com o serviço. Verifique a internet.', timeout: 'O serviço demorou para responder.', limit: 'Muitas consultas seguidas. Aguarde alguns segundos.', notfound: 'Endereço não encontrado.', noroute: 'Não há trajeto por ruas entre esses pontos.' }[e && e.code] || 'Serviço indisponível no momento.');

  /* ---------- localização (GPS) → partida ---------- */
  let revPos = null, revBusy = false, routeTimer = null;
  function gpsPlace(){ return { id: 'gps', type: 'gps', name: (st.origin && st.origin.type === 'gps' && st.origin.name) || 'Minha localização', address: 'Localização atual', lat: Loc.pos.lat, lng: Loc.pos.lng }; }
  function maybeReverse(){
    const o = st.origin; if(!o || o.type !== 'gps' || revBusy) return;
    if(revPos && Geo.m(revPos, o) < 120) return;
    revBusy = true; const at = { lat: o.lat, lng: o.lng };
    Places.reverse(at.lat, at.lng).then(r => { if(st.origin && st.origin.type === 'gps' && !st.originManual) st.origin.name = r.name; })
      .catch(() => {}).then(() => { revPos = at; revBusy = false; sync(); if(cur === 'corrida') paintRouteLines(); });
  }
  function onLoc(){
    if(Loc.pos && !st.originManual){
      const had = st.origin && st.origin.type === 'gps';
      st.origin = had ? Object.assign(st.origin, { lat: Loc.pos.lat, lng: Loc.pos.lng }) : gpsPlace();
      maybeReverse();
      if(cur === 'corrida' && trip && hasXY(trip.pts[0]) && Geo.m(trip.pts[0], st.origin) > 150){ clearTimeout(routeTimer); routeTimer = setTimeout(() => calcRoute(), 3000); }
    }
    sync(); paintGpsHint();
  }
  Loc.on(onLoc);
  function paintGpsHint(){
    const el = $('sx-gps'), t = $('sx-gps-t'); let msg = '';
    if(!st.origin){
      if(Loc.status === 'denied') msg = 'Localização desativada. Digite o local de partida ou ative a localização.';
      else if(Loc.status === 'unavailable') msg = 'Não consegui sua localização. Digite o local de partida.';
      else if(Loc.status === 'asking') msg = 'Procurando sua localização… Você também pode digitar a partida.';
    }
    el.hidden = !msg; t.textContent = msg; $('sx-gps-b').hidden = Loc.status === 'asking';
  }
  $('sx-gps-b').addEventListener('click', () => { Loc.request(); say('Procurando sua localização…'); });

  /* ---------- navegação (hash real: #buscar, #corrida, #mapa) ---------- */
  const screens = { buscar: $('scr-search'), corrida: $('scr-ride'), mapa: $('scr-pick') };
  function show(s){
    if(s === cur) return;
    cur = s;
    Object.keys(screens).forEach(k => screens[k].hidden = (k !== s));
    if(s === 'corrida') requestAnimationFrame(renderRide);
    if(s === 'mapa') requestAnimationFrame(initPick);
    if(s === 'home' && homeMap) requestAnimationFrame(() => { homeMap.invalidate(); });
  }
  function go(s){
    show(s);
    const want = s === 'home' ? '' : '#' + s;
    if(location.hash !== want && (want || location.hash)) location.hash = want;
  }
  function route(){
    const h = location.hash.replace('#', '');
    let s = h === 'buscar' ? 'buscar' : (h === 'corrida' || h === 'procurando') ? 'corrida' : h === 'mapa' ? 'mapa' : 'home';
    if(s === 'corrida' && !(hasXY(st.origin) && hasXY(st.dest))){ s = 'home'; try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){} }
    show(s);
    if(h === 'procurando' && s === 'corrida' && req) searchUI(true); else if(req) endSearch();   /* voltar do Android = cancelar */
  }
  addEventListener('hashchange', route);
  const back = () => { if(location.hash) history.back(); else go('home'); };

  /* ---------- ETAPA 1: pesquisa de destino ---------- */
  const inp = { origin: $('f-origin'), stop: $('f-stop'), dest: $('f-dest') };
  const fld = { origin: inp.origin.closest('.fld'), stop: $('fld-stop'), dest: inp.dest.closest('.fld') };

  function sync(){
    ['origin', 'stop', 'dest'].forEach(f => { if(st[f]) inp[f].value = st[f].name; });
    inp.origin.placeholder = st.origin || Loc.status !== 'denied' ? 'Local de partida' : 'Digite o local de partida';
    fld.stop.hidden = !st.showStop;
    $('add-stop').disabled = st.showStop;
    Object.keys(fld).forEach(f => { fld[f].classList.toggle('act', f === st.active); const c = fld[f].querySelector('.clr'); if(c && f !== 'stop') c.hidden = !inp[f].value; });
    inp.dest.placeholder = st.define ? 'Buscar endereço de ' + (st.define === 'casa' ? 'Casa' : 'Trabalho') : 'Para onde vamos?';
    $('sx-mode').hidden = !st.define;
    if(st.define) $('sx-mode').textContent = 'Escolha o endereço de ' + (st.define === 'casa' ? 'Casa' : 'Trabalho') + ' para salvar.';
    $('sc-home').querySelector('small').textContent = st.home ? st.home.name : 'Definir';
    $('sc-work').querySelector('small').textContent = st.work ? st.work.name : 'Definir';
    $('sc-fav').classList.toggle('on', st.favMode);
  }
  function openSearch(fresh, field){
    if(fresh){ st.dest = null; st.stop = null; st.showStop = false; st.define = null; st.favMode = false; inp.dest.value = ''; inp.stop.value = ''; }
    st.active = field || 'dest';
    go('buscar'); sync(); paintGpsHint(); renderList(true);
    inp[st.active].focus();
    resolveSeeds();
  }
  function setActive(f){ st.active = f; sync(); renderList(true); }

  const baseForDist = () => hasXY(st.origin) ? st.origin : (Loc.pos || null);
  const rowHtml = (p, o) => {
    view[p.id] = p;
    const dk = (hasXY(p) && o.base && !o.noDist) ? '~' + U.kmText(Geo.km(o.base, p)) : '';
    const fav = st.favs.some(f => f.id === p.id);
    return '<div class="it' + (o.cls ? ' ' + o.cls : '') + '" role="button" tabindex="0" data-pid="' + esc(p.id) + '"><span class="ico">' + ic(o.icon || 'pin') + '</span>'
      + '<div class="tx"><div class="nm">' + esc(p.name) + '</div><div class="ad">' + esc(p.address || '') + '</div></div>'
      + (dk ? '<span class="ds" title="Distância em linha reta">' + dk + '</span>' : '')
      + (o.noStar ? '' : '<button class="star' + (fav ? ' on' : '') + '" data-star="' + esc(p.id) + '" aria-label="' + (fav ? 'Remover dos favoritos' : 'Salvar nos favoritos') + '">' + ic('star') + '</button>') + '</div>';
  };
  const actRow = (act, icon, title, sub) => '<div class="it act" role="button" tabindex="0" data-act="' + act + '"><span class="ico">' + ic(icon) + '</span><div class="tx"><div class="nm">' + title + '</div><div class="ad">' + sub + '</div></div></div>';
  const status = (html, spin) => '<div class="sx-st">' + (spin ? '<span class="spin"></span>' : '') + '<span>' + html + '</span></div>';

  let timer = null, ctl = null;
  function topRows(f, q){
    let h = '';
    if(f === 'origin' && !q) h += actRow('gps', 'target', 'Minha localização', Loc.pos ? 'Usar o GPS do aparelho' : (Loc.status === 'denied' ? 'Permissão negada — toque para tentar de novo' : 'Procurar sinal de GPS'));
    if(!q) h += actRow('pickmap', 'map', 'Marcar no mapa', 'Escolher o ponto movendo o mapa');
    return h;
  }
  let shown = null;   /* campo|texto cujos resultados estão na tela */
  function renderList(immediate){
    const f = st.active, q = inp[f].value.trim(), t = ++tok, box = $('sx-list'); shown = null;
    clearTimeout(timer); if(ctl){ ctl.abort(); ctl = null; }
    view = {}; rows = [];
    const base = baseForDist(), o = { base };
    let html = topRows(f, q);
    if(st.favMode && !q){
      html += '<div class="sx-h">Favoritos</div>';
      html += st.favs.length ? st.favs.map(p => (rows.push(p), rowHtml(p, Object.assign({ icon: 'star' }, o)))).join('') : '<div class="empty">Você ainda não tem favoritos.<br>Toque na estrela ★ de um endereço para salvá-lo aqui.</div>';
      box.innerHTML = html; return;
    }
    if(!q){
      if(st.recents.length) html += '<div class="sx-h">Recentes</div>' + st.recents.map(p => (rows.push(p), rowHtml(p, Object.assign({ icon: 'clock' }, o)))).join('');
      box.innerHTML = html; return;
    }
    const nq = compact(q);
    const local = st.recents.concat(st.favs).filter((p, i, a) => !isSeed(p) && a.findIndex(x => x.id === p.id) === i && compact(p.name + ' ' + (p.address || '')).includes(nq));
    const localHtml = local.map(p => (rows.push(p), rowHtml(p, Object.assign({ icon: 'clock' }, o)))).join('');
    if(q.length < C.nominatim.minChars){ box.innerHTML = html + localHtml + status('Digite pelo menos ' + C.nominatim.minChars + ' letras para buscar endereços.'); return; }
    /* Digitando: sugestões do Photon após uma pausa (debounce). "Buscar" no teclado / "Tentar de novo": busca
       confirmada (Photon e, se preciso, Nominatim). Foco/troca de campo: só o que já estiver em cache. */
    const explicit = immediate === 'now', typing = immediate === undefined;
    if(!explicit && !typing && !Places.peek(q)){ box.innerHTML = html + localHtml + status('Toque em <b>Buscar</b> no teclado para pesquisar “' + esc(q) + '”.'); return; }
    box.innerHTML = html + localHtml + status('Buscando endereços…', true);
    const run = async () => {
      ctl = new AbortController();
      try{
        const res = (await Places.search(q, { signal: ctl.signal, explicit })).filter(p => hasXY(p) && isFinite(p.lat) && isFinite(p.lng)); if(t !== tok) return;
        const same = (l, p) => l.id === p.id || sameName(l.name, p.name);
        const keep = local.filter(l => hasXY(l) || !res.some(p => same(l, p)));   /* resultado real substitui recente ainda sem coordenadas */
        const fresh = res.filter(p => !keep.some(l => hasXY(l) && same(l, p)));
        view = {}; rows = []; keep.forEach(p => rows.push(p)); fresh.forEach(p => rows.push(p));
        const localHtml = keep.map(p => rowHtml(p, Object.assign({ icon: 'clock' }, o))).join('');
        const body = fresh.map(p => rowHtml(p, Object.assign({ icon: 'pin' }, o))).join('');
        const none = !fresh.length && !keep.length;   /* considera o que está de fato na tela */
        shown = (explicit || !none) ? f + '|' + q : null;   /* sem sugestões, "Buscar" ainda faz a busca completa */
        if(none && !explicit){ box.innerHTML = html + localHtml + status('Nenhuma sugestão para “' + esc(q) + '”. Toque em <b>Buscar</b> no teclado para uma busca completa.'); return; }
        box.innerHTML = html + localHtml + body + (none ? status('Nenhum endereço encontrado para “' + esc(q) + '”.<br>Tente outro nome, um bairro próximo ou use <b>Marcar no mapa</b>.') : '')
          + (none ? actRow('pickmap', 'map', 'Marcar no mapa', 'Escolher o ponto movendo o mapa') : '');
      }catch(e){
        if(t !== tok || e.code === 'abort') return;
        if(e.code === 'suggest'){ box.innerHTML = html + localHtml + status('Sugestões indisponíveis no momento. <button data-act="retry">Buscar</button>'); return; }
        box.innerHTML = html + localHtml + status(esc(errMsg(e)) + ' <button data-act="retry">Tentar de novo</button>') + actRow('pickmap', 'map', 'Marcar no mapa', 'Funciona sem a busca de endereços');
      }
    };
    timer = setTimeout(run, typing && !Places.peek(q) ? C.photon.debounceMs : 0);
  }

  /* localiza em segundo plano os recentes de exemplo (uma vez; depois ficam em cache) */
  let resolving = false;
  async function resolveSeeds(){
    if(resolving) return; resolving = true;
    for(const p of st.recents){
      if(hasXY(p)) continue;
      try{
        const r = await Places.resolve(p); p.lat = r.lat; p.lng = r.lng; store.set('recents2', st.recents);
        if(cur === 'buscar' && !inp[st.active].value.trim() && !st.favMode) renderList();
      }catch(e){ if(e.code === 'network' || e.code === 'timeout' || e.code === 'limit') break; }
    }
    resolving = false;
  }

  function addRecent(p){ /* histórico desativado enquanto não houver usuário autenticado */ }
  function finish(){
    if(!hasXY(st.origin)){
      if(cur !== 'buscar') go('buscar');
      sync(); setActive('origin'); inp.origin.focus();
      return say(Loc.status === 'denied' ? 'Localização desativada. Informe o local de partida.' : 'Informe o local de partida.');
    }
    inp[st.active].blur(); go('corrida');
  }
  function proceed(){
    if(!st.dest) return setActive('dest'), inp.dest.focus();
    if(st.showStop && !st.stop) return setActive('stop'), inp.stop.focus();
    finish();
  }
  async function pick(p){
    if(!hasXY(p)){
      say('Localizando endereço…');
      try{ p = await Places.resolve(p); }catch(e){ return say(errMsg(e)); }
    }
    if(st.define){
      const k = st.define; st[k === 'casa' ? 'home' : 'work'] = p; store.set(k === 'casa' ? 'home2' : 'work2', p);
      st.define = null; inp.dest.value = ''; say((k === 'casa' ? 'Casa' : 'Trabalho') + ' salvo(a)'); sync(); return renderList(true);
    }
    const f = st.active;
    if(f !== 'origin' && st.origin && p.id === st.origin.id) return say('O destino não pode ser igual à partida');
    if(f === 'origin' && st.dest && p.id === st.dest.id) return say('A partida não pode ser igual ao destino');
    st[f] = p; if(f === 'origin'){ st.originManual = true; } else addRecent(p);
    st.favMode = false; sync(); proceed();
  }
  function toggleFav(id){
    const p = view[id]; if(!p) return;
    const i = st.favs.findIndex(x => x.id === id);
    if(i >= 0){ st.favs.splice(i, 1); say('Removido dos favoritos'); } else { st.favs.unshift(p); say('Salvo nos favoritos'); }
    store.set('favs2', st.favs); renderList(true);
  }
  function useGps(){
    if(Loc.pos){ st.originManual = false; st.origin = gpsPlace(); maybeReverse(); sync(); return proceed(); }
    Loc.request(); say(Loc.status === 'denied' ? 'Permita a localização nas configurações do aparelho ou digite a partida.' : 'Procurando sua localização…');
  }

  $('sx-list').addEventListener('click', e => {
    const s = e.target.closest('[data-star]'); if(s){ e.stopPropagation(); return toggleFav(s.dataset.star); }
    const a = e.target.closest('[data-act]');
    if(a){ const k = a.dataset.act; if(k === 'gps') return useGps(); if(k === 'pickmap') return go('mapa'); if(k === 'retry') return renderList('now'); }
    const r = e.target.closest('[data-pid]'); if(r && view[r.dataset.pid]) pick(view[r.dataset.pid]);
  });
  $('sx-list').addEventListener('keydown', e => {
    if(e.key !== 'Enter') return;
    const r = e.target.closest('[data-pid],[data-act]'); if(r) r.click();
  });
  Object.keys(inp).forEach(f => {
    inp[f].addEventListener('focus', () => { st.active = f; sync(); renderList(true); inp[f].select(); });
    inp[f].addEventListener('input', () => { st[f] = null; if(f === 'origin') st.originManual = true; st.favMode = false; sync(); renderList(); });
    inp[f].addEventListener('keydown', e => {
      if(e.key !== 'Enter') return; e.preventDefault();
      const q = inp[f].value.trim(); if(!q) return say('Digite um endereço');
      if(q.length < C.nominatim.minChars) return say('Digite pelo menos ' + C.nominatim.minChars + ' letras');
      if(shown === f + '|' + q) return;   /* resultados já na tela: a escolha é só pelo toque no resultado */
      renderList('now');
    });
  });
  document.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.clear; st[f] = null; inp[f].value = ''; inp[f].focus(); sync(); renderList(true);
  }));
  $('rm-stop').addEventListener('click', () => { st.showStop = false; st.stop = null; inp.stop.value = ''; setActive('dest'); inp.dest.focus(); });
  $('add-stop').addEventListener('click', () => { st.showStop = true; st.active = 'stop'; sync(); renderList(true); inp.stop.focus(); });
  $('sx-back').addEventListener('click', back);

  /* atalhos: toque usa o endereço salvo; sem endereço (ou com toque longo) abre a definição */
  function shortcut(k){
    const p = st[k === 'casa' ? 'home' : 'work'];
    if(p){ st.active = 'dest'; st.define = null; return pick(p); }
    defineShortcut(k);
  }
  function defineShortcut(k){ st.define = k; st.favMode = false; st.active = 'dest'; inp.dest.value = ''; sync(); renderList(true); inp.dest.focus(); }
  [['sc-home', 'casa'], ['sc-work', 'trabalho']].forEach(([id, k]) => {
    const b = $(id); let hold, held = false;
    b.addEventListener('pointerdown', () => { held = false; hold = setTimeout(() => { held = true; defineShortcut(k); }, 650); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(hold)));
    b.addEventListener('click', () => { if(held){ held = false; return; } shortcut(k); });
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
  $('sc-fav').addEventListener('click', () => { st.favMode = !st.favMode; st.define = null; st.active = 'dest'; inp.dest.value = ''; sync(); renderList(true); });

  /* ---------- alternativa manual: marcar no mapa ---------- */
  let pk = null, pkPlace = null, pkTimer = null, pkSeq = 0, pkAt = null;
  function pkSet(p, loading){
    pkPlace = p; $('pk-ok').disabled = !p;
    $('pk-name').textContent = loading ? 'Buscando endereço…' : (p ? p.name : 'Mova o mapa até o local');
    $('pk-addr').textContent = p && !loading ? (p.address || '') : '';
  }
  /* O painel inferior muda de altura (~1 px) entre "Buscando endereço…" e o endereço; o ResizeObserver do
     mapa chama invalidateSize, que reajusta o centro em fração de pixel e dispara "moveend" sem movimento real.
     Só consulta de novo se o centro andou pelo menos 2 px na tela (no zoom atual). */
  function pkMoved(at){
    if(!pkAt) return true;
    const z = pk.map && pk.map.getZoom ? pk.map.getZoom() : 16;
    const mPerPx = 156543.03 * Math.cos(at.lat * Math.PI / 180) / Math.pow(2, z);
    return Geo.m(pkAt, at) >= 2 * mPerPx;
  }
  function pkLookup(){
    if(!pk) return;
    const c = pk.centerNow(), at = { lat: c.lat, lng: c.lng };
    if(!pkMoved(at)) return;                       /* sem movimento real: mantém o endereço já mostrado/em busca */
    pkAt = at; const seq = ++pkSeq;
    pkSet({ id: 'pin:' + at.lat.toFixed(5) + ',' + at.lng.toFixed(5), name: 'Local marcado', address: '', lat: at.lat, lng: at.lng }, true);
    clearTimeout(pkTimer);
    pkTimer = setTimeout(() => Places.reverse(at.lat, at.lng).then(r => { if(seq === pkSeq) pkSet(r); })
      .catch(() => { if(seq === pkSeq) pkSet({ id: 'pin:' + at.lat.toFixed(5) + ',' + at.lng.toFixed(5), name: 'Local marcado no mapa', address: at.lat.toFixed(5) + ', ' + at.lng.toFixed(5), lat: at.lat, lng: at.lng }); }), 900);
  }
  function initPick(){
    if(!MV.available){ say('Mapa indisponível neste aparelho.'); return back(); }
    const ref = hasXY(st[st.active]) ? st[st.active] : (Loc.pos || (hasXY(st.origin) ? st.origin : null));
    if(!pk){ pk = MV.create($('pk-map'), { center: ref || C.defaultCenter, zoom: ref ? 16 : C.defaultZoom }); pk.on('moveend', pkLookup); }
    pk.invalidate(); pk.center(ref || C.defaultCenter, ref ? 16 : C.defaultZoom, false); pkLookup();
  }
  $('pk-back').addEventListener('click', back);
  $('pk-ok').addEventListener('click', () => { if(!pkPlace) return; const p = pkPlace; go('buscar'); sync(); pick(p); });

  /* ---------- ligação com a tela inicial (sem alterá-la) ---------- */
  const busca = $('busca');
  const fromHome = e => { if(cur !== 'home') return; e.preventDefault(); busca.blur(); openSearch(true, 'dest'); };
  busca.addEventListener('focus', fromHome);
  busca.closest('label').addEventListener('click', fromHome);
  document.addEventListener('click', async e => {      // destinos recentes da home abrem o fluxo direto
    const d = e.target.closest('#recents [data-dest]'); if(!d || cur !== 'home') return;
    e.stopImmediatePropagation();
    let p = st.recents.find(r => Places.norm(r.name) === Places.norm(d.dataset.dest)) || { id: 'name:' + Places.norm(d.dataset.dest), name: d.dataset.dest, address: 'Teixeira de Freitas - BA' };
    if(!hasXY(p)){ say('Localizando endereço…'); try{ p = await Places.resolve(p); }catch(err){ return say(errMsg(err)); } }
    st.stop = null; st.showStop = false; st.dest = p; addRecent(p); sync(); finish();
  }, true);

  /* ---------- ETAPAS 2, 3 e 4: mapa real, rota, categorias, pagamento, solicitação ---------- */
  const hhmm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  let rmap = null, routeCtl = null, seqRoute = 0, lastKey = '';
  function ensureRideMap(){
    if(rmap || !MV.available) return rmap;
    rmap = MV.create($('rd-lmap'), { onTiles: ok => { const n = $('rd-mnote'); n.hidden = ok; n.textContent = ok ? '' : 'Mapa indisponível sem conexão. O trajeto aparece quando houver internet.'; } });
    rmap.on('move', placeChip); rmap.on('zoom', placeChip);
    return rmap;
  }
  function paintRouteLines(){
    if(!st.origin || !st.dest) return;
    const line = (cls, txt, f) => '<button data-edit="' + f + '"><span class="' + cls + '">' + (cls === 'fl' ? ic('flag') : '') + '</span><span class="t">' + esc(txt) + '</span></button>';
    $('rd-route').innerHTML = line('d', st.origin.name, 'origin') + (st.stop ? line('s', st.stop.name, 'stop') : '') + line('fl', st.dest.name, 'dest');
  }
  function renderRide(){
    if(!(hasXY(st.origin) && hasXY(st.dest))) return;
    paintRouteLines(); ensureRideMap();
    if(rmap){ rmap.invalidate(); }
    calcRoute();
  }
  async function calcRoute(){
    const pts = [st.origin].concat(st.stop ? [st.stop] : [], [st.dest]).map(p => ({ lat: p.lat, lng: p.lng }));
    const seq = ++seqRoute; if(routeCtl) routeCtl.abort(); routeCtl = new AbortController();
    trip = { status: 'loading', pts };
    paint(true);
    try{
      const r = await Routes.get(pts, { signal: routeCtl.signal }); if(seq !== seqRoute) return;
      const cats = {};
      Object.keys(R.categories).forEach(k => {
        const eta = S.pricing.eta(k, st.dest.id), c = R.categories[k];
        cats[k] = { eta, at: hhmm(new Date(Date.now() + eta * 60000)), price: S.pricing.estimate(k, r.km, r.min), c };
      });
      trip = { status: 'ok', pts, km: r.km, min: r.min, coords: r.coords, cats };
    }catch(e){ if(seq !== seqRoute || e.code === 'abort') return; trip = { status: 'error', pts, err: e }; }
    paint(true);
  }
  let mid = null;
  function placeChip(){
    const chip = $('rd-chip');
    if(!rmap || !trip || trip.status !== 'ok' || !mid){ chip.hidden = true; return; }
    const q = rmap.project(mid), sz = rmap.size();
    chip.hidden = false; chip.style.left = Math.min(Math.max(q.x, 70), sz.x - 70) + 'px'; chip.style.top = Math.max(q.y - 10, 90) + 'px';
  }
  function paint(refit){
    if(!trip) return;
    const ok = trip.status === 'ok', person = ic('user');
    const money = k => ok ? U.money(trip.cats[k].price) : '…';
    $('rd-cats').innerHTML = Object.keys(R.categories).map(k => {
      const c = R.categories[k], sel = st.cat === k;
      const eta = S.pricing.eta(k, st.dest.id), at = hhmm(new Date(Date.now() + eta * 60000));
      const img = k === 'moto' ? MOTO_SVG : '<img src="src/assets/images/sedan-black.webp" alt="Sedan preto 97 BLACK" width="864" height="564">';
      return '<button class="cat' + (sel ? ' sel' : '') + '" role="radio" aria-checked="' + sel + '" data-cat="' + k + '"><span class="cimg">' + img + '</span>'
        + '<span class="cx"><b>' + c.label + '</b><small><span class="cap">' + person + c.seats + (c.seats > 1 ? ' lugares' : ' passageiro') + '</span><span>chega em ' + eta + ' min · ' + at + '</span></small></span>'
        + '<span class="cp"><strong>' + money(k) + '</strong><span class="rad">' + ic('check') + '</span></span></button>';
    }).join('');
    const c = R.categories[st.cat], pay = R.payments.find(p => p.id === st.pay);
    if(ok){
      const t = trip.cats[st.cat];
      $('rd-sum').innerHTML = '<div><small>Resumo da viagem' + (st.stop ? ' · 1 parada' : '') + '</small><b>' + U.kmText(trip.km) + ' · ' + trip.min + ' min · ' + c.short + '</b></div>'
        + '<div class="tot"><small>Valor estimado</small><b>' + U.money(t.price) + '</b></div>';
      $('rd-cta').textContent = 'SOLICITAR ' + c.label; $('rd-cta').disabled = false;
      $('rd-chip').textContent = U.kmText(trip.km) + ' · ' + trip.min + ' min';
    }else{
      $('rd-sum').innerHTML = trip.status === 'loading'
        ? '<div><small>Resumo da viagem</small><b>Calculando a rota pelas ruas…</b></div><div class="tot"><small>Valor estimado</small><b>…</b></div>'
        : '<div><small>Rota indisponível</small><b>' + esc(errMsg(trip.err)) + '</b></div><div class="tot"><small>Valor estimado</small><b>—</b></div>';
      $('rd-cta').textContent = trip.status === 'loading' ? 'CALCULANDO ROTA…' : 'TENTAR NOVAMENTE'; $('rd-cta').disabled = trip.status === 'loading';
    }
    $('rd-note').textContent = st.cat === 'moto'
      ? 'Distância e tempo vêm de uma rota de CARRO (OSRM) e não são validados para moto. Chegada e valores são demonstrativos.'
      : 'Rota calculada pelas ruas (OSRM). Chegada do motorista e valores são demonstrativos; nenhum motorista é acionado.';
    $('rd-pay').innerHTML = ic(pay.icon) + '<span class="pl">' + pay.label + '<small>' + pay.sub + '</small></span><span class="go">Alterar' + ic('chev') + '</span>';
    if(!rmap) return;
    rmap.setMarkers({ origin: st.origin, stop: st.stop, dest: st.dest });
    rmap.setRoute(ok ? trip.coords : null);
    mid = ok ? trip.coords[Math.floor(trip.coords.length / 2)] : null; if(mid) mid = { lat: mid[0], lng: mid[1] };
    if(refit){
      const top = (document.querySelector('.rd-top').offsetHeight || 80) + 28;
      rmap.invalidate();
      rmap.fit([st.origin, st.stop, st.dest].concat(ok ? trip.coords.filter((_, i) => i % 6 === 0).map(c => ({ lat: c[0], lng: c[1] })) : []), { top, bottom: 36, side: 30 });
    }
    placeChip();
  }
  addEventListener('resize', () => { if(cur === 'corrida' && rmap){ rmap.invalidate(); paint(true); } });

  $('rd-back').addEventListener('click', back);
  $('rd-edit').addEventListener('click', () => openFromRide('dest'));
  function openFromRide(f){ st.define = null; st.favMode = false; go('buscar'); st.active = f; sync(); renderList(true); inp[f].focus(); }
  $('rd-route').addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if(b) openFromRide(b.dataset.edit); });
  $('rd-cats').addEventListener('click', e => { const c = e.target.closest('[data-cat]'); if(c){ st.cat = c.dataset.cat; paint(false); } });

  /* folhas: pagamento e pedido */
  const sheetPay = $('sheet-pay'), sheetReq = $('sheet-req');
  const closeSheets = () => { sheetPay.hidden = true; sheetReq.hidden = true; };
  [sheetPay, sheetReq].forEach(s => s.addEventListener('click', e => { if(e.target === s || e.target.closest('[data-close]')) closeSheets(); }));
  $('rd-pay').addEventListener('click', () => {
    $('pay-list').innerHTML = R.payments.map(p => '<button class="po' + (p.ready ? '' : ' off') + (p.id === st.pay ? ' sel' : '') + '" data-pay="' + p.id + '">' + ic(p.icon)
      + '<span class="pl">' + p.label + '<small>' + p.sub + '</small></span><span class="rad">' + ic('check') + '</span></button>').join('');
    sheetPay.hidden = false;
  });
  $('pay-list').addEventListener('click', e => {
    const b = e.target.closest('[data-pay]'); if(!b) return;
    const p = R.payments.find(x => x.id === b.dataset.pay);
    if(!p.ready) return say(p.label + ' estará disponível em breve');
    st.pay = p.id; closeSheets(); paint(false);
  });
  $('rd-cta').addEventListener('click', () => {
    if(!trip) return;
    if(trip.status === 'error') return calcRoute();
    if(trip.status !== 'ok') return;
    const t = trip.cats[st.cat], pay = R.payments.find(p => p.id === st.pay);
    const payload = { status: 'rascunho', createdAt: new Date().toISOString(), origin: st.origin, stops: st.stop ? [st.stop] : [], destination: st.dest,
      category: st.cat, distanceKm: trip.km, durationMin: trip.min, routeProfile: 'osrm-driving', routeValidatedForMoto: false,
      estimatedPrice: t.price, priceIsDemo: true, currency: 'BRL', payment: st.pay };
    if(sending) return;                                     /* um pedido por vez */
    try{ S.rides.toRpcArgs(payload); }catch(e){ return say(e.message); }   /* parada, coordenadas ou rota inválidas */
    sending = true; const cta = $('rd-cta'), label = cta.textContent; cta.disabled = true; cta.textContent = 'ENVIANDO PEDIDO…';
    S.rides.request(payload).then(res => {
      if(window.console) console.info('[97 BLACK] pedido:', res);
      startSearch(payload, res);
    }).catch(e => { say(e.message || 'Não foi possível enviar o pedido.'); })
      .then(() => { sending = false; if(!req){ cta.textContent = label; cta.disabled = !(trip && trip.status === 'ok'); } });
  });
  let sending = false;

  /* ---------- Procurando motorista (mesmo mapa da corrida: rmap) ----------
     Mostra só o que é real: origem/destino do pedido e o estado devolvido pelo serviço. Não inventa motoristas,
     posições, distâncias nem aceite. O backend atualiza a tela por window.RideRequest (ver abaixo). */
  let req = null, driverLayer = null, tipText = '';
  const rq = $('rq'), rideScr = $('scr-ride');
  function tripCard(){
    const row = (cls, icon, title, p) => '<div class="rq-pt"><span class="ic">' + (icon || '<span class="' + cls + '"></span>') + '</span><div><b>' + esc(title) + '</b><small>'
      + esc([p.name, p.address].filter(Boolean).join(' · ')) + '</small></div></div>';
    const o = req.payload.origin, d = req.payload.destination, sp = req.payload.stops[0];
    $('rq-trip').innerHTML = row('o', '', o.type === 'gps' ? 'Minha localização' : 'Partida', o) + (sp ? row('s', '', 'Parada', sp) : '') + row('', ic('pin'), 'Destino', d);
  }
  function setStatus(title, sub){ $('rq-title').textContent = title || 'Procurando motorista...'; $('rq-sub').textContent = sub || ''; }
  function frame(){
    if(!rmap || !req) return;
    const top = $('rq').querySelector('.rq-status').getBoundingClientRect().bottom - rideScr.getBoundingClientRect().top + 16;
    const bottom = rideScr.getBoundingClientRect().bottom - $('rq-trip').getBoundingClientRect().top + 16;
    const ok = trip && trip.status === 'ok';
    rmap.invalidate();
    rmap.fit([req.payload.origin, req.payload.stops[0], req.payload.destination].concat(ok ? trip.coords.filter((_, i) => i % 6 === 0).map(c => ({ lat: c[0], lng: c[1] })) : []), { top, bottom, side: 30 });
  }
  function searchUI(on){
    rideScr.classList.toggle('searching', on); rq.hidden = !on; closeSheets();
    if(on){ tripCard(); requestAnimationFrame(frame); }
  }
  /* ---------- corrida ativa: acompanhamento por consulta periódica (consultar_corrida) ----------
     Sem Realtime no app: a cada POLL_MS consulta o estado real no servidor; nunca fica preso numa tela antiga.
     Perda de conexão: mantém a última tela e tenta de novo no próximo ciclo. */
  const POLL_MS = 4000, ROTA_MS = 30000;
  const ATIVAS = ['aceita', 'motorista_chegou', 'em_andamento'], FINAIS = ['finalizada', 'cancelada_passageiro', 'cancelada_motorista', 'expirada'];
  let poll = null, lastRoute = null, routeSeq2 = 0, offline = false;
  const kmT = m => (typeof m === 'number' ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : '—');
  const minT = s2 => (typeof s2 === 'number' ? Math.max(1, Math.round(s2 / 60)) + ' min' : '—');
  function driverCard(r){
    const m = r && r.motorista, box = $('rq-driver');
    if(!m || ATIVAS.indexOf(r.status) < 0){ box.hidden = true; return; }
    const nome = m.nome || 'Motorista', veic = [m.veiculo_modelo, m.veiculo_cor].filter(Boolean).join(' · ') || 'Veículo não informado';
    box.innerHTML = '<span class="av">' + esc(nome.charAt(0).toUpperCase()) + '</span><span><b>' + esc(nome) + '</b><small>' + esc(veic) + '</small></span>'
      + (m.veiculo_placa ? '<span class="placa">' + esc(m.veiculo_placa) + '</span>' : '');
    box.hidden = false;
  }
  /* rota do motorista até o embarque (aceita/chegou) ou até o destino (em andamento), com a posição real do motorista */
  async function driverRoute(r){
    const pos = r && r.motorista_posicao, alvo = r && (r.status === 'em_andamento' ? r.destino : r.origem);
    if(!rmap || !pos || !alvo || ATIVAS.indexOf(r.status) < 0) return;
    const now = Date.now();
    if(lastRoute && lastRoute.status === r.status && now - lastRoute.at < ROTA_MS) return;
    lastRoute = { status: r.status, at: now };
    const seq = ++routeSeq2;
    try{ const rt = await Routes.get([{ lat: pos.lat, lng: pos.lng }, { lat: alvo.lat, lng: alvo.lng }]);
         if(seq === routeSeq2 && req){ rmap.setRoute(rt.coords); $('rqa-eta').textContent = rt.min + ' min'; $('rqa-km').textContent = String(rt.km).replace('.', ',') + ' km'; } }
    catch(e){ /* sem rota: o mapa continua com as posições */ }
  }
  function applyRide(r){
    if(!req || !r || !r.id) return;
    const prev = req.res && req.res.ride && req.res.ride.status;
    req.res = Object.assign({}, req.res, { sent: true, ride: r });
    const m = r.motorista || {}, nome = m.nome || 'Seu motorista';
    const veic = [m.veiculo_modelo, m.veiculo_cor, m.veiculo_placa].filter(Boolean).join(' · ');
    switch(r.status){
      case 'procurando': break;
      case 'aceita': setStatus(nome + ' está a caminho', veic ? veic : 'Acompanhe o motorista no mapa.'); break;
      case 'motorista_chegou': setStatus('Seu motorista chegou', (veic ? veic + '. ' : '') + 'Vá até o ponto de embarque.'); break;
      case 'em_andamento': setStatus('Viagem em andamento', 'Destino: ' + ((r.destino && r.destino.endereco) || '—')); break;
      case 'finalizada': setStatus('Viagem concluída', 'Distância ' + kmT(r.distancia_m) + ' · duração ' + minT(r.duracao_s) + '. Obrigado por viajar com a 97 BLACK.'); break;
      case 'cancelada_motorista': setStatus('O motorista cancelou a corrida', r.motivo_cancelamento || 'Você pode pedir de novo.'); break;
      case 'cancelada_passageiro': setStatus('Corrida cancelada', ''); break;
      case 'expirada': setStatus('Nenhum motorista aceitou', 'O pedido expirou. Você pode pedir de novo.'); break;
    }
    rq.dataset.status = r.status;
    driverCard(r); activeSheet(r);
    const pos = r.motorista_posicao;
    window.RideRequest.setDrivers(pos && ATIVAS.indexOf(r.status) >= 0 ? [pos] : []);
    if(ATIVAS.indexOf(r.status) >= 0) driverRoute(r);
    if(prev !== r.status && r.status === 'em_andamento') lastRoute = null;
    /* cancelar só antes de a viagem começar; no fim vira "Fechar" */
    const cancel = $('rq-cancel'), lbl = cancel.lastChild;
    cancel.hidden = r.status === 'em_andamento';
    if(lbl && lbl.nodeType === 3) lbl.nodeValue = FINAIS.indexOf(r.status) >= 0 ? 'Fechar' : 'Cancelar solicitação';
    if(FINAIS.indexOf(r.status) >= 0) stopPoll();
  }
  /* painel de corrida ativa (motorista a caminho / no local / em andamento); ETA vem da rota real (OSRM) */
  function activeSheet(r){
    const on = ATIVAS.indexOf(r.status) >= 0, box = $('rq-ativa');
    rq.classList.toggle('ativa', on); box.hidden = !on;
    if(!on) return;
    const m = r.motorista || {}, nome = m.nome || 'Motorista', andamento = r.status === 'em_andamento';
    $('rqa-titulo').textContent = andamento ? 'Corrida em andamento' : r.status === 'motorista_chegou' ? 'Motorista no local' : 'Motorista a caminho';
    $('rqa-av').textContent = nome.charAt(0).toUpperCase();
    $('rqa-nome').textContent = nome;
    $('rqa-veic').textContent = [m.veiculo_modelo, m.veiculo_cor].filter(Boolean).join(' • ') || 'Veículo não informado';
    $('rqa-placa').textContent = m.veiculo_placa || '';
    $('rqa-eta-rot').textContent = andamento ? 'Chegada ao destino' : 'Chegada em';
    $('rqa-de').textContent = andamento ? 'Você' : 'Motorista';
    $('rqa-para').textContent = andamento ? 'Destino' : 'Embarque';
    if(r.status === 'motorista_chegou'){ $('rqa-eta').textContent = 'Chegou'; $('rqa-km').textContent = ''; }
    else if(!r.motorista_posicao){ $('rqa-eta').textContent = '—'; $('rqa-km').textContent = 'aguardando posição'; }
    if(window.RideRequest.tip) window.RideRequest.tip(andamento ? 'Em viagem' : r.status === 'motorista_chegou' ? 'Chegou' : 'Motorista a caminho');
  }
  $('rqa-alca').addEventListener('click', () => { const b = $('rq-ativa'), ab = b.dataset.aberto !== '1'; b.dataset.aberto = ab ? '1' : '0'; $('rqa-alca').setAttribute('aria-expanded', ab ? 'true' : 'false'); });

  async function pollOnce(){
    const ride = req && req.res && req.res.ride;
    if(!ride || !ride.id) return;
    try{ const r = await S.rides.consult(ride.id); offline = false; if(req && req.res && req.res.ride && req.res.ride.id === r.id) applyRide(r); }
    catch(e){ if(!offline){ offline = true; say('Sem conexão. Tentando atualizar a corrida…'); } }
  }
  function startPoll(){ stopPoll(); poll = setInterval(pollOnce, POLL_MS); }
  function stopPoll(){ if(poll){ clearInterval(poll); poll = null; } }
  window.RideTrack = { pollOnce, applyRide, POLL_MS, active: () => !!poll };

  function startSearch(payload, res){
    req = { payload, res, at: Date.now() };
    const ride = res && res.ride;
    const ate = ride && ride.expira_em ? new Date(ride.expira_em) : null;
    const prazo = ate && !isNaN(ate) ? ' O pedido fica ativo até ' + hhmm(ate) + '.' : '';
    if(res && res.sent === false) setStatus('Procurando motorista...', 'Seu pedido está pronto. A conexão com os motoristas 97 BLACK ainda não está ativa nesta versão.');
    else if(ride && ride.status !== 'procurando') setStatus('Corrida em andamento', 'Você já tem uma corrida ativa (' + ride.status.replace(/_/g, ' ') + ').');
    else setStatus('Procurando motorista...', (res && res.existing ? 'Você já tinha um pedido em andamento. ' : 'Pedido enviado. ')
      + 'Aguarde, estamos encontrando um motorista próximo.' + prazo);
    searchUI(true);
    if(location.hash !== '#procurando') location.hash = '#procurando';
    if(ride && ride.id){ lastRoute = null; applyRide(ride); if(FINAIS.indexOf(ride.status) < 0) startPoll(); }
  }
  function endSearch(explicit){
    const ride = req && req.res && req.res.ride;
    /* viagem em andamento: voltar do Android não sai da tela de corrida ativa */
    if(ride && ride.status === 'em_andamento'){ if(location.hash !== '#procurando') location.hash = '#procurando'; searchUI(true); return; }
    /* motorista a caminho ou no local: só sai cancelando de verdade, pelo botão (com confirmação) */
    if(ride && (ride.status === 'aceita' || ride.status === 'motorista_chegou') && explicit !== true){
      if(location.hash !== '#procurando') location.hash = '#procurando'; searchUI(true); return;
    }
    /* pedido real ainda procurando (ou corrida aceita com cancelamento confirmado): cancela no servidor */
    if(ride && ride.id && (ride.status === 'procurando' || ride.status === 'aceita' || ride.status === 'motorista_chegou'))
      S.rides.cancel(ride.id, 'Cancelado pelo passageiro').catch(e => say('Não foi possível cancelar no servidor: ' + (e.message || 'erro')));
    stopPoll(); lastRoute = null; $('rq-driver').hidden = true; $('rq-ativa').hidden = true; rq.classList.remove('ativa'); if(rmap) rmap.setRoute(null);
    req = null; window.RideRequest.setDrivers([]);
    searchUI(false);
    if(cur === 'corrida' && rmap) requestAnimationFrame(() => { rmap.invalidate(); paint(true); });   /* volta para a escolha de categoria */
  }
  /* cancelar segue o fluxo atual: volta para a tela da corrida, onde o pedido pode ser ajustado */
  $('rq-cancel').addEventListener('click', () => {
    const ride = req && req.res && req.res.ride;
    if(ride && (ride.status === 'aceita' || ride.status === 'motorista_chegou')){
      if(!confirm('Cancelar a corrida? O motorista já está a caminho.')) return;
      endSearch(true); if(location.hash === '#procurando') history.back(); return;
    }
    if(location.hash === '#procurando') history.back(); else endSearch();
  });
  addEventListener('resize', () => { if(req && cur === 'corrida') frame(); });
  /* tema trocado: a rota é desenhada em canvas, então é redesenhada com a cor do tema */
  document.addEventListener('themechange', () => { if(rmap && trip && trip.status === 'ok') rmap.setRoute(trip.coords); });

  /* Ponto de entrada para o backend de motoristas (ainda não existe). Só desenha o que receber com coordenadas válidas. */
  window.RideRequest = {
    active: () => !!req,
    setStatus(title, sub){ if(req) setStatus(title, sub); },
    setDrivers(list){
      if(driverLayer){ driverLayer.remove(); driverLayer = null; }
      if(!req || !rmap || !Array.isArray(list) || !window.L) return 0;
      const ok = list.filter(d => d && isFinite(d.lat) && isFinite(d.lng) && Math.abs(d.lat) <= 90 && Math.abs(d.lng) <= 180);
      const icon = L.divIcon({ className: 'mk mk-car', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16V11l2-5h10l2 5v5M3 16h18M7 16v2M17 16v2"/></svg>', iconSize: [30, 30], iconAnchor: [15, 15] });
      driverLayer = L.layerGroup(ok.map(d => L.marker([+d.lat, +d.lng], { icon, interactive: false, keyboard: false }))).addTo(rmap.map);
      if(tipText && ok.length) driverLayer.getLayers()[0].bindTooltip(tipText, { permanent: true, direction: 'right', offset: [16, 0], className: 'mk-car-tip' });
      return ok.length;
    },
    /* rótulo ao lado do carro no mapa (ex.: "Motorista a caminho") */
    tip(t){ tipText = t || ''; const l = driverLayer && driverLayer.getLayers()[0]; if(l){ l.unbindTooltip(); if(tipText) l.bindTooltip(tipText, { permanent: true, direction: 'right', offset: [16, 0], className: 'mk-car-tip' }); } }
  };

  /* ---------- inicialização ---------- */
  let homeMap = null;
  try{ if(MV.available) homeMap = MV.initHome(); }catch(e){ if(window.console) console.error('mapa da home:', e); }
  /* GPS só depois de o passageiro entrar: nada de pedir permissão na tela de login */
  const inApp = () => !window.Auth || document.documentElement.dataset.auth === 'in';
  if(inApp()) Loc.start();
  if(window.Auth) Auth.onChange(ev => {
    if(inApp()){ if(!Loc.wanted) Loc.start(); }
    else if(ev === 'signed_out' || ev === 'expired'){ Loc.stop(); Loc.wanted = false; Loc.status = 'idle'; }
  });
  /* recupera a corrida ativa ao abrir o app (ou ao entrar na conta): volta direto para o acompanhamento */
  async function recoverRide(){
    if(req || !window.Auth || document.documentElement.dataset.auth !== 'in') return;
    let r = null; try{ r = await S.rides.active(); }catch(e){ return; }
    if(!r || r.papel !== 'passageiro' || req || ['procurando'].concat(ATIVAS).indexOf(r.status) < 0) return;
    const pt = (x, nome) => ({ id: 'srv:' + nome, name: x.endereco || nome, address: '', lat: x.lat, lng: x.lng });
    st.origin = pt(r.origem, 'Partida'); st.dest = pt(r.destino, 'Destino'); st.stop = null;
    go('corrida');
    startSearch({ origin: st.origin, destination: st.dest, stops: [] }, { sent: true, ride: r, existing: true });
  }
  if(window.Auth) Auth.onChange(ev => { if(ev === 'signed_in') recoverRide(); if(ev === 'signed_out' || ev === 'expired'){ if(req){ stopPoll(); req = null; searchUI(false); } } });
  route(); sync();
  recoverRide();
})();
