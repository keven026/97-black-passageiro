/* Configuração do fluxo de corrida (etapa 1–4). Dados DEMONSTRATIVOS.
   Quando integrar com o 97 BLACK MOTORISTA / serviço de mapas, troque os provedores em services.js. */
window.RIDE = {
  currency: "R$",
  /* Serviços externos (todos gratuitos/públicos; veja README para limites e políticas) */
  services: {
    defaultCenter: { lat: -17.535, lng: -39.735 },   /* Teixeira de Freitas - BA (centro aproximado) */
    defaultZoom: 14,
    viewbox: { west: -39.85, north: -17.45, east: -39.63, south: -17.63 },  /* área da busca local (bounded=1 em places.js) */
    tiles: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", maxZoom: 19,
             attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    /* Catálogo próprio de estabelecimentos (Supabase, tabela public.estabelecimentos; RLS só libera ativo = true).
       A chave publishable é pública por definição; nunca coloque service_role/secret aqui. */
    supabase: { url: "https://bfndpbnrovcloryuhngy.supabase.co", key: "sb_publishable_v9aEkaCcLfNelOlmrTomFQ_CL6B-Waf",
                table: "estabelecimentos", limit: 50, timeoutMs: 6000, waitMs: 1500, cacheMs: 60000,
                /* deep link Android dos emails (confirmação e nova senha); usado só no app instalado.
                   Esquema começa com letra: "97black://" é URL inválida e o Supabase recusaria. */
                authRedirect: "black97://auth/callback" },
    /* VERSÃO DE TESTES: autenticação no projeto Supabase "97-black-testes", separado do catálogo.
       auth.js usa supabaseAuth quando existe; o catálogo (catalog.js) continua em "supabase" acima.
       key: chave publishable (sb_publishable_…) do projeto de testes; nunca service_role/secret.
       Vazia = autenticação mostra "não configurada" e NÃO cai para o projeto do catálogo. */
    supabaseAuth: { url: "https://atrcctiigbkcnmoxayfm.supabase.co", key: "sb_publishable_CKqHEyLQYdgdeKwvzbVm8Q_IzKxFTsY",
                    authRedirect: "black97://auth/callback", env: "teste" },
    /* Photon (komoot): pesquisa principal com sugestões; Nominatim: contingência em busca confirmada */
    photon: { url: "https://photon.komoot.io/api/", limit: 10, minChars: 3, debounceMs: 700, minIntervalMs: 1100, timeoutMs: 8000 },
    nominatim: { url: "https://nominatim.openstreetmap.org", email: "", countrycodes: "br", limit: 15,
                 minChars: 3, debounceMs: 1000, minIntervalMs: 1100, timeoutMs: 10000 },
    osrm: { url: "https://router.project-osrm.org", profile: "driving", timeoutMs: 12000 },
    /* quick*: primeira posição rápida (última conhecida até quickMaxAgeMs, ou leitura de baixa precisão),
       esperada no máximo quickTimeoutMs; depois o acompanhamento de alta precisão.
       nativeMaxDelayMs: atraso máximo de entrega no Android (o plugin usa o "timeout" como agrupamento de
       atualizações; 20 s fazia a primeira posição demorar). minUpdateMs: intervalo mínimo entre atualizações. */
    gps: { minMoveMeters: 8, maxAgeMs: 5000, timeoutMs: 20000, quickMaxAgeMs: 120000, quickTimeoutMs: 4000,
           nativeMaxDelayMs: 1000, minUpdateMs: 2000 }
  },
  categories: {
    moto:  { id: "moto",  label: "97 BLACK MOTO",  short: "Moto",  seats: 1, base: 2.2, perKm: 1.45, perMin: 0.20, min: 5.5, etaMin: 3, etaMax: 5 },
    carro: { id: "carro", label: "97 BLACK CARRO", short: "Carro", seats: 4, base: 4.0, perKm: 2.15, perMin: 0.35, min: 8.0, etaMin: 5, etaMax: 8 }
  },
  payments: [
    { id: "dinheiro", label: "Dinheiro",            sub: "Pague ao motorista", icon: "cash",   ready: true  },
    { id: "pix",      label: "Pix",                 sub: "Em breve",           icon: "pix",    ready: false },
    { id: "cartao",   label: "Cartão de crédito",   sub: "Em breve",           icon: "card",   ready: false },
    { id: "carteira", label: "Carteira 97 BLACK",   sub: "Em breve",           icon: "wallet", ready: false }
  ]
};
