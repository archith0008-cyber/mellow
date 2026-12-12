// Extended appearance controls. Declarative: each control maps to a data-attribute or CSS variable.
window.LooksModule = (() => {
  const GROUPS = [
    { title: 'Formats', controls: [
      { k: 'timeFormat', label: 'Time', t: 'select', d: '24h', o: [['24h', '24-hour (14:30)'], ['12h', '12-hour (2:30 PM)']] },
      { k: 'showSeconds', label: 'Show seconds', t: 'toggle', d: true },
      { k: 'dateFormat', label: 'Date', t: 'select', d: 'long', o: [['long', 'Sunday, December 6, 2026'], ['medium', 'Dec 6, 2026'], ['weekday', 'Sun, 6 Dec'], ['dmy', '06/12/2026'], ['mdy', '12/06/2026'], ['iso', '2026-12-06'], ['hidden', 'Hidden']] },
      { k: 'timerFormat', label: 'Focus timer', t: 'select', d: 'mm:ss', o: [['mm:ss', '25:00'], ['hh:mm:ss', '00:25:00'], ['minutes', '25 min'], ['compact', '25m 00s']] },
      { k: 'musicTime', label: 'Music time', t: 'seg', d: 'elapsed', o: [['elapsed', 'Total'], ['remaining', 'Remaining']] },
      { k: 'musicLayout', label: 'Music card', t: 'seg', d: 'full', o: [['full', 'Full'], ['compact', 'Compact']] }
    ] },
    { title: 'Cards & surfaces', controls: [
      { k: 'cardStyle', label: 'Card style', t: 'seg', d: 'soft', o: [['soft', 'Soft'], ['outlined', 'Outlined'], ['flat', 'Flat'], ['raised', 'Raised']] },
      { k: 'cardBorder', label: 'Border width', t: 'range', d: 1, min: 0, max: 3, step: 0.5, u: 'px' },
      { k: 'cardShadow', label: 'Shadow strength', t: 'range', d: 100, min: 0, max: 200, step: 10, u: '%' },
      { k: 'controlRadius', label: 'Button & input radius', t: 'range', d: 8, min: 0, max: 20, step: 1, u: 'px' },
      { k: 'cfgButton', label: 'Card edit button', t: 'seg', d: 'always', o: [['always', 'Always show'], ['hover', 'On hover']] },
      { k: 'hoverLift', label: 'Lift cards on hover', t: 'toggle', d: false },
      { k: 'widgetHeader', label: 'Card header', t: 'seg', d: 'normal', o: [['normal', 'Normal'], ['compact', 'Compact'], ['hidden', 'Hidden']] }
    ] },
    { title: 'Sidebar & navigation', controls: [
      { k: 'sidebarStyle', label: 'Sidebar', t: 'seg', d: 'docked', o: [['docked', 'Docked'], ['floating', 'Floating'], ['icons', 'Icons only']] },
      { k: 'navActive', label: 'Active item', t: 'seg', d: 'pill', o: [['pill', 'Pill'], ['bar', 'Bar'], ['tint', 'Tint']] },
      { k: 'topbarTitle', label: 'Show page title', t: 'toggle', d: true }
    ] },
    { title: 'Colour', controls: [
      { k: 'darkTint', label: 'Tint dark theme with accent', t: 'toggle', d: true },
      { k: 'canvasColor', label: 'Background', t: 'color' },
      { k: 'surfaceColor', label: 'Card surface', t: 'color' },
      { k: 'textColor', label: 'Text', t: 'color' },
      { k: 'successColor', label: 'Positive', t: 'color' },
      { k: 'dangerColor', label: 'Destructive', t: 'color' }
    ] },
    { title: 'Background & wallpaper', controls: [
      { k: 'grain', label: 'Film grain', t: 'toggle', d: false },
      { k: 'wallBlur', label: 'Wallpaper blur', t: 'range', d: 0, min: 0, max: 40, step: 1, u: 'px' },
      { k: 'wallDim', label: 'Wallpaper dim', t: 'range', d: 0, min: 0, max: 80, step: 5, u: '%' },
      { k: 'wallSat', label: 'Wallpaper saturation', t: 'range', d: 100, min: 0, max: 200, step: 5, u: '%' }
    ] },
    { title: 'Type & clock', controls: [
      { k: 'headingWeight', label: 'Heading weight', t: 'seg', d: '600', o: [['500', 'Light'], ['600', 'Medium'], ['700', 'Bold']] },
      { k: 'clockScale', label: 'Clock size', t: 'range', d: 100, min: 50, max: 200, step: 5, u: '%' },
      { k: 'clockWeight', label: 'Clock weight', t: 'seg', d: '600', o: [['200', 'Thin'], ['400', 'Regular'], ['600', 'Semibold'], ['800', 'Heavy']] }
    ] },
    { title: 'Layout & motion', controls: [
      { k: 'contentMax', label: 'Max content width', t: 'range', d: 2400, min: 900, max: 2400, step: 50, u: 'px' },
      { k: 'motion', label: 'Animation', t: 'seg', d: 'calm', o: [['off', 'Off'], ['calm', 'Calm'], ['lively', 'Lively']] },
      { k: 'scrollbars', label: 'Scrollbars', t: 'seg', d: 'thin', o: [['thin', 'Thin'], ['hidden', 'Hidden'], ['wide', 'Wide']] }
    ] }
  ];
  const ALL = GROUPS.flatMap((g) => g.controls);
  const esc = (v) => TasksModule.escapeHtml(String(v ?? ''));
  const get = () => PersonalisationModule.getSettings().looks || {};
  const val = (c, l) => (l[c.k] !== undefined ? l[c.k] : c.d);
  const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); return `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`; };

  function apply(settings) {
    const l = settings.looks || {};
    const root = document.documentElement;
    const set = (k, v) => (v === null ? root.style.removeProperty(k) : root.style.setProperty(k, v));
    ALL.forEach((c) => {
      if (c.t === 'seg' || c.t === 'toggle') root.setAttribute(`data-l-${c.k.toLowerCase()}`, String(val(c, l)));
    });
    set('--l-border', `${val(ALL.find((c) => c.k === 'cardBorder'), l)}px`);
    set('--l-control-radius', `${val(ALL.find((c) => c.k === 'controlRadius'), l)}px`);
    const sh = val(ALL.find((c) => c.k === 'cardShadow'), l) / 100;
    set('--shadow-sm', `0 1px 2px rgba(17,17,26,${(0.05 * sh).toFixed(3)}), 0 1px 1px rgba(17,17,26,${(0.03 * sh).toFixed(3)})`);
    set('--shadow-md', `0 12px 32px -8px rgba(17,17,26,${(0.16 * sh).toFixed(3)}), 0 2px 6px rgba(17,17,26,${(0.05 * sh).toFixed(3)})`);
    set('--l-wall-filter', `blur(${l.wallBlur || 0}px) brightness(${1 - (l.wallDim || 0) / 100}) saturate(${(l.wallSat ?? 100) / 100})`);
    set('--l-clock-scale', String((l.clockScale ?? 100) / 100));
    set('--l-clock-weight', String(val(ALL.find((c) => c.k === 'clockWeight'), l)));
    set('--l-heading-weight', String(val(ALL.find((c) => c.k === 'headingWeight'), l)));
    set('--l-content-max', `${l.contentMax ?? 2400}px`);
    const c1 = rgb(l.canvasColor), c2 = rgb(l.surfaceColor), c3 = l.textColor, c4 = l.successColor, c5 = l.dangerColor;
    const prim = rgb(settings.primaryColor), acc = rgb(settings.accentColor);
    const mix = (base, p, t) => base.map((b, i) => Math.round(b * (1 - t) + p[i] * t)).join(', ');
    const tint = settings.theme === 'dark' && l.darkTint !== false && prim;
    const P = prim ? prim.split(', ').map(Number) : [37, 99, 235];
    set('--glow-1', prim); set('--glow-2', acc);
    set('--rgb-canvas', c1 || (tint ? mix([12, 12, 14], P, 0.1) : null));
    set('--rgb-sidebar', c1 || (tint ? mix([17, 17, 20], P, 0.12) : null));
    set('--rgb-surface', c2 || (tint ? mix([24, 24, 28], P, 0.14) : null));
    set('--rgb-surface-hover', tint ? mix([32, 32, 37], P, 0.16) : null);
    set('--rgb-surface-active', tint ? mix([40, 40, 46], P, 0.2) : null);
    set('--rgb-input', tint ? mix([19, 19, 22], P, 0.1) : null);
    set('--ink-primary', /^#[0-9a-f]{6}$/i.test(c3 || '') ? c3 : null);
    set('--color-success', /^#[0-9a-f]{6}$/i.test(c4 || '') ? c4 : null);
    set('--color-danger', /^#[0-9a-f]{6}$/i.test(c5 || '') ? c5 : null);
    let st = document.getElementById('looks-custom-css');
    if (!st) { st = document.createElement('style'); st.id = 'looks-custom-css'; document.head.appendChild(st); }
    st.textContent = l.customCss || '';
  }

  function ctrlHtml(c, l) {
    const v = val(c, l);
    if (c.t === 'seg') return `<div class="segmented lk-seg" data-lk="${c.k}">${c.o.map(([ov, ol]) => `<button type="button" class="segmented-btn ${String(v) === ov ? 'active' : ''}" data-v="${ov}">${ol}</button>`).join('')}</div>`;
    if (c.t === 'select') return `<select class="select" data-lk="${c.k}">${c.o.map(([ov, ol]) => `<option value="${ov}" ${String(v) === ov ? 'selected' : ''}>${ol}</option>`).join('')}</select>`;
    if (c.t === 'range') return `<input type="range" class="range-slider" data-lk="${c.k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" />`;
    if (c.t === 'toggle') return `<button type="button" class="switch ${v ? 'on' : ''}" role="switch" aria-checked="${!!v}" data-lk="${c.k}"><i></i></button>`;
    return `<span class="lk-color"><input type="color" data-lk="${c.k}" value="${/^#[0-9a-f]{6}$/i.test(l[c.k] || '') ? l[c.k] : '#808080'}" /><button type="button" class="link-btn" data-lk-clear="${c.k}" ${l[c.k] ? '' : 'hidden'}>Reset</button></span>`;
  }

  function render() {
    const l = get();
    return `
      ${GROUPS.map((g) => `
        <div class="panel lk-panel">
          <div class="panel-header"><div class="panel-title">${g.title}</div></div>
          <div class="panel-body lk-body">
            ${g.controls.map((c) => `<div class="lk-row t-${c.t}"><label class="lk-label">${c.label}${c.t === 'range' ? `<span class="lk-val" data-lk-val="${c.k}">${val(c, l)}${c.u}</span>` : ''}</label>${ctrlHtml(c, l)}</div>`).join('')}
          </div>
        </div>`).join('')}
      <div class="panel lk-panel lk-wide">
        <div class="panel-header"><div class="panel-title">Custom CSS</div><span style="display:flex;gap:8px;"><button class="btn btn-sm" id="lk-reset">Reset all appearance</button></span></div>
        <div class="panel-body">
          <textarea class="textarea lk-css" id="lk-css" spellcheck="false" placeholder=".panel { border-radius: 4px; }">${esc(l.customCss || '')}</textarea>
          <div class="lk-hint">Applied live. Runs only on this device.</div>
        </div>
      </div>`;
  }

  function bind(container, rerender) {
    const set = (k, v) => { PersonalisationModule.update({ looks: { ...get(), [k]: v } }); };
    container.querySelectorAll('.lk-seg').forEach((seg) => seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      seg.querySelectorAll('.segmented-btn').forEach((x) => x.classList.toggle('active', x === b));
      set(seg.dataset.lk, b.dataset.v);
    }));
    container.querySelectorAll('select[data-lk]').forEach((x) => x.addEventListener('change', () => set(x.dataset.lk, x.value)));
    container.querySelectorAll('input[type=range][data-lk]').forEach((r) => r.addEventListener('input', () => {
      const c = ALL.find((x) => x.k === r.dataset.lk);
      container.querySelector(`[data-lk-val="${c.k}"]`).textContent = r.value + c.u;
      set(c.k, Number(r.value));
    }));
    container.querySelectorAll('.switch[data-lk]').forEach((s) => s.addEventListener('click', () => {
      const on = !s.classList.contains('on'); s.classList.toggle('on', on); s.setAttribute('aria-checked', String(on)); set(s.dataset.lk, on);
    }));
    container.querySelectorAll('input[type=color][data-lk]').forEach((i) => i.addEventListener('input', () => {
      set(i.dataset.lk, i.value); i.parentElement.querySelector('[data-lk-clear]').hidden = false;
    }));
    container.querySelectorAll('[data-lk-clear]').forEach((b) => b.addEventListener('click', () => {
      const l = { ...get() }; delete l[b.dataset.lkClear]; PersonalisationModule.update({ looks: l }); rerender();
    }));
    let t;
    container.querySelector('#lk-css')?.addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => set('customCss', e.target.value.slice(0, 20000)), 250); });
    container.querySelector('#lk-reset')?.addEventListener('click', () => {
      App.openModal({ title: 'Reset appearance', body: '<p style="margin:0;color:var(--ink-secondary);font-size:13px;">Reset all appearance options on this page?</p>', confirmText: 'Reset', onConfirm: () => { PersonalisationModule.update({ looks: {} }); rerender(); App.toast('Appearance reset'); return true; } });
    });
  }


  // ---- Settings cards: fixed layout ----
  // Settings cards cannot be dragged, resized or rearranged. Order, width and height are
  // fixed by the stylesheet; any layout saved by older versions is ignored and cleared.
  function layoutGrid(container) {
    const grid = container.querySelector('.settings-grid');
    if (!grid) return;
    grid.classList.add('custom', 'locked');
    grid.querySelectorAll(':scope > .panel').forEach((p) => {
      p.removeAttribute('draggable');
      p.style.gridColumn = p.classList.contains('lk-wide') ? '1 / -1' : 'span 2';
      p.style.height = '';
      p.classList.remove('has-h', 'pl-active');
      p.querySelectorAll(':scope > .pl-resize').forEach((h) => h.remove());
    });
    container.querySelector('#lk-reset-layout')?.remove();
    const l = get();
    if (l.panelLayout) { const { panelLayout, ...rest } = l; PersonalisationModule.update({ looks: rest }); }
  }

  return { apply, render, bind, layoutGrid };
})();
