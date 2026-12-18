/* Ícones SVG (contorno). Use: <span data-icon="car"></span> */
(function(){
  const p = {
    search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.500" cy="8.500" r="1.200"/>',
    shield:'<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5" fill="none" stroke="#050914" stroke-width="2.200"/>',
    bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    headset:'<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3zM20 19c0 2-2 3-5 3"/>',
    scan:'<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M7 12h10"/>',
    menu:'<path d="M4 7h16M4 12h16M4 17h10"/>',
    pin:'<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    target:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    flag:'<path d="M5 3v18"/><rect x="7" y="4" width="12" height="9" fill="#fff" stroke="none"/><path d="M7 4h3v3H7zM13 4h3v3h-3zM10 7h3v3h-3zM16 7h3v3h-3zM7 10h3v3H7zM13 10h3v3h-3z" fill="#000" stroke="none"/>',
    bell:'<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>',
    home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
    gift:'<path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 7 6.500 8 5s4 0 4 3zM12 8c3 0 5-1.500 4-3s-4 0-4 3z"/>',
    chev:'<path d="M9 5l7 7-7 7"/>',
    car:'<path d="M5 16V11l2-5h10l2 5v5M3 16h18M7 16v2M17 16v2"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
    moto:'<circle cx="6" cy="16" r="3"/><circle cx="18" cy="16" r="3"/><path d="M6 16l4-7h5l3 7M10 9L8 6H6M13 12h4"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>'
  };
  window.renderIcons = function(root){
    (root||document).querySelectorAll('[data-icon]').forEach(el=>{
      const n = el.dataset.icon;
      if(!p[n]) return;
      el.insertAdjacentHTML('afterbegin',
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p[n]+'</svg>');
      el.removeAttribute('data-icon');
    });
  };
})();
