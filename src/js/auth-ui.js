/* Telas de acesso (login, cadastro, recuperação) e "Minha conta". A lógica de autenticação fica em auth.js.
   Sem sessão, <html data-auth="out"> mostra as telas de acesso sobre o app; com sessão, o app de sempre. */
(function(){
  const A = window.Auth; if(!A) return;
  const $ = id => document.getElementById(id), root = $('auth');
  const say = m => (window.__say ? window.__say(m) : 0);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  /* ---------- navegação entre login / cadastro / recuperação ---------- */
  function view(v){
    root.querySelectorAll('.au-view').forEach(s => s.hidden = s.dataset.view !== v);
    root.querySelectorAll('.au-err,.au-ok').forEach(e => { e.hidden = true; e.textContent = ''; });
    root.querySelectorAll('.au-fe').forEach(e => e.textContent = '');
    root.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    root.querySelector('.au-scroll').scrollTop = 0;
    if(v === 'forgot' && !$('fg-email').value) $('fg-email').value = $('li-email').value;
  }
  root.addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if(g){ e.preventDefault(); view(g.dataset.go); return; }
    const eye = e.target.closest('[data-eye]');
    if(eye){
      const inp = eye.parentElement.querySelector('input'), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(show)); eye.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      eye.classList.toggle('on', show); inp.focus();
    }
  });

  /* ---------- validação ---------- */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const digits = s => String(s || '').replace(/\D/g, '');
  function fieldErr(form, name, msg){
    const s = form.querySelector('.au-fe[data-for="' + name + '"]'), i = form.querySelector('#' + name);
    if(s) s.textContent = msg || ''; if(i){ msg ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'); }
    return !msg;
  }
  function formErr(form, msg){ const p = form.querySelector('.au-err'); p.textContent = msg || ''; p.hidden = !msg; }
  function busy(form, on, label){
    const b = form.querySelector('.au-go'); b.disabled = on;
    if(on){ b.dataset.label = b.textContent; b.textContent = label; } else if(b.dataset.label) b.textContent = b.dataset.label;
    form.querySelectorAll('input').forEach(i => i.readOnly = on);
  }
  /* telefone: máscara (00) 00000-0000 enquanto digita */
  $('su-phone').addEventListener('input', e => {
    const d = digits(e.target.value).slice(0, 11);
    e.target.value = d.length > 10 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7)
      : d.length > 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6)
      : d.length > 2 ? '(' + d.slice(0, 2) + ') ' + d.slice(2) : d.length ? '(' + d : '';
  });
  const validators = {
    'su-name': v => v.trim().length < 3 ? 'Informe seu nome completo.' : !/\S+\s+\S+/.test(v.trim()) ? 'Informe nome e sobrenome.' : '',
    'su-phone': v => { const d = digits(v); return d.length < 10 || d.length > 11 ? 'Informe o telefone com DDD.' : /^(\d)\1+$/.test(d) ? 'Telefone inválido.' : ''; },
    'su-email': v => !EMAIL.test(v.trim()) ? 'Informe um email válido.' : '',
    'su-pass': v => v.length < 8 ? 'A senha precisa ter pelo menos 8 caracteres.' : !(/[A-Za-z]/.test(v) && /\d/.test(v)) ? 'Use letras e números na senha.' : '',
    'su-pass2': v => !v ? 'Confirme sua senha.' : v !== $('su-pass').value ? 'As senhas não conferem.' : '',
    'li-email': v => !EMAIL.test(v.trim()) ? 'Informe um email válido.' : '',
    'li-pass': v => !v ? 'Informe sua senha.' : '',
    'rs-pass': v => v.length < 8 ? 'A senha precisa ter pelo menos 8 caracteres.' : !(/[A-Za-z]/.test(v) && /\d/.test(v)) ? 'Use letras e números na senha.' : '',
    'rs-pass2': v => !v ? 'Confirme a nova senha.' : v !== $('rs-pass').value ? 'As senhas não conferem.' : '',
    'fg-email': v => !EMAIL.test(v.trim()) ? 'Informe um email válido.' : ''
  };
  function check(form){
    let first = null;
    form.querySelectorAll('input').forEach(i => { const f = validators[i.id]; if(f && !fieldErr(form, i.id, f(i.value)) && !first) first = i; });
    if(first) first.focus();
    return !first;
  }
  root.addEventListener('input', e => { const f = validators[e.target.id]; if(f && e.target.getAttribute('aria-invalid')) fieldErr(e.target.form, e.target.id, f(e.target.value)); });

  /* ---------- ações ---------- */
  $('au-login').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; formErr(f); if(!check(f)) return;
    busy(f, true, 'Entrando…');
    try{ await A.signIn($('li-email').value, $('li-pass').value); $('li-pass').value = ''; say('Bem-vindo(a)!'); }
    catch(err){ formErr(f, err.message); if(err.code === 'invalid_credentials') $('li-pass').select(); }
    finally{ busy(f, false); }
  });
  $('au-signup').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; formErr(f); if(!check(f)) return;
    busy(f, true, 'Criando conta…');
    try{
      const r = await A.signUp({ name: $('su-name').value, phone: $('su-phone').value, email: $('su-email').value, password: $('su-pass').value });
      const email = $('su-email').value.trim().toLowerCase();
      f.reset();
      if(r.needsConfirmation){
        view('login'); $('li-email').value = email;
        loginMsg('Conta criada! Enviamos um link de confirmação para ' + email + '. Confirme o email e depois entre.');
      }else say('Conta criada. Bem-vindo(a)!');
    }catch(err){
      formErr(f, err.message);
      if(err.code === 'user_already_exists' || err.code === 'email_exists') fieldErr(f, 'su-email', 'Email já cadastrado.');
      if(err.code === 'weak_password') fieldErr(f, 'su-pass', 'Senha fraca.');
    }finally{ busy(f, false); }
  });
  $('au-forgot').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; formErr(f); const ok = f.querySelector('.au-ok'); ok.hidden = true;
    if(!check(f)) return;
    busy(f, true, 'Enviando…');
    try{
      await A.recover($('fg-email').value);
      ok.textContent = 'Se houver uma conta com este email, você receberá um link para criar uma nova senha. Verifique também o spam.';
      ok.hidden = false;
    }catch(err){ formErr(f, err.message); }
    finally{ busy(f, false); }
  });
  $('au-reset').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; formErr(f); if(!check(f)) return;
    busy(f, true, 'Salvando…');
    try{ await A.updatePassword($('rs-pass').value); f.reset(); $('au-reset-back').textContent = A.signedIn() ? 'Continuar' : 'Voltar ao login'; view('reset-done'); }
    catch(err){
      if(err.code === 'recovery_invalid'){ A.cancelRecovery(); view('reset-bad'); }
      else{ formErr(f, err.message); if(err.code === 'same_password' || err.code === 'weak_password') fieldErr(f, 'rs-pass', err.code === 'weak_password' ? 'Senha fraca.' : 'Use uma senha diferente da anterior.'); }
    }finally{ busy(f, false); }
  });
  /* saiu da tela de nova senha sem salvar (ex.: voltou ao login): descarta o link */
  root.addEventListener('click', e => { if(e.target.closest('[data-go]') && A.recovery()) A.cancelRecovery(); }, true);
  function loginMsg(m){ const p = $('au-login-msg'); p.textContent = m || ''; p.hidden = !m; }

  /* ---------- Minha conta (avatar e aba "Minha Conta") ---------- */
  const acct = $('au-acct');
  function openAccount(){
    const u = A.user() || {}, md = u.user_metadata || {}, ph = digits(md.phone);
    const kv = (k, v) => v ? '<div class="kv"><span>' + k + '</span><b>' + esc(v) + '</b></div>' : '';
    $('au-acct-body').innerHTML = kv('Nome', md.full_name) + kv('Email', u.email)
      + kv('Telefone', ph ? (ph.length === 11 ? '(' + ph.slice(0, 2) + ') ' + ph.slice(2, 7) + '-' + ph.slice(7) : ph) : '');
    acct.hidden = false;
  }
  /* captura antes do app.js, que hoje responde "Conta em breve" */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action="conta"],[data-tab="conta"]');
    if(t && A.signedIn()){ e.preventDefault(); e.stopPropagation(); openAccount(); }
  }, true);
  acct.addEventListener('click', e => { if(e.target === acct || e.target.closest('[data-close]')) acct.hidden = true; });
  $('au-logout').addEventListener('click', async () => {
    const b = $('au-logout'); b.disabled = true;
    try{ await A.signOut(); }finally{ b.disabled = false; acct.hidden = true; }
  });

  /* ---------- reação às mudanças de sessão ---------- */
  function hello(){
    const h = $('hello'), b = h && h.querySelector('b'); if(!b) return;
    const u = A.user(), name = u && u.user_metadata && u.user_metadata.full_name;
    b.textContent = name ? String(name).trim().split(/\s+/)[0] : (window.BRAND && BRAND.userName) || '';
  }
  A.onChange((ev, s, extra) => {
    hello();
    if(ev === 'signed_in'){ view('login'); loginMsg(''); root.querySelectorAll('form').forEach(f => f.reset()); }
    if(ev === 'signed_out'){ view('login'); loginMsg(''); say('Você saiu da conta.'); }
    if(ev === 'recovery'){ acct.hidden = true; view('reset'); }                     /* link de nova senha (deep link) */
    if(ev === 'link_error'){ A.cancelRecovery(); acct.hidden = true; view('reset-bad'); }
    if(ev === 'signed_in' && extra && extra.via === 'link') say('Email confirmado! Bem-vindo(a)!');
    if(ev === 'expired'){ view('login'); loginMsg('Sua sessão expirou. Entre novamente.'); acct.hidden = true; }
  });
  A.init().then(hello);
  hello();
  const rec = A.recovery();
  if(rec && rec.ok) view('reset');
  else if(rec){ A.cancelRecovery(); view('reset-bad'); }
  else view('login');
})();
