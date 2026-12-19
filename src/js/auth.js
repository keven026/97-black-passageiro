/* Autenticação do passageiro com Supabase Auth (API REST /auth/v1, sem dependências).
   Usa só a URL e a chave publishable de RIDE.services.supabaseAuth (ou, se ausente, RIDE.services.supabase) — nunca service_role/secret.
   Sessão em localStorage ("97b:auth"), renovada pelo refresh_token antes de expirar.
   - Sem rede: a sessão salva continua valendo (não pede login de novo sem necessidade).
   - Refresh recusado pelo servidor (token inválido/revogado): sessão expirada → evento "expired".
   Carregado no <head>: marca <html data-auth="in|out"> antes da primeira pintura (sem piscar a tela errada);
   a configuração (ride.config.js) só é lida quando a primeira chamada acontece. */
(function(){
  const cfg = () => (window.RIDE && RIDE.services && (RIDE.services.supabaseAuth || RIDE.services.supabase)) || {};
  const KEY = '97b:auth', base = () => String(cfg().url || '').replace(/\/$/, '') + '/auth/v1';
  const EARLY = 60;                                              /* renova 60 s antes de expirar */
  let session = null, timer = null, refreshing = null, recovery = null; const subs = [];

  const now = () => Math.floor(Date.now() / 1000);
  const load = () => { try{ const s = JSON.parse(localStorage.getItem(KEY)); return s && s.access_token && s.refresh_token ? s : null; }catch(e){ return null; } };
  const save = s => { try{ s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); }catch(e){} };
  const mark = () => { document.documentElement.dataset.auth = session && !recovery ? 'in' : 'out'; };   /* redefinição de senha: telas de acesso por cima */
  const emit = (ev, extra) => { mark(); subs.slice().forEach(f => { try{ f(ev, session, extra); }catch(e){} }); };

  /* erro padronizado: { code, message } com mensagem em português */
  const MSG = {
    invalid_credentials: 'Email ou senha incorretos.',
    email_not_confirmed: 'Confirme seu email antes de entrar. Enviamos um link para sua caixa de entrada.',
    user_already_exists: 'Este email já está cadastrado. Entre ou recupere sua senha.',
    email_exists: 'Este email já está cadastrado. Entre ou recupere sua senha.',
    weak_password: 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.',
    email_address_invalid: 'Email inválido.',
    validation_failed: 'Verifique os dados informados.',
    over_email_send_rate_limit: 'Muitos emails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.',
    over_request_rate_limit: 'Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.',
    email_address_not_authorized: 'O servidor de emails do projeto não está autorizado a enviar para este endereço.',
    signup_disabled: 'Novos cadastros estão desativados no momento.',
    session_expired: 'Sua sessão expirou. Entre novamente.',
    refresh_token_not_found: 'Sua sessão expirou. Entre novamente.',
    network: 'Sem conexão com o servidor. Verifique sua internet e tente de novo.',
    timeout: 'O servidor demorou para responder. Tente de novo.',
    same_password: 'A nova senha precisa ser diferente da anterior.',
    recovery_invalid: 'Este link de redefinição expirou ou já foi usado. Peça um novo link.',
    config: 'Autenticação não configurada.'
  };
  function fail(code, status, raw){
    const e = new Error(MSG[code] || (raw && (raw.msg || raw.message || raw.error_description)) || 'Não foi possível concluir. Tente de novo.');
    e.code = code || 'unknown'; e.status = status || 0; return e;
  }
  async function call(path, body, token, method){
    const SB = cfg();
    if(!SB.url || !SB.key) throw fail('config');
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), SB.authTimeoutMs || 12000);
    let r;
    try{
      r = await fetch(base() + path, { method: method || (body ? 'POST' : 'GET'), signal: ctl.signal,
        headers: Object.assign({ apikey: SB.key, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
        body: body ? JSON.stringify(body) : undefined });
    }catch(e){ throw fail(ctl.signal.aborted ? 'timeout' : 'network'); }
    finally{ clearTimeout(t); }
    let data = null; try{ data = await r.json(); }catch(e){}
    if(!r.ok){
      let code = (data && (data.error_code || data.code)) || (data && data.error) || '';
      if(code === 'invalid_grant' && /confirm/i.test((data && data.error_description) || '')) code = 'email_not_confirmed';
      else if(code === 'invalid_grant' && path.indexOf('refresh_token') > -1) code = 'session_expired';
      else if(code === 'invalid_grant') code = 'invalid_credentials';
      if(/already registered|already exists/i.test((data && (data.msg || data.message)) || '')) code = 'user_already_exists';
      throw fail(String(code), r.status, data);
    }
    return data;
  }
  function setSession(d){
    if(!d || !d.access_token) return null;
    session = { access_token: d.access_token, refresh_token: d.refresh_token, token_type: d.token_type || 'bearer',
                expires_at: d.expires_at || (now() + (d.expires_in || 3600)), user: d.user || (session && session.user) || null };
    save(session); schedule(); return session;
  }
  function clear(ev, extra){ session = null; save(null); clearTimeout(timer); emit(ev || 'signed_out', extra); }
  function schedule(){
    clearTimeout(timer); if(!session) return;
    const ms = Math.max(5, session.expires_at - now() - EARLY) * 1000;
    timer = setTimeout(() => refresh().catch(() => {}), Math.min(ms, 2147483647));
  }
  /* renova a sessão; só derruba a sessão se o servidor recusar o refresh_token (não por falta de rede) */
  function refresh(){
    if(!session) return Promise.reject(fail('session_expired'));
    if(refreshing) return refreshing;
    const rt = session.refresh_token;
    refreshing = call('/token?grant_type=refresh_token', { refresh_token: rt })
      .then(d => { setSession(d); emit('refreshed'); return session; })
      .catch(e => {
        if(e.code === 'network' || e.code === 'timeout' || e.status >= 500 || e.status === 429){ schedule2(); throw e; }
        clear('expired', e); throw fail('session_expired', e.status);
      })
      .finally(() => { refreshing = null; });
    return refreshing;
  }
  function schedule2(){ clearTimeout(timer); timer = setTimeout(() => refresh().catch(() => {}), 30000); }   /* sem rede: tenta de novo em 30 s */

  /* emails (confirmação e nova senha) voltam para o app instalado pelo deep link; no navegador, para o Site URL */
  const isNative = () => { try{ return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); }catch(e){ return false; } };
  const redirectQ = () => { const r = cfg().authRedirect; return r && isNative() ? '?redirect_to=' + encodeURIComponent(r) : ''; };

  /* link do Supabase (página ou deep link black97://auth/callback). Formatos tratados:
     #access_token=…&type=recovery|signup|email|invite|magiclink (fluxo implícito, o usado por este app)
     ?token_hash=…&type=…  (modelo de email com token_hash → POST /verify)
     #error=…&error_code=… (link expirado/usado)
     ?code=… (PKCE): o app não inicia PKCE, então não há code_verifier neste aparelho → tratado como link inválido.
     Nunca registra tokens em log. Devolve o tipo tratado ou null. */
  function readLink(href){
    let u; try{ u = new URL(href); }catch(e){ return null; }
    const h = new URLSearchParams(u.hash.replace(/^#/, '')), q = u.searchParams, get = k => h.get(k) || q.get(k);
    const type = get('type'), err = get('error_code') || get('error');
    if(type === 'recovery' && h.get('access_token')){ recovery = { access_token: h.get('access_token') }; return 'recovery'; }
    if(type === 'recovery' && q.get('token_hash')){ recovery = { token_hash: q.get('token_hash') }; return 'recovery'; }
    if(h.get('access_token') && h.get('refresh_token')){                       /* confirmação de email: já vem com sessão */
      return { confirm: { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), token_type: h.get('token_type'),
        expires_in: +h.get('expires_in') || 3600, expires_at: +h.get('expires_at') || 0 } };
    }
    if(q.get('token_hash') && type){ return { verify: { type, token_hash: q.get('token_hash') } }; }
    if(err || q.get('code')){ recovery = { error: MSG.recovery_invalid }; return 'error'; }
    return null;
  }
  /* abre a sessão vinda do link de confirmação e segue o fluxo normal do app */
  async function confirmWith(d){
    if(d.verify){
      try{ d = { confirm: await call('/verify', d.verify) }; }
      catch(e){ recovery = { error: MSG.recovery_invalid }; mark(); emit('link_error'); return; }
      if(!d.confirm || !d.confirm.access_token){ recovery = { error: MSG.recovery_invalid }; mark(); emit('link_error'); return; }
    }
    const c = d.confirm;
    if(!c.expires_at) c.expires_at = now() + c.expires_in;
    if(!c.user){ try{ c.user = await call('/user', null, c.access_token); }catch(e){} }
    setSession(c); recovery = null; emit('signed_in', { via: 'link' });
  }
  /* trata um link recebido (abertura da página ou appUrlOpen do Capacitor) */
  function handleLink(href){
    const r = readLink(href); if(!r) return false;
    if(r === 'recovery'){ mark(); emit('recovery'); }
    else if(r === 'error'){ mark(); emit('link_error'); }
    else confirmWith(r);
    return true;
  }

  const Auth = {
    messages: MSG,
    /* cadastro real. Com confirmação por email ligada, não há sessão até confirmar (needsConfirmation=true).
       Email já cadastrado: o Supabase devolve usuário sem "identities" (anti-enumeração) → user_already_exists. */
    async signUp({ name, phone, email, password }){
      const d = await call('/signup' + redirectQ(), { email: String(email).trim().toLowerCase(), password,
        data: { full_name: String(name).trim(), phone: String(phone).replace(/\D/g, '') } });
      const user = d && (d.user || (d.id ? d : null));
      if(user && Array.isArray(user.identities) && user.identities.length === 0) throw fail('user_already_exists', 422);
      if(d && d.access_token){ setSession(d); emit('signed_in'); return { session, needsConfirmation: false }; }
      return { user, needsConfirmation: true };
    },
    async signIn(email, password){
      const d = await call('/token?grant_type=password', { email: String(email).trim().toLowerCase(), password });
      setSession(d); emit('signed_in'); return session;
    },
    /* envia o link de redefinição; o Supabase responde igual exista ou não a conta (não revela cadastros) */
    async recover(email){
      const body = { email: String(email).trim().toLowerCase() };
      await call('/recover' + redirectQ(), body); return true;
    },
    async signOut(){
      const tok = session && session.access_token;
      clear('signed_out');
      if(tok){ try{ await call('/logout?scope=local', {}, tok); }catch(e){} }   /* sai no aparelho mesmo sem rede */
    },
    /* garante token válido para chamadas futuras (renova se estiver para expirar) */
    async getAccessToken(){
      if(!session) return null;
      if(session.expires_at - now() <= EARLY){ try{ await refresh(); }catch(e){ if(!session) return null; } }
      return session ? session.access_token : null;
    },
    /* redefinição de senha aberta pelo link do email: null | { ok:true } | { ok:false, message } */
    recovery: () => recovery && (recovery.error ? { ok: false, message: recovery.error } : { ok: true }),
    /* salva a nova senha (PUT /user com o token temporário do link). Não abre sessão: o passageiro volta ao login. */
    async updatePassword(password){
      if(!recovery || recovery.error || recovery.done) throw fail('recovery_invalid');
      let tok = recovery.access_token;
      if(!tok && recovery.token_hash){
        try{ const d = await call('/verify', { type: 'recovery', token_hash: recovery.token_hash }); tok = d && d.access_token; }
        catch(e){ if(e.code === 'network' || e.code === 'timeout') throw e; throw fail('recovery_invalid', e.status); }
        if(!tok) throw fail('recovery_invalid');
        recovery = { access_token: tok };                         /* token_hash é de uso único */
      }
      try{ await call('/user', { password }, tok, 'PUT'); }
      catch(e){ if(e.status === 401 || e.status === 403 || /otp|jwt|token/i.test(e.code)) throw fail('recovery_invalid', e.status); throw e; }
      try{ await call('/logout?scope=local', {}, tok); }catch(e){}   /* encerra o acesso temporário do link */
      recovery = { done: true }; emit('password_updated'); return true;   /* confirmação fica visível até o passageiro sair dela */
    },
    cancelRecovery(){ recovery = null; mark(); },
    session: () => session,
    user: () => session && session.user,
    signedIn: () => !!session,
    onChange(f){ subs.push(f); return () => { const i = subs.indexOf(f); if(i > -1) subs.splice(i, 1); }; },
    /* restaura a sessão salva ao abrir o app */
    init(){
      session = load(); mark();
      if(!session) return Promise.resolve(null);
      schedule();
      if(session.expires_at - now() <= EARLY) return refresh().then(() => session, () => session);   /* sem rede: mantém */
      return Promise.resolve(session);
    }
  };
  session = load();
  /* link aberto como página (#access_token…, ?token_hash…, #error…): lido antes do app (ride.js usa o hash)
     e removido da URL na hora, para os tokens não ficarem no histórico */
  (function(){
    try{
      const r = readLink(location.href); if(!r) return;
      const q = new URLSearchParams(location.search);
      ['type', 'token_hash', 'error', 'error_code', 'error_description', 'code'].forEach(k => q.delete(k));
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
      if(typeof r === 'object') document.addEventListener('DOMContentLoaded', () => confirmWith(r));   /* config carrega no <body> */
    }catch(e){}
  })();
  mark();                                                         /* antes do <body> */
  /* app voltou do segundo plano: renova se o token venceu enquanto estava pausado */
  const wake = () => { if(session && session.expires_at - now() <= EARLY) refresh().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if(!document.hidden) wake(); });
  document.addEventListener('resume', wake);
  /* deep link do app Android: appUrlOpen (app aberto/em segundo plano) e getLaunchUrl (app fechado) */
  let lastLink = '';
  const onLink = url => { const base = String(cfg().authRedirect || '').toLowerCase(); if(!url || !base || url === lastLink || String(url).toLowerCase().indexOf(base) !== 0) return; lastLink = url; handleLink(url); };
  function listenLinks(){
    const A = window.CapApp; if(!A) return;
    try{ A.addListener('appUrlOpen', e => onLink(e && e.url)); }catch(e){}
    try{ A.getLaunchUrl().then(r => onLink(r && r.url)).catch(() => {}); }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', listenLinks); else listenLinks();   /* CapApp vem de capacitor-plugins.js, no fim do <body> */
  Auth._handleLink = onLink;                                      /* usado pelos testes */
  window.Auth = Auth;
})();
