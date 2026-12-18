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
    rides: {
      /* Contrato do pedido para o app 97 BLACK MOTORISTA.
         Nesta etapa NÃO envia nada a motoristas: apenas devolve sent:false. */
      request(payload){ return Promise.resolve({ sent: false, reason: 'integracao-motorista-pendente', payload }); }
    }
  };
})();
