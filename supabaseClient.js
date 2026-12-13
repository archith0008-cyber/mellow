window.SupabaseClient = (() => {
  let client = null;

  function init() {
    if (client) return client;
    if (!MellowConfig.isSupabaseConfigured()) return null;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      console.warn('Account service unavailable (offline or blocked). Running in Guest Mode.');
      return null;
    }

    const config = MellowConfig.get();
    try {
      client = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Mellow is a static, client-only application. The implicit flow
          // receives the session after email confirmation without a server route.
          flowType: 'implicit'
        }
      });
      return client;
    } catch (error) {
      console.error('Account service initialisation failed:', error);
      client = null;
      return null;
    }
  }

  function get() {
    return client || init();
  }

  function isReady() {
    return Boolean(get());
  }

  return { init, get, isReady };
})();
