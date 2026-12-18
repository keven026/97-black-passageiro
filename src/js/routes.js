/* Rotas reais com OSRM (servidor público de demonstração).
   ATENÇÃO: o perfil público é "driving" (carro). Não existe rota validada para moto:
   a interface deixa isso claro quando a categoria Moto está selecionada. */
(function(){
  const C = RIDE.services.osrm, cache = new Map();
  const err = (code, extra) => Object.assign(new Error(code), { code, extra });
  async function once(url, signal){
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort('timeout'), C.timeoutMs);
    const onAbort = () => ctl.abort('abort'); if(signal) signal.addEventListener('abort', onAbort);
    try{
      const r = await fetch(url, { signal: ctl.signal });
      if(r.status === 429) throw err('limit');
      if(r.status >= 500) throw err('server');
      const j = await r.json().catch(() => null);
      if(!j) throw err('http', r.status);
      if(j.code === 'NoRoute') throw err('noroute');
      if(j.code !== 'Ok' || !j.routes || !j.routes[0]) throw err('http', j.code);
      return j.routes[0];
    }catch(e){
      if(e.code) throw e;
      if(signal && signal.aborted) throw err('abort');
      if(ctl.signal.aborted) throw err('timeout');
      throw err('network');
    }finally{ clearTimeout(t); if(signal) signal.removeEventListener('abort', onAbort); }
  }
  window.Routes = {
    /* pts: [{lat,lng}, ...] com origem, paradas e destino */
    async get(pts, o){
      o = o || {};
      const key = pts.map(p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';');
      if(cache.has(key)) return cache.get(key);
      const url = C.url + '/route/v1/' + C.profile + '/' + pts.map(p => p.lng.toFixed(6) + ',' + p.lat.toFixed(6)).join(';')
        + '?overview=full&geometries=geojson&alternatives=false&steps=false';
      let r;
      try{ r = await once(url, o.signal); }
      catch(e){ if(e.code === 'network' || e.code === 'server' || e.code === 'timeout'){ await new Promise(s => setTimeout(s, 1200)); r = await once(url, o.signal); } else throw e; }
      const res = { km: Math.round(r.distance / 100) / 10, min: Math.max(1, Math.round(r.duration / 60)),
                    coords: r.geometry.coordinates.map(c => [c[1], c[0]]), profile: C.profile, vehicle: 'carro' };
      cache.set(key, res); return res;
    }
  };
})();
