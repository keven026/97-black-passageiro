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
  const Loc = { status: 'idle', pos: null, wanted: false, _l: [], _web: null, _nat: null, _run: 0, _busy: false };
  const emit = () => Loc._l.forEach(f => { try{ f(Loc); }catch(e){} });
  Loc.on = f => Loc._l.push(f);

  function ok(p){
    const n = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 0, ts: p.timestamp || Date.now() };
    const first = Loc.status !== 'granted' || !Loc.pos;
    if(!first && Geo.m(Loc.pos, n) < G.minMoveMeters && Math.abs(n.acc - Loc.pos.acc) < 20) return;
    Loc.status = 'granted'; Loc.pos = n; emit();
  }
  function fail(e){
    const msg = String((e && e.message) || '').toLowerCase();
    if((e && e.code === 1) || /denied|permission|negad/.test(msg)) Loc.status = 'denied';
    else if(Loc.status !== 'granted' || /not enabled|disabled|desativad/.test(msg)) Loc.status = 'unavailable';   /* GPS desligado; timeout não derruba um fix já obtido */
    emit();
  }
  const opts = { enableHighAccuracy: true, maximumAge: G.maxAgeMs, timeout: G.timeoutMs };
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
        const id = await n.watchPosition(opts, (p, err) => { if(run !== Loc._run) return; err ? fail(err) : (p && ok(p)); });
        if(run !== Loc._run){ try{ await n.clearWatch({ id }); }catch(e){} return; }
        Loc._nat = id;
        return;
      }
      if(!navigator.geolocation){ Loc.status = 'unavailable'; return emit(); }
      navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 });
      Loc._web = navigator.geolocation.watchPosition(ok, fail, opts);
    }catch(e){ if(run === Loc._run) fail(e); }
    finally{ if(run === Loc._run) Loc._busy = false; }
  };
  Loc.stop = function(){
    Loc._run++; Loc._busy = false;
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
