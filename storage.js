window.Storage = (() => {
  const PREFIX = 'focusdock_';
  const DB_NAME = 'FocusDockDB';
  const DB_VERSION = 1;
  let dbPromise = null;

  // Each account has its own copy of everything on this device. The first account to sign in keeps the
  // data that was already here (so a guest who signs up loses nothing); everyone else starts clean.
  const DEVICE_KEYS = /^(intro_complete|welcome_seen|account_onboarding_|home_owner|active_account)/;
  const readRaw = (k) => localStorage.getItem(PREFIX + k) || '';
  const namespaceFor = (uid) => (uid ? (readRaw('home_owner') === uid ? '' : `u:${uid}:`) : (readRaw('home_owner') ? 'u:guest:' : ''));
  const NS = namespaceFor(readRaw('active_account')); // fixed for this page load; switching reloads
  // Each Mellow profile (workspace profile) keeps its own tasks, schedule, projects, notes and history.
  // Look and account-level settings stay shared. The first profile keeps the data that already existed.
  const PROFILE_KEYS = /^(tasks|tasks_view_mode|tasks_saved_filters|tasks_last_reset|task_categories|task_completion_log|task_theme|schedule_events|schedule_view_mode|local_projects|active_project_id|knowledge_notes|quick_notes|focus_sessions|focus_session_goal|focus_task_id|daily_recaps|custom_tabs|custom_widgets|activity_feed|alarms|world_clocks|notifications|notification_seen|stats_visible_cards)$/;
  const isProfileKey = (k) => PROFILE_KEYS.test(k);
  function readProfileNs() {
    try {
      const pid = JSON.parse(localStorage.getItem(PREFIX + NS + 'active_profile_id') || 'null');
      const list = JSON.parse(localStorage.getItem(PREFIX + NS + 'workspace_profiles') || 'null') || [];
      if (!pid || !list.length || list[0].id === pid || !list.some((p) => p.id === pid)) return { id: list[0] ? list[0].id : pid, ns: '' };
      return { id: pid, ns: `p:${pid}:` };
    } catch { return { id: null, ns: '' }; }
  }
  const PROFILE = readProfileNs(); // fixed for this page load; switching profiles reloads
  const physical = (key) => PREFIX + (DEVICE_KEYS.test(key) ? '' : NS) + (PROFILE_KEYS.test(key) ? PROFILE.ns : '') + key;
  function purgeProfile(id) {
    const needle = `${PREFIX}${NS}p:${id}:`;
    Object.keys(localStorage).filter((k) => k.startsWith(needle)).forEach((k) => localStorage.removeItem(k));
  }
  let switching = false;

  // Returns true when the page must reload to show a different account's data.
  function setAccount(uid) {
    if (uid && !readRaw('home_owner')) localStorage.setItem(PREFIX + 'home_owner', uid);
    localStorage.setItem(PREFIX + 'active_account', uid || '');
    switching = switching || namespaceFor(uid) !== NS;
    return switching;
  }

  // Ask the browser not to evict this site's data under storage pressure, and keep other open tabs in step.
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* optional */ }
  let tabTimer = null;
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(PREFIX + NS)) return;
    clearTimeout(tabTimer);
    tabTimer = setTimeout(() => { try { window.dispatchEvent(new CustomEvent('mellow:synced')); } catch { /* ignore */ } }, 400);
  });

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('tracks')) {
          db.createObjectStore('tracks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('media')) {
          db.createObjectStore('media', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function get(key, fallback) {
    try {
      const raw = localStorage.getItem(physical(key));
      if (raw === null) return structuredClone(fallback);
      return JSON.parse(raw);
    } catch (err) {
      console.error('Storage.get failed:', key, err);
      return structuredClone(fallback);
    }
  }

  function set(key, value) {
    try {
      localStorage.setItem(physical(key), JSON.stringify(value));
      try { window.dispatchEvent(new CustomEvent('mellow:local-change', { detail: { key } })); } catch (e) { /* non-fatal */ }
      return true;
    } catch (err) {
      console.error('Storage.set failed:', key, err);
      if (window.App && window.App.toast) {
        window.App.toast('Unable to save changes locally (storage full).');
      }
      return false;
    }
  }

  // Uploaded files that follow a signed-in account. asset_rev records when each one last changed.
  const isAsset = (store, key) => store === 'tracks' || (store === 'media' && /^((wallpaper|bg_music)(~[\w-]+)?|custom_alarm_sound|font:.+)$/.test(key));
  function touch(store, key, deleted) {
    const id = store === 'tracks' ? `track:${key}` : key;
    const rev = get('asset_rev', {});
    rev[id] = { at: Date.now(), deleted, owner: rev[id]?.owner };
    set('asset_rev', rev);
    window.dispatchEvent(new CustomEvent('mellow:asset-change'));
  }

  async function idbPut(storeName, value, opts = {}) {
    const key = storeName === 'tracks' ? value.id : value.key;
    const local = !opts.fromCloud && isAsset(storeName, key);
    if (local) value.updatedAt = Date.now();
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(storeName === 'media' ? { ...value, key: NS + value.key } : { ...value, scope: NS });
      tx.oncomplete = () => { if (local) touch(storeName, key, false); resolve(true); };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error); // quota errors abort without firing onerror
    });
  }

  async function idbGet(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(storeName === 'media' ? NS + key : key);
      req.onsuccess = () => resolve(req.result ? (storeName === 'media' ? { ...req.result, key } : req.result) : null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetAll(storeName) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        if (storeName !== 'media') return resolve(all.filter((r) => (r.scope || '') === NS));
        resolve(all.filter((r) => (NS ? r.key.startsWith(NS) : !r.key.startsWith('u:'))).map((r) => ({ ...r, key: r.key.slice(NS.length) })));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(storeName, key, opts = {}) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(storeName === 'media' ? NS + key : key);
      tx.oncomplete = () => { if (!opts.fromCloud && isAsset(storeName, key)) touch(storeName, key, true); resolve(true); };
      tx.onerror = () => reject(tx.error);
    });
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  return {
    get,
    set,
    idbPut,
    idbGet,
    idbGetAll,
    idbDelete,
    isAsset,
    setAccount,
    isProfileKey,
    purgeProfile,
    profileId: () => PROFILE.id,
    profileIsDefault: () => PROFILE.ns === '',
    isSwitching: () => switching,
    todayStr,
    uid
  };
})();
