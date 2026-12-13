window.ThemeEditorModule = (() => {
  const PRESETS = [
    {
      id: 'default-light',
      name: 'Default Light',
      theme: 'light',
      primaryColor: '#2563eb',
      accentColor: '#0d9488',
      bgStyle: 'solid',
      surfaceAlpha: 0.78,
      chromeAlpha: 0.72,
      glassBlur: 16,
      cardRadius: 12
    },
    {
      id: 'midnight-dark',
      name: 'Midnight Dark',
      theme: 'dark',
      primaryColor: '#3b82f6',
      accentColor: '#14b8a6',
      bgStyle: 'slate',
      surfaceAlpha: 0.74,
      chromeAlpha: 0.68,
      glassBlur: 18,
      cardRadius: 12
    },
    {
      id: 'nord-frost',
      name: 'Nord Frost',
      theme: 'dark',
      primaryColor: '#88c0d0',
      accentColor: '#81a1c1',
      bgStyle: 'grid',
      surfaceAlpha: 0.72,
      chromeAlpha: 0.66,
      glassBlur: 20,
      cardRadius: 10
    },
    {
      id: 'warm-paper',
      name: 'Warm Paper',
      theme: 'light',
      primaryColor: '#b45309',
      accentColor: '#0f766e',
      bgStyle: 'warm',
      surfaceAlpha: 0.88,
      chromeAlpha: 0.84,
      glassBlur: 8,
      cardRadius: 8
    },
    {
      id: 'forest-slate',
      name: 'Forest Slate',
      theme: 'dark',
      primaryColor: '#16a34a',
      accentColor: '#0d9488',
      bgStyle: 'dots',
      surfaceAlpha: 0.76,
      chromeAlpha: 0.7,
      glassBlur: 14,
      cardRadius: 12
    },
    {
      id: 'high-contrast',
      name: 'High Contrast',
      theme: 'dark',
      primaryColor: '#f59e0b',
      accentColor: '#38bdf8',
      bgStyle: 'solid',
      surfaceAlpha: 0.96,
      chromeAlpha: 0.96,
      glassBlur: 0,
      cardRadius: 6
    }
  ];

  const FONT_OPTIONS = [
    { label: 'System Sans', value: '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif' },
    { label: 'Geometric Sans', value: '"DM Sans", "Plus Jakarta Sans", "Avenir Next", sans-serif' },
    { label: 'Humanist Sans', value: '"IBM Plex Sans", "Source Sans 3", "Segoe UI", sans-serif' },
    { label: 'Editorial Serif', value: 'Georgia, "Iowan Old Style", "Times New Roman", serif' },
    { label: 'Technical Mono', value: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, monospace' }
  ];

  let savedThemes = Storage.get('saved_themes', []);

  function sanitizeSvg(rawSvg) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg || doc.querySelector('parsererror')) return null;

    // Strip scripts, foreignObject, event handlers, javascript: URLs
    svg.querySelectorAll('script, foreignObject, iframe, object, embed').forEach((n) => n.remove());
    svg.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith('on') || val.startsWith('javascript:') || val.startsWith('data:text/html')) {
          el.removeAttribute(attr.name);
        }
      });
    });
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    return svg.outerHTML;
  }

  function applyExtendedTokens(settings) {
    const root = document.documentElement;
    if (settings.mainFont) root.style.setProperty('--font-sans', settings.mainFont);
    if (settings.monoFont) root.style.setProperty('--font-mono', settings.monoFont);
    if (settings.fontSize) root.style.fontSize = `${settings.fontSize}px`;
    if (settings.lineHeight) root.style.setProperty('--line-height-base', String(settings.lineHeight));
    if (settings.letterSpacing !== undefined) root.style.setProperty('--letter-spacing-base', `${settings.letterSpacing}em`);
    if (settings.sidebarWidth) root.style.setProperty('--sidebar-width', `${settings.sidebarWidth}px`);
    if (settings.iconStroke) root.style.setProperty('--icon-stroke', String(settings.iconStroke));

    // Density & reduced motion
    root.setAttribute('data-density', settings.density || 'comfortable');
    root.setAttribute('data-reduced-motion', settings.reducedMotion ? 'true' : 'false');
    root.setAttribute('data-sidebar-pos', settings.sidebarPos || 'left');
    if (window.LooksModule) LooksModule.apply(settings);
  }

  function saveCurrentTheme(name) {
    const clean = name.trim();
    if (!clean) return;
    const cur = PersonalisationModule.getSettings();
    const themeObj = {
      id: Storage.uid('thm'),
      name: clean,
      theme: cur.theme,
      primaryColor: cur.primaryColor,
      accentColor: cur.accentColor,
      bgStyle: cur.bgStyle,
      surfaceAlpha: cur.surfaceAlpha,
      chromeAlpha: cur.chromeAlpha,
      glassBlur: cur.glassBlur,
      cardRadius: cur.cardRadius,
      mainFont: cur.mainFont,
      density: cur.density
    };
    savedThemes.push(themeObj);
    Storage.set('saved_themes', savedThemes);
    App.toast(`Saved theme "${clean}"`);
  }

  function deleteSavedTheme(id) {
    savedThemes = savedThemes.filter((t) => t.id !== id);
    Storage.set('saved_themes', savedThemes);
  }

  function exportThemeJson() {
    const cur = PersonalisationModule.getSettings();
    const payload = {
      format: 'mellow-theme-v1',
      exportedAt: new Date().toISOString(),
      settings: {
        theme: cur.theme,
        primaryColor: cur.primaryColor,
        accentColor: cur.accentColor,
        bgStyle: cur.bgStyle,
        surfaceAlpha: cur.surfaceAlpha,
        chromeAlpha: cur.chromeAlpha,
        glassBlur: cur.glassBlur,
        cardRadius: cur.cardRadius,
        mainFont: cur.mainFont,
        fontSize: cur.fontSize,
        density: cur.density,
        sidebarWidth: cur.sidebarWidth
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mellow-theme.json';
    a.click();
    URL.revokeObjectURL(url);
    App.toast('Theme exported as JSON');
  }

  function importThemeJson(file, onDone) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || (parsed.format !== 'mellow-theme-v1' && parsed.format !== 'focusdock-theme-v1') || typeof parsed.settings !== 'object') {
          App.toast('Invalid Mellow theme file');
          return;
        }
        const allowed = ['theme', 'primaryColor', 'accentColor', 'bgStyle', 'surfaceAlpha', 'chromeAlpha', 'glassBlur', 'cardRadius', 'mainFont', 'fontSize', 'density', 'sidebarWidth'];
        const clean = {};
        for (const k of allowed) {
          if (parsed.settings[k] !== undefined) clean[k] = parsed.settings[k];
        }
        PersonalisationModule.update(clean);
        App.toast('Theme imported');
        if (onDone) onDone();
      } catch {
        App.toast('Could not parse theme JSON');
      }
    };
    reader.readAsText(file);
  }

  // ---- Custom fonts: blobs persisted in IndexedDB, metadata in settings ----
  const loadedFaces = new Set();

  function fontLabelFor(value) {
    if (!value) return 'System Sans';
    const builtin = FONT_OPTIONS.find((f) => f.value === value);
    if (builtin) return builtin.label;
    const custom = (PersonalisationModule.getSettings().customFonts || []).find((f) => value.includes(`"${f.family}"`));
    return custom ? custom.name : 'Custom';
  }

  async function registerFace(meta, blob) {
    if (loadedFaces.has(meta.family)) return true;
    try {
      const face = new FontFace(meta.family, await blob.arrayBuffer());
      await face.load();
      document.fonts.add(face);
      loadedFaces.add(meta.family);
      return true;
    } catch (err) {
      console.warn('Font register failed', meta.name, err);
      return false;
    }
  }

  async function restoreCustomFonts() {
    const list = PersonalisationModule.getSettings().customFonts || [];
    for (const meta of list) {
      try {
        const rec = await Storage.idbGet('media', `font:${meta.id}`);
        if (rec?.blob) await registerFace(meta, rec.blob);
      } catch { /* ignore */ }
    }
  }

  async function uploadCustomFont(file, onDone) {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { App.toast('Font file is larger than 50 MB'); return; }
    const id = Storage.uid('font');
    const name = file.name.replace(/\.(woff2?|ttf|otf)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Custom font';
    const meta = { id, name, family: `FD Custom ${id}` };
    const ok = await registerFace(meta, file);
    if (!ok) { App.toast('That file could not be read as a font'); return; }
    try {
      await Storage.idbPut('media', { key: `font:${id}`, kind: 'font', blob: file });
    } catch (err) {
      console.error(err);
      App.toast('Font loaded for this session only (storage unavailable)');
    }
    const list = [...(PersonalisationModule.getSettings().customFonts || []), meta];
    PersonalisationModule.update({ customFonts: list, mainFont: `"${meta.family}", sans-serif` });
    App.toast(`Now using ${name}`);
    if (onDone) onDone();
  }

  async function deleteCustomFont(id, onDone) {
    const cur = PersonalisationModule.getSettings();
    const meta = (cur.customFonts || []).find((f) => f.id === id);
    if (!meta) return;
    try { await Storage.idbDelete('media', `font:${id}`); } catch { /* ignore */ }
    const patch = { customFonts: cur.customFonts.filter((f) => f.id !== id) };
    if ((cur.mainFont || '').includes(`"${meta.family}"`)) patch.mainFont = FONT_OPTIONS[0].value;
    PersonalisationModule.update(patch);
    if (onDone) onDone();
  }

  function renderAdvancedPanels(settings) {
    return `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Theme presets & JSON</div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-sm" id="te-save-theme">Save current</button>
            <button class="btn btn-sm" id="te-export-json">Export</button>
            <label class="btn btn-sm" style="cursor:pointer;">
              Import
              <input type="file" id="te-import-json" accept="application/json" style="display:none;" />
            </label>
          </div>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="bg-style-grid">
            ${PRESETS.map((p) => `
              <button class="bg-style-option" data-te-preset="${p.id}">
                <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${p.primaryColor};margin-right:6px;"></span>${p.name}
              </button>
            `).join('')}
          </div>
          ${savedThemes.length ? `
            <div class="form-group">
              <label class="form-label">Saved personal themes</label>
              <div style="display:flex;flex-direction:column;gap:6px;">
                ${savedThemes.map((t) => `
                  <div class="widget-order-row">
                    <button class="btn btn-ghost btn-sm" data-te-apply-saved="${t.id}" style="justify-content:flex-start;flex:1;">
                      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.primaryColor};margin-right:6px;"></span>${TasksModule.escapeHtml(t.name)}
                    </button>
                    <button class="btn-icon" data-te-del-saved="${t.id}" title="Delete">${Icons.trash()}</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>

      <div class="panel">
        <div class="panel-header"><div class="panel-title">Typography & layout</div></div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
          <div class="font-current">
            <div class="font-current-sample" style="font-family:${(settings.mainFont || FONT_OPTIONS[0].value).replace(/"/g, '&quot;')};">Aa</div>
            <div class="font-current-meta">
              <span class="font-current-label">Current font</span>
              <span class="font-current-name" id="te-current-font">${TasksModule.escapeHtml(fontLabelFor(settings.mainFont))}</span>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Main font family</label>
            <select class="select" id="te-main-font">
              <optgroup label="Built-in">
                ${FONT_OPTIONS.map((f) => `<option value='${f.value}' ${settings.mainFont === f.value ? 'selected' : ''}>${f.label}</option>`).join('')}
              </optgroup>
              ${(settings.customFonts || []).length ? `<optgroup label="Uploaded">
                ${settings.customFonts.map((f) => { const v = `"${f.family}", sans-serif`; return `<option value='${v}' ${settings.mainFont === v ? 'selected' : ''}>${TasksModule.escapeHtml(f.name)}</option>`; }).join('')}
              </optgroup>` : ''}
            </select>
          </div>
          ${(settings.customFonts || []).length ? `<div class="font-library">
            ${settings.customFonts.map((f) => `<div class="font-chip ${(settings.mainFont || '').includes(`"${f.family}"`) ? 'active' : ''}">
              <span style="font-family:'${f.family}',sans-serif;">${TasksModule.escapeHtml(f.name)}</span>
              <button class="btn-icon btn-icon-xs" data-te-font-del="${f.id}" title="Remove font" aria-label="Remove font">${Icons.close ? Icons.close() : '&times;'}</button>
            </div>`).join('')}
          </div>` : ''}
          <div class="form-row">
            <div class="form-group">
              <label class="form-label"><span>Font size</span><span id="val-font-size">${settings.fontSize || 14}px</span></label>
              <input type="range" class="range-slider" id="te-font-size" min="12" max="18" step="1" value="${settings.fontSize || 14}" />
            </div>
            <div class="form-group">
              <label class="form-label"><span>Sidebar width</span><span id="val-sidebar-w">${settings.sidebarWidth || 232}px</span></label>
              <input type="range" class="range-slider" id="te-sidebar-w" min="190" max="300" step="4" value="${settings.sidebarWidth || 232}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Interface density</label>
              <select class="select" id="te-density">
                <option value="compact" ${settings.density === 'compact' ? 'selected' : ''}>Compact</option>
                <option value="comfortable" ${!settings.density || settings.density === 'comfortable' ? 'selected' : ''}>Comfortable</option>
                <option value="spacious" ${settings.density === 'spacious' ? 'selected' : ''}>Spacious</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Clock format</label>
              <select class="select" id="te-clock-fmt">
                <option value="24h" ${!settings.clockFormat || settings.clockFormat === '24h' ? 'selected' : ''}>24-hour</option>
                <option value="12h" ${settings.clockFormat === '12h' ? 'selected' : ''}>12-hour (AM/PM)</option>
              </select>
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" id="te-reduced-motion" ${settings.reducedMotion ? 'checked' : ''} />
              Reduced motion
            </label>
            <label class="btn btn-sm" style="cursor:pointer;">
              ${Icons.upload()} Upload custom font
              <input type="file" id="te-font-upload" accept=".woff2,.woff,.ttf,.otf" style="display:none;" />
            </label>
          </div>
        </div>
      </div>
    `;
  }

  function bindAdvancedPanels(container, rerender) {
    container.querySelectorAll('[data-te-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = PRESETS.find((x) => x.id === btn.dataset.tePreset);
        if (p) {
          PersonalisationModule.update(p);
          rerender();
          App.toast(`Applied "${p.name}"`);
        }
      });
    });

    container.querySelector('#te-save-theme')?.addEventListener('click', () => {
      App.openModal({
        title: 'Save personal theme',
        body: `<div class="form-group"><label class="form-label" for="te-name-inp">Theme name</label><input id="te-name-inp" class="input" type="text" placeholder="e.g. My Dark Glass" /></div>`,
        confirmText: 'Save theme',
        onConfirm: () => {
          const val = document.getElementById('te-name-inp').value.trim();
          if (!val) return false;
          saveCurrentTheme(val);
          rerender();
          return true;
        }
      });
    });

    container.querySelectorAll('[data-te-apply-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = savedThemes.find((x) => x.id === btn.dataset.teApplySaved);
        if (t) { PersonalisationModule.update(t); rerender(); App.toast(`Applied "${t.name}"`); }
      });
    });

    container.querySelectorAll('[data-te-del-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteSavedTheme(btn.dataset.teDelSaved);
        rerender();
      });
    });

    container.querySelector('#te-export-json')?.addEventListener('click', exportThemeJson);
    container.querySelector('#te-import-json')?.addEventListener('change', (e) => {
      if (e.target.files[0]) importThemeJson(e.target.files[0], rerender);
    });

    container.querySelector('#te-main-font')?.addEventListener('change', (e) => {
      PersonalisationModule.update({ mainFont: e.target.value });
      rerender();
    });
    container.querySelectorAll('[data-te-font-del]').forEach((btn) => {
      btn.addEventListener('click', () => deleteCustomFont(btn.dataset.teFontDel, rerender));
    });
    container.querySelector('#te-font-size')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-font-size').textContent = `${v}px`;
      PersonalisationModule.update({ fontSize: v });
    });
    container.querySelector('#te-sidebar-w')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      container.querySelector('#val-sidebar-w').textContent = `${v}px`;
      PersonalisationModule.update({ sidebarWidth: v });
    });
    container.querySelector('#te-density')?.addEventListener('change', (e) => {
      PersonalisationModule.update({ density: e.target.value });
    });
    container.querySelector('#te-clock-fmt')?.addEventListener('change', (e) => {
      PersonalisationModule.update({ clockFormat: e.target.value, looks: { ...(PersonalisationModule.getSettings().looks || {}), timeFormat: e.target.value } });
    });
    container.querySelector('#te-reduced-motion')?.addEventListener('change', (e) => {
      PersonalisationModule.update({ reducedMotion: e.target.checked });
    });
    container.querySelector('#te-font-upload')?.addEventListener('change', (e) => {
      if (e.target.files[0]) uploadCustomFont(e.target.files[0], rerender);
    });
  }

  return {
    PRESETS,
    sanitizeSvg,
    applyExtendedTokens,
    renderAdvancedPanels,
    bindAdvancedPanels,
    restoreCustomFonts,
    fontLabelFor
  };
})();
