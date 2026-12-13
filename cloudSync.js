// Cloud sync: three-way merge against the last synced state, so deletions propagate
// without tombstones that can go stale, edits on two devices never overwrite each other
// silently, and nothing is dropped without a copy being kept in the local sync trash.
window.CloudSyncModule = (() => {
  // Collections that are arrays of objects with an `id`.
  const ID_COLLECTIONS = {
    tasks: 'tasks',
    schedule_events: 'schedule_events',
    custom_tabs: 'custom_tabs',
    projects: 'local_projects',
    knowledge_notes: 'knowledge_notes',
    custom_widgets: 'custom_widgets',
    focus_sessions: 'focus_sessions',
    completion_log: 'task_completion_log',
    music_playlists: 'music_playlists'
  };
  // Whole-value entries: [snapshot key, storage key, default]
  const VALUE_ENTRIES = {
    task_categories: ['task_categories', ['Work', 'Personal', 'Study', 'Health']],
    settings: ['settings', {}],
    workspace_profiles: ['workspace_profiles', []],
    task_theme: ['task_theme', {}],
    custom_shortcuts: ['custom_shortcuts', []],
    timer_config: ['timer_config', {}],
    saved_themes: ['saved_themes', []],
    ambient_vols: ['ambient_vols', {}],
    stats_visible_cards: ['stats_visible_cards', {}],
    world_clocks: ['world_clocks', []],
    alarms: ['alarms', []],
    custom_alarm_name: ['custom_alarm_name', ''],
    music_volume: ['music_volume', 0.8],
    music_muted: ['music_muted', false],
    music_repeat: ['music_repeat', 'off'],
    music_shuffle: ['music_shuffle', false],
    notification_rules: ['notification_rules', {}],
    user_workspace_templates: ['user_workspace_templates', []]
  };
  const KEY_MAP = { ...ID_COLLECTIONS };
  Object.entries(VALUE_ENTRIES).forEach(([k, [sk]]) => { KEY_MAP[k] = sk; });
  KEY_MAP.daily_recaps = 'daily_recaps';
  const SYNCED_STORAGE_KEYS = new Set(Object.values(KEY_MAP));

  const DEBOUNCE_MS = 4000;
  const POLL_MS = 90000;
  const MAX_ATTEMPTS = 4;

  let lastSyncAt = Storage.get('last_cloud_sync', null);
  let running = false;
  let rerun = false;
  let applying = false;
  let debounceTimer = null;
  let retryTimer = null;
  let retryDelay = 5000;
  let status = { state: 'idle', error: null };

  function setStatus(state, error = null) {
    status = { state, error };
    window.dispatchEvent(new CustomEvent('mellow:sync-status', { detail: status }));
  }

  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
  }
  function hash(v) {
    const s = stable(v);
    let h1 = 5381, h2 = 52711;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 33) ^ c; }
    return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}${s.length}`;
  }
  const stamp = (it) => Date.parse(it && (it.updatedAt || it.createdAt)) || Number(it && (it.updatedAt || it.createdAt)) || 0;
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

  function baseKey(uid) { return `sync_base_${uid}`; }
  function trash(items, reason) {
    if (!items.length) return;
    const list = Storage.get('sync_trash', []);
    const now = Date.now();
    const kept = list.filter((t) => now - t.at < 30 * 864e5);
    items.forEach((it) => kept.push({ at: now, reason, item: it }));
    Storage.set('sync_trash', kept.slice(-300));
  }

  function readLocal() {
    const snap = {};
    for (const [snapKey, storeKey] of Object.entries(ID_COLLECTIONS)) snap[snapKey] = dedupe(Storage.get(storeKey, []));
    for (const [snapKey, [storeKey, def]] of Object.entries(VALUE_ENTRIES)) snap[snapKey] = Storage.get(storeKey, def);
    snap.daily_recaps = Storage.get('daily_recaps', {});
    return snap;
  }

  function dedupe(arr) {
    if (!Array.isArray(arr)) return [];
    const map = new Map();
    const noId = [];
    for (const it of arr) {
      if (it && typeof it === 'object' && (it.id === undefined || it.id === null)) it = { ...it, id: `h_${hash(it)}` };
      if (!it || it.id === undefined || it.id === null) { noId.push(it); continue; }
      const prev = map.get(it.id);
      if (!prev || stamp(it) >= stamp(prev)) map.set(it.id, it);
    }
    return [...map.values(), ...noId.filter(Boolean)];
  }

  // Three-way merge for id collections.
  function mergeCollection(local, remote, base, conflicts) {
    local = dedupe(local); remote = dedupe(remote);
    const L = new Map(local.filter((x) => x.id != null).map((x) => [x.id, x]));
    const R = new Map(remote.filter((x) => x.id != null).map((x) => [x.id, x]));
    const out = [];
    const removed = [];
    const ids = new Set([...L.keys(), ...R.keys()]);
    for (const id of ids) {
      const l = L.get(id), r = R.get(id), b = base ? base[id] : undefined;
      if (l && r) {
        const lh = hash(l), rh = hash(r);
        if (lh === rh) out.push(l);
        else if (b === undefined) { out.push(stamp(l) >= stamp(r) ? l : r); conflicts.n++; }
        else if (lh === b) out.push(r);            // only remote changed
        else if (rh === b) out.push(l);            // only local changed
        else { out.push(stamp(r) > stamp(l) ? r : l); conflicts.n++; }  // both changed
      } else if (l && !r) {
        if (b !== undefined && hash(l) === b) removed.push(l);   // deleted elsewhere, unchanged here
        else out.push(l);                                         // new here, or edited here after remote delete
      } else if (r && !l) {
        if (b !== undefined && hash(r) === b) { /* deleted here, unchanged there */ }
        else out.push(r);                                         // new there, or edited there after local delete
      }
    }
    // Keep original local ordering where possible.
    const order = new Map(local.map((x, i) => [x.id, i]));
    out.sort((a, b2) => (order.has(a.id) ? order.get(a.id) : 1e9) - (order.has(b2.id) ? order.get(b2.id) : 1e9));
    return { merged: out, removed };
  }

  function mergeValue(local, remote, baseHash, isEmpty) {
    if (remote === undefined) return { value: local, from: 'local' };
    if (hash(local) === hash(remote)) return { value: local, from: 'same' };
    // First sync of this key on this device: what the account already saved wins over local defaults.
    if (baseHash === undefined) return isEmpty(remote) ? { value: local, from: 'local' } : { value: remote, from: 'remote', replaced: isEmpty(local) ? undefined : local };
    if (hash(local) === baseHash) return { value: remote, from: 'remote' };
    return { value: local, from: 'local' };
  }

  function mergeAll(local, remote, base) {
    const conflicts = { n: 0 };
    const merged = {};
    const newBase = {};
    const removedAll = [];
    const applyValues = [];
    for (const snapKey of Object.keys(ID_COLLECTIONS)) {
      const { merged: m, removed } = mergeCollection(local[snapKey], remote[snapKey] || [], base[snapKey], conflicts);
      merged[snapKey] = m;
      removed.forEach((x) => removedAll.push(x));
      newBase[snapKey] = Object.fromEntries(m.filter((x) => x.id != null).map((x) => [x.id, hash(x)]));
    }
    for (const [snapKey, [, def]] of Object.entries(VALUE_ENTRIES)) {
      const isEmpty = (v) => v == null || (Array.isArray(v) ? v.length === 0 : isObj(v) ? Object.keys(v).length === 0 : false) || hash(v) === hash(def);
      const { value, from, replaced } = mergeValue(local[snapKey], remote[snapKey], base[snapKey], isEmpty);
      if (replaced !== undefined) removedAll.push({ key: snapKey, value: replaced }); // recoverable from sync_trash
      merged[snapKey] = value;
      newBase[snapKey] = hash(value);
      if (from === 'remote') applyValues.push(snapKey);
    }
    // Daily recaps: per-day merge, edits made here win.
    merged.daily_recaps = { ...(remote.daily_recaps || {}), ...(local.daily_recaps || {}) };
    return { merged, newBase, removedAll, applyValues, conflicts: conflicts.n };
  }

  function applyLocal(merged, applyValues, removed) {
    applying = true;
    try {
      trash(removed, 'deleted on another device');
      for (const snapKey of Object.keys(ID_COLLECTIONS)) {
        if (hash(merged[snapKey]) !== hash(Storage.get(ID_COLLECTIONS[snapKey], []))) Storage.set(ID_COLLECTIONS[snapKey], merged[snapKey]);
      }
      for (const [snapKey, [storeKey, def]] of Object.entries(VALUE_ENTRIES)) {
        if (snapKey === 'settings') continue;
        if (hash(merged[snapKey]) !== hash(Storage.get(storeKey, def))) Storage.set(storeKey, merged[snapKey]);
      }
      if (hash(merged.daily_recaps) !== hash(Storage.get('daily_recaps', {}))) Storage.set('daily_recaps', merged.daily_recaps);
      if (applyValues.includes('settings') && window.PersonalisationModule) PersonalisationModule.update(merged.settings);
    } finally { applying = false; }
  }

  // Profile-scoped collections (tasks, schedule, notes...) sync into data.profiles[<id>]; the first profile keeps the
  // original top-level fields so existing accounts keep working. Account-level settings sync at the top level.
  const storeKeyOf = (snapKey) => (ID_COLLECTIONS[snapKey] || (VALUE_ENTRIES[snapKey] && VALUE_ENTRIES[snapKey][0]) || snapKey);
  const isProfileSnap = (snapKey) => Storage.isProfileKey(storeKeyOf(snapKey));

  async function runOnce(sb, user) {
    const pid = Storage.profileId();
    const isDef = Storage.profileIsDefault();
    const bkRoot = baseKey(user.id);
    const bkProf = isDef ? null : `${bkRoot}_${pid}`;
    const baseRoot = Storage.get(bkRoot, {});
    const baseProf = bkProf ? Storage.get(bkProf, {}) : {};
    const base = {};
    Object.keys({ ...baseRoot, ...baseProf }).forEach((k) => { base[k] = (!isDef && isProfileSnap(k)) ? baseProf[k] : baseRoot[k]; });

    const { data: row, error } = await sb.from('user_sync_data').select('data, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    const remote = (row && row.data) || {};
    const slot = isDef ? remote : ((remote.profiles && remote.profiles[pid]) || {});
    const local = readLocal();
    const remoteView = {};
    Object.keys(local).forEach((k) => { remoteView[k] = (!isDef && isProfileSnap(k)) ? slot[k] : remote[k]; });
    const { merged, newBase, removedAll, applyValues, conflicts } = mergeAll(local, remoteView, base);

    // Apply merged state locally first, so a failed push never loses the merge.
    const beforeLocal = hash(local);
    applyLocal(merged, applyValues, removedAll);
    const changedLocally = hash(readLocal()) !== beforeLocal;

    const needsPush = !row || hash(merged) !== hash(Object.fromEntries(Object.keys(merged).map((k) => [k, remoteView[k] === undefined ? null : remoteView[k]])));
    let pushed = false;
    if (needsPush) {
      const ts = new Date().toISOString();
      const payload = { ...remote, schema: 2, updated_at: ts };
      if (!isDef) payload.profiles = { ...(remote.profiles || {}), [pid]: { ...((remote.profiles || {})[pid] || {}) } };
      Object.keys(merged).forEach((k) => {
        if (!isDef && isProfileSnap(k)) payload.profiles[pid][k] = merged[k];
        else payload[k] = merged[k];
      });
      let res;
      if (row) {
        res = await sb.from('user_sync_data').update({ data: payload, updated_at: ts }).eq('user_id', user.id).eq('updated_at', row.updated_at).select('user_id');
      } else {
        res = await sb.from('user_sync_data').insert({ user_id: user.id, data: payload, updated_at: ts }).select('user_id');
      }
      if (res.error) {
        if (res.error.code === '23505') return { conflict: true };
        throw res.error;
      }
      if (!res.data || !res.data.length) return { conflict: true };   // someone else wrote first
      pushed = true;
    }
    const nbRoot = { ...baseRoot }, nbProf = {};
    Object.keys(newBase).forEach((k) => { if (!isDef && isProfileSnap(k)) nbProf[k] = newBase[k]; else nbRoot[k] = newBase[k]; });
    Storage.set(bkRoot, nbRoot);
    if (bkProf) Storage.set(bkProf, nbProf);
    return { conflict: false, pushed, changedLocally, conflicts };
  }

  async function sync(silent = true) {
    const sb = window.SupabaseClient && SupabaseClient.get();
    const user = window.AuthModule && AuthModule.getUser();
    if (!sb || !user) return false;
    if (navigator.onLine === false) { setStatus('offline'); return false; }
    if (running) { rerun = true; return false; }
    running = true;
    clearTimeout(retryTimer);
    setStatus('syncing');
    try {
      let result = null;
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        result = await runOnce(sb, user);
        if (!result.conflict) break;
      }
      if (result.conflict) throw new Error('Sync conflict, will retry');
      lastSyncAt = new Date().toISOString();
      Storage.set('last_cloud_sync', lastSyncAt);
      retryDelay = 5000;
      setStatus('synced');
      if (result.changedLocally) window.dispatchEvent(new CustomEvent('mellow:synced'));
      if (!silent) App.toast(result.conflicts ? `Synced (${result.conflicts} edit conflict${result.conflicts > 1 ? 's' : ''} resolved)` : 'Synced');
      return true;
    } catch (err) {
      console.error('CloudSync failed:', err);
      setStatus('error', err && err.message);
      if (!silent) App.toast('Cloud sync failed. Your data is safe locally and will retry.');
      retryTimer = setTimeout(() => sync(true), retryDelay);
      retryDelay = Math.min(retryDelay * 2, 5 * 60 * 1000);
      return false;
    } finally {
      running = false;
      if (rerun) { rerun = false; schedule(1500); }
    }
  }

  function schedule(ms = DEBOUNCE_MS) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => sync(true), ms);
  }

  window.addEventListener('mellow:local-change', (e) => {
    if (applying) return;
    if (SYNCED_STORAGE_KEYS.has(e.detail && e.detail.key)) schedule();
  });
  window.addEventListener('online', () => schedule(500));
  // Sync as soon as someone signs in, not only on the next poll.
  document.addEventListener('DOMContentLoaded', () => {
    let lastUid = null;
    window.AuthModule?.subscribe((user) => {
      if (user?.id && user.id !== lastUid) schedule(1500);
      lastUid = user?.id || null;
    });
  });
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(800); else schedule(0); });
  window.addEventListener('pagehide', () => { /* debounced edits are already in localStorage and sync on next open */ });
  setInterval(() => { if (document.visibilityState === 'visible') sync(true); }, POLL_MS);
  // Initial sync once a session has been restored.
  let boots = 0;
  const boot = setInterval(() => {
    boots++;
    if (window.AuthModule && AuthModule.getUser && AuthModule.getUser()) { clearInterval(boot); sync(true); }
    else if (boots > 20) clearInterval(boot);
  }, 1500);

  return {
    push: (silent = true) => sync(silent),
    pullAndMerge: (silent = true) => sync(silent),
    getLastSync: () => lastSyncAt,
    getStatus: () => status
  };
})();
