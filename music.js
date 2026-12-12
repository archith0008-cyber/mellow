window.MusicModule = (() => {
  const audio = new Audio();
  let tracks = []; // { id, name, size, type, duration }
  let playlists = Storage.get('music_playlists', [{ id: 'all', name: 'All tracks', trackIds: [] }]);
  let activePlaylistId = Storage.get('music_active_playlist', 'all');
  let currentTrackId = null;
  let queueId = null; // playlist that playback was started from
  let currentObjectUrl = null;
  let volume = Storage.get('music_volume', 0.8);
  let muted = Storage.get('music_muted', false);
  let repeatMode = Storage.get('music_repeat', 'off'); // 'off' | 'all' | 'one'
  let shuffle = Storage.get('music_shuffle', false);
  let isPlaying = false;
  let musicViewUnsub = null;
  const listeners = new Set();

  audio.volume = muted ? 0 : volume;

  function notify() {
    const state = getState();
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    fn(getState());
    return () => listeners.delete(fn);
  }

  function getPlaylistTracks(plId = activePlaylistId) {
    if (plId === 'all') return tracks;
    const pl = playlists.find((p) => p.id === plId);
    if (!pl) return tracks;
    return pl.trackIds.map((id) => tracks.find((t) => t.id === id)).filter(Boolean);
  }

  // Settings or playlists changed by account sync.
  window.addEventListener('mellow:synced', () => {
    playlists = Storage.get('music_playlists', playlists);
    volume = Storage.get('music_volume', volume);
    muted = Storage.get('music_muted', muted);
    repeatMode = Storage.get('music_repeat', repeatMode);
    shuffle = Storage.get('music_shuffle', shuffle);
    audio.volume = muted ? 0 : volume;
    notify();
  });

  function getState() {
    const currentTrack = tracks.find((t) => t.id === currentTrackId) || null;
    return {
      tracks,
      playlists,
      activePlaylistId,
      currentTrack,
      isPlaying,
      currentTime: audio.currentTime || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : (currentTrack?.duration || 0),
      volume,
      muted,
      repeatMode,
      shuffle
    };
  }

  async function init() {
    try {
      const stored = await Storage.idbGetAll('tracks');
      tracks = stored
        .map((t) => ({ id: t.id, name: t.name, type: t.type, size: t.size, duration: t.duration || 0, addedAt: t.addedAt || 0, relPath: t.relPath || '' }))
        .sort((a, b) => a.addedAt - b.addedAt);
      notify();
    } catch (err) {
      console.error('Failed to load tracks from IndexedDB:', err);
    }
  }

  const AUDIO_RE = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|weba)$/i;
  const AUDIO_TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', weba: 'audio/webm' };
  const isAudioFile = (f) => !f.name.startsWith('.') && (f.type.startsWith('audio/') || AUDIO_RE.test(f.name));
  const plural = (n) => `${n} track${n === 1 ? '' : 's'}`;

  // Ask the browser not to evict the library when disk space runs low.
  const keepStorage = () => navigator.storage?.persist?.().catch(() => {});

  async function saveTrack(file, addedAt, relPath = '') {
    const ext = file.name.split('.').pop().toLowerCase();
    const record = {
      id: Storage.uid('trk'),
      name: file.name.replace(/\.[^/.]+$/, ''),
      type: file.type || AUDIO_TYPES[ext] || 'audio/mpeg',
      size: file.size,
      duration: 0,
      addedAt,
      relPath,
      blob: file
    };
    await Storage.idbPut('tracks', record);
    const { blob, ...meta } = record;
    tracks.push(meta);
    return record.id;
  }

  async function saveAll(entries) {
    keepStorage();
    const base = Date.now();
    const ids = [];
    let failed = 0;
    for (let i = 0; i < entries.length; i++) {
      try { ids.push(await saveTrack(entries[i].file, base + i, entries[i].relPath)); }
      catch (err) {
        console.error('Error saving audio track:', err);
        failed += err?.name === 'QuotaExceededError' ? entries.length - i : 1;
        if (err?.name === 'QuotaExceededError') break;
      }
    }
    return { ids, failed };
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []).filter(isAudioFile);
    if (!files.length) { App.toast('No supported audio files selected'); return; }
    const { ids, failed } = await saveAll(files.map((file) => ({ file })));
    const pl = playlists.find((p) => p.id === activePlaylistId && p.id !== 'all');
    if (pl && ids.length) { pl.trackIds.push(...ids); Storage.set('music_playlists', playlists); }
    if (failed) App.toast(ids.length ? `Added ${plural(ids.length)}. ${failed} did not fit in browser storage` : 'Not enough browser storage for these files');
    else App.toast(`Added ${plural(ids.length)}`);
    notify();
  }

  // A chosen folder (subfolders included) becomes one playlist named after it, in path order.
  async function uploadFolder(fileList) {
    const all = Array.from(fileList || []);
    const files = all.filter(isAudioFile);
    if (!files.length) {
      App.toast(all.length ? 'No supported audio files in that folder (MP3, WAV, OGG, M4A, AAC, FLAC)' : 'That folder is empty');
      return;
    }
    const pathOf = (f) => f.webkitRelativePath || f.name;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    files.sort((a, b) => collator.compare(pathOf(a), pathOf(b)));
    const folder = pathOf(files[0]).includes('/') ? pathOf(files[0]).split('/')[0] : 'New folder';

    let pl = playlists.find((p) => p.folder === folder);
    const existing = new Map((pl?.trackIds || []).map((id) => tracks.find((t) => t.id === id)).filter(Boolean).map((t) => [`${t.relPath}|${t.size}`, t.id]));
    const entries = files.map((file) => ({ file, relPath: pathOf(file).split('/').slice(1).join('/') || file.name }));
    const fresh = entries.filter((e) => !existing.has(`${e.relPath}|${e.file.size}`));
    const { ids, failed } = await saveAll(fresh);
    if (!ids.length && failed) { App.toast('Not enough browser storage for this folder'); return; }

    if (!pl) {
      pl = { id: Storage.uid('pl'), name: folder, folder, trackIds: [] };
      playlists.push(pl);
    }
    pl.trackIds.push(...ids);
    activePlaylistId = pl.id;
    Storage.set('music_playlists', playlists);
    Storage.set('music_active_playlist', activePlaylistId);
    const skipped = all.length - files.length;
    if (!fresh.length) App.toast(`"${folder}" is already in your library`);
    else App.toast(`${folder}: added ${plural(ids.length)}${skipped ? `, ignored ${skipped} other file${skipped === 1 ? '' : 's'}` : ''}${failed ? `, ${failed} did not fit` : ''}`);
    notify();
  }

  function renamePlaylist(plId, name) {
    const pl = playlists.find((p) => p.id === plId);
    if (!pl || plId === 'all' || !name.trim()) return;
    pl.name = name.trim();
    Storage.set('music_playlists', playlists);
    notify();
  }

  async function playTrack(id) {
    if (!getPlaylistTracks(queueId || 'all').some((t) => t.id === id)) queueId = null;
    try {
      const rec = await Storage.idbGet('tracks', id);
      if (!rec || !rec.blob) {
        App.toast('Audio file not found in local storage');
        return;
      }
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = URL.createObjectURL(rec.blob);
      currentTrackId = id;
      audio.src = currentObjectUrl;
      await audio.play();
      isPlaying = true;
      notify();
    } catch (err) {
      console.error('Playback error:', err);
      App.toast('Unable to play this audio file');
    }
  }

  function togglePlay() {
    if (!currentTrackId) {
      const list = getPlaylistTracks();
      if (list.length) playTrack(list[0].id);
      return;
    }
    if (audio.paused) {
      audio.play().then(() => {
        isPlaying = true;
        notify();
      }).catch(() => {});
    } else {
      audio.pause();
      isPlaying = false;
      notify();
    }
  }

  function skip(delta, fromEnded = false) {
    const list = getPlaylistTracks(queueId || activePlaylistId);
    if (!list.length) return;
    if (fromEnded && repeatMode === 'one' && currentTrackId) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    if (shuffle && list.length > 1) {
      const others = list.filter((t) => t.id !== currentTrackId);
      const pick = others[Math.floor(Math.random() * others.length)];
      playTrack(pick.id);
      return;
    }
    const idx = list.findIndex((t) => t.id === currentTrackId);
    if (fromEnded && repeatMode === 'off' && idx === list.length - 1) {
      isPlaying = false;
      notify();
      return;
    }
    const nextIdx = idx === -1 ? 0 : (idx + delta + list.length) % list.length;
    playTrack(list[nextIdx].id);
  }

  function seek(seconds) {
    if (Number.isFinite(audio.duration)) {
      audio.currentTime = Math.max(0, Math.min(audio.duration, seconds));
      notify();
    }
  }

  function setVolume(val) {
    volume = Math.max(0, Math.min(1, Number(val)));
    if (volume > 0 && muted) {
      muted = false;
      Storage.set('music_muted', false);
    }
    audio.volume = muted ? 0 : volume;
    Storage.set('music_volume', volume);
    notify();
  }

  function toggleMute() {
    muted = !muted;
    audio.volume = muted ? 0 : volume;
    Storage.set('music_muted', muted);
    notify();
  }

  function toggleShuffle() {
    shuffle = !shuffle;
    Storage.set('music_shuffle', shuffle);
    notify();
  }

  function cycleRepeat() {
    repeatMode = repeatMode === 'off' ? 'all' : (repeatMode === 'all' ? 'one' : 'off');
    Storage.set('music_repeat', repeatMode);
    notify();
  }

  async function deleteTrack(id) {
    if (currentTrackId === id) {
      audio.pause();
      audio.src = '';
      currentTrackId = null;
      isPlaying = false;
    }
    await Storage.idbDelete('tracks', id);
    tracks = tracks.filter((t) => t.id !== id);
    playlists = playlists.map((p) => ({
      ...p,
      trackIds: p.trackIds.filter((tid) => tid !== id)
    }));
    Storage.set('music_playlists', playlists);
    App.toast('Track removed');
    notify();
  }

  function createPlaylist(name) {
    const clean = name.trim();
    if (!clean) return;
    const pl = { id: Storage.uid('pl'), name: clean, trackIds: [] };
    playlists.push(pl);
    activePlaylistId = pl.id;
    Storage.set('music_playlists', playlists);
    Storage.set('music_active_playlist', activePlaylistId);
    notify();
  }

  function deletePlaylist(plId) {
    if (plId === 'all') return;
    playlists = playlists.filter((p) => p.id !== plId);
    if (activePlaylistId === plId) activePlaylistId = 'all';
    Storage.set('music_playlists', playlists);
    Storage.set('music_active_playlist', activePlaylistId);
    notify();
  }

  function addTrackToPlaylist(trackId, plId) {
    const pl = playlists.find((p) => p.id === plId);
    if (!pl || pl.id === 'all') return;
    if (!pl.trackIds.includes(trackId)) {
      pl.trackIds.push(trackId);
      Storage.set('music_playlists', playlists);
      App.toast(`Added to "${pl.name}"`);
      notify();
    }
  }

  function removeTrackFromPlaylist(trackId, plId) {
    const pl = playlists.find((p) => p.id === plId);
    if (!pl || pl.id === 'all') return;
    pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
    Storage.set('music_playlists', playlists);
    notify();
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  audio.addEventListener('timeupdate', notify);
  audio.addEventListener('loadedmetadata', notify);
  audio.addEventListener('ended', () => skip(1, true));
  audio.addEventListener('pause', () => {
    isPlaying = false;
    notify();
    setTimeout(() => window.PersonalisationModule?.autoResumeBgMusic(), 200);
  });
  audio.addEventListener('play', () => { isPlaying = true; window.PersonalisationModule?.autoPauseBgMusic(); notify(); });

  function renderPlayerControlsHtml(st) {
    return `
      <div class="music-player-bar">
        <div class="music-track-info">
          <div style="min-width:0;">
            <div class="music-track-title" data-music-title>${st.currentTrack ? TasksModule.escapeHtml(st.currentTrack.name) : 'No track selected'}</div>
            <div class="music-track-sub" data-music-sub>${st.tracks.length ? `${st.tracks.length} local track${st.tracks.length > 1 ? 's' : ''}` : 'Upload MP3, WAV, or OGG files'}</div>
          </div>
        </div>
        <div class="music-progress-row">
          <span class="music-time" data-music-cur>${formatTime(st.currentTime)}</span>
          <input type="range" class="range-slider" data-music-seek min="0" max="${st.duration || 100}" step="0.5" value="${st.currentTime || 0}" ${st.currentTrack ? '' : 'disabled'} />
          <span class="music-time" data-music-dur style="text-align:right;">${Fmt.track(st.duration, 'dur', st.currentTime)}</span>
        </div>
        <div class="music-controls-row">
          <div class="music-transport">
            <button class="btn-icon" data-music-prev title="Previous">${Icons.prev()}</button>
            <button class="play-icon-btn ${st.isPlaying ? 'is-playing' : ''}" data-music-toggle aria-label="${st.isPlaying ? 'Pause' : 'Play'}" title="${st.isPlaying ? 'Pause' : 'Play'}">
              <span class="morph-icon">
                <span class="icon-play">${Icons.play()}</span>
                <span class="icon-pause">${Icons.pause()}</span>
              </span>
            </button>
            <button class="btn-icon" data-music-next title="Next">${Icons.next()}</button>
          </div>
          <div class="music-volume">
            <button class="btn-icon" data-music-mute title="Mute">${st.muted || st.volume === 0 ? Icons.mute() : Icons.volume()}</button>
            <input type="range" class="range-slider" data-music-vol min="0" max="1" step="0.02" value="${st.muted ? 0 : st.volume}" aria-label="Volume" />
          </div>
        </div>
      </div>
    `;
  }

  function bindPlayerControls(root) {
    root.querySelector('[data-music-prev]')?.addEventListener('click', () => skip(-1));
    root.querySelector('[data-music-next]')?.addEventListener('click', () => skip(1));
    root.querySelector('[data-music-toggle]')?.addEventListener('click', () => togglePlay());
    root.querySelector('[data-music-mute]')?.addEventListener('click', () => toggleMute());
    root.querySelector('[data-music-seek]')?.addEventListener('input', (e) => seek(Number(e.target.value)));
    root.querySelector('[data-music-vol]')?.addEventListener('input', (e) => setVolume(Number(e.target.value)));
  }

  function syncPlayerControls(root, st) {
    const title = root.querySelector('[data-music-title]');
    if (!title) return;
    title.textContent = st.currentTrack ? st.currentTrack.name : 'No track selected';
    const cur = root.querySelector('[data-music-cur]');
    const dur = root.querySelector('[data-music-dur]');
    const seekEl = root.querySelector('[data-music-seek]');
    const toggleBtn = root.querySelector('[data-music-toggle]');
    const muteBtn = root.querySelector('[data-music-mute]');
    if (cur) cur.textContent = formatTime(st.currentTime);
    if (dur) dur.textContent = Fmt.track(st.duration, 'dur', st.currentTime);
    if (seekEl) {
      seekEl.disabled = !st.currentTrack;
      seekEl.max = st.duration || 100;
      seekEl.value = st.currentTime || 0;
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-playing', st.isPlaying);
      toggleBtn.setAttribute('aria-label', st.isPlaying ? 'Pause' : 'Play');
      toggleBtn.title = st.isPlaying ? 'Pause' : 'Play';
    }
    if (muteBtn) {
      muteBtn.innerHTML = st.muted || st.volume === 0 ? Icons.mute() : Icons.volume();
    }
  }

  function renderView(container) {
    const st = getState();
    const list = getPlaylistTracks();
    const customPlaylists = playlists.filter((p) => p.id !== 'all');

    container.innerHTML = `
      <div class="view-inner">
        <div class="music-layout">
          <div class="panel">
            <div class="panel-header">
              <div class="panel-title">Playlists</div>
              <button class="btn-icon" id="new-playlist-btn" title="New playlist">${Icons.plus()}</button>
            </div>
            <div style="padding:8px;display:flex;flex-direction:column;gap:2px;">
              ${playlists.map((pl) => `
                <div style="display:flex;align-items:center;gap:4px;">
                  <button class="nav-item ${activePlaylistId === pl.id ? 'active' : ''}" data-pl-id="${pl.id}">
                    <span class="nav-item-label">${TasksModule.escapeHtml(pl.name)}</span>
                    <span class="nav-badge">${pl.id === 'all' ? tracks.length : pl.trackIds.length}</span>
                  </button>
                  ${pl.id !== 'all' ? `<button class="btn-icon" data-del-pl="${pl.id}" title="Delete playlist">${Icons.trash()}</button>` : ''}
                </div>
              `).join('')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:16px;min-width:0;">
            <div class="panel">
              <div class="panel-header">
                <div class="panel-title">Now playing</div>
                <div class="music-upload-actions">
                  ${'webkitdirectory' in HTMLInputElement.prototype ? `<button type="button" class="btn btn-sm" id="music-folder-btn">${Icons.folder()} Add folder</button>
                  <input type="file" id="music-folder-input" webkitdirectory multiple hidden />` : ''}
                  <button type="button" class="btn btn-primary btn-sm" id="music-upload-btn">${Icons.upload()} Upload audio</button>
                  <input type="file" id="music-upload-input" accept="audio/*,.mp3,.wav,.ogg,.opus,.m4a,.aac,.flac" multiple hidden />
                </div>
              </div>
              <div class="panel-body" id="music-view-player">
                ${renderPlayerControlsHtml(st)}
              </div>
              <div class="music-backup">
                ${window.AuthModule?.getUser?.()
                  ? `<label><input type="checkbox" id="music-cloud-toggle" ${window.AssetSync?.cloudMusic() ? 'checked' : ''} /> <span>Keep a copy of my music in my account</span></label>
                     <small>Off: audio stays on this device. On: your library and background track upload to private storage (50 MB per file). Turning it off deletes the cloud copies.</small>`
                  : '<small>Audio is saved in this browser on this device. It is not uploaded.</small>'}
              </div>
            </div>

            <div class="panel">
              <div class="panel-header">
                <div class="panel-title">${TasksModule.escapeHtml(playlists.find((p) => p.id === activePlaylistId)?.name || 'All tracks')}</div>
                <span class="music-upload-actions">
                  <span style="font-size:12px;color:var(--ink-tertiary);">${plural(list.length)}</span>
                  ${activePlaylistId !== 'all' ? '<button type="button" class="btn btn-sm" id="music-rename-pl">Rename</button>' : ''}
                  ${list.length ? '<button type="button" class="btn btn-sm" id="music-play-all">Play all</button>' : ''}
                </span>
              </div>
              <div id="music-track-list">
                ${list.length ? list.map((t) => `
                  <div class="track-row ${currentTrackId === t.id ? 'playing' : ''}" data-track-id="${t.id}">
                    <span style="color:var(--ink-tertiary);display:flex;">${currentTrackId === t.id && isPlaying ? Icons.pause() : Icons.play()}</span>
                    <div class="track-name" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${TasksModule.escapeHtml(t.name)}${t.relPath?.includes('/') ? `<small class="track-folder">${TasksModule.escapeHtml(t.relPath.split('/').slice(0, -1).join(' / '))}</small>` : ''}</div>
                    ${customPlaylists.length && activePlaylistId === 'all' ? `
                      <select class="select" data-add-to-pl="${t.id}" style="width:auto;height:26px;padding:0 6px;font-size:12px;">
                        <option value="">+ Playlist</option>
                        ${customPlaylists.map((p) => `<option value="${p.id}">${TasksModule.escapeHtml(p.name)}</option>`).join('')}
                      </select>
                    ` : ''}
                    ${activePlaylistId !== 'all'
                      ? `<button class="btn-icon" data-remove-from-pl="${t.id}" title="Remove from playlist">${Icons.close()}</button>`
                      : `<button class="btn-icon" data-delete-track="${t.id}" title="Delete track">${Icons.trash()}</button>`
                    }
                  </div>
                `).join('') : '<div class="empty-state">No audio tracks yet. Upload audio files, or add a folder to make a playlist from it.</div>'}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const playerRoot = container.querySelector('#music-view-player');
    bindPlayerControls(playerRoot);

    if (musicViewUnsub) { musicViewUnsub(); musicViewUnsub = null; }
    musicViewUnsub = subscribe((live) => {
      if (!document.body.contains(playerRoot)) {
        if (musicViewUnsub) { musicViewUnsub(); musicViewUnsub = null; }
        return;
      }
      syncPlayerControls(playerRoot, live);
      container.querySelectorAll('.track-row').forEach((row) => {
        const active = live.currentTrack && row.dataset.trackId === live.currentTrack.id;
        row.classList.toggle('playing', Boolean(active));
      });
    });

    const pick = (btn, input, handler) => {
      container.querySelector(btn)?.addEventListener('click', () => container.querySelector(input)?.click());
      container.querySelector(input)?.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files);
        e.target.value = '';
        await handler(files);
        if (App.getRoute() === 'music') renderView(container);
      });
    };
    pick('#music-upload-btn', '#music-upload-input', uploadFiles);
    pick('#music-folder-btn', '#music-folder-input', uploadFolder);
    container.querySelector('#music-cloud-toggle')?.addEventListener('change', async (e) => {
      const box = e.target;
      box.disabled = true;
      if (!(await window.AssetSync.setCloudMusic(box.checked))) box.checked = !box.checked;
      box.disabled = false;
    });
    container.querySelector('#music-play-all')?.addEventListener('click', () => {
      queueId = activePlaylistId;
      if (list[0]) playTrack(list[0].id);
    });
    container.querySelector('#music-rename-pl')?.addEventListener('click', () => {
      const pl = playlists.find((p) => p.id === activePlaylistId);
      if (!pl) return;
      App.openModal({
        title: 'Rename playlist',
        body: `<div class="form-group"><label class="form-label" for="pl-name-input">Playlist name</label><input id="pl-name-input" class="input" type="text" value="${TasksModule.escapeHtml(pl.name)}" /></div>`,
        onConfirm: () => {
          const val = document.getElementById('pl-name-input').value.trim();
          if (!val) return false;
          renamePlaylist(pl.id, val);
          renderView(container);
          return true;
        }
      });
    });

    container.querySelector('#new-playlist-btn')?.addEventListener('click', () => {
      App.openModal({
        title: 'New playlist',
        body: `<div class="form-group"><label class="form-label" for="pl-name-input">Playlist name</label><input id="pl-name-input" class="input" type="text" placeholder="e.g. Deep Focus" /></div>`,
        confirmText: 'Create',
        onConfirm: () => {
          const val = document.getElementById('pl-name-input').value.trim();
          if (!val) return false;
          createPlaylist(val);
          renderView(container);
          return true;
        }
      });
      setTimeout(() => document.getElementById('pl-name-input')?.focus(), 30);
    });

    container.querySelectorAll('[data-pl-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePlaylistId = btn.dataset.plId;
        Storage.set('music_active_playlist', activePlaylistId);
        renderView(container);
      });
    });

    container.querySelectorAll('[data-del-pl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deletePlaylist(btn.dataset.delPl);
        renderView(container);
      });
    });

    container.querySelectorAll('.track-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('select')) return;
        const id = row.dataset.trackId;
        if (currentTrackId === id) togglePlay();
        else { queueId = activePlaylistId; playTrack(id); }
      });
    });

    container.querySelectorAll('[data-add-to-pl]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        if (e.target.value) {
          addTrackToPlaylist(sel.dataset.addToPl, e.target.value);
          e.target.value = '';
        }
      });
    });

    container.querySelectorAll('[data-remove-from-pl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeTrackFromPlaylist(btn.dataset.removeFromPl, activePlaylistId);
        renderView(container);
      });
    });

    container.querySelectorAll('[data-delete-track]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await deleteTrack(btn.dataset.deleteTrack);
        renderView(container);
      });
    });
  }

  return {
    init,
    getState,
    subscribe,
    renderPlayerControlsHtml,
    bindPlayerControls,
    syncPlayerControls,
    renderView
  };
})();
