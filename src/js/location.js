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

  const native = () => { try{ const c = window.Capacitor; return (c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Geolocation) || null; }catch(e){ return null; } };
  /* status: idle | asking | granted | denied | unavailable */
  const Loc = { status: 'idle', pos: null, wanted: false, _l: [], _web: null, _nat: null };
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
    else if(Loc.status !== 'granted') Loc.status = 'unavailable';   /* timeout/indisponível não derruba um fix já obtido */
    emit();
  }
  const opts = { enableHighAccuracy: true, maximumAge: G.maxAgeMs, timeout: G.timeoutMs };

  Loc.start = async function(){
    Loc.wanted = true;
    if(Loc._web !== null || Loc._nat !== null) return;
    if(Loc.status === 'idle' || Loc.status === 'denied' || Loc.status === 'unavailable'){ Loc.status = 'asking'; emit(); }
    const n = native();
    try{
      if(n){
        let perm = await n.checkPermissions();
        if(perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await n.requestPermissions();
        if(perm.location !== 'granted' && perm.coarseLocation !== 'granted') return fail({ code: 1 });
        Loc._nat = await n.watchPosition(opts, (p, err) => err ? fail(err) : ok(p));
        return;
      }
    }catch(e){ return fail(e); }
    if(!navigator.geolocation){ Loc.status = 'unavailable'; return emit(); }
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 });
    Loc._web = navigator.geolocation.watchPosition(ok, fail, opts);
  };
  Loc.stop = function(){
    try{
      if(Loc._web !== null) navigator.geolocation.clearWatch(Loc._web);
      if(Loc._nat !== null && native()) native().clearWatch({ id: Loc._nat });
    }catch(e){}
    Loc._web = null; Loc._nat = null;
  };
  /* Tentar de novo (ex.: depois de o usuário ativar a permissão) */
  Loc.request = function(){ Loc.stop(); Loc.status = 'idle'; return Loc.start(); };
  /* economiza bateria: pausa em segundo plano */
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) Loc.stop(); else if(Loc.wanted) Loc.start();
  });
  window.Loc = Loc;
})();
