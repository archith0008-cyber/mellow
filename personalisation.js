window.PersonalisationModule = (() => {
  function getDefaultFavicon() {
    const logoSrc = document.querySelector('.lp-logo img')?.getAttribute('src');
    if (logoSrc && logoSrc.startsWith('data:')) return logoSrc;
    if (!/^(blob|data):/i.test(window.location.protocol)) return 'logo-white.png';
    return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230b0e15'/%3E%3Ccircle cx='16' cy='16' r='6' fill='none' stroke='white' stroke-width='2.5'/%3E%3C/svg%3E";
  }

  const PRESET_LAYOUTS = {
    balanced: {
      clock:      { x: 0, y: 0, w: 4, h: 5 },
      timer:      { x: 4, y: 0, w: 8, h: 5 },
      tasks:      { x: 0, y: 5, w: 4, h: 6 },
      schedule:   { x: 4, y: 5, w: 8, h: 5 },
      alarms:     { x: 4, y: 10, w: 4, h: 6 },
      calculator: { x: 8, y: 10, w: 4, h: 6 },
      music:      { x: 0, y: 16, w: 12, h: 6 }
    },
    focus: {
      timer:      { x: 0, y: 0, w: 8, h: 5 },
      clock:      { x: 8, y: 0, w: 4, h: 5 },
      music:      { x: 8, y: 5, w: 4, h: 5 },
      tasks:      { x: 0, y: 5, w: 8, h: 5 },
      alarms:     { x: 0, y: 10, w: 4, h: 6 },
      calculator: { x: 4, y: 10, w: 4, h: 6 },
      schedule:   { x: 0, y: 16, w: 12, h: 5 }
    },
    compact: {
      clock:      { x: 0, y: 0, w: 4, h: 4 },
      timer:      { x: 4, y: 0, w: 4, h: 5 },
      music:      { x: 8, y: 0, w: 4, h: 4 },
      tasks:      { x: 0, y: 5, w: 6, h: 5 },
      schedule:   { x: 6, y: 5, w: 6, h: 5 },
      alarms:     { x: 0, y: 10, w: 6, h: 6 },
      calculator: { x: 6, y: 10, w: 6, h: 6 }
    },
    wide: {
      clock:      { x: 0, y: 0, w: 12, h: 4 },
      timer:      { x: 0, y: 4, w: 12, h: 5 },
      tasks:      { x: 0, y: 9, w: 12, h: 5 },
      schedule:   { x: 0, y: 14, w: 12, h: 5 },
      alarms:     { x: 0, y: 19, w: 12, h: 6 },
      calculator: { x: 0, y: 25, w: 12, h: 6 },
      music:      { x: 0, y: 31, w: 12, h: 5 }
    }
  };

  const DEFAULT_SETTINGS = {
    theme: 'light',
    primaryColor: '#2563eb',
    accentColor: '#0d9488',
    player: null,
    bgStyle: 'glow',
    surfaceAlpha: 0.5,
    chromeAlpha: 0.42,
    glassBlur: 28,
    wallpaperOpacity: 0.85,
    cardRadius: 22,
    keyboardSounds: true,
    keyboardVolume: 0.7,
    bgMusicEnabled: true,
    bgMusicVolume: 0.35,
    bgMusicName: '',
    layoutPreset: 'balanced',
    widgets: [
      { id: 'clock', label: 'Date & clock', visible: true, ...PRESET_LAYOUTS.balanced.clock },
      { id: 'timer', label: 'Focus timer', visible: true, ...PRESET_LAYOUTS.balanced.timer },
      { id: 'tasks', label: "Today's tasks", visible: true, ...PRESET_LAYOUTS.balanced.tasks },
      { id: 'schedule', label: 'Upcoming schedule', visible: true, ...PRESET_LAYOUTS.balanced.schedule },
      { id: 'alarms', label: 'Alarms', visible: true, ...PRESET_LAYOUTS.balanced.alarms },
      { id: 'calculator', label: 'Calculator', visible: true, ...PRESET_LAYOUTS.balanced.calculator },
      { id: 'music', label: 'Music player', visible: true, ...PRESET_LAYOUTS.balanced.music }
    ]
  };

  const PRIMARY_PRESETS = ['#2563eb', '#0f766e', '#16a34a', '#d97706', '#dc2626', '#475569'];
  const ACCENT_PRESETS = ['#0d9488', '#2563eb', '#059669', '#ea580c', '#e11d48', '#64748b'];

  let settings = mergeDefaults(Storage.get('settings', DEFAULT_SETTINGS));
  let wallpaperUrl = null;
  let wallpaperKind = null; // 'image' | 'video' | null
  const DEFAULT_BGM_URL = 'default-music.mp3';
  const DEFAULT_BGM_NAME = 'Study by Leberch (default)';
  let bgMusicUrl = null;
  let bgIsDefault = false;
  let bgAutoPaused = false;
  let bgAudio = null;
  let bgGestureBound = false;
  let bgLoadedUrl = null; // what the element currently holds (el.src is absolute, so never compare against it)
  let bgUserPaused = false;

  function ensureBgAudio() {
    if (!bgAudio) {
      bgAudio = document.getElementById('mellow-bg-audio') || document.createElement('audio');
      bgAudio.id = 'mellow-bg-audio';
      bgAudio.loop = true;
      bgAudio.preload = 'auto';
      bgAudio.style.display = 'none';
      if (!bgAudio.parentNode) document.body.appendChild(bgAudio);
    }
    bgAudio.volume = Math.max(0, Math.min(1, settings.bgMusicVolume ?? 0.35));
    return bgAudio;
  }

  // Safe to call at any time: never reloads the current track and never overrides a manual pause.
  function startBgMusic() {
    if (!bgMusicUrl || settings.bgMusicEnabled === false || bgUserPaused) return;
    const el = ensureBgAudio();
    if (bgLoadedUrl !== bgMusicUrl) { el.src = bgMusicUrl; bgLoadedUrl = bgMusicUrl; }
    if (!el.paused) return;
    if (otherAudioPlaying()) { bgAutoPaused = true; return; }
    el.volume = Math.max(0, Math.min(1, settings.bgMusicVolume ?? 0.35));
    el.play().catch(() => {
      if (bgGestureBound) return;
      bgGestureBound = true;
      const unlock = () => {
        bgGestureBound = false;
        if (bgMusicUrl && settings.bgMusicEnabled !== false && !bgUserPaused && !otherAudioPlaying()) {
          el.play().catch(() => {});
        }
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: true, passive: true });
      window.addEventListener('keydown', unlock, { once: true, passive: true });
    });
  }

  function pauseBgMusic() {
    bgAutoPaused = false;
    bgUserPaused = true;
    if (bgAudio) bgAudio.pause();
  }

  // Background music steps aside automatically: when Mellow's own player (or any other audio on this page)
  // starts, and when you leave this tab or window. It resumes afterwards only if it was paused automatically.
  // Browsers cannot see audio playing in other tabs or apps, so leaving Mellow is how that case is handled;
  // if your phone or another app takes over audio, the system pauses it and it stays paused until you resume it.
  function autoPauseBgMusic() {
    if (bgAudio && !bgAudio.paused) { bgAudio.pause(); bgAutoPaused = true; }
  }
  function autoResumeBgMusic() {
    if (!bgAutoPaused || settings.bgMusicEnabled === false) return;
    if (otherAudioPlaying()) return;
    bgAutoPaused = false;
    startBgMusic();
  }
  // Muted media (the video wallpaper) is not competing audio. The library player is not in the DOM.
  function otherAudioPlaying() {
    return Boolean(window.MusicModule?.getState?.().isPlaying)
      || [...document.querySelectorAll('audio, video')].some((m) => m !== bgAudio && !m.muted && !m.paused && !m.ended);
  }
  function bindBgAutoPause() {
    document.addEventListener('play', (e) => { if (bgAudio && e.target !== bgAudio && /^(AUDIO|VIDEO)$/.test(e.target.tagName) && !e.target.muted) autoPauseBgMusic(); }, true);
    const maybeResume = (e) => { if (e.target !== bgAudio) setTimeout(autoResumeBgMusic, 150); };
    document.addEventListener('pause', maybeResume, true);
    document.addEventListener('ended', maybeResume, true);
    const leave = () => { if (settings.bgMusicPauseAway !== false) autoPauseBgMusic(); };
    const back = () => { if (document.visibilityState === 'visible') autoResumeBgMusic(); };
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? leave() : back()));
    window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) leave(); }, 250));
    window.addEventListener('focus', back);
  }
  bindBgAutoPause();

  async function setBgMusic(file) {
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(file.name)) {
      App.toast('Please select an audio file');
      return;
    }
    try {
      const rec = { key: 'bg_music', name: file.name, blob: file };
      await Storage.idbPut('media', rec);
      loadedMedia.bgm = mediaSig(rec);
      if (bgMusicUrl && !bgIsDefault) URL.revokeObjectURL(bgMusicUrl);
      bgMusicUrl = URL.createObjectURL(file);
      bgIsDefault = false;
      bgUserPaused = false;
      update({ bgMusicName: file.name, bgMusicEnabled: true });
      startBgMusic();
      App.toast(`Background music set: ${file.name}`);
    } catch (err) {
      console.error('Background music save failed:', err);
      App.toast('Could not save background music');
    }
  }

  async function clearBgMusic() {
    // Go back to the bundled default track.
    await Storage.idbDelete('media', 'bg_music');
    loadedMedia.bgm = '';
    if (bgMusicUrl && !bgIsDefault) URL.revokeObjectURL(bgMusicUrl);
    bgMusicUrl = DEFAULT_BGM_URL;
    bgIsDefault = true;
    update({ bgMusicName: '' });
    if (settings.bgMusicEnabled !== false) startBgMusic();
    App.toast('Using the default track');
  }

  function mergeDefaults(saved) {
    const merged = { ...DEFAULT_SETTINGS, ...saved };
    if (!saved.glassV2) {
      // One-time move to the translucent look.
      Object.assign(merged, { glassV2: true, bgStyle: 'glow', surfaceAlpha: 0.5, chromeAlpha: 0.42, glassBlur: 28, cardRadius: 22 });
      merged.looks = { sidebarStyle: 'floating', navActive: 'tint', ...(saved.looks || {}) };
      if (Array.isArray(merged.widgets)) merged.widgets = merged.widgets.map((w) => (w.id === 'music' ? { ...w, h: Math.max(w.h || 0, 6) } : w));
    }
    if (!Array.isArray(merged.widgets) || !merged.widgets.length) {
      merged.widgets = structuredClone(DEFAULT_SETTINGS.widgets);
    } else {
      const base = PRESET_LAYOUTS.balanced;
      merged.widgets = merged.widgets.map((w) => ({
        ...(base[w.id] || { x: 0, y: 0, w: 6, h: 4 }),
        ...w
      }));
      DEFAULT_SETTINGS.widgets.forEach((dw) => {
        if (!merged.widgets.some((w) => w.id === dw.id)) {
          merged.widgets.push({ ...dw });
        }
      });
    }
    return merged;
  }

  function getSettings() {
    return settings;
  }

  function save() {
    Storage.set('settings', settings);
  }

  function isValidHex(hex) {
    return /^#[0-9a-fA-F]{6}$/.test(hex);
  }

  function darkenHex(hex, amount = 0.14) {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.round(((num >> 16) & 255) * (1 - amount)));
    const g = Math.max(0, Math.round(((num >> 8) & 255) * (1 - amount)));
    const b = Math.max(0, Math.round((num & 255) * (1 - amount)));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  function hexToRgba(hex, alpha) {
    const num = parseInt(hex.slice(1), 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function updateFavicon(url) {
    let link = document.getElementById('app-favicon');
    if (!link) {
      link = document.createElement('link');
      link.id = 'app-favicon';
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    if (!url) { const def = getDefaultFavicon(); link.type = def.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png'; link.href = def; return; }
    // Always render as a circle, cropping non-round images (cover fit).
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 128, c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d');
        ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
        link.type = 'image/png';
        link.href = c.toDataURL('image/png');
      } catch { link.href = url; }
    };
    img.onerror = () => { link.href = getDefaultFavicon(); };
    img.src = url;
  }

  function applySettings() {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);

    if (isValidHex(settings.primaryColor)) {
      root.style.setProperty('--color-primary', settings.primaryColor);
      root.style.setProperty('--color-primary-hover', darkenHex(settings.primaryColor, 0.14));
      root.style.setProperty('--color-primary-soft', hexToRgba(settings.primaryColor, settings.theme === 'dark' ? 0.22 : 0.14));
    }

    if (isValidHex(settings.accentColor)) {
      root.style.setProperty('--color-accent', settings.accentColor);
      root.style.setProperty('--color-accent-soft', hexToRgba(settings.accentColor, settings.theme === 'dark' ? 0.22 : 0.15));
    }

    root.style.setProperty('--surface-alpha', String(settings.surfaceAlpha ?? 0.74));
    root.style.setProperty('--chrome-alpha', String(settings.chromeAlpha ?? 0.68));
    root.style.setProperty('--glass-blur', `${settings.glassBlur ?? 16}px`);
    root.style.setProperty('--wallpaper-opacity', String(settings.wallpaperOpacity ?? 0.85));
    root.style.setProperty('--radius-md', `${settings.cardRadius ?? 12}px`);

    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.setAttribute('data-bg', settings.bgStyle || 'solid');
    }

    const wpLayer = document.getElementById('wallpaper-layer');
    const wpVideo = document.getElementById('wallpaper-video');
    if (wpLayer && wpVideo) {
      if (wallpaperUrl && wallpaperKind === 'video') {
        wpLayer.classList.remove('active');
        wpLayer.style.backgroundImage = '';
        if (wpVideo.src !== wallpaperUrl) {
          wpVideo.src = wallpaperUrl;
          wpVideo.play().catch(() => {});
        }
        wpVideo.classList.add('active');
      } else if (wallpaperUrl) {
        wpVideo.pause();
        wpVideo.removeAttribute('src');
        wpVideo.classList.remove('active');
        wpLayer.style.backgroundImage = `url("${wallpaperUrl}")`;
        wpLayer.classList.add('active');
      } else {
        wpVideo.pause();
        wpVideo.removeAttribute('src');
        wpVideo.classList.remove('active');
        wpLayer.style.backgroundImage = '';
        wpLayer.classList.remove('active');
      }
    }

    if (window.ThemeEditorModule) {
      ThemeEditorModule.applyExtendedTokens(settings);
    }
  }

  let loadedMedia = {};
  const mediaSig = (r) => (r && r.blob ? `${r.blob.size}:${r.blob.type}:${r.name || ''}:${r.updatedAt || 0}` : '');

  async function initMedia() {
    try {
      const wp = await Storage.idbGet('media', 'wallpaper');
      if (mediaSig(wp) !== (loadedMedia.wp || '')) {
        loadedMedia.wp = mediaSig(wp);
        if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
        wallpaperUrl = wp?.blob ? URL.createObjectURL(wp.blob) : null;
        wallpaperKind = wp?.blob ? (wp.kind || (wp.blob.type?.startsWith('video/') ? 'video' : 'image')) : null;
      }
      const bgm = await Storage.idbGet('media', 'bg_music');
      if (mediaSig(bgm) !== (loadedMedia.bgm ?? null)) {
        loadedMedia.bgm = mediaSig(bgm);
        if (bgm?.blob) {
          bgMusicUrl = URL.createObjectURL(bgm.blob);
          bgIsDefault = false;
          if (!settings.bgMusicName && bgm.name) settings.bgMusicName = bgm.name;
        } else {
          bgMusicUrl = DEFAULT_BGM_URL;
          bgIsDefault = true;
        }
      }
      // Remove any legacy custom-logo blob left by older versions.
      await Storage.idbDelete('media', 'logo').catch(() => {});
    } catch (err) {
      console.error('Failed to load stored media:', err);
    }
    if (window.ThemeEditorModule?.restoreCustomFonts) {
      await ThemeEditorModule.restoreCustomFonts();
    }
    applySettings();
    if (bgMusicUrl && settings.bgMusicEnabled !== false) startBgMusic();
  }

  async function setWallpaper(file) {
    if (!file) return;
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|ogg)$/i.test(file.name);
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      App.toast('Please select an image or video file');
      return;
    }
    const maxBytes = isVideo ? 1024 * 1024 * 1024 : 200 * 1024 * 1024;
    if (file.size > maxBytes) {
      App.toast(`File too large (max ${isVideo ? '1 GB' : '200 MB'})`);
      return;
    }
    try {
      const kind = isVideo ? 'video' : 'image';
      const rec = { key: 'wallpaper', kind, blob: file };
      await Storage.idbPut('media', rec);
      loadedMedia.wp = mediaSig(rec);
      if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
      wallpaperUrl = URL.createObjectURL(file);
      wallpaperKind = kind;
      applySettings();
      App.toast(isVideo ? 'Video wallpaper applied' : 'Image wallpaper applied');
    } catch (err) {
      console.error('Wallpaper save failed:', err);
      App.toast('Could not save wallpaper (browser storage quota exceeded)');
    }
  }

  async function clearWallpaper() {
    await Storage.idbDelete('media', 'wallpaper');
    loadedMedia.wp = '';
    if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
    wallpaperUrl = null;
    wallpaperKind = null;
    applySettings();
    App.toast('Wallpaper removed');
  }

  function update(partial) {
    const wasEnabled = settings.bgMusicEnabled !== false;
    settings = { ...settings, ...partial };
    save();
    applySettings();
    // Appearance changes must not touch playback. Only react when the music settings themselves change.
    if (bgAudio) bgAudio.volume = Math.max(0, Math.min(1, settings.bgMusicVolume ?? 0.35));
    const enabled = settings.bgMusicEnabled !== false;
    if (enabled && !wasEnabled) { bgUserPaused = false; startBgMusic(); }
    else if (!enabled && wasEnabled && bgAudio) { bgAutoPaused = false; bgAudio.pause(); }
  }

  function toggleTheme() {
    update({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  }

  function applyLayoutPreset(presetName) {
    const map = PRESET_LAYOUTS[presetName];
    if (!map) return;
    settings.layoutPreset = presetName;
    settings.widgets = settings.widgets.map((w) => ({
      ...w,
      ...(map[w.id] || {})
    }));
    save();
  }

  function updateWidgetRect(id, rect) {
    settings.widgets = settings.widgets.map((w) => (w.id === id ? { ...w, ...rect } : w));
    save();
  }

  // Batch update: { id: {x,y,w,h}, ... }
  function setWidgetRects(map) {
    settings.widgets = settings.widgets.map((w) => (map[w.id] ? { ...w, ...map[w.id] } : w));
    save();
  }

  function toggleWidget(id) {
    settings.widgets = settings.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    save();
  }

  function renderView(container) {
    const customTabs = CustomTabsModule.getAll();

    container.innerHTML = `
      <div class="view-inner">
        <div class="settings-grid">
          <div class="panel">
            <div class="panel-header"><div class="panel-title">Appearance & colors</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">
              <div class="form-group">
                <label class="form-label">Theme</label>
                <div class="segmented">
                  <button class="segmented-btn ${settings.theme === 'light' ? 'active' : ''}" data-set-theme="light">Light</button>
                  <button class="segmented-btn ${settings.theme === 'dark' ? 'active' : ''}" data-set-theme="dark">Dark</button>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Primary color (HEX)</label>
                <div class="color-field">
                  <input type="color" class="color-swatch-input" id="set-primary-picker" value="${settings.primaryColor}" />
                  <input type="text" class="input" id="set-primary-hex" value="${settings.primaryColor}" maxlength="7" style="font-family:var(--font-mono);" />
                </div>
                <div class="preset-swatches">
                  ${PRIMARY_PRESETS.map((hex) => `<button class="preset-swatch ${settings.primaryColor.toLowerCase() === hex ? 'active' : ''}" data-primary-preset="${hex}" style="background:${hex};" title="${hex}"></button>`).join('')}
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Accent color (HEX)</label>
                <div class="color-field">
                  <input type="color" class="color-swatch-input" id="set-accent-picker" value="${settings.accentColor}" />
                  <input type="text" class="input" id="set-accent-hex" value="${settings.accentColor}" maxlength="7" style="font-family:var(--font-mono);" />
                </div>
                <div class="preset-swatches">
                  ${ACCENT_PRESETS.map((hex) => `<button class="preset-swatch ${settings.accentColor.toLowerCase() === hex ? 'active' : ''}" data-accent-preset="${hex}" style="background:${hex};" title="${hex}"></button>`).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><div class="panel-title">Translucency & opacity</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
              <div class="form-group">
                <label class="form-label"><span>Card opacity</span><span id="val-surface-alpha">${Math.round((settings.surfaceAlpha ?? 0.74) * 100)}%</span></label>
                <input type="range" class="range-slider" id="set-surface-alpha" min="0.15" max="1" step="0.02" value="${settings.surfaceAlpha ?? 0.74}" />
              </div>

              <div class="form-group">
                <label class="form-label"><span>Sidebar & topbar opacity</span><span id="val-chrome-alpha">${Math.round((settings.chromeAlpha ?? 0.68) * 100)}%</span></label>
                <input type="range" class="range-slider" id="set-chrome-alpha" min="0.15" max="1" step="0.02" value="${settings.chromeAlpha ?? 0.68}" />
              </div>

              <div class="form-group">
                <label class="form-label"><span>Glass blur</span><span id="val-glass-blur">${settings.glassBlur ?? 16}px</span></label>
                <input type="range" class="range-slider" id="set-glass-blur" min="0" max="32" step="1" value="${settings.glassBlur ?? 16}" />
              </div>

              <div class="form-group">
                <label class="form-label"><span>Card corner radius</span><span id="val-card-radius">${settings.cardRadius ?? 12}px</span></label>
                <input type="range" class="range-slider" id="set-card-radius" min="4" max="22" step="1" value="${settings.cardRadius ?? 12}" />
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><div class="panel-title">Wallpaper (image or video)</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">
              <div class="form-group">
                <label class="form-label">Built-in background style</label>
                <div class="bg-style-grid">
                  ${[
                    ['solid', 'Solid'],
                    ['grid', 'Subtle grid'],
                    ['dots', 'Fine dots'],
                    ['warm', 'Warm paper'],
                    ['glow', 'Glow'],
                    ['slate', 'Cool slate']
                  ].map(([id, label]) => `
                    <button class="bg-style-option ${settings.bgStyle === id ? 'active' : ''}" data-bg-style="${id}">${label}</button>
                  `).join('')}
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Custom wallpaper (Image or MP4/WebM video)</label>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <label class="btn btn-sm" style="cursor:pointer;">
                    ${Icons.upload()} Upload image / video
                    <input type="file" id="set-wallpaper-input" accept="image/*,video/mp4,video/webm,video/ogg" style="display:none;" />
                  </label>
                  ${wallpaperUrl ? `<button class="btn btn-danger btn-sm" id="set-wallpaper-clear">Remove ${wallpaperKind || 'wallpaper'}</button>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:10px;margin-top:6px;">
                  <span style="font-size:12px;color:var(--ink-tertiary);">Opacity</span>
                  <input type="range" class="range-slider" id="set-wp-opacity" min="0.1" max="1" step="0.05" value="${settings.wallpaperOpacity ?? 0.85}" />
                </div>
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><div class="panel-title">Dashboard grid & widgets</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
              <div class="form-group">
                <label class="form-label">Snap layout preset</label>
                <div class="segmented" style="flex-wrap:wrap;">
                  ${['balanced', 'focus', 'compact', 'wide'].map((p) => `
                    <button class="segmented-btn ${settings.layoutPreset === p ? 'active' : ''}" data-layout-preset="${p}">${p[0].toUpperCase() + p.slice(1)}</button>
                  `).join('')}
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Visible widgets (drag & resize freely on Home)</label>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  ${settings.widgets.map((w) => `
                    <div class="widget-order-row">
                      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">
                        <input type="checkbox" data-toggle-widget="${w.id}" ${w.visible ? 'checked' : ''} />
                        <span>${w.label}</span>
                      </label>
                      <span style="font-size:11.5px;font-family:var(--font-mono);color:var(--ink-tertiary);">${w.w}×${w.h}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><div class="panel-title">Sounds &amp; background music</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">
              <div class="form-group">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div>
                    <div class="form-label" style="margin:0;">Keyboard sounds (NK Cream)</div>
                    <div style="font-size:11.5px;color:var(--ink-tertiary);">Mechanical keystroke audio across the workspace</div>
                  </div>
                  <button type="button" class="switch ${settings.keyboardSounds !== false ? 'on' : ''}" id="set-kb-sounds" aria-label="Toggle keyboard sounds"><i></i></button>
                </div>
                <div style="display:flex;align-items:center;gap:10px;margin-top:10px;">
                  <span style="font-size:12px;color:var(--ink-tertiary);">Volume</span>
                  <input type="range" class="range-slider" id="set-kb-vol" min="0" max="1" step="0.05" value="${settings.keyboardVolume ?? 0.7}" />
                  <button type="button" class="btn btn-sm" id="set-kb-test">Test</button>
                </div>
              </div>

              <div style="border-top:1px solid var(--border-subtle);padding-top:14px;display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div>
                    <div class="form-label" style="margin:0;">Background music</div>
                    <div style="font-size:11.5px;color:var(--ink-tertiary);">Plays softly in the background. Pauses by itself when other audio starts or you leave Mellow</div>
                  </div>
                  <button type="button" class="switch ${settings.bgMusicEnabled !== false ? 'on' : ''}" id="set-bg-music-enabled" aria-label="Toggle background music"><i></i></button>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <label class="btn btn-sm" style="cursor:pointer;">
                    ${Icons.upload()} Change music
                    <input type="file" id="set-bg-music-input" accept="audio/*" style="display:none;" />
                  </label>
                  ${bgMusicUrl ? `<button type="button" class="btn btn-sm" id="set-bg-music-play">${bgAudio && !bgAudio.paused ? 'Pause' : 'Play'}</button>` : ''}
                  ${!bgIsDefault ? `<button type="button" class="btn btn-sm" id="set-bg-music-clear">Use default track</button>` : ''}
                </div>
                ${(bgIsDefault || settings.bgMusicName) ? `<div style="font-size:12px;color:var(--ink-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Current track: <b>${TasksModule.escapeHtml(bgIsDefault ? DEFAULT_BGM_NAME : settings.bgMusicName)}</b></div>` : '<div style="font-size:12px;color:var(--ink-tertiary);">No background track uploaded yet.</div>'}
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <span style="font-size:12px;color:var(--ink-secondary);">Pause when I leave Mellow</span>
                  <button type="button" class="switch ${settings.bgMusicPauseAway !== false ? 'on' : ''}" id="set-bg-music-away" aria-label="Pause background music when leaving Mellow"><i></i></button>
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="font-size:12px;color:var(--ink-tertiary);">Volume</span>
                  <input type="range" class="range-slider" id="set-bg-music-vol" min="0" max="1" step="0.02" value="${settings.bgMusicVolume ?? 0.35}" />
                </div>
              </div>
            </div>
          </div>

          ${window.ThemeEditorModule ? ThemeEditorModule.renderAdvancedPanels(settings) : ''}
          ${window.LooksModule ? LooksModule.render() : ''}
        </div>
      </div>
    `;

    // Theme
    container.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        update({ theme: btn.dataset.setTheme });
        renderView(container);
      });
    });

    // Primary color
    const pPicker = container.querySelector('#set-primary-picker');
    const pHex = container.querySelector('#set-primary-hex');
    pPicker?.addEventListener('input', (e) => {
      pHex.value = e.target.value;
      update({ primaryColor: e.target.value });
    });
    pHex?.addEventListener('change', (e) => {
      const val = e.target.value.trim();
      if (isValidHex(val)) { pPicker.value = val; update({ primaryColor: val }); }
      else pHex.value = settings.primaryColor;
    });
    container.querySelectorAll('[data-primary-preset]').forEach((btn) => {
      btn.addEventListener('click', () => { update({ primaryColor: btn.dataset.primaryPreset }); renderView(container); });
    });

    // Accent color
    const aPicker = container.querySelector('#set-accent-picker');
    const aHex = container.querySelector('#set-accent-hex');
    aPicker?.addEventListener('input', (e) => {
      aHex.value = e.target.value;
      update({ accentColor: e.target.value });
    });
    aHex?.addEventListener('change', (e) => {
      const val = e.target.value.trim();
      if (isValidHex(val)) { aPicker.value = val; update({ accentColor: val }); }
      else aHex.value = settings.accentColor;
    });
    container.querySelectorAll('[data-accent-preset]').forEach((btn) => {
      btn.addEventListener('click', () => { update({ accentColor: btn.dataset.accentPreset }); renderView(container); });
    });

    // Opacity & Glass sliders
    container.querySelector('#set-surface-alpha')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-surface-alpha').textContent = `${Math.round(v * 100)}%`;
      update({ surfaceAlpha: v });
    });
    container.querySelector('#set-chrome-alpha')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-chrome-alpha').textContent = `${Math.round(v * 100)}%`;
      update({ chromeAlpha: v });
    });
    container.querySelector('#set-glass-blur')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-glass-blur').textContent = `${v}px`;
      update({ glassBlur: v });
    });
    container.querySelector('#set-card-radius')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-card-radius').textContent = `${v}px`;
      update({ cardRadius: v });
    });

    // Background style
    container.querySelectorAll('[data-bg-style]').forEach((btn) => {
      btn.addEventListener('click', () => { update({ bgStyle: btn.dataset.bgStyle }); renderView(container); });
    });

    // Wallpaper
    container.querySelector('#set-wallpaper-input')?.addEventListener('change', async (e) => {
      if (e.target.files[0]) { await setWallpaper(e.target.files[0]); renderView(container); }
    });
    container.querySelector('#set-wallpaper-clear')?.addEventListener('click', async () => {
      await clearWallpaper(); renderView(container);
    });
    container.querySelector('#set-wp-opacity')?.addEventListener('input', (e) => {
      update({ wallpaperOpacity: Number(e.target.value) });
    });

    // Layout preset
    container.querySelectorAll('[data-layout-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyLayoutPreset(btn.dataset.layoutPreset);
        renderView(container);
        App.toast(`Applied ${btn.dataset.layoutPreset} layout`);
      });
    });

    // Keyboard sounds & background music
    container.querySelector('#set-kb-sounds')?.addEventListener('click', (e) => {
      const next = settings.keyboardSounds === false;
      e.currentTarget.classList.toggle('on', next);
      update({ keyboardSounds: next });
      App.toast(next ? 'Keyboard sounds enabled' : 'Keyboard sounds muted');
    });
    container.querySelector('#set-kb-vol')?.addEventListener('input', (e) => {
      update({ keyboardVolume: Number(e.target.value) });
    });
    container.querySelector('#set-kb-test')?.addEventListener('click', () => {
      if (window.KeyboardSoundModule) KeyboardSoundModule.preview();
    });

    container.querySelector('#set-bg-music-enabled')?.addEventListener('click', (e) => {
      const next = settings.bgMusicEnabled === false;
      e.currentTarget.classList.toggle('on', next);
      update({ bgMusicEnabled: next });
      if (next && bgMusicUrl) startBgMusic();
      else pauseBgMusic();
    });
    container.querySelector('#set-bg-music-away')?.addEventListener('click', (e) => {
      const next = settings.bgMusicPauseAway === false;
      e.currentTarget.classList.toggle('on', next);
      update({ bgMusicPauseAway: next });
    });
    container.querySelector('#set-bg-music-input')?.addEventListener('change', async (e) => {
      if (e.target.files[0]) { await setBgMusic(e.target.files[0]); renderView(container); }
    });
    container.querySelector('#set-bg-music-play')?.addEventListener('click', () => {
      const el = ensureBgAudio();
      if (el.paused) { bgUserPaused = false; startBgMusic(); }
      else pauseBgMusic();
      renderView(container);
    });
    container.querySelector('#set-bg-music-clear')?.addEventListener('click', async () => {
      await clearBgMusic();
      renderView(container);
    });
    container.querySelector('#set-bg-music-vol')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      update({ bgMusicVolume: v });
      if (bgAudio) bgAudio.volume = v;
    });

    // Widgets
    container.querySelectorAll('[data-toggle-widget]').forEach((chk) => {
      chk.addEventListener('change', () => toggleWidget(chk.dataset.toggleWidget));
    });

    // Advanced Theme Editor bindings
    if (window.ThemeEditorModule) {
      ThemeEditorModule.bindAdvancedPanels(container, () => renderView(container));
      if (window.LooksModule) { LooksModule.bind(container, () => renderView(container)); LooksModule.layoutGrid(container); }
    }

    // Custom tabs
    container.querySelectorAll('[data-rename-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = CustomTabsModule.getById(btn.dataset.renameTab);
        if (tab) CustomTabsModule.openRenameTabModal(tab);
      });
    });
    container.querySelectorAll('[data-delete-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        CustomTabsModule.deleteTab(btn.dataset.deleteTab);
        renderView(container);
        App.toast('Tab deleted');
      });
    });
  }

  return {
    getSettings,
    update,
    applySettings,
    initMedia,
    autoPauseBgMusic,
    autoResumeBgMusic,
    updateFavicon,
    startBgMusic,
    pauseBgMusic,
    toggleTheme,
    updateWidgetRect,
    setWidgetRects,
    applyLayoutPreset,
    renderView
  };
})();
