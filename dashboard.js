window.DashboardModule = (() => {
  const COLS = 12;
  const ROW_H = 48;
  const GAP = 14;

  let clockInterval = null;
  let unsubTimer = null;
  let unsubMusic = null;
  let unsubTasks = null;
  let unsubSchedule = null;
  let timerSettingsOpen = false;

  function cleanup() {
    if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
    if (unsubTimer) { unsubTimer(); unsubTimer = null; }
    if (unsubMusic) { unsubMusic(); unsubMusic = null; }
    if (unsubTasks) { unsubTasks(); unsubTasks = null; }
    if (unsubSchedule) { unsubSchedule(); unsubSchedule = null; }
  }

  function resizeHandleHtml() {
    return `<div class="widget-resize-handle" data-resize-handle title="Drag to resize">
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <line x1="11" y1="5" x2="5" y2="11"/>
        <line x1="11" y1="9" x2="9" y2="11"/>
      </svg>
    </div>`;
  }

  function widgetStyle(w) {
    const leftPct = (w.x / COLS) * 100;
    const widthPct = (w.w / COLS) * 100;
    const topPx = w.y * ROW_H;
    const heightPx = Math.max(2, w.h) * ROW_H - GAP;
    return `left:calc(${leftPct}% + ${GAP / 2}px);top:${topPx}px;width:calc(${widthPct}% - ${GAP}px);height:${heightPx}px;${fxStyle(w.fx)}`;
  }

  // ---- Per-card appearance ----
  function hexRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`; }
  const R = (k, label, min, max, d, u = 'px', step = 1) => ({ k, label, t: 'range', min, max, d, u, step });
  const C = (k, label) => ({ k, label, t: 'color' });
  const T = (k, label, d = true) => ({ k, label, t: 'toggle', d });
  const S = (k, label, o, d) => ({ k, label, t: 'seg', o, d });
  const FX_COMMON = [R('shadow', 'Shadow', 0, 60, 0), C('accent', 'Accent colour'), C('text', 'Text colour'), T('lift', 'Lift on hover', false)];
  const FX_TYPES = {
    clock: [T('seconds', 'Show seconds'), R('timesize', 'Time size', 24, 160, 56), R('datesize', 'Date size', 10, 48, 15), S('align', 'Alignment', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], 'left'), S('weight', 'Time weight', [['300', 'Light'], ['500', 'Medium'], ['700', 'Bold']], '500'), R('spacing', 'Letter spacing', -4, 12, 0), C('timecolor', 'Time colour'), C('datecolor', 'Date colour'), T('showdate', 'Show date')],
    timer: [R('digitsize', 'Digit size', 20, 90, 34), R('ringw', 'Ring thickness', 2, 14, 5), R('ringsize', 'Ring size', 40, 160, 72), C('ringcolor', 'Ring colour'), C('digitcolor', 'Digit colour'), T('showring', 'Show ring'), T('showmodes', 'Show mode tabs'), T('showauto', 'Show auto-transition')],
    tasks: [R('titlesize', 'Task text size', 11, 20, 13.5, 'px', 0.5), R('rowpad', 'Row spacing', 2, 24, 10), C('checkcolor', 'Checkbox colour'), S('dividers', 'Row dividers', [['on', 'On'], ['off', 'Off']], 'on'), T('showpills', 'Show priority tags'), T('showbtns', 'Show header buttons')],
    schedule: [R('titlesize', 'Title size', 11, 20, 13.5, 'px', 0.5), R('barw', 'Colour bar width', 2, 12, 4), R('rowpad', 'Row spacing', 2, 24, 8), S('timefont', 'Time font', [['mono', 'Mono'], ['sans', 'Sans']], 'mono'), S('dividers', 'Row dividers', [['on', 'On'], ['off', 'Off']], 'on'), T('showtimes', 'Show times'), T('showbtns', 'Show header buttons')],
    music: [R('titlesize', 'Title size', 11, 22, 14), C('progresscolor', 'Progress colour'), T('showvolume', 'Show volume'), T('showsub', 'Show subtitle'), T('showlibrary', 'Show library button'), T('showcover', 'Show cover'), T('covers', 'Look up covers online')]
  };
  const fxSchema = (id) => [...(FX_TYPES[id] || []), ...FX_COMMON];
  const fxAll = [...new Set(Object.values(FX_TYPES).flat().concat(FX_COMMON).map((c) => c.k))];
  function fxStyle(fx) {
    if (!fx) return '';
    let o = '';
    if (fx.opacity !== undefined) o += `--w-alpha:${fx.opacity / 100};`;
    if (fx.blur !== undefined) o += `--w-blur:${fx.blur}px;`;
    if (fx.radius !== undefined) o += `--w-radius:${fx.radius}px;`;
    if (fx.tint && hexRgb(fx.tint)) o += `--w-tint-rgb:${hexRgb(fx.tint)};`;
    if (fx.border !== undefined) o += `--w-border:${fx.border}px;`;
    Object.values(FX_TYPES).flat().concat(FX_COMMON).forEach((c) => {
      const v = fx[c.k];
      if (v === undefined || v === '') return;
      if (c.t === 'range') o += `--fx-${c.k}:${v}${c.u};`;
      else if (c.t === 'color' && /^#[0-9a-f]{6}$/i.test(v)) o += `--fx-${c.k}:${v};`;
    });
    return o;
  }
  function fxAttrs(w) {
    const fx = w.fx || {};
    let o = `data-fx-header="${fx.header === false ? 'hidden' : 'shown'}"`;
    fxAll.forEach((k) => { const v = fx[k]; if (typeof v === 'boolean') o += ` data-fx-${k}="${v ? 'on' : 'off'}"`; else if (typeof v === 'string' && !v.startsWith('#')) o += ` data-fx-${k}="${v}"`; });
    return o;
  }
  function applyFx(card, fx) {
    ['--w-alpha', '--w-blur', '--w-radius', '--w-tint-rgb', '--w-border', ...fxAll.map((k) => `--fx-${k}`)].forEach((k) => card.style.removeProperty(k));
    card.style.cssText += fxStyle(fx);
    [...card.attributes].filter((a) => a.name.startsWith('data-fx-')).forEach((a) => card.removeAttribute(a.name));
    fxAttrs({ fx }).split(' ').forEach((pair) => { const m = /^(data-fx-[a-z]+)="(.*)"$/.exec(pair); if (m) card.setAttribute(m[1], m[2]); });
  }
  function closeFxPopover() { document.getElementById('fx-popover')?.remove(); }
  function openFxPopover(card, anchor) {
    closeFxPopover();
    const id = card.dataset.widgetId;
    const w = PersonalisationModule.getSettings().widgets.find((x) => x.id === id);
    let fx = { ...(w?.fx || {}) };
    const cs = getComputedStyle(card);
    const def = { opacity: Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--surface-alpha') || 0.7) * 100), blur: parseInt(getComputedStyle(document.documentElement).getPropertyValue('--glass-blur')) || 16, radius: parseInt(cs.borderRadius) || 16, border: 1 };
    const row = (k, label, min, max) => `<label class="fx-row"><span>${label}<b data-fxv="${k}">${fx[k] ?? def[k]}</b></span><input type="range" class="range-slider" data-fx="${k}" min="${min}" max="${max}" value="${fx[k] ?? def[k]}" /></label>`;
    const ctl = (c) => {
      const v = fx[c.k];
      if (c.t === 'range') return `<label class="fx-row"><span>${c.label}<b data-fxv="${c.k}">${v ?? c.d}${c.u}</b></span><input type="range" class="range-slider" data-fxr="${c.k}" data-u="${c.u}" min="${c.min}" max="${c.max}" step="${c.step}" value="${v ?? c.d}" /></label>`;
      if (c.t === 'color') return `<div class="fx-row inline"><span>${c.label}</span><span class="lk-color"><input type="color" data-fxc="${c.k}" value="${v || '#ffffff'}" /><button type="button" class="link-btn" data-fxclear="${c.k}" ${v ? '' : 'hidden'}>Reset</button></span></div>`;
      if (c.t === 'toggle') return `<div class="fx-row inline"><span>${c.label}</span><button type="button" class="switch ${(v ?? c.d) ? 'on' : ''}" data-fxt="${c.k}"><i></i></button></div>`;
      return `<div class="fx-row"><span>${c.label}</span><div class="segmented lk-seg" data-fxs="${c.k}">${c.o.map(([ov, ol]) => `<button type="button" class="segmented-btn ${(v ?? c.d) === ov ? 'active' : ''}" data-v="${ov}">${ol}</button>`).join('')}</div></div>`;
    };
    const typeCtl = (FX_TYPES[id] || []).map(ctl).join('');
    const pop = document.createElement('div');
    pop.id = 'fx-popover'; pop.className = 'fx-popover';
    pop.innerHTML = `<div class="fx-title">Customize card</div>
      <div class="fx-sec">Surface</div>
      ${row('opacity', 'Opacity', 0, 100)}${row('blur', 'Blur', 0, 60)}${row('radius', 'Corner radius', 0, 40)}${row('border', 'Border', 0, 4)}
      <div class="fx-row inline"><span>Tint</span><span class="lk-color"><input type="color" id="fx-tint" value="${fx.tint || '#ffffff'}" /></span></div>
      <div class="fx-row inline"><span>Show header</span><button type="button" class="switch ${fx.header === false ? '' : 'on'}" id="fx-header"><i></i></button></div>
      ${FX_COMMON.map(ctl).join('')}
      ${typeCtl ? `<div class="fx-sec">${{ clock: 'Clock', timer: 'Focus timer', tasks: 'Tasks', schedule: 'Schedule', music: 'Music player' }[id] || 'Card'}</div>${typeCtl}` : ''}
      <button class="btn btn-sm btn-block" id="fx-reset">Reset card</button>`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = `${Math.min(window.innerWidth - 272, Math.max(8, r.left))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - pop.offsetHeight - 8, r.top - pop.offsetHeight - 8))}px`;
    const commit = () => { applyFx(card, fx); PersonalisationModule.setWidgetRects({ [id]: { fx } }); };
    pop.querySelectorAll('[data-fx]').forEach((i) => i.addEventListener('input', () => { fx[i.dataset.fx] = Number(i.value); pop.querySelector(`[data-fxv="${i.dataset.fx}"]`).textContent = i.value; commit(); }));
    pop.querySelectorAll('[data-fxr]').forEach((i) => i.addEventListener('input', () => { fx[i.dataset.fxr] = Number(i.value); pop.querySelector(`[data-fxv="${i.dataset.fxr}"]`).textContent = i.value + i.dataset.u; commit(); }));
    pop.querySelectorAll('[data-fxc]').forEach((i) => i.addEventListener('input', () => { fx[i.dataset.fxc] = i.value; pop.querySelector(`[data-fxclear="${i.dataset.fxc}"]`).hidden = false; commit(); }));
    pop.querySelectorAll('[data-fxclear]').forEach((b) => b.addEventListener('click', () => { delete fx[b.dataset.fxclear]; b.hidden = true; commit(); }));
    pop.querySelectorAll('[data-fxt]').forEach((b) => b.addEventListener('click', () => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); fx[b.dataset.fxt] = on; commit(); }));
    pop.querySelectorAll('[data-fxs]').forEach((g) => g.addEventListener('click', (e) => { const btn = e.target.closest('[data-v]'); if (!btn) return; g.querySelectorAll('.segmented-btn').forEach((x) => x.classList.toggle('active', x === btn)); fx[g.dataset.fxs] = btn.dataset.v; commit(); }));
    pop.querySelector('#fx-tint').addEventListener('input', (e) => { fx.tint = e.target.value; commit(); });
    pop.querySelector('#fx-header').addEventListener('click', (e) => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); fx.header = on; commit(); });
    pop.querySelector('#fx-reset').addEventListener('click', () => { fx = {}; PersonalisationModule.setWidgetRects({ [id]: { fx: {} } }); applyFx(card, fx); closeFxPopover(); });
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target) && !e.target.closest('.widget-cfg')) { closeFxPopover(); document.removeEventListener('pointerdown', off); } }), 0);
  }

  const WORLD_TZ_PRESETS = [
    ['New York', 'America/New_York'],
    ['London', 'Europe/London'],
    ['Paris', 'Europe/Paris'],
    ['Dubai', 'Asia/Dubai'],
    ['Mumbai / Delhi', 'Asia/Kolkata'],
    ['Singapore', 'Asia/Singapore'],
    ['Tokyo', 'Asia/Tokyo'],
    ['Sydney', 'Australia/Sydney'],
    ['Los Angeles', 'America/Los_Angeles'],
    ['UTC', 'UTC']
  ];

  function formatWorldTime(now, tz, secs = true) {
    try {
      return new Intl.DateTimeFormat([], { timeZone: tz, hour: '2-digit', minute: '2-digit', second: secs ? '2-digit' : undefined }).format(now);
    } catch { return '--:--'; }
  }

  function renderWorldClocksHtml(now) {
    const list = Storage.get('world_clocks', []);
    if (!list.length) return '';
    return `<div class="world-clocks-list">${list.map((c) => `
      <div class="world-clock-row">
        <span class="world-clock-city">${TasksModule.escapeHtml(c.label)}</span>
        <span class="world-clock-time" data-wc-tz="${TasksModule.escapeHtml(c.tz)}">${formatWorldTime(now, c.tz)}</span>
      </div>
    `).join('')}</div>`;
  }

  function openWorldClocksModal(container) {
    let list = Storage.get('world_clocks', []);
    const draw = () => {
      const body = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:12.5px;color:var(--ink-secondary);">Add cities or timezones to show alongside your local clock.</div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
            <input id="wc-label" class="input" type="text" placeholder="City label (e.g. Tokyo)" />
            <select id="wc-tz" class="select">
              ${WORLD_TZ_PRESETS.map(([lbl, tz]) => `<option value="${tz}" data-lbl="${lbl}">${lbl} (${tz.split('/').pop().replace('_', ' ')})</option>`).join('')}
            </select>
            <button type="button" class="btn btn-primary" id="wc-add-btn">Add</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:200px;overflow-y:auto;">
            ${list.length ? list.map((c) => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:8px;background:var(--bg-surface-hover);">
                <div>
                  <div style="font-size:13px;font-weight:500;">${TasksModule.escapeHtml(c.label)}</div>
                  <div style="font-size:11px;color:var(--ink-tertiary);">${TasksModule.escapeHtml(c.tz)}</div>
                </div>
                <button type="button" class="btn-icon" data-wc-del="${c.id}" style="width:26px;height:26px;">${Icons.trash()}</button>
              </div>
            `).join('') : '<div class="empty-state" style="padding:12px 0;">No extra locations added yet.</div>'}
          </div>
        </div>
      `;
      App.openModal({
        title: 'World clocks',
        body,
        confirmText: 'Done',
        onConfirm: () => { renderView(container); return true; }
      });
      setTimeout(() => {
        document.getElementById('wc-add-btn')?.addEventListener('click', () => {
          const tzSel = document.getElementById('wc-tz');
          const tz = tzSel.value;
          const presetLbl = tzSel.options[tzSel.selectedIndex]?.dataset.lbl || tz;
          const label = document.getElementById('wc-label').value.trim() || presetLbl;
          list.push({ id: Storage.uid('wc'), label, tz });
          Storage.set('world_clocks', list);
          draw();
        });
        document.querySelectorAll('[data-wc-del]').forEach((b) => b.addEventListener('click', () => {
          list = list.filter((x) => x.id !== b.dataset.wcDel);
          Storage.set('world_clocks', list);
          draw();
        }));
      }, 20);
    };
    draw();
  }

  function renderClockWidget(w) {
    const now = new Date();
    const timeStr = Fmt.time(now, { seconds: !(w.fx && w.fx.seconds === false) && undefined });
    const dateStr = Fmt.date(now);
    return `
      <div class="panel widget-card widget-clock" data-widget-id="clock" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> Date & clock</div>
          <button class="btn btn-ghost btn-sm" id="dash-clock-cities" title="Customize world clocks">Cities</button>
        </div>
        <div class="panel-body">
          <div class="clock-time" id="dash-clock-time">${timeStr}</div>
          <div class="clock-date" id="dash-clock-date">${dateStr}</div>
          ${renderWorldClocksHtml(now)}
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  // ---- Alarms Widget & Background Ticker ----
  let lastAlarmTickMin = '';
  if (!window.__mellowAlarmTicker) {
    window.__mellowAlarmTicker = setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = Storage.todayStr();
      const key = `${today}_${hhmm}`;
      if (lastAlarmTickMin === key) return;
      lastAlarmTickMin = key;

      const alarms = Storage.get('alarms', []);
      let changed = false;
      alarms.forEach((a) => {
        if (!a.enabled || a.time !== hhmm) return;
        if (a.lastFiredKey === key) return;
        a.lastFiredKey = key;
        if (a.repeat === 'once') a.enabled = false;
        changed = true;
        if (window.TimerEngine?.playAlarm) TimerEngine.playAlarm();
        if (window.App?.toast) App.toast(`Alarm: ${a.label || a.time}`);
        if (window.NotificationsModule?.add) NotificationsModule.add({ title: `Alarm · ${a.time}`, body: a.label || 'Scheduled alarm', type: 'reminder' });
      });
      if (changed) Storage.set('alarms', alarms);
    }, 4000);
  }

  function renderAlarmsInnerHtml() {
    const alarms = Storage.get('alarms', []).slice().sort((a, b) => a.time.localeCompare(b.time));
    if (!alarms.length) {
      return '<div class="empty-state" style="padding:18px 12px;">No alarms set. Add one for meetings, breaks, or reminders.</div>';
    }
    return `<div class="alarm-list">${alarms.map((a) => `
      <div class="alarm-row ${a.enabled ? '' : 'is-off'}">
        <div style="min-width:0;flex:1;">
          <div class="alarm-time">${TasksModule.escapeHtml(a.time)}</div>
          <div class="alarm-label">${TasksModule.escapeHtml(a.label || 'Alarm')} · ${a.repeat === 'daily' ? 'Daily' : 'Once'}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="switch ${a.enabled ? 'on' : ''}" data-alarm-toggle="${a.id}" aria-label="Toggle alarm"><i></i></button>
          <button type="button" class="btn-icon" data-alarm-del="${a.id}" title="Delete alarm" style="width:26px;height:26px;">${Icons.trash()}</button>
        </div>
      </div>
    `).join('')}</div>`;
  }

  function renderAlarmsWidget(w) {
    return `
      <div class="panel widget-card widget-alarms" data-widget-id="alarms" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> Alarms</div>
          <button class="btn btn-sm" id="dash-add-alarm">${Icons.plus()} Add</button>
        </div>
        <div class="panel-body" id="dash-alarms-body">
          ${renderAlarmsInnerHtml()}
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  function openAddAlarmModal(container) {
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-group">
          <label class="form-label" for="al-time">Time</label>
          <input id="al-time" class="input" type="time" value="09:00" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="al-label">Label</label>
          <input id="al-label" class="input" type="text" maxlength="60" placeholder="e.g. Morning standup" />
        </div>
        <div class="form-group">
          <label class="form-label" for="al-repeat">Repeat</label>
          <select id="al-repeat" class="select">
            <option value="daily">Daily</option>
            <option value="once">Once</option>
          </select>
        </div>
      </div>
    `;
    App.openModal({
      title: 'New alarm',
      body,
      confirmText: 'Save alarm',
      onConfirm: () => {
        const time = document.getElementById('al-time').value;
        if (!time) return false;
        const label = document.getElementById('al-label').value.trim() || 'Alarm';
        const repeat = document.getElementById('al-repeat').value;
        const alarms = Storage.get('alarms', []);
        alarms.push({ id: Storage.uid('alm'), time, label, repeat, enabled: true, lastFiredKey: '' });
        Storage.set('alarms', alarms);
        const bodyEl = container.querySelector('#dash-alarms-body');
        if (bodyEl) bodyEl.innerHTML = renderAlarmsInnerHtml();
        App.toast(`Alarm set for ${time}`);
        return true;
      }
    });
  }

  // ---- Calculator Widget ----
  let calcExpr = '';
  let calcDisplay = '0';

  function safeEvaluateCalc(expr) {
    const clean = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!/^[0-9+\-*/.%()\s]+$/.test(clean)) return 'Error';
    try {
      const tokens = clean.match(/(\d+(?:\.\d+)?|[+\-*/%()])/g);
      if (!tokens) return '0';
      const out = [];
      const ops = [];
      const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };
      tokens.forEach((t) => {
        if (/^\d/.test(t)) out.push(parseFloat(t));
        else if (t === '(') ops.push(t);
        else if (t === ')') {
          while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
          ops.pop();
        } else {
          while (ops.length && prec[ops[ops.length - 1]] >= prec[t]) out.push(ops.pop());
          ops.push(t);
        }
      });
      while (ops.length) out.push(ops.pop());
      const st = [];
      out.forEach((t) => {
        if (typeof t === 'number') st.push(t);
        else {
          const b = st.pop(), a = st.pop() ?? 0;
          if (t === '+') st.push(a + b);
          else if (t === '-') st.push(a - b);
          else if (t === '*') st.push(a * b);
          else if (t === '/') st.push(b === 0 ? NaN : a / b);
          else if (t === '%') st.push(a % b);
        }
      });
      const res = st[0];
      if (!Number.isFinite(res)) return 'Error';
      return String(Math.round(res * 1e10) / 1e10);
    } catch {
      return 'Error';
    }
  }

  function renderCalculatorWidget(w) {
    const keys = [
      ['C', 'op'], ['⌫', 'op'], ['%', 'op'], ['÷', 'op'],
      ['7', ''], ['8', ''], ['9', ''], ['×', 'op'],
      ['4', ''], ['5', ''], ['6', ''], ['−', 'op'],
      ['1', ''], ['2', ''], ['3', ''], ['+', 'op'],
      ['0', 'span2'], ['.', ''], ['=', 'eq']
    ];
    return `
      <div class="panel widget-card widget-calculator" data-widget-id="calculator" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> Calculator</div>
        </div>
        <div class="panel-body">
          <div class="calc-wrap">
            <div class="calc-display">
              <div class="calc-expr" id="dash-calc-expr">${TasksModule.escapeHtml(calcExpr)}</div>
              <div class="calc-val" id="dash-calc-val">${TasksModule.escapeHtml(calcDisplay)}</div>
            </div>
            <div class="calc-grid">
              ${keys.map(([k, cls]) => `<button type="button" class="calc-btn ${cls}" data-calc-key="${k}">${k}</button>`).join('')}
            </div>
          </div>
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  function renderTimerWidget(w, st) {
    const radius = 30;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - st.progress);
    const modeLabel = st.mode === 'focus' ? 'Focus session' : (st.mode === 'shortBreak' ? 'Short break' : 'Long break');

    return `
      <div class="panel widget-card widget-timer" data-widget-id="timer" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> Focus timer</div>
          <button class="btn btn-ghost btn-sm" id="dash-timer-settings-toggle">${timerSettingsOpen ? 'Hide options' : 'Options'}</button>
        </div>
        <div class="panel-body">
          <div class="timer-layout">
            <div class="timer-top">
              <div class="segmented">
                <button class="segmented-btn ${st.mode === 'focus' ? 'active' : ''}" data-timer-mode="focus">Focus</button>
                <button class="segmented-btn ${st.mode === 'shortBreak' ? 'active' : ''}" data-timer-mode="shortBreak">Short break</button>
                <button class="segmented-btn ${st.mode === 'longBreak' ? 'active' : ''}" data-timer-mode="longBreak">Long break</button>
              </div>
              <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-secondary);cursor:pointer;">
                <input type="checkbox" id="dash-timer-auto" ${st.config.autoTransition ? 'checked' : ''} />
                Auto-transition
              </label>
            </div>

            <div class="timer-display-row">
              <div class="timer-readout-wrap">
                <svg class="timer-ring" viewBox="0 0 72 72">
                  <circle class="ring-track" cx="36" cy="36" r="${radius}"></circle>
                  <circle class="ring-progress" id="dash-timer-arc" cx="36" cy="36" r="${radius}" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"></circle>
                </svg>
                <div>
                  <div class="timer-digits" id="dash-timer-digits">${TimerEngine.formatMs(st.remainingMs)}</div>
                  <div class="timer-mode-label" id="dash-timer-mode-label">${modeLabel}</div>
                </div>
              </div>

              <div class="timer-controls">
                <button class="play-icon-btn lg ${st.running ? 'is-playing' : ''}" id="dash-timer-toggle" aria-label="${st.running ? 'Pause timer' : 'Start timer'}" title="${st.running ? 'Pause' : 'Start'}">
                  <span class="morph-icon">
                    <span class="icon-play">${Icons.play()}</span>
                    <span class="icon-pause">${Icons.pause()}</span>
                  </span>
                </button>
                <button class="btn-icon" id="dash-timer-reset" title="Reset timer" style="width:36px;height:36px;border:1px solid var(--border-subtle);">${Icons.reset()}</button>
              </div>
            </div>

            <div class="timer-settings-grid" id="dash-timer-settings" style="display:${timerSettingsOpen ? 'grid' : 'none'};">
              <div class="form-group">
                <label class="form-label">Focus (min)</label>
                <input class="input" type="number" min="1" max="180" id="cfg-focus-min" value="${st.config.focusMinutes}" />
              </div>
              <div class="form-group">
                <label class="form-label">Short break (min)</label>
                <input class="input" type="number" min="1" max="60" id="cfg-short-min" value="${st.config.shortBreakMinutes}" />
              </div>
              <div class="form-group">
                <label class="form-label">Long break (min)</label>
                <input class="input" type="number" min="1" max="90" id="cfg-long-min" value="${st.config.longBreakMinutes}" />
              </div>
              <div class="form-group">
                <label class="form-label">Alarm sound</label>
                <div style="display:flex;gap:6px;">
                  <select class="select" id="cfg-alarm-sound">
                    <option value="chime" ${st.config.alarmSound === 'chime' ? 'selected' : ''}>Chime</option>
                    <option value="bell" ${st.config.alarmSound === 'bell' ? 'selected' : ''}>Bell</option>
                    <option value="pulse" ${st.config.alarmSound === 'pulse' ? 'selected' : ''}>Pulse</option>
                    <option value="gong" ${st.config.alarmSound === 'gong' ? 'selected' : ''}>Soft Gong</option>
                    <option value="custom" ${st.config.alarmSound === 'custom' ? 'selected' : ''}>${TimerEngine.getCustomAlarmName() ? 'Custom: ' + TasksModule.escapeHtml(TimerEngine.getCustomAlarmName().slice(0, 14)) : 'Custom audio'}</option>
                  </select>
                  <button class="btn btn-sm" id="cfg-alarm-test" title="Test alarm" style="height:34px;">${Icons.bell()}</button>
                </div>
                <div style="display:flex;gap:6px;margin-top:6px;align-items:center;">
                  <label class="btn btn-sm" style="cursor:pointer;height:28px;">
                    Upload sound
                    <input type="file" id="cfg-alarm-upload" accept="audio/*" hidden />
                  </label>
                  ${TimerEngine.getCustomAlarmName() ? '<button type="button" class="btn btn-ghost btn-sm" id="cfg-alarm-clear" style="height:28px;">Clear</button>' : ''}
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Alarm volume</label>
                <input type="range" class="range-slider" id="cfg-alarm-vol" min="0" max="1" step="0.05" value="${st.config.alarmVolume}" style="margin-top:10px;" />
              </div>
            </div>
          </div>
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  function renderTasksInnerHtml() {
    const todayTasks = TasksModule.getTodayTasks().slice(0, 12);
    return todayTasks.length ? todayTasks.map((t) => `
      <div class="task-row ${t.completed ? 'completed' : ''}" data-dash-task-id="${t.id}">
        <button class="task-check ${t.completed ? 'checked' : ''}" data-dash-toggle="${t.id}" aria-label="Toggle task">
          ${TasksModule.renderCheckSvg()}
        </button>
        <div class="task-content">
          <div class="task-title">${TasksModule.escapeHtml(t.title)}</div>
          <div class="task-meta">
            ${t.type === 'daily' ? '<span class="pill pill-daily">Daily</span>' : ''}
            <span class="pill pill-${t.priority}">${t.priority[0].toUpperCase() + t.priority.slice(1)}</span>
            <span class="pill">${TasksModule.escapeHtml(t.category)}</span>
          </div>
        </div>
      </div>
    `).join('') : '<div class="empty-state">No tasks scheduled for today.</div>';
  }

  function renderTasksWidget(w) {
    const hasDaily = TasksModule.getAll().some((t) => t.type === 'daily');
    return `
      <div class="panel widget-card widget-tasks" data-widget-id="tasks" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title">
            <span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span>
            <span>Today's tasks</span>
            ${hasDaily ? `<span class="daily-reset-pill compact" id="dash-daily-reset-pill" title="Daily tasks reset at midnight">${TasksModule.formatResetCountdown()}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-ghost btn-sm" data-nav-go="tasks">View all</button>
            <button class="btn btn-sm" id="dash-add-task">${Icons.plus()} Add</button>
          </div>
        </div>
        <div class="panel-body" style="padding:0;">
          <div class="task-list" id="dash-tasks-list">
            ${renderTasksInnerHtml()}
          </div>
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  function computeScheduleAutoRows(upcoming) {
    if (!upcoming.length) return 4;
    const days = new Set(upcoming.map((e) => e.date)).size;
    const px = 56 + days * 26 + upcoming.length * 48 + 16;
    return Math.min(9, Math.max(4, Math.ceil(px / ROW_H)));
  }

  function renderScheduleInnerHtml() {
    const upcoming = ScheduleModule.getUpcomingEvents();
    if (!upcoming.length) {
      return '<div class="empty-state" style="padding:18px 16px;">No upcoming events scheduled.</div>';
    }
    let lastDate = null;
    return upcoming.map((ev) => {
      const header = ev.date !== lastDate
        ? `<div class="sched-day-group">${ScheduleModule.formatRelativeDay(ev.date)}</div>`
        : '';
      lastDate = ev.date;
      return `
        ${header}
        <button type="button" class="sched-row sched-row-btn" data-dash-event-id="${ev.id}" title="Click to edit event">
          <span class="sched-bar" style="background:${ev.color};"></span>
          <div style="flex:1;min-width:0;text-align:left;">
            <div class="sched-title">${TasksModule.escapeHtml(ev.title)}</div>
            <div class="sched-time">${ev.start} – ${ev.end}</div>
          </div>
          <span class="sched-row-arrow" aria-hidden="true">${Icons.chevronRight()}</span>
        </button>
      `;
    }).join('');
  }

  function renderScheduleWidget(w) {
    const upcoming = ScheduleModule.getUpcomingEvents();
    const autoW = { ...w, h: Math.max(w.h || 4, computeScheduleAutoRows(upcoming)) };
    return `
      <div class="panel widget-card widget-schedule" data-widget-id="schedule" style="${widgetStyle(autoW)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title">
            <span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span>
            <span>Upcoming schedule</span>
            ${upcoming.length ? `<span class="count-badge">${upcoming.length}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-ghost btn-sm" data-nav-go="schedule">Calendar</button>
            <button class="btn btn-sm" id="dash-add-event">${Icons.plus()} Event</button>
          </div>
        </div>
        <div class="panel-body sched-scroll-body" id="dash-schedule-body" style="padding:${upcoming.length ? '4px 0 8px' : '16px'};">
          ${renderScheduleInnerHtml()}
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }


  function renderCustomWidget(w, cw) {
    let bodyHtml = '';
    if (cw.kind === 'note') {
      bodyHtml = `<textarea class="textarea cw-note-input" data-cw-note="${cw.id}" placeholder="Jot quick notes here..." style="height:100%;min-height:110px;resize:none;border:0;background:transparent;padding:0;">${TasksModule.escapeHtml(cw.content || '')}</textarea>`;
    } else if (cw.kind === 'counter') {
      bodyHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:10px;">
          <div style="font-size:36px;font-weight:700;font-variant-numeric:tabular-nums;" data-cw-count-val="${cw.id}">${cw.count || 0}</div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-sm" data-cw-dec="${cw.id}">-1</button>
            <button type="button" class="btn btn-sm btn-primary" data-cw-inc="${cw.id}">+1</button>
            <button type="button" class="btn btn-ghost btn-sm" data-cw-rst="${cw.id}">Reset</button>
          </div>
        </div>
      `;
    } else if (cw.kind === 'countdown') {
      let daysText = 'Set date';
      if (cw.targetDate) {
        const diff = Math.ceil((new Date(cw.targetDate + 'T00:00:00') - new Date()) / 86400000);
        daysText = diff > 0 ? `${diff}d left` : (diff === 0 ? 'Today!' : `${Math.abs(diff)}d ago`);
      }
      bodyHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:4px;">
          <div style="font-size:30px;font-weight:700;letter-spacing:-0.03em;color:var(--color-primary);">${daysText}</div>
          <div style="font-size:12px;color:var(--ink-tertiary);">${cw.targetDate || 'No target date'}</div>
        </div>
      `;
    } else if (cw.kind === 'stats') {
      const st = window.FeaturesModule ? FeaturesModule.computeStats() : { todayFocusMins: 0, rate: 0, streak: 0 };
      bodyHtml = `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;padding-top:8px;">
          <div><div style="font-size:20px;font-weight:700;">${st.todayFocusMins}m</div><div style="font-size:11px;color:var(--ink-tertiary);">Focus</div></div>
          <div><div style="font-size:20px;font-weight:700;">${st.rate}%</div><div style="font-size:11px;color:var(--ink-tertiary);">Tasks</div></div>
          <div><div style="font-size:20px;font-weight:700;">${st.streak}d</div><div style="font-size:11px;color:var(--ink-tertiary);">Streak</div></div>
        </div>
      `;
    }
    return `
      <div class="panel widget-card widget-custom" data-widget-id="${w.id}" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> ${TasksModule.escapeHtml(cw.title)}</div>
          <button type="button" class="btn-icon" data-cw-del="${cw.id}" title="Remove widget" style="width:26px;height:26px;">${Icons.trash()}</button>
        </div>
        <div class="panel-body">${bodyHtml}</div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  function renderMusicWidget(w, st) {
    return `
      <div class="panel widget-card widget-music" data-widget-id="music" style="${widgetStyle(w)}" ${fxAttrs(w)}>
        <div class="panel-header" data-drag-header>
          <div class="panel-title"><span class="widget-drag-handle" title="Drag anywhere">${Icons.grip()}</span> Music player</div>
          <button class="btn btn-ghost btn-sm" data-nav-go="music">Library</button>
        </div>
        <div class="panel-body" id="dash-music-player">
          ${NowPlaying.cardHtml(st)}
        </div>
        ${resizeHandleHtml()}
      </div>
    `;
  }

  // ---- Layout engine: no overlaps, page only grows downward ----
  const collides = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  // Resolve overlaps by pushing cards down. `pinnedId` keeps its rect.
  function resolveLayout(items, pinnedId) {
    const out = items.map((i) => ({ ...i }));
    const pinned = out.find((i) => i.id === pinnedId);
    const rest = out.filter((i) => i.id !== pinnedId).sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const placed = pinned ? [pinned] : [];
    for (const item of rest) {
      let guard = 0;
      let hit = placed.find((p) => collides(item, p));
      while (hit && guard++ < 200) {
        item.y = hit.y + hit.h;
        hit = placed.find((p) => collides(item, p));
      }
      placed.push(item);
    }
    return out;
  }

  function snapshot() {
    const upcomingCount = ScheduleModule.getUpcomingEvents();
    const minSchedH = computeScheduleAutoRows(upcomingCount);
    return PersonalisationModule.getSettings().widgets
      .filter((w) => w.visible)
      .map((w) => {
        const baseH = w.h || 4;
        const h = w.id === 'schedule' ? Math.max(baseH, minSchedH) : baseH;
        return { id: w.id, x: w.x || 0, y: w.y || 0, w: Math.min(COLS, w.w || 4), h };
      });
  }

  function applyRects(canvas, layout, skipId) {
    for (const r of layout) {
      if (r.id === skipId) continue;
      const el = canvas.querySelector(`.widget-card[data-widget-id="${r.id}"]`);
      if (!el) continue;
      el.style.left = `calc(${(r.x / COLS) * 100}% + ${GAP / 2}px)`;
      el.style.top = `${r.y * ROW_H}px`;
      el.style.width = `calc(${(r.w / COLS) * 100}% - ${GAP}px)`;
      el.style.height = `${r.h * ROW_H - GAP}px`;
    }
  }

  function setCanvasHeight(canvas, layout) {
    const maxRow = layout.reduce((acc, r) => Math.max(acc, r.y + r.h), 0);
    canvas.style.height = `${(maxRow + 1) * ROW_H}px`;
  }

  function persist(layout) {
    const map = {};
    layout.forEach((r) => { map[r.id] = { x: r.x, y: r.y, w: r.w, h: r.h }; });
    PersonalisationModule.setWidgetRects(map);
  }

  function setupGridInteractions(canvas) {
    // Heal any overlap left by old saved layouts.
    const initial = resolveLayout(snapshot(), null);
    applyRects(canvas, initial);
    setCanvasHeight(canvas, initial);
    persist(initial);

    const ghost = document.createElement('div');
    ghost.className = 'widget-ghost';
    canvas.appendChild(ghost);
    const showGhost = (r) => {
      ghost.style.left = `calc(${(r.x / COLS) * 100}% + ${GAP / 2}px)`;
      ghost.style.top = `${r.y * ROW_H}px`;
      ghost.style.width = `calc(${(r.w / COLS) * 100}% - ${GAP}px)`;
      ghost.style.height = `${r.h * ROW_H - GAP}px`;
      ghost.classList.add('visible');
    };

    function startInteraction(e, card, mode) {
      if (window.innerWidth <= 960) return;
      e.preventDefault();
      e.stopPropagation();
      const id = card.dataset.widgetId;
      const base = snapshot();
      const me = base.find((r) => r.id === id);
      if (!me) return;
      const colW = canvas.getBoundingClientRect().width / COLS;
      const startX = e.clientX;
      const startY = e.clientY;
      const cardRect = card.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const offL = cardRect.left - canvasRect.left;
      const offT = cardRect.top - canvasRect.top;
      let layout = base;

      card.classList.add('interacting', mode === 'drag' ? 'is-dragging' : 'is-resizing');
      canvas.classList.add('grid-active');
      document.body.classList.add('no-select');

      const onMove = (ev) => {
        const dxPx = ev.clientX - startX;
        const dyPx = ev.clientY - startY;
        const next = { ...me };
        if (mode === 'drag') {
          next.x = Math.max(0, Math.min(COLS - me.w, me.x + Math.round(dxPx / colW)));
          next.y = Math.max(0, me.y + Math.round(dyPx / ROW_H));
          // Card follows pointer smoothly; snapped slot shown by ghost.
          card.style.left = `${offL + dxPx}px`;
          card.style.top = `${Math.max(0, offT + dyPx)}px`;
        } else {
          next.w = Math.max(3, Math.min(COLS - me.x, me.w + Math.round(dxPx / colW)));
          next.h = Math.max(3, Math.min(20, me.h + Math.round(dyPx / ROW_H)));
          card.style.width = `${Math.max(colW * 3 - GAP, cardRect.width + dxPx)}px`;
          card.style.height = `${Math.max(ROW_H * 3 - GAP, cardRect.height + dyPx)}px`;
        }
        layout = resolveLayout(base.map((r) => (r.id === id ? next : r)), id);
        applyRects(canvas, layout, id);
        showGhost(next);
        setCanvasHeight(canvas, layout);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        card.classList.remove('interacting', 'is-dragging', 'is-resizing');
        canvas.classList.remove('grid-active');
        document.body.classList.remove('no-select');
        ghost.classList.remove('visible');
        applyRects(canvas, layout);
        setCanvasHeight(canvas, layout);
        persist(layout);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    canvas.querySelectorAll('.widget-card[data-widget-id]').forEach((card) => {
      const wdef = PersonalisationModule.getSettings().widgets.find((x) => x.id === card.dataset.widgetId);
      card.dataset.fxHeader = wdef?.fx?.header === false ? 'hidden' : 'shown';
      const cfg = document.createElement('button');
      cfg.className = 'widget-cfg'; cfg.type = 'button'; cfg.title = 'Customize card'; cfg.setAttribute('aria-label', 'Customize card');
      cfg.innerHTML = Icons.sliders(14);
      cfg.addEventListener('pointerdown', (e) => e.stopPropagation());
      cfg.addEventListener('click', () => openFxPopover(card, cfg));
      card.appendChild(cfg);
      (card.dataset.fxHeader === 'hidden' ? card : card.querySelector('[data-drag-header]'))?.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button, input, select, a, label, .panel-body')) return;
        startInteraction(e, card, 'drag');
      });
      card.querySelector('[data-resize-handle]')?.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        startInteraction(e, card, 'resize');
      });
    });
  }

  function renderView(container) {
    cleanup();
    const settings = PersonalisationModule.getSettings();
    const timerState = TimerEngine.getState();
    const musicState = MusicModule.getState();

    const customMap = Object.fromEntries((window.FeaturesModule ? FeaturesModule.getCustomWidgets() : []).map((c) => [c.id, c]));
    const renderers = {
      clock: (w) => renderClockWidget(w),
      timer: (w) => renderTimerWidget(w, timerState),
      tasks: (w) => renderTasksWidget(w),
      schedule: (w) => renderScheduleWidget(w),
      alarms: (w) => renderAlarmsWidget(w),
      calculator: (w) => renderCalculatorWidget(w),
      music: (w) => renderMusicWidget(w, musicState)
    };
    const renderAny = (w) => {
      if (renderers[w.id]) return renderers[w.id](w);
      if (customMap[w.id]) return renderCustomWidget(w, customMap[w.id]);
      return '';
    };

    const visibleWidgets = settings.widgets.filter((w) => w.visible && (renderers[w.id] || customMap[w.id]));
    const activeProf = window.FeaturesModule ? FeaturesModule.getProfiles().find((p) => p.id === FeaturesModule.getActiveProfileId()) : null;

    container.innerHTML = `
      <div class="view-inner">
        <div class="home-action-strip" role="toolbar" aria-label="Workspace tools">
          <button type="button" class="home-icon-btn" id="home-add-cw-btn" title="Add custom widget" aria-label="Add custom widget">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><line x1="17.5" y1="14" x2="17.5" y2="21"/><line x1="14" y1="17.5" x2="21" y2="17.5"/></svg>
          </button>
          <button type="button" class="home-icon-btn" id="home-focus-env-btn" title="Focus environment & Zen mode" aria-label="Focus environment">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <button type="button" class="home-icon-btn" id="home-smart-plan-btn" title="Smart daily planner" aria-label="Smart daily planner">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><path d="M9 14l2 2 4-4"/></svg>
          </button>
          <button type="button" class="home-icon-btn" id="home-recap-btn" title="Daily reflection" aria-label="Daily reflection">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          </button>
          <button type="button" class="home-icon-btn is-accent" id="home-profiles-btn" title="Profile: ${TasksModule.escapeHtml(activeProf ? activeProf.name : 'Default')}" aria-label="Switch workspace profile">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
          </button>
        </div>
        <div class="dashboard-canvas" id="dashboard-canvas">
          ${visibleWidgets.length
            ? visibleWidgets.map((w) => renderAny(w)).join('')
            : '<div class="panel"><div class="empty-state">All dashboard widgets are hidden. Enable widgets in Personalisation.</div></div>'}
        </div>
      </div>
    `;

    const canvas = container.querySelector('#dashboard-canvas');
    if (canvas && visibleWidgets.length) {
      setupGridInteractions(canvas);
    }

    // Clock tick (local + world clocks)
    if (container.querySelector('#dash-clock-time')) {
      clockInterval = setInterval(() => {
        const now = new Date();
        const tEl = container.querySelector('#dash-clock-time');
        const dEl = container.querySelector('#dash-clock-date');
        const secOff = container.querySelector('.widget-clock')?.dataset.fxSeconds === 'off';
        if (tEl) tEl.textContent = Fmt.time(now, secOff ? { seconds: false } : {});
        if (dEl) dEl.textContent = Fmt.date(now);
        container.querySelectorAll('[data-wc-tz]').forEach((el) => {
          el.textContent = formatWorldTime(now, el.dataset.wcTz, container.querySelector('.widget-clock')?.dataset.fxSeconds !== 'off');
        });
      }, 1000);
    }
    container.querySelector('#dash-clock-cities')?.addEventListener('click', () => openWorldClocksModal(container));

    // Alarms bindings
    container.querySelector('#dash-add-alarm')?.addEventListener('click', () => openAddAlarmModal(container));
    container.querySelector('#dash-alarms-body')?.addEventListener('click', (e) => {
      const tog = e.target.closest('[data-alarm-toggle]');
      if (tog) {
        const alarms = Storage.get('alarms', []);
        const al = alarms.find((x) => x.id === tog.dataset.alarmToggle);
        if (al) {
          al.enabled = !al.enabled;
          Storage.set('alarms', alarms);
          container.querySelector('#dash-alarms-body').innerHTML = renderAlarmsInnerHtml();
        }
        return;
      }
      const del = e.target.closest('[data-alarm-del]');
      if (del) {
        const alarms = Storage.get('alarms', []).filter((x) => x.id !== del.dataset.alarmDel);
        Storage.set('alarms', alarms);
        container.querySelector('#dash-alarms-body').innerHTML = renderAlarmsInnerHtml();
      }
    });

    // Calculator bindings
    container.querySelectorAll('[data-calc-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.calcKey;
        if (k === 'C') {
          calcExpr = '';
          calcDisplay = '0';
        } else if (k === '⌫') {
          calcExpr = calcExpr.slice(0, -1);
          calcDisplay = calcExpr || '0';
        } else if (k === '=') {
          const res = safeEvaluateCalc(calcExpr || calcDisplay);
          calcExpr = (calcExpr || calcDisplay) + ' =';
          calcDisplay = res;
        } else {
          if (calcExpr.endsWith(' =')) calcExpr = /^[0-9.]$/.test(k) ? '' : calcDisplay;
          const isOp = /^[+−×÷%]$/.test(k);
          if (isOp && /^[+−×÷%]$/.test(calcExpr.slice(-1))) calcExpr = calcExpr.slice(0, -1) + k;
          else calcExpr += k;
          calcDisplay = calcExpr;
        }
        const eEl = container.querySelector('#dash-calc-expr');
        const vEl = container.querySelector('#dash-calc-val');
        if (eEl) eEl.textContent = calcExpr;
        if (vEl) vEl.textContent = calcDisplay;
      });
    });

    // Timer bindings
    container.querySelector('#dash-timer-toggle')?.addEventListener('click', () => TimerEngine.toggle());
    container.querySelector('#dash-timer-reset')?.addEventListener('click', () => TimerEngine.reset());
    container.querySelectorAll('[data-timer-mode]').forEach((btn) => {
      btn.addEventListener('click', () => TimerEngine.setMode(btn.dataset.timerMode));
    });
    container.querySelector('#dash-timer-auto')?.addEventListener('change', (e) => {
      TimerEngine.updateConfig({ autoTransition: e.target.checked });
    });
    container.querySelector('#dash-timer-settings-toggle')?.addEventListener('click', () => {
      timerSettingsOpen = !timerSettingsOpen;
      const box = container.querySelector('#dash-timer-settings');
      const btn = container.querySelector('#dash-timer-settings-toggle');
      if (box) box.style.display = timerSettingsOpen ? 'grid' : 'none';
      if (btn) btn.textContent = timerSettingsOpen ? 'Hide options' : 'Options';
    });
    container.querySelector('#cfg-focus-min')?.addEventListener('change', (e) => {
      TimerEngine.updateConfig({ focusMinutes: Math.max(1, Number(e.target.value) || 25) });
    });
    container.querySelector('#cfg-short-min')?.addEventListener('change', (e) => {
      TimerEngine.updateConfig({ shortBreakMinutes: Math.max(1, Number(e.target.value) || 5) });
    });
    container.querySelector('#cfg-long-min')?.addEventListener('change', (e) => {
      TimerEngine.updateConfig({ longBreakMinutes: Math.max(1, Number(e.target.value) || 15) });
    });
    container.querySelector('#cfg-alarm-sound')?.addEventListener('change', (e) => {
      TimerEngine.updateConfig({ alarmSound: e.target.value });
    });
    container.querySelector('#cfg-alarm-vol')?.addEventListener('input', (e) => {
      TimerEngine.updateConfig({ alarmVolume: Number(e.target.value) });
    });
    container.querySelector('#cfg-alarm-test')?.addEventListener('click', () => TimerEngine.playAlarm());

    unsubTimer = TimerEngine.subscribe((st) => {
      const digits = container.querySelector('#dash-timer-digits');
      const arc = container.querySelector('#dash-timer-arc');
      const toggleBtn = container.querySelector('#dash-timer-toggle');
      const modeLbl = container.querySelector('#dash-timer-mode-label');
      if (digits) digits.textContent = TimerEngine.formatMs(st.remainingMs);
      if (arc) {
        const c = 2 * Math.PI * 30;
        arc.setAttribute('stroke-dashoffset', String(c * (1 - st.progress)));
      }
      if (toggleBtn) {
        toggleBtn.classList.toggle('is-playing', st.running);
        toggleBtn.setAttribute('aria-label', st.running ? 'Pause timer' : 'Start timer');
        toggleBtn.title = st.running ? 'Pause' : 'Start';
      }
      if (modeLbl) {
        modeLbl.textContent = st.mode === 'focus' ? 'Focus session' : (st.mode === 'shortBreak' ? 'Short break' : 'Long break');
      }
      container.querySelectorAll('[data-timer-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.timerMode === st.mode);
      });
    });

    // Tasks widget bindings (event delegation so live updates stay interactive)
    container.querySelector('#dash-add-task')?.addEventListener('click', () => TasksModule.openTaskModal());
    container.querySelector('#dash-tasks-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dash-toggle]');
      if (btn) TasksModule.toggleTask(btn.dataset.dashToggle);
    });
    unsubTasks = TasksModule.subscribe(() => {
      const list = container.querySelector('#dash-tasks-list');
      if (list) list.innerHTML = renderTasksInnerHtml();
      const pill = container.querySelector('#dash-daily-reset-pill');
      if (pill) pill.textContent = TasksModule.formatResetCountdown();
    });

    // Schedule widget bindings + auto-extending scrollable card
    container.querySelector('#dash-add-event')?.addEventListener('click', () => ScheduleModule.openEventModal());
    container.querySelector('#dash-schedule-body')?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-dash-event-id]');
      if (!row) return;
      const ev = ScheduleModule.getEventById(row.dataset.dashEventId);
      if (ev) ScheduleModule.openEventModal(ev);
    });
    unsubSchedule = ScheduleModule.subscribe(() => {
      const body = container.querySelector('#dash-schedule-body');
      const upcoming = ScheduleModule.getUpcomingEvents();
      if (body) {
        body.style.padding = upcoming.length ? '4px 0 8px' : '16px';
        body.innerHTML = renderScheduleInnerHtml();
      }
      const titleBadge = container.querySelector('.widget-schedule .count-badge');
      if (titleBadge) titleBadge.textContent = upcoming.length ? String(upcoming.length) : '';
      if (canvas && window.innerWidth > 960) {
        const nextLayout = resolveLayout(snapshot(), 'schedule');
        applyRects(canvas, nextLayout);
        setCanvasHeight(canvas, nextLayout);
      }
    });

    // Music widget bindings
    const musicRoot = container.querySelector('#dash-music-player');
    if (musicRoot) {
      MusicModule.bindPlayerControls(musicRoot);
      NowPlaying.bindCard(musicRoot);
      unsubMusic = MusicModule.subscribe((st) => MusicModule.syncPlayerControls(musicRoot, st));
    }


    // Custom alarm upload & clear
    container.querySelector('#cfg-alarm-upload')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await TimerEngine.setCustomAlarm(file);
        App.toast('Custom alarm uploaded: ' + file.name);
        renderView(container);
      } catch {
        App.toast('Could not load audio file');
      }
    });
    container.querySelector('#cfg-alarm-clear')?.addEventListener('click', async () => {
      await TimerEngine.clearCustomAlarm();
      App.toast('Custom alarm removed');
      renderView(container);
    });

    // Home action strip bindings
    container.querySelector('#home-add-cw-btn')?.addEventListener('click', () => window.FeaturesModule && FeaturesModule.openAddCustomWidgetModal());
    container.querySelector('#home-focus-env-btn')?.addEventListener('click', () => window.PlatformModule && PlatformModule.openFocusEnvironmentModal());
    container.querySelector('#home-smart-plan-btn')?.addEventListener('click', () => window.PlatformModule && PlatformModule.openSmartPlannerModal());
    container.querySelector('#home-recap-btn')?.addEventListener('click', () => window.FeaturesModule && FeaturesModule.openDailyRecapModal());
    container.querySelector('#home-profiles-btn')?.addEventListener('click', () => window.FeaturesModule && FeaturesModule.openProfilesModal());

    // Custom widget interactions
    container.querySelectorAll('[data-cw-note]').forEach((ta) => {
      ta.addEventListener('input', () => FeaturesModule.updateCustomWidget(ta.dataset.cwNote, { content: ta.value }));
    });
    container.querySelectorAll('[data-cw-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.cwInc;
        const cw = FeaturesModule.getCustomWidgets().find((x) => x.id === id);
        if (!cw) return;
        const next = (cw.count || 0) + 1;
        FeaturesModule.updateCustomWidget(id, { count: next });
        const el = container.querySelector(`[data-cw-count-val="${id}"]`);
        if (el) el.textContent = String(next);
      });
    });
    container.querySelectorAll('[data-cw-dec]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.cwDec;
        const cw = FeaturesModule.getCustomWidgets().find((x) => x.id === id);
        if (!cw) return;
        const next = Math.max(0, (cw.count || 0) - 1);
        FeaturesModule.updateCustomWidget(id, { count: next });
        const el = container.querySelector(`[data-cw-count-val="${id}"]`);
        if (el) el.textContent = String(next);
      });
    });
    container.querySelectorAll('[data-cw-rst]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.cwRst;
        FeaturesModule.updateCustomWidget(id, { count: 0 });
        const el = container.querySelector(`[data-cw-count-val="${id}"]`);
        if (el) el.textContent = '0';
      });
    });
    container.querySelectorAll('[data-cw-del]').forEach((b) => {
      b.addEventListener('click', () => {
        FeaturesModule.deleteCustomWidget(b.dataset.cwDel);
        renderView(container);
        App.toast('Custom widget removed');
      });
    });

    // Navigation shortcuts
    container.querySelectorAll('[data-nav-go]').forEach((btn) => {
      btn.addEventListener('click', () => App.navigate(btn.dataset.navGo));
    });
  }

  return {
    renderView,
    cleanup
  };
})();
