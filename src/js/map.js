/* Mapa real: Leaflet + tiles do OpenStreetMap. Tudo falha com elegância (sem Leaflet / sem rede). */
(function(){
  const S = RIDE.services, $ = id => document.getElementById(id);
  const MapView = { available: !!window.L };
  window.MapView = MapView;
  if(!window.L) return;

  const ico = (cls, html, size, anchor) => L.divIcon({ className: 'mk ' + cls, html: html || '', iconSize: size, iconAnchor: anchor });
  const ICONS = {
    me:     () => ico('mk-me', '<i></i>', [26, 26], [13, 13]),
    origin: () => ico('mk-o', '', [22, 22], [11, 11]),
    stop:   () => ico('mk-s', '', [18, 18], [9, 9]),
    dest:   () => ico('mk-d', '<svg viewBox="0 0 28 40" width="28" height="40" aria-hidden="true"><circle cx="4" cy="36" r="6" fill="#2f8cff" opacity=".35"/><path d="M4 36V4" stroke="#fff" stroke-width="3" stroke-linecap="round"/><rect x="5.500" y="4" width="20" height="14" fill="#fff"/><path d="M5.500 4h7v7h-7zM19.500 4h6v7h-6zM12.500 11h7v7h-7z" fill="#000"/></svg>', [28, 40], [4, 36]),
    pin:    () => ico('mk-pin', '', [1, 1], [0, 0])
  };

  MapView.create = function(el, o){
    o = o || {};
    const map = L.map(el, { zoomControl: false, attributionControl: false, zoomSnap: .5, preferCanvas: true, inertia: true, tap: true });
    const c = o.center || S.defaultCenter;
    map.setView([c.lat, c.lng], o.zoom || S.defaultZoom);
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    const tiles = L.tileLayer(S.tiles.url, { maxZoom: S.tiles.maxZoom, attribution: S.tiles.attribution, detectRetina: true }).addTo(map);
    let errs = 0, loaded = 0, failing = false;
    tiles.on('tileload', () => { loaded++; errs = 0; if(failing){ failing = false; o.onTiles && o.onTiles(true); } });
    tiles.on('tileerror', () => { errs++; if(!failing && errs >= 4 && loaded === 0 || errs >= 12){ failing = true; o.onTiles && o.onTiles(false); } });

    const lay = { me: null, acc: null, origin: null, stop: null, dest: null, route: null, glow: null };
    const put = (k, ll, icon) => {
      if(lay[k]){ map.removeLayer(lay[k]); lay[k] = null; }
      if(ll) lay[k] = L.marker([ll.lat, ll.lng], { icon: ICONS[icon || k](), interactive: false, keyboard: false, zIndexOffset: k === 'dest' ? 400 : k === 'me' ? 300 : 200 }).addTo(map);
    };
    const api = {
      map,
      setMe(p){
        put('me', p);
        if(lay.acc){ map.removeLayer(lay.acc); lay.acc = null; }
        if(p && p.acc && p.acc < 800) lay.acc = L.circle([p.lat, p.lng], { radius: p.acc, color: '#2f8cff', weight: 1, opacity: .5, fillColor: '#2f8cff', fillOpacity: .1, interactive: false }).addTo(map);
      },
      setMarkers(m){ put('origin', m.origin); put('stop', m.stop); put('dest', m.dest); },
      /* coords: [[lat,lng],...] vindas do OSRM. Sem rota real, nada é desenhado. */
      setRoute(coords){
        ['glow', 'route'].forEach(k => { if(lay[k]){ map.removeLayer(lay[k]); lay[k] = null; } });
        if(!coords || coords.length < 2) return;
        lay.glow = L.polyline(coords, { color: '#2f8cff', weight: 11, opacity: .35, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
        /* cor da linha: --route-color do tema (tema claro); sem a variável, branco como antes */
        const rc = (getComputedStyle(document.documentElement).getPropertyValue('--route-color') || '').trim() || '#ffffff';
        lay.route = L.polyline(coords, { color: rc, weight: 5, opacity: .98, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
      },
      fit(points, pad){
        pad = pad || {};
        const pts = points.filter(Boolean).map(p => [p.lat, p.lng]); if(!pts.length) return;
        if(pts.length === 1) return map.setView(pts[0], 16, { animate: false });
        map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [pad.side || 28, pad.top || 28], paddingBottomRight: [pad.side || 28, pad.bottom || 28], maxZoom: 17, animate: false });
      },
      center(p, z, animate){ map.setView([p.lat, p.lng], z || Math.max(map.getZoom(), 16), { animate: animate !== false }); },
      centerNow(){ return map.getCenter(); },
      project(ll){ const q = map.latLngToContainerPoint(ll); return { x: q.x, y: q.y }; },
      on(ev, f){ map.on(ev, f); },
      invalidate(){ map.invalidateSize(); },
      size(){ return map.getSize(); }
    };
    if(window.ResizeObserver) new ResizeObserver(() => api.invalidate()).observe(el);
    return api;
  };

  /* ---------- mapa da tela inicial (mesmo contêiner aprovado, agora com mapa real) ---------- */
  MapView.initHome = function(){
    const box = $('map'); if(!box) return null;
    const el = document.createElement('div'); el.id = 'lmap'; box.insertBefore(el, box.firstChild);
    box.classList.add('live');
    const note = document.createElement('p'); note.className = 'map-note'; note.id = 'map-note'; note.hidden = true; box.appendChild(note);
    const state = { tiles: true };
    const home = MapView.create(el, { onTiles: okTiles => { state.tiles = okTiles; paintNote(); } });
    const say = window.__say || (() => {});
    let centered = false;
    function paintNote(){
      let t = '';
      if(!state.tiles) t = 'Mapa indisponível sem conexão. A localização continua ativa.';
      else if(Loc.status === 'denied') t = 'Localização desativada. Toque em ◎ para tentar ou digite o endereço.';
      else if(Loc.status === 'unavailable') t = 'Sem sinal de GPS no momento.';
      else if(Loc.status === 'asking' && !Loc.pos) t = 'Procurando sua localização…';
      note.hidden = !t; note.textContent = t;
    }
    Loc.on(() => {
      if(Loc.pos){ home.setMe(Loc.pos); if(!centered){ centered = true; home.center(Loc.pos, 16, false); } }
      paintNote();
    });
    /* ◎ recentraliza; se o GPS estiver negado/indisponível, pede de novo */
    document.addEventListener('click', e => {
      const b = e.target.closest('#map [data-action="locate"]'); if(!b) return;
      e.stopImmediatePropagation();
      if(Loc.pos) home.center(Loc.pos, 16);
      else { Loc.request(); window.__say && window.__say('Procurando sua localização…'); }
    }, true);
    /* a marcação "demonstrativa" por toque no mapa antigo não se aplica ao mapa real */
    box.addEventListener('click', e => { if(!e.target.closest('button')) e.stopImmediatePropagation(); }, true);
    requestAnimationFrame(() => home.invalidate());
    paintNote();
    home.recenterIfReady = () => { if(Loc.pos) home.center(Loc.pos, Math.max(home.map.getZoom(), 15), false); };
    return home;
  };
})();
