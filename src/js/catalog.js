/* Catálogo próprio de estabelecimentos (Supabase, tabela public.estabelecimentos, leitura pública com RLS ativo = true).
   Soma-se às buscas do Places (Photon principal, Nominatim contingência) sem substituí-las:
   - consulta pela API REST com correspondência parcial por nome, endereço e categoria, usando imatch
     (regex sem caixa, com vogais/ç tolerantes a acento); só ativo = true e coordenadas válidas;
   - cache curto por consulta (com limite de entradas) e timeout; falha ou lentidão do Supabase nunca bloqueia Photon/Nominatim;
   - resultados repetidos entre as fontes são removidos (mesmo id, ou mesmo nome a menos de ~150 m).
   Carregar depois de places.js e antes de ride.js. */
(function(){
  const SB = (window.RIDE && RIDE.services && RIDE.services.supabase) || null, Places = window.Places;
  if(!Places) return;
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const words = s => ' ' + norm(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* registro do Supabase → formato do app ({ id, name, address, lat, lng }); sem coordenadas válidas é descartado */
  function toPlace(r){
    const lat = Number(r && r.latitude), lng = Number(r && r.longitude);
    if(!r || !r.id || !r.nome || r.ativo !== true) return null;
    if(r.latitude == null || r.longitude == null || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
    const address = [r.endereco, r.categoria].map(x => String(x || '').trim()).filter(Boolean).join(' · ');   /* só o que está cadastrado */
    return { id: 'sb:' + r.id, name: String(r.nome).trim(), address, lat, lng,
             _k: [r.nome, r.endereco, r.categoria].map(words) };     /* textos para a conferência exata (removidos na saída) */
  }
  const clean = p => ({ id: p.id, name: p.name, address: p.address, lat: p.lat, lng: p.lng });

  /* Texto da busca → termos. Cada termo precisa aparecer (correspondência parcial) no nome, no endereço ou na
     categoria. O ilike do Postgres não ignora acento, então no servidor usa-se imatch (regex sem caixa) com cada
     vogal/ç virando uma classe: "rodoviaria" → r[oóòôõö]d[oóòôõö]v[iíìîï][aáàâãä]r[iíìîï][aáàâãä]. O app ainda
     confere cada registro sem acento antes de exibir. */
  function terms(q){
    const pq = Places.parseQuery ? Places.parseQuery(q) : { local: q, place: null };
    if(pq.place) return null;                                   /* outra cidade informada: o catálogo é só de Teixeira de Freitas */
    const t = norm(pq.local).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t.length < 3 ? null : t.split(' ');
  }
  const CLS = { a: '[aáàâãä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôõö]', u: '[uúùûü]', c: '[cç]' };
  const rx = w => w.replace(/[aeiouc]/g, ch => CLS[ch]);           /* termos já só têm a-z, 0-9 */
  function pattern(q){
    const tt = terms(q); if(!tt) return null;
    const one = w => 'or(' + ['nome', 'endereco', 'categoria'].map(c => c + '.imatch."' + rx(w) + '"').join(',') + ')';
    return 'and=(' + tt.map(one).join(',') + ')';
  }

  /* cache: consulta → { at, list }. Entradas vencidas são removidas e o total fica limitado a CACHE_MAX
     (sai a mais antiga), para não crescer sem fim em sessões longas. */
  const cache = new Map(), CACHE_MAX = 100;
  function cacheSet(k, v){
    const now = Date.now();
    cache.forEach((e, key) => { if(now - e.at >= SB.cacheMs) cache.delete(key); });
    cache.delete(k);
    while(cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(k, v);
  }
  async function search(q){
    if(!SB || !SB.url || !SB.key) return [];
    const pat = pattern(q); if(!pat) return [];
    const hit = cache.get(pat); if(hit && Date.now() - hit.at < SB.cacheMs) return hit.list;
    if(hit) cache.delete(pat);                                 /* vencida */
    const url = SB.url.replace(/\/$/, '') + '/rest/v1/' + SB.table + '?select=id,nome,categoria,endereco,latitude,longitude,ativo'
      + '&ativo=eq.true&and=' + encodeURIComponent(pat.slice(4)) + '&limit=' + (SB.limit || 50);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), SB.timeoutMs);
    try{
      const r = await fetch(url, { signal: ctl.signal, headers: { apikey: SB.key, Accept: 'application/json' } });
      if(!r.ok) throw new Error('http ' + r.status);
      const rows = await r.json();
      const tt = terms(q) || [], nq = ' ' + tt.join(' ') + ' ';
      const rank = p => words(p.name) === nq ? 0 : words(p.name).startsWith(nq) ? 1 : 2;   /* nome exato primeiro */
      const list = (Array.isArray(rows) ? rows : []).map(toPlace).filter(Boolean)
        .filter(p => tt.every(w => p._k.some(f => f.includes(w))))                     /* cada termo no nome, endereço ou categoria */
        .sort((a, b) => rank(a) - rank(b)).map(clean);
      cacheSet(pat, { at: Date.now(), list });
      return list;
    }catch(e){ return []; }                                    /* indisponível: a busca segue sem o catálogo (falha não é cacheada) */
    finally{ clearTimeout(timer); }
  }
  /* catálogo + externos, sem repetidos (catálogo primeiro) */
  function merge(cat, ext){
    const near = (a, b) => Math.abs(a.lat - b.lat) < 0.0014 && Math.abs(a.lng - b.lng) < 0.0014;
    const out = cat.slice();
    (ext || []).forEach(p => { if(!out.some(c => c.id === p.id || (words(c.name) === words(p.name) && near(c, p)))) out.push(p); });
    return out;
  }

  const baseSearch = Places.search.bind(Places), basePeek = Places.peek && Places.peek.bind(Places);
  Places.search = async function(q, o){
    const catAll = search(q);                                   /* em paralelo; nunca rejeita (tem timeout próprio) */
    const catCap = Promise.race([catAll, sleep(SB && SB.waitMs || 1500).then(() => [])]);
    let ext, fail = null;
    try{ ext = await baseSearch(q, o); }catch(e){ if(e && e.code === 'abort') throw e; fail = e; }
    if(fail || !ext || !ext.length){                            /* nada das outras fontes: espera o catálogo até o timeout dele */
      const cat = await catAll;
      if(fail){ if(!cat.length) throw fail; return cat.slice(); }
      return merge(cat, ext || []);
    }
    return merge(await catCap, ext);                            /* com resultados externos, catálogo lento não segura a lista */
  };
  if(basePeek) Places.peek = function(q){
    const ext = basePeek(q); if(!ext) return null;
    const pat = pattern(q), hit = pat && cache.get(pat);
    return merge(hit && SB && Date.now() - hit.at < SB.cacheMs ? hit.list : [], ext);
  };
  window.Catalog = { search, toPlace, pattern, merge, cacheSize: () => cache.size };
})();
