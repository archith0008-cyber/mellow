// Human check for the sign-in form. Provider order: hCaptcha (HCAPTCHA_SITE_KEY), Cloudflare Turnstile, then a basic tick box.
// Whichever provider is used, its token goes to Supabase as captchaToken; Supabase verifies it with the secret key you store in its dashboard.
// With a Cloudflare Turnstile site key in config.js it shows the Turnstile checkbox and sends its token to Supabase
// (turn on CAPTCHA in Supabase Auth to verify it on the server). Without a key it falls back to a basic tick box
// with a honeypot and a timing check. That stops casual scripts only; use Turnstile for real protection.
window.CaptchaModule = (() => {
  const cfg = () => (window.MellowConfig && MellowConfig.get()) || {};
  const hKey = () => cfg().HCAPTCHA_SITE_KEY || '';
  const siteKey = () => (hKey() ? '' : cfg().TURNSTILE_SITE_KEY || '');
  const remote = () => !!(hKey() || siteKey());
  let token = null;
  let widgetId = null;
  let ticked = false;
  let shownAt = 0;
  let trusted = false;
  let loading = null;

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true; s.defer = true;
      s.onload = resolve;
      s.onerror = () => { loading = null; reject(new Error('Turnstile failed to load')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function loadHcaptcha() {
    if (window.hcaptcha) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://js.hcaptcha.com/1/api.js?render=explicit';
      s.async = true; s.defer = true;
      s.onload = resolve;
      s.onerror = () => { loading = null; reject(new Error('hCaptcha failed to load')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function mount(el) {
    if (!el) return;
    token = null; ticked = false; trusted = false; widgetId = null; shownAt = Date.now();
    if (hKey()) {
      el.innerHTML = '<div class="cap-ts" aria-label="Human check"></div><div class="cap-note" hidden></div>';
      loadHcaptcha().then(() => {
        const host = el.querySelector('.cap-ts');
        if (!host || !window.hcaptcha) return;
        const dark = !(document.documentElement.dataset.theme === 'light');
        widgetId = window.hcaptcha.render(host, {
          sitekey: hKey(),
          theme: dark ? 'dark' : 'light',
          callback: (t) => { token = t; },
          'expired-callback': () => { token = null; },
          'error-callback': () => { token = null; }
        });
      }).catch(() => {
        const n = el.querySelector('.cap-note');
        if (n) { n.hidden = false; n.textContent = 'The human check could not load. Check your connection and reload.'; }
      });
      return;
    }
    if (siteKey()) {
      el.innerHTML = '<div class="cap-ts" aria-label="Human check"></div><div class="cap-note" hidden></div>';
      loadTurnstile().then(() => {
        const host = el.querySelector('.cap-ts');
        if (!host || !window.turnstile) return;
        widgetId = window.turnstile.render(host, {
          sitekey: siteKey(),
          theme: 'auto',
          callback: (t) => { token = t; },
          'expired-callback': () => { token = null; },
          'error-callback': () => { token = null; }
        });
      }).catch(() => {
        const n = el.querySelector('.cap-note');
        if (n) { n.hidden = false; n.textContent = 'The human check could not load. Check your connection and reload.'; }
      });
      return;
    }
    el.innerHTML = `
      <label class="cap-box" id="cap-box">
        <input type="checkbox" id="cap-check" />
        <span class="cap-tick" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
        <span class="cap-text">I am not a robot</span>
      </label>
      <input type="text" name="website" id="cap-hp" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;opacity:0;height:0;width:0;" />`;
    const box = el.querySelector('#cap-check');
    box.addEventListener('change', (e) => { ticked = box.checked; trusted = e.isTrusted; });
  }

  // True when the person has passed the check (and a Turnstile token exists in Turnstile mode).
  function passed() {
    if (remote()) return !!token;
    const hp = document.getElementById('cap-hp');
    return ticked && trusted && Date.now() - shownAt > 1200 && !(hp && hp.value);
  }

  // Extra arguments for Supabase auth calls.
  const options = () => (token ? { captchaToken: token } : {});

  // Tokens are single use; ask for a fresh one after every attempt.
  function reset() {
    if (hKey()) { token = null; try { if (window.hcaptcha && widgetId !== null) window.hcaptcha.reset(widgetId); } catch { /* ignore */ } }
    else if (siteKey()) { token = null; try { if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId); } catch { /* ignore */ } }
    else { const b = document.getElementById('cap-check'); if (b) b.checked = false; ticked = false; shownAt = Date.now(); }
  }

  return { mount, passed, options, reset, usingTurnstile: () => remote(), usingHcaptcha: () => !!hKey() };
})();
