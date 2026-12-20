/* Ponto único de acesso aos serviços do fluxo de corrida.
   - Endereços: Places (places.js, Nominatim)      - Rotas: Routes (routes.js, OSRM)
   - GPS: Loc (location.js)                        - Mapa: MapView (map.js, Leaflet + OSM)
   Preço, chegada e pedido ainda são DEMONSTRATIVOS (não existe tarifa oficial configurada). */
(function(){
  const R = window.RIDE;
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const hash = s => { let h = 2166136261; for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const money = v => R.currency + ' ' + v.toFixed(2).replace('.', ',');
  const kmText = k => k.toFixed(1).replace('.', ',') + ' km';

  /* ---------- Corridas: RPCs da Migração 2 (solicitar_corrida, cancelar_corrida) ----------
     Usa SOMENTE RIDE.services.supabaseAuth (mesmo projeto da autenticação). Não cai para o projeto do catálogo:
     sem supabaseAuth configurado, nenhum pedido é enviado. O JWT vem de Auth.getAccessToken() (renova se preciso). */
  const RIDE_MSG = {
    nao_autenticado: 'Entre na sua conta para pedir uma corrida.',
    sessao_expirada: 'Sua sessão expirou. Entre novamente.',
    endereco_invalido: 'Informe a partida e o destino.',
    coordenada_invalida: 'Localização inválida. Escolha a partida e o destino de novo.',
    origem_igual_destino: 'A partida e o destino estão muito próximos.',
    categoria_invalida: 'Categoria inválida.',
    estimativa_invalida: 'Não foi possível validar a rota. Calcule a rota de novo.',
    motorista_em_corrida: 'Finalize sua corrida como motorista antes de pedir outra.',
    paradas_nao_suportadas: 'Parada intermediária ainda não é aceita no pedido. Remova a parada para solicitar.',
    rota_ausente: 'Calcule a rota antes de solicitar.',
    corrida_nao_encontrada: 'Corrida não encontrada.',
    corrida_indisponivel: 'Esta corrida não está mais disponível.',
    transicao_invalida: 'Esta corrida não pode mais ser cancelada.',
    motivo_invalido: 'Motivo muito longo.',
    config: 'Pedidos de corrida não configurados nesta versão.',
    resposta_invalida: 'Resposta inesperada do servidor. Tente de novo.',
    network: 'Sem conexão com o servidor. Verifique sua internet e tente de novo.',
    timeout: 'O servidor demorou para responder. Tente de novo.'
  };
  const rideErr = (code, detail) => { const e = new Error(RIDE_MSG[code] || detail || 'Não foi possível concluir. Tente de novo.'); e.code = code || 'erro'; return e; };
  const rideCfg = () => (R && R.services && R.services.supabaseAuth) || null;
  async function rpc(fn, args){
    const c = rideCfg();
    if(!c || !c.url || !c.key) throw rideErr('config');
    const tok = window.Auth && await window.Auth.getAccessToken();
    if(!tok) throw rideErr('nao_autenticado');
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), c.rpcTimeoutMs || 15000);
    let r;
    try{
      r = await fetch(String(c.url).replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', signal: ctl.signal,
        headers: { apikey: c.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    }catch(e){ throw rideErr(ctl.signal.aborted ? 'timeout' : 'network'); }
    finally{ clearTimeout(t); }
    let data = null; try{ data = await r.json(); }catch(e){}
    if(!r.ok){
      /* erros das funções: PostgREST devolve { code:"P0001", message:"<codigo>", details:"<texto>" } */
      if(r.status === 401) throw rideErr('sessao_expirada');
      const code = data && data.code === 'P0001' && data.message ? data.message : (data && data.code) || 'http_' + r.status;
      throw rideErr(code, data && (data.details || data.message));
    }
    return data;
  }
  const validPt = p => p && typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);
  const addr = p => [p.name, p.address].filter(s => typeof s === 'string' && s.trim()).map(s => s.trim()).join(' - ').slice(0, 300);
  const toInt = (v, mult, max) => (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.min(Math.round(v * mult), max) : null;
  const Rides = {
    /* Converte o pedido montado na tela (ride.js) nos parâmetros da RPC. Lança erro (com .code) se inválido. */
    toRpcArgs(payload){
      if(!payload) throw rideErr('endereco_invalido');
      if(Array.isArray(payload.stops) && payload.stops.length) throw rideErr('paradas_nao_suportadas');
      const o = payload.origin, d = payload.destination;
      if(!validPt(o) || !validPt(d)) throw rideErr('coordenada_invalida');
      const oa = addr(o), da = addr(d);
      if(!oa || !da) throw rideErr('endereco_invalido');
      const dist = toInt(payload.distanceKm, 1000, 1000000), dur = toInt(payload.durationMin, 60, 86400);
      if(dist === null || dur === null) throw rideErr('rota_ausente');
      return { p_origem_lat: o.lat, p_origem_lng: o.lng, p_origem_endereco: oa,
               p_destino_lat: d.lat, p_destino_lng: d.lng, p_destino_endereco: da,
               p_categoria: payload.category || null, p_distancia_m: dist, p_duracao_s: dur };
    },
    /* Cria a corrida (status "procurando"). Preço e pagamento ficam só na tela: a RPC não os recebe.
       Resolve { sent:true, ride, existing }; ride = JSON devolvido pela função (id, status, expira_em, ...). */
    async request(payload){
      const args = Rides.toRpcArgs(payload);
      const ride = await rpc('solicitar_corrida', args);
      if(!ride || typeof ride !== 'object' || !ride.id || !ride.status) throw rideErr('resposta_invalida');
      return { sent: true, ride, existing: ride.ja_existia === true };
    },
    /* acompanhamento da própria corrida (RLS/RPC: só passageiro ou motorista da corrida) */
    async consult(id){
      if(!id) throw rideErr('corrida_nao_encontrada');
      const r = await rpc('consultar_corrida', { p_corrida_id: id });
      if(!r || !r.id || !r.status) throw rideErr('resposta_invalida');
      return r;
    },
    /* corrida ativa do usuário (para recuperar ao reabrir o app) ou null */
    active: () => rpc('minha_corrida_ativa', {}),
    async cancel(id, motivo){
      if(!id) throw rideErr('corrida_nao_encontrada');
      return rpc('cancelar_corrida', { p_corrida_id: id, p_motivo: motivo || null });
    },
    message: code => RIDE_MSG[code] || null
  };

  window.Services = {
    util: { norm, money, kmText },
    places: window.Places,
    routes: window.Routes,
    location: window.Loc,
    pricing: {
      /* Estimativa DEMONSTRATIVA com a distância/tempo reais da rota.
         Troque por regras de tarifa reais (por modalidade, faixa, bandeira etc.) quando existirem. */
      estimate(cat, distKm, min){
        const c = R.categories[cat];
        const v = Math.max(c.min, c.base + c.perKm * distKm + c.perMin * min);
        return Math.round(v * 10) / 10;
      },
      /* Chegada do motorista: SIMULADA (não há motoristas conectados nesta etapa). */
      eta(cat, seed){ const c = R.categories[cat]; return c.etaMin + (hash(seed + cat) % (c.etaMax - c.etaMin + 1)); }
    },
    rides: Rides
  };
})();
