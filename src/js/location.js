/* GPS do dispositivo (navegador e Capacitor Android) + utilitários geográficos. */
(function(){
  const G = (window.RIDE && RIDE.services && RIDE.services.gps) || { minMoveMeters: 8, maxAgeMs: 5000, timeoutMs: 20000 };
  const rad = d => d * Math.PI / 180;
  const Geo = {
    /* distância em linha reta, em metros (haversine) */
    m(a, b){
      const R = 6371000, dLa = rad(b.lat - a.lat), dLo = rad(b.lng - a.lng);
      const x = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLo / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(x));
    },
    km(a, b){ return Geo.m(a, b) / 1000; }
  };
  window.Geo = Geo;

  /* Plugin oficial @capacitor/geolocation, exposto por src/js/capacitor-plugins.js (bundle esbuild).
     Fora do app nativo fica null e o navegador usa navigator.geolocation. */
  const native = () => { try{ const c = window.Capacitor; if(!(c && c.isNativePlatform && c.isNativePlatform())) return null; return window.CapGeolocation || (c.Plugins && c.Plugins.Geolocation) || null; }catch(e){ return null; } };
  /* status: idle | asking | granted | denied | unavailable */
  const Loc = { status: 'idle', pos: null, wanted: false, _l: [], _web: null, _nat: null, _run: 0, _busy: false, _fixRun: -1 };
  const emit = () => Loc._l.forEach(f => { try{ f(Loc); }catch(e){} });
  Loc.on = f => Loc._l.push(f);

  /* pos.fresh = false: posição rápida (última conhecida ou de baixa precisão), com pos.age (ms) — o mapa a mostra
     com o círculo de precisão; true: veio do acompanhamento de alta precisão e substitui a rápida assim que chega. */
  function ok(p, quick){
    const ts = p.timestamp || Date.now(), age = Math.max(0, Date.now() - ts);
    if(quick && age > (G.quickMaxAgeMs || 120000)) return;            /* antiga demais: não é apresentada */
    const n = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 0, ts, fresh: !quick, age };
    if(!isFinite(n.lat) || !isFinite(n.lng)) return;
    const cur = Loc.status === 'granted' && Loc.pos;
    /* rápida só substitui uma posição já marcada como antiga (fresh=false, ex.: guardada antes de uma pausa) se for
       mais recente que ela e se ainda não chegou nenhuma posição precisa nesta execução */
    if(quick && cur && (cur.fresh || Loc._fixRun === Loc._run || n.ts <= cur.ts)) return;
    if(cur && Loc.pos.fresh && Geo.m(Loc.pos, n) < G.minMoveMeters && Math.abs(n.acc - Loc.pos.acc) < 20) return;
    Loc.status = 'granted'; Loc.pos = n; if(!quick) Loc._fixRun = Loc._run; emit();
  }
  function fail(e){
    const msg = String((e && e.message) || '').toLowerCase();
    if((e && e.code === 1) || /denied|permission|negad/.test(msg)) Loc.status = 'denied';
    else if(Loc.status !== 'granted' || /not enabled|disabled|desativad/.test(msg)) Loc.status = 'unavailable';   /* GPS desligado; timeout não derruba um fix já obtido */
    emit();
  }
  const opts = { enableHighAccuracy: true, maximumAge: G.maxAgeMs, timeout: G.timeoutMs };
  const nopts = { enableHighAccuracy: true, maximumAge: G.maxAgeMs, timeout: G.nativeMaxDelayMs || 1000, minimumUpdateInterval: G.minUpdateMs || 2000 };
  const qopts = { enableHighAccuracy: false, maximumAge: G.quickMaxAgeMs || 120000, timeout: G.quickTimeoutMs || 4000 };
  /* Primeira posição rápida: espera no máximo quickTimeoutMs e segue para o acompanhamento de qualquer jeito.
     Resposta que chegar depois ainda vale se nenhuma posição tiver chegado (ok() descarta o resto). */
  function quickFix(get, run){
    return new Promise(res => {
      let done = false; const end = v => { if(!done){ done = true; res(v); clearTimeout(t); } };
      const t = setTimeout(() => end('timeout'), G.quickTimeoutMs || 4000);
      try{
        get(p => { if(run === Loc._run && p) ok(p, true); end('ok'); },
            e => { if(run === Loc._run && e && e.code === 1){ end('denied'); } else end('fail'); });
      }catch(e){ end('fail'); }
    });
  }
  const has = p => p && (p.location === 'granted' || p.coarseLocation === 'granted');

  /* prompt=false: só verifica a permissão (retomada do app), sem abrir o diálogo de novo */
  Loc.start = async function(prompt){
    Loc.wanted = true;
    if(Loc._web !== null || Loc._nat !== null || Loc._busy) return;   /* nunca dois watchPosition */
    const run = ++Loc._run; Loc._busy = true;
    if(Loc.status === 'idle' || Loc.status === 'denied' || Loc.status === 'unavailable'){ Loc.status = 'asking'; emit(); }
    const n = native();
    try{
      if(n){
        let perm = await n.checkPermissions();
        if(!has(perm) && prompt !== false) perm = await n.requestPermissions({ permissions: ['location', 'coarseLocation'] });
        if(run !== Loc._run){                                           /* parado durante a espera */
          if(has(perm) && Loc.wanted && !document.hidden && Loc._nat === null && !Loc._busy) Loc.start(false);   /* permissão chegou depois da retomada */
          return;
        }
        if(!has(perm)) return fail({ code: 1 });
        await quickFix((s, f) => n.getCurrentPosition(qopts).then(s, f), run);   /* 1º: rápida; depois, um único watch */
        if(run !== Loc._run) return;
        const id = await n.watchPosition(nopts, (p, err) => { if(run !== Loc._run) return; err ? fail(err) : (p && ok(p)); });
        if(run !== Loc._run){ try{ await n.clearWatch({ id }); }catch(e){} return; }
        Loc._nat = id;
        return;
      }
      if(!navigator.geolocation){ Loc.status = 'unavailable'; return emit(); }
      const q = await quickFix((s, f) => navigator.geolocation.getCurrentPosition(s, f, qopts), run);
      if(run !== Loc._run) return;
      if(q === 'denied') return fail({ code: 1 });
      Loc._web = navigator.geolocation.watchPosition(p => ok(p), fail, opts);
    }catch(e){ if(run === Loc._run) fail(e); }
    finally{ if(run === Loc._run) Loc._busy = false; }
  };
  Loc.stop = function(){
    Loc._run++; Loc._busy = false;
    if(Loc.pos && Loc.pos.fresh) Loc.pos = Object.assign({}, Loc.pos, { fresh: false });   /* acompanhamento parado: deixa de ser atual */
    try{
      if(Loc._web !== null) navigator.geolocation.clearWatch(Loc._web);
      const n = native(); if(Loc._nat !== null && n) n.clearWatch({ id: Loc._nat }).catch(() => {});
    }catch(e){}
    Loc._web = null; Loc._nat = null;
  };
  /* Tentar de novo (ex.: depois de o usuário ativar a permissão) */
  Loc.request = function(){ Loc.stop(); Loc.status = 'idle'; return Loc.start(true); };
  /* economiza bateria: pausa em segundo plano; na volta, retoma sem reabrir o diálogo de permissão */
  const pause = () => Loc.stop();
  const resume = () => { if(Loc.wanted) Loc.start(false); };
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  document.addEventListener('pause', pause);    /* eventos de ciclo de vida do Capacitor */
  document.addEventListener('resume', resume);
  window.Loc = Loc;
})();
