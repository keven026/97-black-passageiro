// Verificações estruturais do tema 97 BLACK (preto + amarelo) no app Passageiro. Uso: node scripts/verificar-tema.js
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
let falhas = 0; const ok = (c, m) => { console.log((c ? 'OK     ' : 'FALHOU ') + m); if (!c) falhas++; };
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
const css = fs.readdirSync(path.join(raiz, 'src/css')).map(f => [f, ler('src/css/' + f)]);
const js = ['src/js/app.js', 'src/js/ride.js', 'src/js/map.js', 'src/js/brand.config.js'].map(f => [f, ler(f)]);
const tokens = ler('src/css/tokens.css');
ok(/--accent:#FFC400/i.test(tokens) && /--accent-glow:#FFC400/i.test(tokens), 'tokens: destaque amarelo #FFC400');
ok(/--bg:#000/.test(tokens) && /--text:#ffffff/i.test(tokens) && /--muted:#a3a3a3/i.test(tokens), 'tokens: fundo preto, texto branco, secundário cinza');
const brand = ler('src/js/brand.config.js');
ok(/accent: "#FFC400"/.test(brand) && /line: "#2a2a2a"/.test(brand), 'brand.config: cores da marca preto/amarelo');
// nenhuma cor azul saturada restante (exceto o fundo do mapa, igual ao do Motorista)
const azul = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return false; const s = d / (1 - Math.abs(2 * l - 1)); let hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh = (hh * 60 + 360) % 360; return s > .25 && hh > 180 && hh < 270; };
const restantes = [...css, ...js].flatMap(([f, t]) => (t.match(/#[0-9a-fA-F]{6}\b/g) || []).filter(h => h.toLowerCase() !== '#04122e' && azul(h)).map(h => f + ':' + h));
ok(restantes.length === 0, 'nenhum azul saturado restante nos estilos e scripts de interface' + (restantes.length ? ' -> ' + restantes.slice(0, 8).join(', ') : ''));
ok(!/rgba\(31,\s*107,\s*255|rgba\(47,\s*140,\s*255/.test(css.map(x => x[1]).join('')), 'nenhum brilho azul (rgba) restante');
// contraste: texto preto sobre fundos amarelos
const req = ler('src/css/request.css'), ride = ler('src/css/ride.css'), main = ler('src/css/main.css'), light = ler('src/css/theme-light.css');
ok(/\.cta\{[^}]*color:#000[^}]*background:linear-gradient\(#FFC400/.test(ride), 'botão principal (CTA): amarelo com texto preto');
ok(/\[data-theme="light"\] \.cta\{background:linear-gradient\(#FFC400[^}]*color:#000\}/.test(light), 'tema claro: CTA amarelo com texto preto');
ok(/\.rq-car\{[^}]*background:var\(--accent\);color:#000/.test(req) && /\.rq-driver \.av\{[^}]*background:var\(--accent\);color:#000/.test(req), 'procura/acompanhamento: ícones amarelos com conteúdo preto');
ok(/\.coupon,\.cup,\.coupon \*,\.cup \*\{color:#000\}/.test(main), 'cupom/selos amarelos com texto preto');
ok(/--accent:#b8860b|#b8860b/i.test(light), 'tema claro: destaque dourado escuro para texto/bordas sobre branco');
// mapa igual ao do Motorista (não alterado pelo tema)
ok(/invert\(1\) hue-rotate\(205deg\) brightness\(\.82\) saturate\(\.85\) contrast\(1\.05\)/.test(ler('src/css/map.css')), 'mapa: mesmo tratamento visual (aprovado no Motorista)');
console.log(falhas ? `\n${falhas} verificação(ões) de tema falharam` : '\nTodas as verificações de tema passaram');
process.exit(falhas ? 1 : 0);
