/* Geocodificação com Nominatim (OpenStreetMap).
   Política de uso do servidor público: no máximo 1 requisição/s, identificar o app,
   sem busca "a cada tecla". Aqui: fila de 1 req/1,1 s, espera de digitação, mínimo de letras e cache. */
(function(){
  const S = RIDE.services, C = S.nominatim, V = S.viewbox;
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const err = (code, extra) => Object.assign(new Error(code), { code, extra });
  const store = {
    get(k){ try{ const v = localStorage.getItem('97b:' + k); return v ? JSON.parse(v) : null; }catch(e){ return null; } },
    set(k, v){ try{ localStorage.setItem('97b:' + k, JSON.stringify(v)); }catch(e){} }
  };

  /* ---- fila com intervalo mínimo entre requisições ---- */
  let chain = Promise.resolve(), last = 0;
  async function fetchJson(url, signal){
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort('timeout'), C.timeoutMs);
    const onAbort = () => ctl.abort('abort'); if(signal) signal.addEventListener('abort', onAbort);
    try{
      const r = await fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } });
      if(r.status === 429) throw err('limit');
      if(!r.ok) throw err('http', r.status);
      return await r.json();
    }catch(e){
      if(e.code) throw e;
      if(signal && signal.aborted) throw err('abort');
      if(ctl.signal.aborted) throw err('timeout');
      throw err('network');
    }finally{ clearTimeout(t); if(signal) signal.removeEventListener('abort', onAbort); }
  }
  function limited(url, signal){
    const job = chain.then(async () => {
      if(signal && signal.aborted) throw err('abort');
      const wait = Math.max(0, last + C.minIntervalMs - Date.now()); if(wait) await sleep(wait);
      if(signal && signal.aborted) throw err('abort');
      last = Date.now();
      return fetchJson(url, signal);
    });
    chain = job.catch(() => {});
    return job;
  }
  const qs = o => Object.keys(o).filter(k => o[k] !== '' && o[k] != null).map(k => k + '=' + encodeURIComponent(o[k])).join('&');
  const base = () => ({ format: 'jsonv2', addressdetails: 1, 'accept-language': 'pt-BR', email: C.email });

  /* ---- formatação de endereço ---- */
  function parts(a){
    a = a || {};
    const road = a.road || a.pedestrian || a.footway || a.path || a.cycleway || '';
    const bairro = a.suburb || a.neighbourhood || a.quarter || a.city_district || '';
    const city = a.city || a.town || a.municipality || a.village || a.county || '';
    const uf = String(a['ISO3166-2-lvl4'] || '').replace('BR-', '') || '';
    return { road, num: a.house_number || '', bairro, city: city ? (uf ? city + ' - ' + uf : city) : '' };
  }
  function toPlace(r){
    const p = parts(r.address), street = p.road ? p.road + (p.num ? ', ' + p.num : '') : '';
    const name = r.name || street || String(r.display_name || '').split(',')[0] || 'Local';
    const poi = !!(street && r.name && norm(r.name) !== norm(p.road));   /* estabelecimento: mostra rua no endereço */
    const address = (poi ? [street + (p.bairro ? ' - ' + p.bairro : ''), p.city] : [p.bairro, p.city]).filter(Boolean).join(', ') || String(r.display_name || '');
    return { id: 'osm:' + r.osm_type + ':' + r.osm_id, name, address, lat: +r.lat, lng: +r.lon };
  }
  const inBox = p => p.lng >= V.west && p.lng <= V.east && p.lat >= V.south && p.lat <= V.north;

  const cache = new Map();
  const Places = {
    norm,
    /* Pessoas na cidade primeiro (viewbox só dá prioridade; busca em todo o Brasil continua possível) */
    async search(q, o){
      o = o || {}; const k = norm(q); if(cache.has(k)) return cache.get(k);
      const url = C.url + '/search?' + qs(Object.assign(base(), {
        q, limit: C.limit, countrycodes: C.countrycodes, dedupe: 1,
        viewbox: [V.west, V.north, V.east, V.south].join(',')
      }));
      const raw = await limited(url, o.signal);
      const res = raw.map(toPlace).sort((a, b) => inBox(b) - inBox(a));
      cache.set(k, res); return res;
    },
    async reverse(lat, lng, o){
      o = o || {}; const k = 'r:' + lat.toFixed(4) + ',' + lng.toFixed(4); if(cache.has(k)) return cache.get(k);
      const r = await limited(C.url + '/reverse?' + qs(Object.assign(base(), { lat, lon: lng, zoom: 18 })), o.signal);
      if(!r || r.error) throw err('notfound');
      const p = parts(r.address), street = p.road ? p.road + (p.num ? ', n° ' + p.num : '') : '';
      const res = { id: 'pin:' + lat.toFixed(5) + ',' + lng.toFixed(5), name: street || r.name || String(r.display_name || '').split(',')[0] || 'Local marcado',
                    address: [p.bairro, p.city].filter(Boolean).join(', '), lat, lng };
      cache.set(k, res); return res;
    },
    /* Endereços sem coordenadas (recentes de exemplo) ganham lat/lng na primeira vez e ficam em cache */
    async resolve(p, o){
      if(p.lat != null && p.lng != null) return p;
      const c = store.get('geo:' + p.id); if(c) return Object.assign({}, p, c);
      let res = await Places.search(p.name + ' ' + (p.address || 'Teixeira de Freitas BA'), o);
      if(!res.length) res = await Places.search(p.name + ' Teixeira de Freitas', o);
      if(!res.length) throw err('notfound');
      store.set('geo:' + p.id, { lat: res[0].lat, lng: res[0].lng });
      return Object.assign({}, p, { lat: res[0].lat, lng: res[0].lng });
    },
    /* Recentes de exemplo (sem coordenadas até serem localizados) */
    seeds: [
      { id: 'seed:cto', name: 'CTO - Centro de Tratamento Ortopédico', address: 'Rua Águas Claras, 136 - Monte Castelo, Teixeira de Freitas - BA' },
      { id: 'seed:chicken', name: 'Estação Chicken', address: 'Pátio Mix (Praça de Alimentação) - Av. São Paulo, 2575 - Vila Verde, Teixeira de Freitas - BA' },
      { id: 'seed:faceburguer', name: 'FaceBurguer', address: 'Rua Virgílio da Conceição, 44 - Vila Vargas, Teixeira de Freitas - BA' },
      { id: 'seed:elitefest', name: 'Elite fest', address: 'Rua Novo Canto, 7 - Estância Biquine, Teixeira de Freitas - BA' },
      { id: 'seed:banca7', name: 'BANCA 7 DE SETEMBRO', address: 'São José, Teixeira de Freitas - BA, Brasil' },
      { id: 'seed:patiomix', name: 'Shopping PátioMix Teixeira de Freitas', address: 'Av. São Paulo - Vila Verde, Teixeira de Freitas - BA' }
    ]
  };
  window.Places = Places;
})();
