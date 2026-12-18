/* Geocodificação (dados do OpenStreetMap).
   - Principal: Photon (komoot), feito para sugestões enquanto se digita. Fila própria de 1 req/s.
   - Contingência: Nominatim, só quando o usuário confirma a busca e o Photon falha ou não acha nada
     (a política do Nominatim proíbe autocompletar). Fila de 1 req/1,1 s, mínimo de letras e cache. */
(function(){
  const S = RIDE.services, C = S.nominatim, P = S.photon, V = S.viewbox;
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const err = (code, extra) => Object.assign(new Error(code), { code, extra });
  const store = {
    get(k){ try{ const v = localStorage.getItem('97b:' + k); return v ? JSON.parse(v) : null; }catch(e){ return null; } },
    set(k, v){ try{ localStorage.setItem('97b:' + k, JSON.stringify(v)); }catch(e){} }
  };

  /* ---- filas com intervalo mínimo entre requisições (uma por serviço) ---- */
  async function fetchJson(url, signal, timeoutMs){
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort('timeout'), timeoutMs || C.timeoutMs);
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
  function queue(minIntervalMs, timeoutMs){
    let chain = Promise.resolve(), last = 0;
    return function(url, signal){
      const job = chain.then(async () => {
        if(signal && signal.aborted) throw err('abort');        /* pedido cancelado (ex.: continuou digitando) não sai */
        const wait = Math.max(0, last + minIntervalMs - Date.now()); if(wait) await sleep(wait);
        if(signal && signal.aborted) throw err('abort');
        last = Date.now();
        return fetchJson(url, signal, timeoutMs);
      });
      chain = job.catch(() => {});
      return job;
    };
  }
  const limited = queue(C.minIntervalMs, C.timeoutMs);          /* Nominatim */
  const photonQ = queue(P.minIntervalMs, P.timeoutMs);          /* Photon */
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
  /* ---- interpretação da consulta ----
     Local (padrão): busca restrita à região de Teixeira de Freitas (viewbox + bounded=1).
     "… em Teixeira de Freitas", "…, Teixeira de Freitas - BA" etc. viram busca local sem o sufixo
     (o Nominatim não entende "hospital em Teixeira de Freitas", mas entende "hospital" na região).
     Outra cidade explícita ("hospital em Itamaraju", "Av. Paulista, São Paulo", "… - Porto Seguro"):
     tenta primeiro na região (pode ser um bairro local); senão busca fora dela e só mantém resultados daquele lugar. */
  const LOCAL_SUFFIX = /(?:\s*(?:,|-|\/)\s*|\s+(?:em|no|na)\s+|\s+)(?:teixeira\s+de\s+freitas|tx\s+de\s+freitas)(?:\s*(?:,|-|\/)?\s*(?:ba|bahia))?(?:\s*,?\s*brasil)?\s*$/i;
  const UF_SUFFIX = /\s*(?:,|-|\/)\s*(?:ba|bahia)\s*$/i;
  function parseQuery(q){
    q = String(q || '').trim().replace(/\s+/g, ' ');
    const local = q.replace(LOCAL_SUFFIX, '').trim();
    if(local !== q && !/\b(?:de|da|do|dos|das)$/i.test(local)) return { local: local.replace(UF_SUFFIX, '').trim() || q, place: null };
    const q2 = q.replace(UF_SUFFIX, '').trim() || q, uf = q2 !== q;   /* "- BA" sozinho não indica outra cidade */
    const m = q2.match(/^(.+?)(?:\s+em\s+|\s*,\s*|\s+-\s+|\s*\/\s*)([^,]+?)\s*$/i);
    const name = m ? m[2].trim() : '';
    const place = name.length >= 3 && !/\d/.test(name) ? { main: m[1].trim(), name, ba: uf } : null;   /* "Rua X, 120" não é cidade */
    return { local: q2, place };
  }
  /* Resultado pertence ao lugar pedido? Compara pelos campos de endereço do Nominatim, não pelo texto completo
     (o texto completo traz nomes de ruas/empresas: "Porto Seguro" seguradora em São Paulo, "Rua do Prado" etc.).
     1º município (city/town/municipality/village) igual ao pedido; se nenhum, distrito/bairro que contenha o nome
     como palavras inteiras (ex.: "Trancoso" em "Centro Histórico de Trancoso", Porto Seguro) — este 2º caso só na
     Bahia, porque nomes de bairro se repetem pelo país. Com "/BA" digitado, só resultados da Bahia. */
  const words = s => ' ' + norm(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const CITY_F = ['city', 'town', 'municipality', 'village'], SUB_F = ['suburb', 'city_district', 'quarter', 'neighbourhood', 'hamlet'];
  function inPlace(list, place){
    const w = words(place.name), a = r => r.address || {}, ba = r => a(r)['ISO3166-2-lvl4'] === 'BR-BA';
    if(place.ba) list = list.filter(ba);
    const city = list.filter(r => CITY_F.some(k => a(r)[k] && words(a(r)[k]) === w));
    return city.length ? city : list.filter(r => ba(r) && SUB_F.some(k => a(r)[k] && words(a(r)[k]).includes(w)));
  }
  /* Busca padrão: só o município de Teixeira de Freitas (o retângulo da região pega bordas de Caravelas etc.).
     Usa os campos administrativos do Nominatim; se nenhum vier, aceita só se o texto do endereço tiver
     "Teixeira de Freitas" como trecho próprio. Sem essa informação, o resultado não é mostrado. */
  const TF = words('Teixeira de Freitas');
  function inTF(r){
    const a = r.address || {}, adm = CITY_F.map(k => a[k]).filter(Boolean);
    if(adm.length) return adm.some(v => words(v) === TF);
    return String(r.display_name || '').split(',').some(s => words(s) === TF);
  }
  /* mesma via com vários trechos (ruas divididas no OSM): mostra uma vez por nome + bairro */
  const uniq = list => list.filter((p, i, a) => a.findIndex(x => norm(x.name) === norm(p.name) && norm(x.address) === norm(p.address)) === i);
  const inBox = p => p.lng >= V.west && p.lng <= V.east && p.lat >= V.south && p.lat <= V.north;

  /* ---- Photon: GeoJSON → formato do app ---- */
  const UF = { 'acre':'AC','alagoas':'AL','amapa':'AP','amazonas':'AM','bahia':'BA','ceara':'CE','distrito federal':'DF','espirito santo':'ES',
    'goias':'GO','maranhao':'MA','mato grosso':'MT','mato grosso do sul':'MS','minas gerais':'MG','para':'PA','paraiba':'PB','parana':'PR',
    'pernambuco':'PE','piaui':'PI','rio de janeiro':'RJ','rio grande do norte':'RN','rio grande do sul':'RS','rondonia':'RO','roraima':'RR',
    'santa catarina':'SC','sao paulo':'SP','sergipe':'SE','tocantins':'TO' };
  const OSM_T = { N: 'node', W: 'way', R: 'relation' };
  /* coordenadas GeoJSON vêm como [longitude, latitude]; sem par válido o resultado é descartado */
  function phXY(f){
    const c = f && f.geometry && f.geometry.type === 'Point' && f.geometry.coordinates;
    if(!Array.isArray(c) || c.length < 2) return null;
    const lng = +c[0], lat = +c[1];
    return isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null;
  }
  const phProps = f => (f && f.properties) || {};
  const phBA = f => norm(phProps(f).state) === 'bahia';
  const phBR = f => String(phProps(f).countrycode || '').toUpperCase() === 'BR';
  /* município: Photon informa em "city" (às vezes só em "county" ou, para a própria cidade, no "name" com type=city) */
  function phCity(f){
    const pr = phProps(f);
    return pr.city || (pr.type === 'city' || pr.osm_value === 'city' || pr.osm_value === 'town' ? pr.name : '') || '';
  }
  function phToPlace(f){
    const pr = phProps(f), xy = phXY(f); if(!xy) return null;
    const street = pr.street ? pr.street + (pr.housenumber ? ', ' + pr.housenumber : '') : '';
    const bairro = pr.district || pr.locality || '';
    const city = phCity(f), uf = UF[norm(pr.state)] || '';
    const cityTxt = city ? (uf ? city + ' - ' + uf : city) : (pr.state || '');
    const name = pr.name || street || city || 'Local';
    const poi = !!(street && pr.name && norm(pr.name) !== norm(pr.street));
    const address = (poi ? [street + (bairro ? ' - ' + bairro : ''), cityTxt] : [norm(name) === norm(bairro) ? '' : bairro, norm(name) === norm(city) ? (pr.state || '') : cityTxt])
      .filter(Boolean).join(', ');
    const id = OSM_T[pr.osm_type] && pr.osm_id != null ? 'osm:' + OSM_T[pr.osm_type] + ':' + pr.osm_id : 'ph:' + xy.lat.toFixed(6) + ',' + xy.lng.toFixed(6);
    return { id, name, address, lat: xy.lat, lng: xy.lng };
  }
  /* Busca padrão: município de Teixeira de Freitas, Bahia, Brasil, e dentro da região.
     Sem município informado pelo Photon, o resultado não é aceito (não se presume a cidade). */
  const phInTF = f => phBR(f) && phBA(f) && words(phCity(f)) === TF && !!phXY(f) && inBox(phXY(f));
  /* Outra cidade pedida: município igual; se nenhum, distrito/localidade com o nome (só na Bahia) */
  function phInPlace(list, place){
    const w = words(place.name);
    list = list.filter(f => phBR(f) && (!place.ba || phBA(f)));
    const city = list.filter(f => words(phCity(f)) === w);
    if(city.length) return city;
    return list.filter(f => phBA(f) && ['district', 'locality'].some(k => phProps(f)[k] && words(phProps(f)[k]).includes(w)));
  }
  const dedupe = list => uniq(list.filter(Boolean).filter((p, i, a) => a.findIndex(x => x.id === p.id) === i));

  const cache = new Map();
  const Places = {
    norm,
    /* Busca local restrita a Teixeira de Freitas (bounded=1). Outras cidades só quando o usuário as informa.
       Uma requisição por busca; a segunda só acontece quando o usuário informa outro lugar que não está na região. */
    async nominatim(q, o){
      o = o || {};
      const pq = parseQuery(q), vb = [V.west, V.north, V.east, V.south].join(',');
      const ask = (text, bounded) => limited(C.url + '/search?' + qs(Object.assign(base(), {
        q: text, limit: C.limit, countrycodes: C.countrycodes, dedupe: 1, viewbox: vb, bounded: bounded ? 1 : ''
      })), o.signal);
      let raw = (await ask(pq.local, true)).filter(r => inBox({ lat: +r.lat, lng: +r.lon }) && inTF(r));
      if(pq.place){
        const here = inPlace(raw, pq.place);                      /* ex.: "Av. Getúlio Vargas, Centro" = bairro local */
        raw = here.length ? here : inPlace(await ask(pq.place.main + ', ' + pq.place.name, false), pq.place);
      }
      return uniq(raw.map(toPlace)).sort((a, b) => inBox(b) - inBox(a));
    },
    /* Photon: busca local com viés e caixa na região de Teixeira de Freitas; outra cidade só quando informada */
    async photon(q, o){
      o = o || {};
      const pq = parseQuery(q), bbox = [V.west, V.south, V.east, V.north].join(',');
      const ask = (text, local) => photonQ(P.url + '?' + qs(Object.assign({ q: text, limit: P.limit },
        local ? { bbox, lat: S.defaultCenter.lat, lon: S.defaultCenter.lng } : { lat: S.defaultCenter.lat, lon: S.defaultCenter.lng, location_bias_scale: 0.2 })), o.signal)
        .then(r => (r && Array.isArray(r.features)) ? r.features : Promise.reject(err('http', 'formato')));
      let feats = (await ask(pq.local, true)).filter(phInTF);
      if(pq.place){
        const here = feats.filter(f => ['district', 'locality'].some(k => phProps(f)[k] && words(phProps(f)[k]).includes(words(pq.place.name))));
        feats = here.length ? here : phInPlace(await ask(pq.place.main + ' ' + pq.place.name, false), pq.place);
      }
      return dedupe(feats.map(phToPlace)).sort((a, b) => inBox(b) - inBox(a));
    },
    /* Principal: Photon. o.explicit = o passageiro confirmou a busca (tecla Buscar / Tentar de novo).
       Contingência Nominatim só em busca confirmada, quando o Photon falha ou não acha resultados válidos.
       Em sugestões (digitando) uma falha do Photon vira erro "suggest" e nada é consultado no Nominatim. */
    async search(q, o){
      o = o || {}; const k = norm(q); if(cache.has(k)) return cache.get(k);
      let res = null, fail = null;
      try{ res = await Places.photon(q, o); }catch(e){ if(e.code === 'abort') throw e; fail = e; }
      if(res && res.length){ cache.set(k, res); return res; }
      if(!o.explicit){ if(fail) throw Object.assign(err('suggest'), { cause: fail }); return res; }   /* vazio em sugestão: não cacheia */
      const nres = await Places.nominatim(q, o);
      cache.set(k, nres); return nres;
    },
    parseQuery,
    inTF,
    phToPlace, phInTF,
    /* resultado já em cache (não faz requisição) */
    peek(q){ return cache.get(norm(q)) || null; },
    async reverse(lat, lng, o){
      o = o || {}; const k = 'r:' + lat.toFixed(4) + ',' + lng.toFixed(4); if(cache.has(k)) return cache.get(k);
      const r = await limited(C.url + '/reverse?' + qs(Object.assign(base(), { lat, lon: lng, zoom: 18 })), o.signal);
      if(!r || r.error) throw err('notfound');
      const p = parts(r.address), street = p.road ? p.road + (p.num ? ', n° ' + p.num : '') : '';
      const res = { id: 'pin:' + lat.toFixed(5) + ',' + lng.toFixed(5), name: street || r.name || String(r.display_name || '').split(',')[0] || 'Local marcado',
                    address: [p.bairro, p.city].filter(Boolean).join(', '), lat, lng };
      cache.set(k, res); return res;
    },
    /* Resolve um endereço salvo sem coordenadas (Casa, Trabalho, favorito); o resultado fica em cache.
       É iniciado por um toque do passageiro, então conta como busca confirmada: Photon primeiro e, se ele
       falhar ou não achar, Nominatim. Quem chamar sem ação do usuário deve passar { explicit: false }. */
    async resolve(p, o){
      if(p.lat != null && p.lng != null) return p;
      o = Object.assign({ explicit: true }, o);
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
