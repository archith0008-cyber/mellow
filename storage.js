window.Storage = (() => {
  const PREFIX = 'focusdock_';
  const DB_NAME = 'FocusDockDB';
  const DB_VERSION = 1;
  let dbPromise = null;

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
      const raw = localStorage.getItem(PREFIX + key);
      if (raw === null) return structuredClone(fallback);
      return JSON.parse(raw);
    } catch (err) {
      console.error('Storage.get failed:', key, err);
      return structuredClone(fallback);
    }
  }

  function set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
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
  const isAsset = (store, key) => store === 'tracks' || (store === 'media' && /^(wallpaper|bg_music|custom_alarm_sound|font:.+)$/.test(key));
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
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => { if (local) touch(storeName, key, false); resolve(true); };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error); // quota errors abort without firing onerror
    });
  }

  async function idbGet(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetAll(storeName) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(storeName, key, opts = {}) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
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
    todayStr,
    uid
  };
})();
