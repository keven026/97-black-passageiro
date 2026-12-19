/* Autenticação do passageiro com Supabase Auth (API REST /auth/v1, sem dependências).
   Usa só a URL e a chave publishable de RIDE.services.supabase — nunca service_role/secret.
   Sessão em localStorage ("97b:auth"), renovada pelo refresh_token antes de expirar.
   - Sem rede: a sessão salva continua valendo (não pede login de novo sem necessidade).
   - Refresh recusado pelo servidor (token inválido/revogado): sessão expirada → evento "expired".
   Carregado no <head>: marca <html data-auth="in|out"> antes da primeira pintura (sem piscar a tela errada);
   a configuração (ride.config.js) só é lida quando a primeira chamada acontece. */
(function(){
  const cfg = () => (window.RIDE && RIDE.services && RIDE.services.supabase) || {};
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

  const Auth = {
    messages: MSG,
    /* cadastro real. Com confirmação por email ligada, não há sessão até confirmar (needsConfirmation=true).
       Email já cadastrado: o Supabase devolve usuário sem "identities" (anti-enumeração) → user_already_exists. */
    async signUp({ name, phone, email, password }){
      const d = await call('/signup', { email: String(email).trim().toLowerCase(), password,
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
      const SB = cfg(), redirect = SB.authRedirect ? '?redirect_to=' + encodeURIComponent(SB.authRedirect) : '';
      await call('/recover' + redirect, body); return true;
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
  /* link de redefinição do Supabase: #access_token=…&type=recovery, ?token_hash=…&type=recovery ou #error=… .
     Lido antes do app (ride.js usa o hash para navegar) e removido da URL para os tokens não ficarem no histórico. */
  (function(){
    try{
      const h = new URLSearchParams(location.hash.replace(/^#/, '')), q = new URLSearchParams(location.search);
      const type = h.get('type') || q.get('type'), err = h.get('error_code') || h.get('error') || q.get('error_code') || q.get('error');
      let found = false;
      if(type === 'recovery' && h.get('access_token')){ recovery = { access_token: h.get('access_token') }; found = true; }
      else if(type === 'recovery' && q.get('token_hash')){ recovery = { token_hash: q.get('token_hash') }; found = true; }
      else if(err && /otp|expired|access_denied|invalid/i.test(err + ' ' + (h.get('error_description') || q.get('error_description') || ''))){ recovery = { error: MSG.recovery_invalid }; found = true; }
      if(found){
        ['type', 'token_hash', 'error', 'error_code', 'error_description', 'code'].forEach(k => q.delete(k));
        const qs = q.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
      }
    }catch(e){}
  })();
  session = load(); mark();                                       /* antes do <body> */
  /* app voltou do segundo plano: renova se o token venceu enquanto estava pausado */
  const wake = () => { if(session && session.expires_at - now() <= EARLY) refresh().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if(!document.hidden) wake(); });
  document.addEventListener('resume', wake);
  window.Auth = Auth;
})();
