// Uploaded files (wallpaper, sounds, fonts, music) for signed-in users. IndexedDB stays the working copy;
// Supabase Storage + the user_assets table carry it between devices and new deployments.
// Music is only uploaded after the user turns it on.
window.AssetSync = (() => {
  const BUCKET = 'user-assets';
  const TABLE = 'user_assets';
  const MAX_BYTES = 50 * 1024 * 1024;
  const warned = new Set();
  let running = false;
  let again = false;
  let timer = null;

  const currentUser = () => window.AuthModule?.getUser?.() || null;
  const client = () => window.SupabaseClient?.get?.() || null;
  const cloudMusic = () => Boolean(currentUser()?.user_metadata?.mellow_cloud_music);
  const isMusic = (key) => key.startsWith('bg_music') || key.startsWith('track:');
  const objectPath = (uid, key) => `${uid}/${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const getRev = () => Storage.get('asset_rev', {});
  const setRev = (key, value) => Storage.set('asset_rev', { ...getRev(), [key]: value });

  async function readLocal() {
    const out = new Map();
    for (const r of await Storage.idbGetAll('media')) if (Storage.isAsset('media', r.key)) out.set(r.key, r);
    for (const r of await Storage.idbGetAll('tracks')) out.set(`track:${r.id}`, r);
    return out;
  }

  const toBlob = async (rec) => (rec.blob ? rec.blob : (await fetch(rec.dataUrl)).blob());
  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  async function saveLocal(row, data) {
    const blob = row.mime ? new Blob([data], { type: row.mime }) : data;
    const m = row.meta || {};
    const opts = { fromCloud: true };
    if (row.key.startsWith('track:')) {
      await Storage.idbPut('tracks', { id: row.key.slice(6), name: m.name, type: row.mime, size: blob.size, duration: m.duration || 0, addedAt: m.addedAt || row.changed_at, relPath: m.relPath || '', blob, updatedAt: row.changed_at }, opts);
    } else if (row.key === 'custom_alarm_sound') {
      await Storage.idbPut('media', { key: row.key, name: m.name, dataUrl: await toDataUrl(blob), updatedAt: row.changed_at }, opts);
    } else {
      await Storage.idbPut('media', { key: row.key, name: m.name, kind: m.kind, blob, updatedAt: row.changed_at }, opts);
    }
  }

  const deleteLocal = (key) => (key.startsWith('track:')
    ? Storage.idbDelete('tracks', key.slice(6), { fromCloud: true })
    : Storage.idbDelete('media', key, { fromCloud: true }));

  async function writeRow(sb, row) {
    const { error } = await sb.from(TABLE).upsert(row, { onConflict: 'user_id,key' });
    if (error) throw error;
  }

  // Newest change wins per file. `changed_at` is when the user changed it, not when it synced.
  async function syncKey(sb, uid, key, row, rec) {
    const v = getRev()[key] || (rec ? { at: 0 } : null);
    if (row && (!v || Number(row.changed_at) > v.at)) {
      if (row.deleted) {
        if (rec) await deleteLocal(key);
      } else {
        const { data, error } = await sb.storage.from(BUCKET).download(row.path);
        if (error) throw error;
        await saveLocal({ ...row, changed_at: Number(row.changed_at) }, data);
      }
      setRev(key, { at: Number(row.changed_at), deleted: row.deleted, owner: uid });
      return Boolean(rec) || !row.deleted;
    }
    if (!v || (v.owner && v.owner !== uid)) return false;       // never copy one account's files into another
    if (row && Number(row.changed_at) >= v.at) return false;    // already up to date
    if (v.deleted) {
      if (!row) return false;
      if (row.path) await sb.storage.from(BUCKET).remove([row.path]);
      await writeRow(sb, { user_id: uid, key, path: null, size: 0, meta: {}, changed_at: v.at, deleted: true });
      return false;
    }
    if (!rec || (isMusic(key) && !cloudMusic())) return false;
    const blob = await toBlob(rec);
    if (blob.size > MAX_BYTES) {
      if (!warned.has(key)) { warned.add(key); App.toast(`${rec.name || 'A file'} is over 50 MB, so it stays on this device only`); }
      return false;
    }
    const at = v.at || Date.now();
    const path = objectPath(uid, key);
    const mime = blob.type || rec.type || 'application/octet-stream';
    const up = await sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: mime });
    if (up.error) throw up.error;
    await writeRow(sb, { user_id: uid, key, path, mime, size: blob.size, changed_at: at, deleted: false, meta: { name: rec.name, kind: rec.kind, duration: rec.duration, addedAt: rec.addedAt, relPath: rec.relPath } });
    setRev(key, { at, owner: uid });
    return false;
  }

  async function sync() {
    const sb = client();
    const user = currentUser();
    if (!sb || !user || navigator.onLine === false) return false;
    if (running) { again = true; return false; }
    running = true;
    let changed = false;
    let failed = 0;
    try {
      const { data: rows, error } = await sb.from(TABLE).select('*').eq('user_id', user.id);
      if (error) throw error;
      const remote = new Map((rows || []).map((r) => [r.key, r]));
      const local = await readLocal();
      for (const key of new Set([...remote.keys(), ...local.keys(), ...Object.keys(getRev())])) {
        if (currentUser()?.id !== user.id) break;
        try { changed = (await syncKey(sb, user.id, key, remote.get(key), local.get(key))) || changed; }
        catch (err) { failed++; console.warn('File sync failed:', key, err?.message || err); }
      }
      if (changed) await refresh();
      if (failed && !warned.has('failed')) { warned.add('failed'); App.toast('Some files could not sync. They are safe on this device.'); }
    } catch (err) {
      console.warn('File sync unavailable:', err?.message || err);
      return false;
    } finally {
      running = false;
      if (again) { again = false; schedule(1000); }
    }
    return !failed;
  }

  async function refresh() {
    await window.PersonalisationModule?.initMedia();
    await window.MusicModule?.init();
    window.dispatchEvent(new CustomEvent('mellow:assets-synced'));
    if (['music', 'settings'].includes(App.getRoute()) && document.getElementById('modal-backdrop')?.classList.contains('hidden')) App.navigate(App.getRoute());
  }

  // Turning music backup off removes the cloud copies; files on devices are kept.
  async function setCloudMusic(on) {
    const sb = client();
    const user = currentUser();
    if (!sb || !user) return false;
    const { error } = await sb.auth.updateUser({ data: { mellow_cloud_music: on } });
    if (error) { App.toast('Could not change music backup'); return false; }
    if (on) { schedule(200); return true; }
    const { data: rows } = await sb.from(TABLE).select('key,path').eq('user_id', user.id);
    const music = (rows || []).filter((r) => isMusic(r.key));
    if (music.length) {
      const paths = music.map((r) => r.path).filter(Boolean);
      if (paths.length) await sb.storage.from(BUCKET).remove(paths);
      await sb.from(TABLE).delete().eq('user_id', user.id).in('key', music.map((r) => r.key));
    }
    return true;
  }

  function schedule(ms = 2500) {
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  }

  window.addEventListener('mellow:asset-change', () => schedule());
  window.addEventListener('online', () => schedule(800));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(1500); });
  document.addEventListener('DOMContentLoaded', () => {
    let lastUid = null;
    window.AuthModule?.subscribe((user) => {
      if (user?.id && user.id !== lastUid) schedule(1200);
      lastUid = user?.id || null;
    });
  });

  return { sync, schedule, setCloudMusic, cloudMusic };
})();
