(function(){
  const B = window.BRAND, $ = id => document.getElementById(id);
  const cv = {bg:'--bg',surface:'--surface',surface2:'--surface2',line:'--line',text:'--text',muted:'--muted',accent:'--accent',accentGlow:'--accent-glow'};
  Object.keys(cv).forEach(k => B.colors[k] && document.documentElement.style.setProperty(cv[k], B.colors[k]));
  document.title = B.name + ' Passageiro';
  document.querySelectorAll('[data-brand]').forEach(el => el.textContent = B[el.dataset.brand]);
  $('hello').innerHTML = 'Olá, <b></b>!'; $('hello').querySelector('b').textContent = B.userName;
  const rec = $('recents');
  B.recents.forEach(r => { const b = document.createElement('button'); b.dataset.dest = r;
    b.innerHTML = '<span data-icon="clock"></span><span></span><i data-icon="chev"></i>'; b.children[1].textContent = r; rec.appendChild(b); });
  renderIcons();

  const toast = $('toast'); let tt;
  const say = m => { toast.textContent = m; toast.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 2400); };

  /* Mapa escuro desenhado em SVG (trocar por MapLibre/OSM numa etapa futura) */
  const map = $('map'), svg = $('mapsvg'), me = $('me'), pin = $('destpin');
  const cars = [[.34,.3,-80],[.21,.52,0],[.8,.42,35]];
  const carSvg = '<svg viewBox="0 0 20 40"><rect x="2" y="1" width="16" height="38" rx="7" fill="#0b1330" stroke="#a9c4f0" stroke-width="1.6"/><rect x="5" y="9" width="10" height="9" rx="2" fill="#2f8cff"/><rect x="5" y="25" width="10" height="6" rx="2" fill="#1b3a80"/></svg>';
  $('cars').innerHTML = cars.map(c => '<div class="veh" data-x="' + c[0] + '" data-y="' + c[1] + '" style="transform:rotate(' + c[2] + 'deg)">' + carSvg + '</div>').join('');
  let dest = null, w, h, ox, oy, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function draw(){
    w = map.clientWidth; h = map.clientHeight; ox = w * .5; oy = h * .57; seed = 7;
    const L = (x1,y1,x2,y2,o,sw) => '<path class="st" opacity="' + o.toFixed(2) + '" stroke-width="' + sw + '" d="M' + x1.toFixed(0) + ' ' + y1.toFixed(0) + 'L' + x2.toFixed(0) + ' ' + y2.toFixed(0) + '"/>';
    const grid = (ang, dx, dy, k) => {
      let g = '<g transform="rotate(' + ang + ' ' + ox + ' ' + oy + ')">';
      for(let x = -w; x < w * 2; x += dx * (.6 + rnd() * .9)) g += L(x, -h, x + rnd() * 40 - 20, h * 2, k * (.35 + rnd() * .65), rnd() > .9 ? 2.4 : 1);
      for(let y = -h; y < h * 2; y += dy * (.6 + rnd() * .9)) g += L(-w, y, w * 2, y + rnd() * 30 - 15, k * (.35 + rnd() * .65), rnd() > .9 ? 2.4 : 1);
      return g + '</g>';
    };
    let s = grid(-18, 46, 40, .6) + grid(-10, 15, 15, .18);
    const M = d => '<path class="st main" stroke-width="3.5" opacity=".95" d="' + d + '"/>';
    s += M('M' + w * .22 + ' ' + h + 'L' + ox + ' ' + oy + 'L' + w * .8 + ' ' + -5);
    s += M('M0 ' + h * .55 + 'L' + ox + ' ' + oy + 'L' + w * .95 + ' ' + h * .85);
    s += M('M' + w * .1 + ' 0L' + w * .38 + ' ' + h * .5 + 'L' + w * .3 + ' ' + h);
    if(dest) s += '<path class="route" d="M' + ox + ' ' + oy + 'Q' + ox + ' ' + dest.y + ' ' + dest.x + ' ' + dest.y + '"/>';
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); svg.innerHTML = s;
    me.style.left = ox + 'px'; me.style.top = oy + 'px';
    document.querySelectorAll('.veh').forEach(v => { v.style.left = v.dataset.x * w + 'px'; v.style.top = v.dataset.y * h + 'px'; });
  }
  map.addEventListener('click', e => {
    if(e.target.closest('button')) return;
    const r = map.getBoundingClientRect(); dest = {x: e.clientX - r.left, y: e.clientY - r.top};
    pin.hidden = false; pin.style.left = dest.x + 'px'; pin.style.top = dest.y + 'px';
    $('busca').value = 'Local marcado no mapa'; draw(); say('Destino marcado no mapa');
  });
  addEventListener('resize', draw); draw();

  const busca = $('busca');
  busca.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); busca.blur();
    busca.value.trim() ? say('Buscando corrida para ' + busca.value.trim() + ' (simulação)') : say('Informe o destino'); } });
  const actions = {
    conta: () => say('Conta em breve'),
    scan: () => say('Leitor de QR code em breve'),
    cupom: () => say('Cupom ' + B.coupon + ' aplicado (simulação)'),
    vantagens: () => say('Vantagens em breve'),
    copiar: () => { try{ navigator.clipboard.writeText(B.coupon); }catch(e){} say('Cupom ' + B.coupon + ' copiado'); },
    locate: () => {
      if(!navigator.geolocation) return say('Localização indisponível');
      navigator.geolocation.getCurrentPosition(() => say('Localização atualizada'), () => say('Permita o acesso à localização'));
    }
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-action]'); if(a && actions[a.dataset.action]) return actions[a.dataset.action]();
    const d = e.target.closest('[data-dest]'); if(d){ busca.value = d.dataset.dest; return say('Destino: ' + d.dataset.dest); }
    const v = e.target.closest('[data-adv]'); if(v) return say(v.dataset.adv);
    const t = e.target.closest('[data-tab]'); if(t && t.dataset.tab !== 'inicio') say(t.textContent.trim() + ' em breve');
  });
})();
