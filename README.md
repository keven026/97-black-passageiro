# 97 BLACK PASSAGEIRO

Web app (HTML/CSS/JS) pronto para virar APK com Capacitor.

## Testar no navegador
npm install && npm start  → abra http://localhost:3000
(ou abra o arquivo index.html direto, sem instalar nada)

## Trocar a marca
Edite só `src/js/brand.config.js` (nome, logo, textos, cores).

## Gerar APK (depois)
GitHub → aba Actions → "Android APK (debug)" → Run workflow → baixe o artefato.

## Fluxo de corrida (etapas 1–4)
Rotas por hash: `#buscar` (pesquisa de destino) e `#corrida` (mapa, categorias, pagamento).
- `src/js/ride.config.js`: preços, categorias, formas de pagamento (dados demonstrativos).
- `src/js/services.js`: camada de serviços. Troque `places.search`, `pricing.estimate` e `rides.request`
  por Google Places/Mapbox e pela API do 97 BLACK MOTORISTA. Hoje nada é enviado a motoristas.
- `src/js/ride.js` e `src/css/ride.css`: telas do fluxo.

## Mapa real, GPS, endereços e rotas
Serviços (todos públicos e gratuitos, sem chave secreta no código):
- **Mapa:** Leaflet 1.9.4 (`src/vendor/leaflet`, empacotado, funciona offline) + tiles do OpenStreetMap (`src/js/map.js`).
- **GPS:** `navigator.geolocation` no navegador e `@capacitor/geolocation` no Android (`src/js/location.js`). O plugin já declara as permissões de localização no Android.
- **Endereços:** Nominatim/OpenStreetMap (`src/js/places.js`), com prioridade para Teixeira de Freitas - BA.
- **Rotas:** OSRM público, perfil carro (`src/js/routes.js`). Não há rota validada para moto.
- **Configuração:** URLs, limites e centro padrão em `src/js/ride.config.js` (`services`).
- **Preço, chegada e pedido:** continuam demonstrativos em `src/js/services.js`.

### Limites e políticas (antes de publicar na loja)
- Tiles do OSM (tile.openstreetmap.org): uso leve; exige atribuição (já exibida) e proíbe uso pesado. Para produção, use um provedor próprio/pago (MapTiler, Stadia, Mapbox) trocando `tiles.url`.
- Nominatim público: máx. 1 req/s (o app usa fila de 1,1 s), sem autocompletar a cada tecla (o app espera 1 s após parar de digitar, mínimo de 3 letras, com cache). Informe um e-mail de contato em `nominatim.email`. Para produção, use Photon/Nominatim próprio ou um geocodificador comercial.
- OSRM público (router.project-osrm.org): servidor de demonstração, só perfil carro, sem garantia de disponibilidade. Para produção, hospede seu próprio OSRM/Valhalla (que também permite perfil de moto).
- Teste de GPS real exige HTTPS ou localhost no navegador, ou o APK no Android.
