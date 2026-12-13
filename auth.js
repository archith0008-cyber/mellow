window.AuthModule = (() => {
  let currentUser = null;
  let currentProfile = null;
  const listeners = new Set();
  let authSubscription = null;
  let pendingVerificationEmail = null;
  let awaitingLink = false; // a verification email was just sent from this device
  let passwordRecoveryActive = false;

  // Devices where this account has already been verified by email code.
  const TRUST_KEY = 'fd_trusted_accounts';
  function readTrusted() {
    try { const v = JSON.parse(localStorage.getItem(TRUST_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  function isTrusted(id) { return Boolean(id) && readTrusted().includes(id); }
  function trustDevice(id) {
    if (!id) return;
    try { const list = readTrusted(); if (!list.includes(id)) localStorage.setItem(TRUST_KEY, JSON.stringify([...list, id].slice(-20))); } catch {}
  }

  function safeAvatarUrl(value) {
    if (!value || typeof value !== 'string') return null;
    try {
      const url = new URL(value, window.location.origin);
      return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin)
        ? url.href
        : null;
    } catch {
      return null;
    }
  }

  function renderSidebarAvatar() {
    const circle = document.getElementById('sidebar-avatar-circle');
    const nameEl = document.getElementById('sidebar-account-name');
    const subEl = document.getElementById('sidebar-account-sub');
    if (!circle || !nameEl || !subEl) return;

    if (!currentUser) {
      circle.replaceChildren();
      circle.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`;
      nameEl.textContent = 'Guest';
      subEl.textContent = 'Local workspace';
      PersonalisationModule.updateFavicon(null);
      return;
    }

    const displayName = currentProfile?.display_name || currentProfile?.username || currentUser.email?.split('@')[0] || 'Account';
    const username = currentProfile?.username ? `@${currentProfile.username}` : (currentUser.email || 'Signed in');
    const avatarUrl = safeAvatarUrl(currentProfile?.avatar_url);
    circle.replaceChildren();

    if (avatarUrl) {
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = `${displayName} profile picture`;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        circle.innerHTML = Icons.person(16);
        PersonalisationModule.updateFavicon(null);
      }, { once: true });
      circle.appendChild(img);
      PersonalisationModule.updateFavicon(avatarUrl);
    } else {
      circle.innerHTML = Icons.person(16);
      PersonalisationModule.updateFavicon(null);
    }

    nameEl.textContent = displayName;
    subEl.textContent = username;
  }

  function notify() {
    if (SupabaseClient.get() && Storage.setAccount(currentUser?.id || null)) { window.location.reload(); return; }
    renderSidebarAvatar();
    listeners.forEach((fn) => fn(currentUser, currentProfile));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getUser() { return Storage.isSwitching() ? null : currentUser; }
  function getProfile() { return currentProfile; }
  function isSignedIn() { return Boolean(currentUser); }

  async function loadProfile() {
    const sb = SupabaseClient.get();
    if (!sb || !currentUser) {
      currentProfile = null;
      return null;
    }

    const { data, error } = await sb
      .from('profiles')
      .select('id, username, display_name, avatar_url, is_public, status')
      .eq('id', currentUser.id)
      .maybeSingle();
    if (error) throw error;

    if (data) {
      currentProfile = data;
    } else {
      // Fallback for older accounts created before the database profile trigger.
      const metadata = currentUser.user_metadata || {};
      const emailStem = (currentUser.email || 'user').split('@')[0];
      const cleanUsername = String(metadata.username || emailStem)
        .toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
      const username = cleanUsername.length >= 3
        ? cleanUsername
        : `user_${currentUser.id.replace(/-/g, '').slice(0, 12)}`;
      const { data: created, error: createError } = await sb
        .from('profiles')
        .upsert({
          id: currentUser.id,
          username,
          display_name: String(metadata.display_name || username).slice(0, 60),
          is_public: true
        }, { onConflict: 'id' })
        .select('id, username, display_name, avatar_url, is_public, status')
        .single();
      if (createError) throw createError;
      currentProfile = created;
    }

    notify();
    return currentProfile;
  }

  function cleanAuthRedirectUrl() {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    const query = url.searchParams;
    const errorText = hash.get('error_description') || query.get('error_description') || hash.get('error') || query.get('error');
    if (errorText) {
      const readable = String(errorText).replace(/\+/g, ' ');
      setTimeout(() => App.toast(readable.slice(0, 180)), 0);
    }

    const authParamsPresent = ['access_token', 'refresh_token', 'code', 'error', 'error_code', 'error_description', 'type']
      .some((key) => hash.has(key) || query.has(key));
    if (authParamsPresent) {
      ['code', 'error', 'error_code', 'error_description', 'type'].forEach((key) => query.delete(key));
      url.hash = '';
      window.history.replaceState({}, document.title, `${url.pathname}${url.search}`);
    }
  }

  async function init() {
    const sb = SupabaseClient.init();
    if (!sb) {
      currentUser = null;
      currentProfile = null;
      notify();
      return;
    }

    try {
      authSubscription?.unsubscribe?.();
      const subscription = sb.auth.onAuthStateChange((event, session) => {
        currentUser = session?.user || null;
        if (!currentUser) currentProfile = null;
        if (event === 'SIGNED_IN' && currentUser && awaitingLink) { trustDevice(currentUser.id); awaitingLink = false; }
        notify();

        if (event === 'PASSWORD_RECOVERY') {
          passwordRecoveryActive = true;
          setTimeout(() => {
            App.navigate('account');
            App.toast('Choose a new password for your account.');
          }, 0);
        }

        // Do not await Supabase queries inside onAuthStateChange. Defer work
        // until the SDK has released its internal auth lock.
        if (currentUser) {
          setTimeout(() => {
            loadProfile().catch((error) => {
              console.error('Profile load failed:', error);
              App.toast('Your account loaded, but profile details could not be fetched.');
            });
          }, 0);
        }
      });
      authSubscription = subscription?.data?.subscription || subscription?.subscription || null;

      const { data: sessionData, error: sessionError } = await sb.auth.getSession();
      if (sessionError) throw sessionError;
      currentUser = sessionData?.session?.user || null;
      if (currentUser) trustDevice(currentUser.id); // already signed in on this device
      if (currentUser) await loadProfile();
      else currentProfile = null;
      cleanAuthRedirectUrl();
    } catch (error) {
      console.error('Auth initialisation failed:', error);
      App.toast('Account session could not be restored. You can continue in Guest Mode.');
    }

    notify();
  }

  // Slows down password guessing from this browser: 5 failures in 10 minutes lock sign-in for a growing delay.
  // (Supabase enforces its own server-side rate limits as well.)
  function lockRemaining() {
    try { return Math.max(0, (JSON.parse(localStorage.getItem('focusdock_auth_lock') || '{}').until || 0) - Date.now()); } catch { return 0; }
  }
  function noteFailure() {
    try {
      const s = JSON.parse(localStorage.getItem('focusdock_auth_lock') || '{}');
      const fresh = (s.first && Date.now() - s.first < 600000);
      const n = (fresh ? s.n || 0 : 0) + 1;
      const out = { n, first: fresh ? s.first : Date.now(), strikes: s.strikes || 0 };
      if (n >= 5) { out.strikes += 1; out.until = Date.now() + Math.min(900000, 30000 * 2 ** out.strikes); out.n = 0; out.first = 0; }
      localStorage.setItem('focusdock_auth_lock', JSON.stringify(out));
    } catch { /* storage unavailable */ }
  }
  function clearFailures() { try { localStorage.removeItem('focusdock_auth_lock'); } catch { /* ignore */ } }

  async function signUp({ email, password, username, displayName }) {
    const sb = SupabaseClient.get();
    if (!sb) { App.toast('Accounts are temporarily unavailable. You can continue in Guest Mode.'); return false; }

    const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanDisplayName = String(displayName || '').trim().slice(0, 60) || cleanUser;
    if (cleanUser.length < 3) {
      App.toast('Username must be at least 3 characters (letters, numbers and underscores).');
      return false;
    }
    if (password.length < 8) {
      App.toast('Use a password with at least 8 characters.');
      return false;
    }

    const { data, error } = await sb.auth.signUp({
      email: String(email).trim().toLowerCase(),
      password,
      options: {
        ...CaptchaModule.options(),
        emailRedirectTo: MellowConfig.getRedirectUrl(),
        data: { username: cleanUser, display_name: cleanDisplayName }
      }
    });

    if (error) {
      if (/already registered|already exists/i.test(error.message)) { App.toast('An account with this email already exists. Log in instead.'); return false; }
      const message = /username/i.test(error.message) && /duplicate|unique/i.test(error.message)
        ? 'That username is already taken. Try another one.'
        : error.message;
      App.toast(message);
      return false;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    // Confirmation disabled server-side: Supabase returns a session straight away.
    if (data.session?.user) {
      currentUser = data.session.user;
      trustDevice(currentUser.id);
      try { await loadProfile(); } catch (e) { console.error('Profile load failed:', e); }
      App.toast('Account created. Welcome to Mellow.');
      return true;
    }
    // Auto-confirmed but no session returned: sign straight in with the password.
    const { data: signInData, error: signInError } = await sb.auth.signInWithPassword({ email: cleanEmail, password });
    if (!signInError && signInData?.user) {
      currentUser = signInData.user;
      trustDevice(currentUser.id);
      try { await loadProfile(); } catch (e) { console.error('Profile load failed:', e); }
      App.toast('Account created. Welcome to Mellow.');
      return true;
    }
    // Project still requires email confirmation: wait for the link.
    pendingVerificationEmail = cleanEmail;
    return { verify: { email: cleanEmail, type: 'signup', mode: 'signup' } };
  }

  async function sendCode(email, type) {
    const sb = SupabaseClient.get();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!sb || !cleanEmail) return false;
    const { error } = type === 'signup'
      ? await sb.auth.resend({ type: 'signup', email: cleanEmail, options: { emailRedirectTo: MellowConfig.getRedirectUrl() } })
      : await sb.auth.signInWithOtp({ email: cleanEmail, options: { shouldCreateUser: false, emailRedirectTo: MellowConfig.getRedirectUrl() } });
    if (error) { App.toast(error.message); return false; }
    return true;
  }

  async function resendVerification(email) {
    const sb = SupabaseClient.get();
    const cleanEmail = String(email || pendingVerificationEmail || '').trim().toLowerCase();
    if (!sb || !cleanEmail) return false;
    const { error } = await sb.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: { emailRedirectTo: MellowConfig.getRedirectUrl() }
    });
    if (error) { App.toast(error.message); return false; }
    pendingVerificationEmail = cleanEmail;
    App.toast('A new confirmation email has been sent.');
    return true;
  }

  async function signIn({ email, password }) {
    const sb = SupabaseClient.get();
    if (!sb) { App.toast('Accounts are temporarily unavailable. You can continue in Guest Mode.'); return false; }
    const { data, error } = await sb.auth.signInWithPassword({
      email: String(email).trim().toLowerCase(),
      password,
      options: CaptchaModule.options()
    });
    if (error) {
      if (error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message)) {
        const mail = String(email).trim().toLowerCase();
        return { verify: { email: mail, type: 'signup', mode: 'login', resendReady: true } };
      }
      App.toast(error.message);
      return false;
    }
    const cleanEmail = String(email).trim().toLowerCase();
    trustDevice(data.user?.id);
    currentUser = data.user;
    pendingVerificationEmail = null;
    try {
      await loadProfile();
      await CloudSyncModule.pullAndMerge(false);
    } catch (profileError) {
      console.error('Post-login profile/sync issue:', profileError);
      App.toast('Signed in, but some profile or sync data could not be loaded.');
    }
    App.toast('Welcome back.');
    return true;
  }

  async function sendPasswordReset(email) {
    const sb = SupabaseClient.get();
    if (!sb) { App.toast('Accounts are temporarily unavailable. You can continue in Guest Mode.'); return false; }
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      ...CaptchaModule.options(),
      redirectTo: MellowConfig.getRedirectUrl()
    });
    if (error) { App.toast(error.message); return false; }
    App.toast('Password reset email sent');
    return true;
  }

  async function updatePassword(newPassword) {
    const sb = SupabaseClient.get();
    if (!sb || !currentUser) return false;
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      App.toast('Use a password with at least 8 characters.');
      return false;
    }
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) { App.toast(error.message); return false; }
    passwordRecoveryActive = false;
    App.toast('Your password has been updated.');
    return true;
  }

  async function signOut() {
    const sb = SupabaseClient.get();
    passwordRecoveryActive = false;
    try { sessionStorage.setItem('mellow_show_welcome', '1'); } catch {}
    if (sb) await sb.auth.signOut();
    currentUser = null;
    currentProfile = null;
    try { sessionStorage.removeItem('fd_entered_welcome'); } catch {}
    Storage.set('welcome_seen', false);
    notify();
    const pub = document.getElementById('public-welcome');
    const shell = document.getElementById('app-shell');
    if (pub && shell) { pub.hidden = false; shell.hidden = true; }
    App.toast('Signed out');
  }

  async function updateProfile({ displayName, username, isPublic }) {
    const sb = SupabaseClient.get();
    if (!sb || !currentUser) return false;
    const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanUser.length < 3) {
      App.toast('Username must be at least 3 characters.');
      return false;
    }
    const { error } = await sb.from('profiles').update({
      username: cleanUser,
      display_name: String(displayName || '').trim().slice(0, 60) || cleanUser,
      is_public: Boolean(isPublic),
      updated_at: new Date().toISOString()
    }).eq('id', currentUser.id);
    if (error) {
      App.toast(/duplicate|unique/i.test(error.message) ? 'That username is already taken.' : error.message);
      return false;
    }
    await loadProfile();
    App.toast('Profile saved.');
    return true;
  }

  async function uploadAvatar(file) {
    const sb = SupabaseClient.get();
    if (!sb || !currentUser || !file) return false;
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
    if (!allowedTypes.has(file.type)) {
      App.toast('Choose a JPG, PNG, WebP or AVIF image.');
      return false;
    }
    if (file.size > 20 * 1024 * 1024) {
      App.toast('Profile pictures must be smaller than 20 MB.');
      return false;
    }

    const extensionByType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };
    const path = `${currentUser.id}/avatar.${extensionByType[file.type]}`;
    const { error: uploadError } = await sb.storage.from('avatars').upload(path, file, {
      upsert: true,
      cacheControl: '3600',
      contentType: file.type
    });
    if (uploadError) { App.toast(uploadError.message); return false; }

    const { data: publicData } = sb.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = `${publicData.publicUrl}?v=${Date.now()}`;
    const { error: profileError } = await sb.from('profiles').update({
      avatar_url: avatarUrl,
      updated_at: new Date().toISOString()
    }).eq('id', currentUser.id);
    if (profileError) { App.toast(profileError.message); return false; }
    await loadProfile();
    App.toast('Profile picture updated.');
    return true;
  }

  async function removeAvatar() {
    const sb = SupabaseClient.get();
    if (!sb || !currentUser) return false;
    const currentUrl = currentProfile?.avatar_url || '';
    const marker = '/storage/v1/object/public/avatars/';
    const markerIndex = currentUrl.indexOf(marker);
    if (markerIndex >= 0) {
      const objectPath = currentUrl.slice(markerIndex + marker.length).split('?')[0];
      if (objectPath.startsWith(`${currentUser.id}/`)) {
        const { error: removeError } = await sb.storage.from('avatars').remove([decodeURIComponent(objectPath)]);
        if (removeError) console.warn('Avatar object removal failed:', removeError.message);
      }
    }
    const { error } = await sb.from('profiles').update({ avatar_url: null, updated_at: new Date().toISOString() }).eq('id', currentUser.id);
    if (error) { App.toast(error.message); return false; }
    await loadProfile();
    App.toast('Profile picture removed.');
    return true;
  }

  function renderVerify(container, ctx) {
    awaitingLink = true;
    const esc = TasksModule.escapeHtml;
    container.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-head">
            <h1 class="auth-title">Check your email</h1>
            <p class="auth-sub">${ctx.resendReady ? 'Your email is not verified yet. Use the latest link we sent to' : 'We sent a verification link to'} <strong>${esc(ctx.email)}</strong>. Only the newest link works. After verifying, come back and log in.</p>
          </div>
          <div class="auth-form">
            <button type="button" class="btn btn-primary btn-block btn-lg" id="auth-resend-btn" disabled><span>Resend verification email</span></button>
            <button type="button" class="btn btn-block" id="auth-verify-back"><span>Use a different account</span></button>
          </div>
          <p class="auth-foot">Nothing yet? Check your spam folder.</p>
        </div>
      </div>`;
    const resend = container.querySelector('#auth-resend-btn');
    const label = resend.querySelector('span');
    let timer = 0;
    const cooldown = (secs) => {
      clearInterval(timer);
      let left = secs;
      resend.disabled = true;
      label.textContent = `Resend verification email (${left})`;
      timer = setInterval(() => {
        if (!resend.isConnected) { clearInterval(timer); return; }
        left -= 1;
        if (left > 0) { label.textContent = `Resend verification email (${left})`; return; }
        clearInterval(timer);
        resend.disabled = false;
        label.textContent = 'Resend verification email';
      }, 1000);
    };
    if (ctx.resendReady) { resend.disabled = false; } else { cooldown(60); }
    resend.addEventListener('click', async () => {
      resend.disabled = true;
      const sent = await sendCode(ctx.email, ctx.type);
      if (sent) App.toast('Verification email sent again.');
      cooldown(sent ? 60 : 10);
    });
    // Link opened in another tab or window of this browser: continue automatically.
    const unsubscribe = subscribe(() => {
      if (!container.isConnected || !container.querySelector('#auth-resend-btn')) { unsubscribe?.(); return; }
      if (isSignedIn()) {
        unsubscribe?.();
        clearInterval(timer);
        App.toast(ctx.mode === 'signup' ? 'Email verified. Your account is ready.' : 'Verified. Welcome back.');
        renderView(container);
      }
    });
    container.querySelector('#auth-verify-back').addEventListener('click', () => {
      awaitingLink = false;
      clearInterval(timer);
      unsubscribe?.();
      renderView(container);
    });
  }

  function renderView(container) {
    if (!currentUser) {
      container.innerHTML = `
        <div class="auth-wrap">
          <div class="auth-card">
            <div class="auth-head">
              <h1 class="auth-title" id="auth-title">Welcome back</h1>
              <p class="auth-sub" id="auth-sub">Sign in to sync your workspace and collaborate with friends.</p>
            </div>
            <div class="segmented auth-seg" role="tablist">
              <span class="segmented-indicator" aria-hidden="true"></span>
              <button class="segmented-btn active" id="auth-tab-login" role="tab">Log in</button>
              <button class="segmented-btn" id="auth-tab-signup" role="tab">Sign up</button>
            </div>
            <form id="auth-form" class="auth-form" novalidate>
              <div class="auth-collapse" id="auth-signup-fields" aria-hidden="true">
                <div class="auth-collapse-inner">
                  <div class="form-row">
                    <div class="form-group">
                      <label class="form-label" for="auth-display">Name</label>
                      <input id="auth-display" class="input" type="text" autocomplete="name" placeholder="Alex Rivera" />
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="auth-username">Username</label>
                      <input id="auth-username" class="input" type="text" autocomplete="username" placeholder="alex_r" />
                    </div>
                  </div>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="auth-email">Email</label>
                <input id="auth-email" class="input" type="email" autocomplete="email" required placeholder="you@company.com" />
              </div>
              <div class="form-group">
                <label class="form-label" for="auth-password"><span>Password</span><button type="button" class="link-btn" id="auth-forgot-btn">Forgot?</button></label>
                <input id="auth-password" class="input" type="password" autocomplete="current-password" required minlength="8" placeholder="At least 8 characters" />
              </div>
              <div id="auth-captcha" style="position:relative;"></div>
              <button type="submit" class="btn btn-primary btn-block btn-lg" id="auth-submit-btn"><span>Log in</span></button>
            </form>
            <p class="auth-foot">You can keep using Mellow locally without an account.</p>
          </div>
        </div>
      `;

      let mode = 'login';
      const seg = container.querySelector('.auth-seg');
      const signupFields = container.querySelector('#auth-signup-fields');
      const submitBtn = container.querySelector('#auth-submit-btn');
      CaptchaModule.mount(container.querySelector('#auth-captcha'));
      const setMode = (m) => {
        mode = m;
        const signup = m === 'signup';
        seg.classList.toggle('right', signup);
        container.querySelector('#auth-tab-login').classList.toggle('active', !signup);
        container.querySelector('#auth-tab-signup').classList.toggle('active', signup);
        signupFields.classList.toggle('open', signup);
        signupFields.setAttribute('aria-hidden', String(!signup));
        container.querySelector('#auth-title').textContent = signup ? 'Create your account' : 'Welcome back';
        container.querySelector('#auth-sub').textContent = signup ? 'We will email you a link to verify your address.' : 'Sign in to sync your workspace and collaborate with friends.';
        container.querySelector('#auth-password').autocomplete = signup ? 'new-password' : 'current-password';
        container.querySelector('#auth-forgot-btn').style.visibility = signup ? 'hidden' : 'visible';
        submitBtn.querySelector('span').textContent = signup ? 'Create account' : 'Log in';
      };
      container.querySelector('#auth-tab-login').addEventListener('click', () => setMode('login'));
      container.querySelector('#auth-tab-signup').addEventListener('click', () => setMode('signup'));
      container.querySelector('#auth-forgot-btn')?.addEventListener('click', async () => {
        if (!CaptchaModule.passed()) { App.toast(CaptchaModule.usingTurnstile() ? 'Please complete the human check first.' : 'Please tick "I am not a robot" first.'); return; }
        const email = container.querySelector('#auth-email').value.trim();
        if (!email) { App.toast('Enter your email address first'); return; }
        await sendPasswordReset(email);
        CaptchaModule.reset();
      });
      container.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = container.querySelector('#auth-email').value.trim();
        const password = container.querySelector('#auth-password').value;
        if (!email || !password) { App.toast('Enter your email and password'); return; }
        const wait = lockRemaining();
        if (wait > 0) { App.toast(`Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.`); return; }
        if (!CaptchaModule.passed()) { App.toast(CaptchaModule.usingTurnstile() ? 'Please complete the human check first.' : 'Please tick "I am not a robot" first.'); return; }
        submitBtn.classList.add('is-loading');
        submitBtn.disabled = true;
        let ok = false;
        let verify = null;
        try {
          const res = mode === 'signup'
            ? await signUp({
                email,
                password,
                username: container.querySelector('#auth-username').value,
                displayName: container.querySelector('#auth-display').value
              })
            : await signIn({ email, password });
          if (res && res.verify) verify = res.verify; else ok = Boolean(res);
        } catch (err) {
          console.error('Auth request failed:', err);
          App.toast('Could not reach the account service. Check your connection and try again.');
        } finally {
          submitBtn.classList.remove('is-loading');
          submitBtn.disabled = false;
        }
        CaptchaModule.reset();
        if (!ok && !verify && mode === 'login') noteFailure(); else if (ok || verify) clearFailures();
        if (verify) { renderVerify(container, verify); return; }
        if (ok && isSignedIn()) {
          renderView(container);
        }
      });
      return;
    }

    if (currentUser && passwordRecoveryActive) {
      container.innerHTML = `
        <div class="view-inner" style="max-width:480px;">
          <div class="panel">
            <div class="panel-header"><div class="panel-title">Choose a new password</div></div>
            <form class="panel-body" id="auth-password-reset-form" style="display:flex;flex-direction:column;gap:12px;">
              <div class="form-group">
                <label class="form-label" for="auth-new-password">New password</label>
                <input class="input" id="auth-new-password" type="password" minlength="8" autocomplete="new-password" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="auth-confirm-password">Confirm new password</label>
                <input class="input" id="auth-confirm-password" type="password" minlength="8" autocomplete="new-password" required />
              </div>
              <button class="btn btn-primary" type="submit">Update password</button>
            </form>
          </div>
        </div>
      `;
      container.querySelector('#auth-password-reset-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = container.querySelector('#auth-new-password').value;
        const confirmation = container.querySelector('#auth-confirm-password').value;
        if (password !== confirmation) { App.toast('The passwords do not match.'); return; }
        const updated = await updatePassword(password);
        if (updated) renderView(container);
      });
      return;
    }

    // Signed-in Account & Profile view
    const prof = currentProfile || {};
    const displayName = prof.display_name || prof.username || currentUser.email?.split('@')[0] || 'User';
    container.innerHTML = `
      <div class="view-inner" style="max-width:720px;display:flex;flex-direction:column;gap:16px;">
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Profile</div>
            <button class="btn btn-danger btn-sm" id="auth-logout-btn">Log out</button>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
              <span class="avatar-circle" style="width:52px;height:52px;font-size:18px;">
                ${safeAvatarUrl(prof.avatar_url) ? `<img src="${TasksModule.escapeHtml(safeAvatarUrl(prof.avatar_url))}" alt="Profile picture" referrerpolicy="no-referrer" />` : Icons.person(26)}
              </span>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <label class="btn btn-sm" style="cursor:pointer;">
                  ${Icons.upload()} Upload photo
                  <input type="file" id="prof-avatar-input" accept="image/*" style="display:none;" />
                </label>
                ${prof.avatar_url ? `<button class="btn btn-danger btn-sm" id="prof-avatar-remove">Remove</button>` : ''}
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Unique username</label>
                <input id="prof-username" class="input" value="${TasksModule.escapeHtml(prof.username || '')}" />
              </div>
              <div class="form-group">
                <label class="form-label">Display name</label>
                <input id="prof-display" class="input" value="${TasksModule.escapeHtml(prof.display_name || '')}" />
              </div>
            </div>

            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" id="prof-public" ${prof.is_public !== false ? 'checked' : ''} />
              Allow others to find me by username
            </label>

            <div>
              <button class="btn btn-primary btn-sm" id="prof-save-btn">Save profile</button>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Cloud synchronisation</div>
            <span style="font-size:12px;color:var(--ink-tertiary);">${CloudSyncModule.getLastSync() ? `Last sync: ${new Date(CloudSyncModule.getLastSync()).toLocaleTimeString()}` : 'Not synced yet'}</span>
          </div>
          <div class="panel-body" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <button class="btn btn-primary btn-sm" id="sync-push-btn">Migrate & sync local data</button>
            <button class="btn btn-sm" id="sync-pull-btn">Pull & merge from cloud</button>
            <span style="font-size:12px;color:var(--ink-tertiary);">Music files and wallpapers stay local on this device.</span>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#auth-logout-btn')?.addEventListener('click', async () => {
      await signOut();
      renderView(container);
    });
    container.querySelector('#prof-avatar-input')?.addEventListener('change', async (e) => {
      if (e.target.files[0]) {
        await uploadAvatar(e.target.files[0]);
        renderView(container);
      }
    });
    container.querySelector('#prof-avatar-remove')?.addEventListener('click', async () => {
      await removeAvatar();
      renderView(container);
    });
    container.querySelector('#prof-save-btn')?.addEventListener('click', async () => {
      await updateProfile({
        username: container.querySelector('#prof-username').value,
        displayName: container.querySelector('#prof-display').value,
        isPublic: container.querySelector('#prof-public').checked
      });
    });
    container.querySelector('#sync-push-btn')?.addEventListener('click', () => CloudSyncModule.push(false));
    container.querySelector('#sync-pull-btn')?.addEventListener('click', () => CloudSyncModule.pullAndMerge(false));
  }

  return {
    init,
    subscribe,
    getUser,
    getProfile,
    isSignedIn,
    renderSidebarAvatar,
    renderView
  };
})();
