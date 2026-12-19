/* Tema claro/escuro. Escuro é o padrão; a escolha fica em localStorage ("97b:theme") e é aplicada antes da
   primeira pintura (este arquivo é carregado no <head>). O tema claro está em src/css/theme-light.css. */
(function(){
  const KEY = '97b:theme', root = document.documentElement;
  const read = () => { try{ return JSON.parse(localStorage.getItem(KEY)) === 'light' ? 'light' : 'dark'; }catch(e){ return 'dark'; } };
  const META = { dark: '#000000', light: '#f5f7fb' };
  const ICON = {   /* ícone mostra o tema para o qual o botão vai trocar */
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>',
    dark:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z"/></svg>'
  };
  function apply(t){
    root.dataset.theme = t;
    const m = document.querySelector('meta[name="theme-color"]'); if(m) m.setAttribute('content', META[t]);
    document.querySelectorAll('[data-theme-toggle]').forEach(b => {
      const next = t === 'light' ? 'dark' : 'light';
      b.innerHTML = ICON[next];
      b.setAttribute('aria-label', next === 'light' ? 'Usar tema claro' : 'Usar tema escuro');
      b.setAttribute('aria-pressed', String(t === 'light'));
    });
  }
  function set(t){
    t = t === 'light' ? 'light' : 'dark';
    try{ localStorage.setItem(KEY, JSON.stringify(t)); }catch(e){}
    apply(t);
    try{ document.dispatchEvent(new CustomEvent('themechange', { detail: t })); }catch(e){}   /* telas que desenham em canvas (rota) redesenham */
    if(window.__say) window.__say(t === 'light' ? 'Tema claro ativado' : 'Tema escuro ativado');
  }
  apply(read());                                              /* antes do <body>: sem piscar no tema errado */
  document.addEventListener('DOMContentLoaded', () => apply(read()));
  document.addEventListener('click', e => { if(e.target.closest('[data-theme-toggle]')) set(root.dataset.theme === 'light' ? 'dark' : 'light'); });
  window.Theme = { get: () => root.dataset.theme || 'dark', set };
})();
