window.MellowConfig = (() => {
  // Only browser-safe connection values belong here. LiveKit credentials and
  // its server URL are stored as Supabase Edge Function secrets, never client-side.
  const DEFAULTS = Object.freeze({
    PRODUCTION_URL: 'https://mellowmode.netlify.app',
    SUPABASE_URL: 'https://pwvotkrtxzecqopidcun.supabase.co',
    // Public Cloudflare Turnstile site key (safe in the browser). Leave empty to use the basic tick box.
    HCAPTCHA_SITE_KEY: '07f8d506-448e-4890-aa7c-e76e1cd8e696',
    TURNSTILE_SITE_KEY: '',
    SUPABASE_ANON_KEY: 'sb_publishable_uI2y1AS4_0QvCXVAsoIVBg_oda5wPNg'
  });

  function get() {
    return { ...DEFAULTS };
  }

  function getRedirectUrl() {
    const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
    const origin = isHttp ? location.origin : DEFAULTS.PRODUCTION_URL;
    const redirect = new URL('/', origin);
    let inviteToken = null;
    try {
      inviteToken = new URL(window.location.href).searchParams.get('invite')
        || sessionStorage.getItem('focusdock_pending_invite');
    } catch {
      try { inviteToken = new URL(window.location.href).searchParams.get('invite'); } catch {}
    }
    if (inviteToken && /^[a-f0-9]{48}$/i.test(inviteToken)) {
      redirect.searchParams.set('invite', inviteToken);
    }
    return redirect.toString();
  }

  function isSupabaseConfigured() {
    const config = get();
    return Boolean(config.SUPABASE_URL && config.SUPABASE_ANON_KEY);
  }

  return { get, getRedirectUrl, isSupabaseConfigured };
})();
window.FocusDockConfig = window.MellowConfig;
