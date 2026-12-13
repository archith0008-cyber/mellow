/* Mellow Extended Features: Personal Statistics, Custom Task Themes, Profiles, Templates, Custom Widgets, Daily Recap & Quick Capture */
window.FeaturesModule = (() => {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ==================== 1. CUSTOM TASK THEMES ====================
  const DEFAULT_TASK_THEME = {
    highColor: '#dc2626',
    mediumColor: '#d97706',
    lowColor: '#16a34a',
    dailyColor: '#2563eb',
    highLabel: 'High',
    mediumLabel: 'Medium',
    lowLabel: 'Low',
    dailyLabel: 'Daily',
    density: 'comfortable', // 'comfortable' | 'compact' | 'carded'
    doneStyle: 'strike'     // 'strike' | 'fade' | 'pill'
  };

  function getTaskTheme() {
    return { ...DEFAULT_TASK_THEME, ...Storage.get('task_theme', {}) };
  }

  function applyTaskTheme(t = getTaskTheme()) {
    const r = document.documentElement;
    r.style.setProperty('--task-high', t.highColor);
    r.style.setProperty('--task-med', t.mediumColor);
    r.style.setProperty('--task-low', t.lowColor);
    r.style.setProperty('--task-daily', t.dailyColor);
    r.dataset.taskDensity = t.density || 'comfortable';
    r.dataset.taskDone = t.doneStyle || 'strike';
  }

  function saveTaskTheme(next) {
    const merged = { ...getTaskTheme(), ...next };
    Storage.set('task_theme', merged);
    applyTaskTheme(merged);
    return merged;
  }

  function openTaskThemeModal() {
    const t = getTaskTheme();
    const body = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">High label & colour</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="tt-high-lbl" class="input" type="text" value="${esc(t.highLabel)}" maxlength="16" />
              <input id="tt-high-col" type="color" value="${t.highColor}" style="width:38px;height:34px;border:0;background:none;cursor:pointer;" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Medium label & colour</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="tt-med-lbl" class="input" type="text" value="${esc(t.mediumLabel)}" maxlength="16" />
              <input id="tt-med-col" type="color" value="${t.mediumColor}" style="width:38px;height:34px;border:0;background:none;cursor:pointer;" />
            </div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Low label & colour</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="tt-low-lbl" class="input" type="text" value="${esc(t.lowLabel)}" maxlength="16" />
              <input id="tt-low-col" type="color" value="${t.lowColor}" style="width:38px;height:34px;border:0;background:none;cursor:pointer;" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Daily label & colour</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="tt-daily-lbl" class="input" type="text" value="${esc(t.dailyLabel)}" maxlength="16" />
              <input id="tt-daily-col" type="color" value="${t.dailyColor}" style="width:38px;height:34px;border:0;background:none;cursor:pointer;" />
            </div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Row layout</label>
            <select id="tt-density" class="select">
              <option value="comfortable" ${t.density === 'comfortable' ? 'selected' : ''}>Comfortable</option>
              <option value="compact" ${t.density === 'compact' ? 'selected' : ''}>Compact</option>
              <option value="carded" ${t.density === 'carded' ? 'selected' : ''}>Carded rows</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Completed style</label>
            <select id="tt-done" class="select">
              <option value="strike" ${t.doneStyle === 'strike' ? 'selected' : ''}>Strikethrough</option>
              <option value="fade" ${t.doneStyle === 'fade' ? 'selected' : ''}>Soft fade</option>
              <option value="pill" ${t.doneStyle === 'pill' ? 'selected' : ''}>Checkmark only</option>
            </select>
          </div>
        </div>
      </div>
    `;
    App.openModal({
      title: 'Custom Task Theme',
      body,
      confirmText: 'Apply theme',
      onConfirm: () => {
        saveTaskTheme({
          highLabel: document.getElementById('tt-high-lbl').value.trim() || 'High',
          highColor: document.getElementById('tt-high-col').value,
          mediumLabel: document.getElementById('tt-med-lbl').value.trim() || 'Medium',
          mediumColor: document.getElementById('tt-med-col').value,
          lowLabel: document.getElementById('tt-low-lbl').value.trim() || 'Low',
          lowColor: document.getElementById('tt-low-col').value,
          dailyLabel: document.getElementById('tt-daily-lbl').value.trim() || 'Daily',
          dailyColor: document.getElementById('tt-daily-col').value,
          density: document.getElementById('tt-density').value,
          doneStyle: document.getElementById('tt-done').value
        });
        if (window.App) App.navigate(Storage.get('last_route', 'tasks'));
        App.toast('Task theme updated');
        return true;
      }
    });
  }

  // ==================== 2. CUSTOM WIDGETS ====================
  function getCustomWidgets() {
    return Storage.get('custom_widgets', []);
  }

  function saveCustomWidgets(list) {
    Storage.set('custom_widgets', list);
  }

  function addCustomWidget({ kind, title, targetDate, accent }) {
    const id = 'cw_' + Date.now().toString(36);
    const list = getCustomWidgets();
    list.push({
      id,
      kind, // 'note' | 'counter' | 'countdown' | 'stats'
      title: title || 'Custom Widget',
      content: '',
      count: 0,
      goal: 8,
      targetDate: targetDate || '',
      accent: accent || '#2563eb'
    });
    saveCustomWidgets(list);

    const settings = PersonalisationModule.getSettings();
    const maxY = settings.widgets.reduce((m, w) => Math.max(m, (w.y || 0) + (w.h || 4)), 0);
    const nextWidgets = [...settings.widgets, { id, x: 0, y: maxY, w: 4, h: 4, visible: true }];
    PersonalisationModule.update({ widgets: nextWidgets });
    return id;
  }

  function updateCustomWidget(id, patch) {
    const list = getCustomWidgets().map((w) => (w.id === id ? { ...w, ...patch } : w));
    saveCustomWidgets(list);
  }

  function deleteCustomWidget(id) {
    saveCustomWidgets(getCustomWidgets().filter((w) => w.id !== id));
    const settings = PersonalisationModule.getSettings();
    PersonalisationModule.update({ widgets: settings.widgets.filter((w) => w.id !== id) });
  }

  function openAddCustomWidgetModal() {
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-group">
          <label class="form-label">Widget type</label>
          <select id="cw-kind" class="select">
            <option value="note">Scratchpad / Quick Note</option>
            <option value="counter">Habit / Tally Counter</option>
            <option value="countdown">Goal Countdown</option>
            <option value="stats">Personal Stats Snapshot</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Widget title</label>
          <input id="cw-title" class="input" type="text" placeholder="e.g. Brain dump, Hydration, Launch day" required />
        </div>
        <div class="form-group" id="cw-date-wrap" style="display:none;">
          <label class="form-label">Target date</label>
          <input id="cw-date" class="input" type="date" />
        </div>
      </div>
    `;
    App.openModal({
      title: 'Add Custom Widget',
      body,
      confirmText: 'Add to Home',
      onConfirm: () => {
        const kind = document.getElementById('cw-kind').value;
        const title = document.getElementById('cw-title').value.trim() || 'Custom Widget';
        const targetDate = document.getElementById('cw-date')?.value || '';
        addCustomWidget({ kind, title, targetDate });
        App.navigate('home');
        App.toast('Custom widget added to Home');
        return true;
      }
    });
    setTimeout(() => {
      const sel = document.getElementById('cw-kind');
      const wrap = document.getElementById('cw-date-wrap');
      sel?.addEventListener('change', () => {
        if (wrap) wrap.style.display = sel.value === 'countdown' ? '' : 'none';
      });
      document.getElementById('cw-title')?.focus();
    }, 30);
  }

  // ==================== 3. CUSTOM FOCUS DOCK PROFILES ====================
  const DEFAULT_PROFILES = [
    { id: 'default', name: 'Default Workspace', theme: 'light', accent: '#2563eb', focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 }
  ];

  function getProfiles() {
    let list = Storage.get('workspace_profiles', null);
    if (!list || !list.length) {
      list = DEFAULT_PROFILES;
      Storage.set('workspace_profiles', list);
    }
    return list;
  }

  function getActiveProfileId() {
    return Storage.get('active_profile_id', getProfiles()[0]?.id || 'default');
  }

  // Every profile keeps its own look: all personalisation settings, timer, task theme, wallpaper and music.
  const PROFILE_MEDIA = ['wallpaper', 'bg_music'];
  let switchingProfile = false;

  async function copyMedia(from, to) {
    const rec = await Storage.idbGet('media', from);
    if (rec) await Storage.idbPut('media', { ...rec, key: to });
    else if (await Storage.idbGet('media', to)) await Storage.idbDelete('media', to);
  }

  async function switchProfile(profileId) {
    const list = getProfiles();
    const prof = list.find((p) => p.id === profileId);
    if (!prof || switchingProfile) return;
    switchingProfile = true;
    try {
      const outId = getActiveProfileId();
      const outgoing = outId !== prof.id && list.find((p) => p.id === outId);
      if (outgoing) {
        outgoing.look = JSON.parse(JSON.stringify({ settings: PersonalisationModule.getSettings(), timer: TimerEngine.getState().config }));
        for (const name of PROFILE_MEDIA) await copyMedia(name, `${name}~${outId}`);
        Storage.set('workspace_profiles', list);
      }
      Storage.set('active_profile_id', prof.id);
      if (prof.look && outId !== prof.id) {
        for (const name of PROFILE_MEDIA) await copyMedia(`${name}~${prof.id}`, name);
        await PersonalisationModule.initMedia();
        PersonalisationModule.update(prof.look.settings);
        TimerEngine.updateConfig(prof.look.timer);
        PersonalisationModule.startBgMusic?.();
      } else if (!prof.look) { // a new profile starts from what is on screen, plus its own choices
        const patch = {};
        if (prof.theme) patch.theme = prof.theme;
        if (prof.accent) patch.accentColor = prof.accent;
        if (prof.widgets) patch.widgets = prof.widgets;
        if (Object.keys(patch).length) PersonalisationModule.update(patch);
        if (prof.focusMinutes) {
          TimerEngine.updateConfig({ focusMinutes: prof.focusMinutes, shortBreakMinutes: prof.shortBreakMinutes || 5, longBreakMinutes: prof.longBreakMinutes || 15 });
        }
      }
      if (prof.taskTheme) saveTaskTheme(prof.taskTheme);
    } finally { switchingProfile = false; }
    // Each profile has its own data, so reload to load that profile's tasks, schedule and notes.
    App.toast(`Switching to "${prof.name}"...`);
    setTimeout(() => location.reload(), 250);
  }

  function createCustomProfile({ name, theme, accent, focusMinutes, shortBreakMinutes, longBreakMinutes, includeCurrentLayout }) {
    const settings = PersonalisationModule.getSettings();
    const list = getProfiles();
    const id = 'prof_' + Date.now().toString(36);
    const prof = {
      id,
      name: name.trim(),
      theme: theme || settings.theme,
      accent: accent || settings.accentColor,
      focusMinutes: Math.max(1, Number(focusMinutes) || 25),
      shortBreakMinutes: Math.max(1, Number(shortBreakMinutes) || 5),
      longBreakMinutes: Math.max(1, Number(longBreakMinutes) || 15),
      widgets: includeCurrentLayout ? settings.widgets : undefined,
      taskTheme: includeCurrentLayout ? getTaskTheme() : undefined
    };
    list.push(prof);
    Storage.set('workspace_profiles', list);
    switchProfile(id);
    return prof;
  }

  function deleteProfile(profileId) {
    const list = getProfiles().filter((p) => p.id !== profileId);
    if (!list.length) return;
    Storage.set('workspace_profiles', list);
    Storage.purgeProfile(profileId);
    if (getActiveProfileId() === profileId) {
      switchProfile(list[0].id);
    }
  }

  function openProfilesModal() {
    const list = getProfiles();
    const activeId = getActiveProfileId();
    const curSettings = PersonalisationModule.getSettings();
    const curTimer = TimerEngine.getState().config;
    const body = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Create your own workspace profiles with custom theme, accent colour, and timer durations, then switch anytime.</div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:190px;overflow-y:auto;">
          ${list.map((p) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid ${p.id === activeId ? 'var(--color-primary)' : 'var(--border-subtle)'};background:var(--bg-surface);">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <span style="width:12px;height:12px;border-radius:50%;background:${p.accent || '#2563eb'};flex:none;"></span>
                <div style="min-width:0;">
                  <div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)} ${p.id === activeId ? '<span class="pill pill-daily" style="margin-left:4px;">Active</span>' : ''}</div>
                  <div style="font-size:11.5px;color:var(--ink-tertiary);">${p.theme === 'dark' ? 'Dark' : 'Light'} · ${p.focusMinutes || 25}m / ${p.shortBreakMinutes || 5}m</div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex:none;">
                <button type="button" class="btn btn-sm ${p.id === activeId ? '' : 'btn-primary'}" data-use-prof="${p.id}">${p.id === activeId ? 'Active' : 'Use'}</button>
                ${list.length > 1 ? `<button type="button" class="btn-icon" data-del-prof="${p.id}" title="Delete profile" style="width:28px;height:28px;">${Icons.trash()}</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>

        <div style="padding-top:12px;border-top:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:12.5px;font-weight:600;color:var(--ink-primary);">Create your own profile</div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Profile name</label>
              <input id="cp-name" class="input" type="text" placeholder="e.g. Late Night Coding" />
            </div>
            <div class="form-group">
              <label class="form-label">Theme &amp; Accent</label>
              <div style="display:flex;gap:8px;align-items:center;">
                <select id="cp-theme" class="select">
                  <option value="light" ${curSettings.theme === 'light' ? 'selected' : ''}>Light</option>
                  <option value="dark" ${curSettings.theme === 'dark' ? 'selected' : ''}>Dark</option>
                </select>
                <input id="cp-accent" type="color" value="${curSettings.accentColor || '#2563eb'}" style="width:38px;height:34px;border:0;background:none;cursor:pointer;flex:none;" />
              </div>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Focus (min)</label>
              <input id="cp-focus" class="input" type="number" min="1" max="180" value="${curTimer.focusMinutes}" />
            </div>
            <div class="form-group">
              <label class="form-label">Short break (min)</label>
              <input id="cp-short" class="input" type="number" min="1" max="60" value="${curTimer.shortBreakMinutes}" />
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ink-secondary);cursor:pointer;">
            <input type="checkbox" id="cp-keep-layout" checked />
            Include my current widget layout &amp; task theme
          </label>
          <button type="button" class="btn btn-primary" id="cp-create-btn">Create &amp; Activate Profile</button>
        </div>
      </div>
    `;
    App.openModal({ title: 'Mellow Profiles', body, confirmText: 'Done', onConfirm: () => true });
    setTimeout(() => {
      document.querySelectorAll('[data-use-prof]').forEach((btn) => {
        btn.addEventListener('click', () => {
          App.closeModal();
          switchProfile(btn.dataset.useProf);
        });
      });
      document.querySelectorAll('[data-del-prof]').forEach((btn) => {
        btn.addEventListener('click', () => {
          deleteProfile(btn.dataset.delProf);
          App.closeModal();
          openProfilesModal();
          App.toast('Profile deleted');
        });
      });
      document.getElementById('cp-create-btn')?.addEventListener('click', () => {
        const name = document.getElementById('cp-name').value.trim();
        if (!name) { App.toast('Enter a profile name'); return; }
        App.closeModal();
        createCustomProfile({
          name,
          theme: document.getElementById('cp-theme').value,
          accent: document.getElementById('cp-accent').value,
          focusMinutes: document.getElementById('cp-focus').value,
          shortBreakMinutes: document.getElementById('cp-short').value,
          longBreakMinutes: curTimer.longBreakMinutes,
          includeCurrentLayout: document.getElementById('cp-keep-layout').checked
        });
      });
    }, 30);
  }

  // ==================== NEW ACCOUNT ONBOARDING ====================
  // Completion is stored per device (guest: intro_complete) and per account (local flag + auth metadata,
  // so it follows the account to other devices). Only an explicit replay shows it again.
  let onboardingActive = false;
  // App shortcuts stay off while the setup sheet is up.
  window.addEventListener('keydown', (e) => {
    if (onboardingActive && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  let onboardingChecking = null;
  const onboardingKey = (user) => (user?.id ? `account_onboarding_${user.id}` : 'intro_complete');

  function markOnboarded(user) {
    Storage.set(onboardingKey(user), true);
    Storage.set('intro_complete', true);
    if (user?.id && !user.user_metadata?.mellow_onboarded) {
      window.SupabaseClient?.get()?.auth.updateUser({ data: { mellow_onboarded: true } }).catch(() => {});
    }
  }

  async function needsOnboarding(user) {
    if (!user?.id) return !Storage.get('intro_complete', false);
    if (user.user_metadata?.mellow_onboarded) return false;
    if (Storage.get(onboardingKey(user), false)) { markOnboarded(user); return false; }
    const sb = window.SupabaseClient?.get();
    if (!sb) return false;
    const { data, error } = await sb.from('user_sync_data').select('user_id').eq('user_id', user.id).maybeSingle();
    if (error) return false; // cannot tell: never nag an existing user
    // An account that already has synced data is not a new user.
    if (data && Date.now() - Date.parse(user.created_at || 0) > 10 * 60 * 1000) { markOnboarded(user); return false; }
    return true;
  }

  async function startAccountOnboarding(user = null, force = false) {
    if (onboardingActive || onboardingChecking === (user?.id || 'guest') || document.getElementById('tour-root')) return;
    if (!force) {
      onboardingChecking = user?.id || 'guest';
      try { if (!(await needsOnboarding(user))) return; }
      catch { return; }
      finally { onboardingChecking = null; }
      if (onboardingActive) return;
    }
    onboardingActive = true;

    const settings = PersonalisationModule.getSettings();
    const timerCfg = TimerEngine.getState().config;
    const state = {
      step: 0,
      profileName: user?.user_metadata?.display_name ? `${user.user_metadata.display_name}'s Dock` : 'My Workspace',
      theme: settings.theme || 'light',
      accent: settings.accentColor || '#2563eb',
      focusMinutes: timerCfg.focusMinutes || 25,
      shortBreakMinutes: timerCfg.shortBreakMinutes || 5,
      firstDailyTask: '',
      widgets: Object.fromEntries(settings.widgets.filter((w) => !w.id.startsWith('cw_')).map((w) => [w.id, w.visible]))
    };
    const STEPS = [
      { name: 'Look', title: 'Make it yours', lead: 'Name your workspace and pick how it looks. Changes preview straight away.' },
      { name: 'Focus', title: 'Set your rhythm', lead: 'Choose your timer lengths. A daily task comes back every morning.' },
      { name: 'Home', title: 'Choose your cards', lead: 'Pick what shows on Home. You can move and resize cards later.' }
    ];
    const SWATCHES = ['#0d9488', '#2563eb', '#059669', '#ea580c', '#e11d48', '#64748b'];
    const CARDS = { clock: 'Date & clock', timer: 'Focus timer', tasks: "Today's tasks", schedule: 'Upcoming schedule', alarms: 'Alarms', calculator: 'Calculator', music: 'Music player' };

    const val = (id) => document.getElementById(id)?.value;
    // Keep what was typed when moving in either direction.
    const capture = () => {
      if (state.step === 0) state.profileName = val('ob-prof-name')?.trim() || 'My Workspace';
      if (state.step === 1) {
        state.focusMinutes = Math.min(180, Math.max(1, Number(val('ob-focus')) || 25));
        state.shortBreakMinutes = Math.min(60, Math.max(1, Number(val('ob-short')) || 5));
        state.firstDailyTask = val('ob-daily-task')?.trim() || '';
      }
      if (state.step === 2) document.querySelectorAll('[data-ob-widget]').forEach((cb) => { state.widgets[cb.dataset.obWidget] = cb.checked; });
    };
    const done = () => { onboardingActive = false; markOnboarded(user); };

    const finish = () => {
      const curW = PersonalisationModule.getSettings().widgets.map((w) => (w.id in state.widgets ? { ...w, visible: state.widgets[w.id] } : w));
      PersonalisationModule.update({ theme: state.theme, accentColor: state.accent, widgets: curW });
      TimerEngine.updateConfig({ focusMinutes: state.focusMinutes, shortBreakMinutes: state.shortBreakMinutes });
      if (state.firstDailyTask) TasksModule.addTask({ title: state.firstDailyTask, type: 'daily', priority: 'medium', category: 'Work' });
      const existing = getProfiles();
      const prof = { name: state.profileName, theme: state.theme, accent: state.accent, focusMinutes: state.focusMinutes, shortBreakMinutes: state.shortBreakMinutes, widgets: curW };
      if (existing.length === 1) {
        // First-time setup names the workspace you already have (and keeps its data).
        Storage.set('workspace_profiles', [{ ...existing[0], ...prof, id: existing[0].id }]);
      } else {
        const newId = 'prof_' + Date.now().toString(36);
        Storage.set('workspace_profiles', [...existing, { ...prof, id: newId }]);
        Storage.set('active_profile_id', newId);
        setTimeout(() => location.reload(), 600);
      }
      done();
      App.navigate('home');
      App.toast(`Workspace "${state.profileName}" ready`);
      setTimeout(() => window.TourModule?.start(true), 400);
    };

    const panel = () => {
      if (state.step === 0) {
        return `
          <label class="ob-field"><span>Workspace name</span><input id="ob-prof-name" class="input" type="text" value="${esc(state.profileName)}" maxlength="40" /></label>
          <div class="ob-field"><span>Appearance</span>
            <div class="ob-themes">
              ${['light', 'dark'].map((t) => `<button type="button" class="ob-theme ob-theme--${t}" data-ob-theme="${t}" aria-pressed="${state.theme === t}"><i><b></b><b></b><b></b></i>${t === 'light' ? 'Light' : 'Dark'}</button>`).join('')}
            </div>
          </div>
          <div class="ob-field"><span>Accent colour</span>
            <div class="ob-swatches">
              ${SWATCHES.map((c) => `<button type="button" class="ob-swatch" data-ob-swatch="${c}" style="--c:${c}" aria-label="Accent ${c}" aria-pressed="${state.accent === c}"></button>`).join('')}
              <input id="ob-accent" type="color" value="${esc(state.accent)}" aria-label="Custom accent colour" />
            </div>
          </div>`;
      }
      if (state.step === 1) {
        return `
          <div class="ob-row">
            <label class="ob-field"><span>Focus (minutes)</span><input id="ob-focus" class="input" type="number" min="1" max="180" value="${state.focusMinutes}" /></label>
            <label class="ob-field"><span>Short break (minutes)</span><input id="ob-short" class="input" type="number" min="1" max="60" value="${state.shortBreakMinutes}" /></label>
          </div>
          <label class="ob-field"><span>First daily task (optional)</span><input id="ob-daily-task" class="input" type="text" value="${esc(state.firstDailyTask)}" placeholder="Plan top 3 priorities" /></label>`;
      }
      return `<div class="ob-cards">${Object.entries(CARDS).filter(([id]) => id in state.widgets).map(([id, label]) => `
        <label class="ob-card"><input type="checkbox" data-ob-widget="${id}" ${state.widgets[id] !== false ? 'checked' : ''} /><span>${label}</span></label>`).join('')}</div>`;
    };

    const draw = () => {
      const s = STEPS[state.step];
      App.openModal({
        title: s.title,
        variant: 'onboarding',
        body: `<div class="ob">
          <ol class="ob-steps" aria-label="Step ${state.step + 1} of ${STEPS.length}">${STEPS.map((x, i) => `<li class="${i < state.step ? 'is-done' : i === state.step ? 'is-on' : ''}" ${i === state.step ? 'aria-current="step"' : ''}>${x.name}</li>`).join('')}</ol>
          <p class="ob-lead">${s.lead}</p>
          <div class="ob-panel">${panel()}</div>
        </div>`,
        confirmText: state.step === STEPS.length - 1 ? 'Finish setup' : 'Continue',
        cancelText: state.step === 0 ? 'Skip setup' : 'Back',
        onConfirm: () => {
          capture();
          if (state.step < STEPS.length - 1) { state.step += 1; draw(); return false; }
          finish();
          return true;
        },
        onCancel: () => {
          if (state.step === 0) { done(); App.closeModal(); return; }
          capture(); state.step -= 1; draw();
        },
        onDismiss: done
      });

      const body = document.getElementById('modal-body');
      const setAccent = (c) => {
        state.accent = c;
        PersonalisationModule.update({ accentColor: c });
        body.querySelectorAll('[data-ob-swatch]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.obSwatch === c)));
        const input = body.querySelector('#ob-accent');
        if (input) input.value = c;
      };
      body.querySelectorAll('[data-ob-theme]').forEach((b) => b.addEventListener('click', () => {
        state.theme = b.dataset.obTheme;
        PersonalisationModule.update({ theme: state.theme });
        body.querySelectorAll('[data-ob-theme]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      }));
      body.querySelectorAll('[data-ob-swatch]').forEach((b) => b.addEventListener('click', () => setAccent(b.dataset.obSwatch)));
      body.querySelector('#ob-accent')?.addEventListener('input', (e) => setAccent(e.target.value));
    };
    draw();
  }

  // ==================== 4. PERSONAL STATISTICS ====================
  function computeStats() {
    const today = Storage.todayStr();
    const sessions = TimerEngine.getFocusSessions();
    const tasks = TasksModule.getAll();
    const todaySessions = sessions.filter((s) => s.date === today);
    const todayFocusMins = todaySessions.reduce((a, b) => a + (b.minutes || 0), 0);
    const totalFocusMins = sessions.reduce((a, b) => a + (b.minutes || 0), 0);
    const doneTasks = tasks.filter((t) => t.completed).length;
    const rate = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : 0;

    // 7-day trend
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const mins = sessions.filter((s) => s.date === ds).reduce((a, b) => a + (b.minutes || 0), 0);
      days.push({ label: d.toLocaleDateString(undefined, { weekday: 'short' }), date: ds, mins });
    }

    // Streak calculation (days with >= 1 session or completed daily task)
    let streak = 0;
    const activeDates = new Set(sessions.map((s) => s.date));
    if (doneTasks > 0 || todayFocusMins > 0) activeDates.add(today);
    for (let i = 0; i < 60; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (activeDates.has(ds)) streak++;
      else if (i > 0) break;
    }

    return { todayFocusMins, todaySessions: todaySessions.length, totalFocusMins, doneTasks, totalTasks: tasks.length, rate, streak, days };
  }

  // ---- Insights: everything below is computed from real timer sessions, task completions and projects ----
  let insightsRange = 7;
  function dateStr(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  function computeInsights(range) {
    const sessions = TimerEngine.getFocusSessions();
    const log = Storage.get('task_completion_log', []);
    const today = new Date();
    const days = [];
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const ds = dateStr(d);
      days.push({
        date: ds, d,
        mins: sessions.filter((s) => s.date === ds).reduce((a, b) => a + (b.minutes || 0), 0),
        done: log.filter((e) => e.date === ds).length
      });
    }
    // Bucket long ranges by week so bars stay readable.
    const bucket = range > 31 ? 7 : 1;
    const bars = [];
    for (let i = 0; i < days.length; i += bucket) {
      const chunk = days.slice(i, i + bucket);
      bars.push({
        label: bucket === 1 ? (range <= 7 ? chunk[0].d.toLocaleDateString(undefined, { weekday: 'short' }) : String(chunk[0].d.getDate())) : chunk[0].d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        mins: chunk.reduce((a, b) => a + b.mins, 0),
        done: chunk.reduce((a, b) => a + b.done, 0)
      });
    }
    const totalMins = days.reduce((a, b) => a + b.mins, 0);
    const activeDays = days.filter((d) => d.mins > 0).length;
    const best = days.reduce((a, b) => (b.mins > a.mins ? b : a), days[0]);
    const prevStart = new Date(today); prevStart.setDate(prevStart.getDate() - range * 2 + 1);
    const prevEnd = new Date(today); prevEnd.setDate(prevEnd.getDate() - range);
    const prevMins = sessions.filter((s) => s.date >= dateStr(prevStart) && s.date <= dateStr(prevEnd)).reduce((a, b) => a + (b.minutes || 0), 0);
    const doneTotal = days.reduce((a, b) => a + b.done, 0);
    const projects = Storage.get('local_projects', []).map((p) => {
      const tasks = p.tasks || [];
      const done = tasks.filter((x) => x.status === 'completed').length;
      const ms = p.milestones || [];
      return { name: p.name, total: tasks.length, done, msDone: ms.filter((m) => m.completed).length, msTotal: ms.length };
    });
    return { bars, totalMins, activeDays, best, prevMins, doneTotal, sessions: sessions.filter((s) => s.date >= days[0].date).length, projects, hasAny: sessions.length > 0 || log.length > 0 };
  }

  function insightsBlockHtml(range) {
    const it = computeInsights(range);
    const hrs = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
    const maxM = Math.max(30, ...it.bars.map((b) => b.mins));
    const maxD = Math.max(3, ...it.bars.map((b) => b.done));
    const delta = it.prevMins ? Math.round(((it.totalMins - it.prevMins) / it.prevMins) * 100) : null;
    const chart = (key, max, unit) => `<div class="stats-bars">${it.bars.map((b) => `
      <div class="stats-bar-col" title="${b.label}: ${key === 'mins' ? hrs(b[key]) : b[key] + ' tasks'}">
        <div class="stats-bar-val">${b[key] && it.bars.length <= 14 ? b[key] + unit : ''}</div>
        <div class="stats-bar-track"><div class="stats-bar-fill" style="height:${b[key] ? Math.max(4, Math.round((b[key] / max) * 100)) : 0}%;"></div></div>
        <div class="stats-bar-lbl">${b.label}</div>
      </div>`).join('')}</div>`;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;margin:18px 0 10px;flex-wrap:wrap;gap:8px;">
        <div class="panel-title">Insights</div>
        <div class="segmented" id="insights-range">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, l]) => `<button type="button" class="segmented-btn ${range === n ? 'active' : ''}" data-ins-range="${n}">${l}</button>`).join('')}</div>
      </div>
      ${it.hasAny ? `
      <div class="stats-grid">
        <div class="panel stat-card"><div class="stat-label">Focus time</div><div class="stat-val">${hrs(it.totalMins)}</div><div class="stat-sub">${delta === null ? `${it.sessions} session${it.sessions === 1 ? '' : 's'}` : `${delta >= 0 ? '+' : ''}${delta}% vs previous ${range} days`}</div></div>
        <div class="panel stat-card"><div class="stat-label">Active days</div><div class="stat-val">${it.activeDays}/${range}</div><div class="stat-sub">${it.activeDays ? `${hrs(Math.round(it.totalMins / it.activeDays))} avg on active days` : 'No focus sessions yet'}</div></div>
        <div class="panel stat-card"><div class="stat-label">Tasks completed</div><div class="stat-val">${it.doneTotal}</div><div class="stat-sub">${range} day window</div></div>
        <div class="panel stat-card"><div class="stat-label">Best day</div><div class="stat-val">${it.best.mins ? hrs(it.best.mins) : '-'}</div><div class="stat-sub">${it.best.mins ? it.best.d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : 'Nothing recorded'}</div></div>
      </div>
      <div class="panel" style="margin-top:14px;padding:18px 20px;"><div class="panel-title" style="margin-bottom:14px;">Focus minutes${range > 31 ? ' per week' : ' per day'}</div>${chart('mins', maxM, 'm')}</div>
      <div class="panel" style="margin-top:14px;padding:18px 20px;"><div class="panel-title" style="margin-bottom:14px;">Tasks completed${range > 31 ? ' per week' : ' per day'}</div>${chart('done', maxD, '')}</div>
      ` : '<div class="panel" style="padding:18px 20px;"><div class="empty-state">Insights appear here once you complete a focus session or finish a task. Nothing is estimated.</div></div>'}
      <div class="panel" style="margin-top:14px;padding:18px 20px;">
        <div class="panel-title" style="margin-bottom:12px;">Project progress</div>
        ${it.projects.length ? it.projects.map((p) => {
          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
          return `<div style="margin-bottom:12px;"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px;"><span style="font-weight:500;">${TasksModule.escapeHtml(p.name)}</span><span style="color:var(--ink-tertiary);">${p.done}/${p.total} tasks${p.msTotal ? ` · ${p.msDone}/${p.msTotal} milestones` : ''}</span></div><div class="gantt-track"><div class="gantt-bar" style="width:${pct}%;background:var(--color-primary);"></div></div></div>`;
        }).join('') : '<div class="empty-state" style="padding:8px 0;">No projects yet.</div>'}
      </div>`;
  }

  function renderStatsView(container) {
    const st = computeStats();
    const prefs = Storage.get('stats_visible_cards', { focus: true, tasks: true, streak: true, total: true });
    const maxMins = Math.max(30, ...st.days.map((d) => d.mins));

    container.innerHTML = `
      <div class="view-inner">
        <div class="tasks-toolbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:13px;color:var(--ink-secondary);">Customize visible metrics:</span>
            ${[['focus', 'Today focus'], ['tasks', 'Task rate'], ['streak', 'Streak'], ['total', 'All-time']].map(([k, lbl]) => `
              <button type="button" class="segmented-btn ${prefs[k] ? 'active' : ''}" data-stat-toggle="${k}" style="border:1px solid var(--border-subtle);">${lbl}</button>
            `).join('')}
          </div>
          <button type="button" class="btn btn-primary" id="stats-recap-btn">Open Daily Recap</button>
        </div>

        <div class="stats-grid">
          ${prefs.focus ? `<div class="panel stat-card"><div class="stat-label">Focus today</div><div class="stat-val">${st.todayFocusMins}m</div><div class="stat-sub">${st.todaySessions} session${st.todaySessions === 1 ? '' : 's'} completed</div></div>` : ''}
          ${prefs.tasks ? `<div class="panel stat-card"><div class="stat-label">Task completion</div><div class="stat-val">${st.rate}%</div><div class="stat-sub">${st.doneTasks} of ${st.totalTasks} tasks done</div></div>` : ''}
          ${prefs.streak ? `<div class="panel stat-card"><div class="stat-label">Active streak</div><div class="stat-val">${st.streak}d</div><div class="stat-sub">Consecutive active days</div></div>` : ''}
          ${prefs.total ? `<div class="panel stat-card"><div class="stat-label">All-time focus</div><div class="stat-val">${Math.round(st.totalFocusMins / 60 * 10) / 10}h</div><div class="stat-sub">${st.totalFocusMins} total minutes</div></div>` : ''}
        </div>

        <div class="panel" style="margin-top:14px;padding:18px 20px;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
            <div class="panel-title">7-Day Focus Trend</div>
            <span style="font-size:12px;color:var(--ink-tertiary);">Minutes per day</span>
          </div>
          <div class="stats-bars">
            ${st.days.map((d) => {
              const pct = Math.round((d.mins / maxMins) * 100);
              return `
                <div class="stats-bar-col">
                  <div class="stats-bar-val">${d.mins ? d.mins + 'm' : ''}</div>
                  <div class="stats-bar-track"><div class="stats-bar-fill" style="height:${Math.max(4, pct)}%;"></div></div>
                  <div class="stats-bar-lbl">${d.label}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
        ${insightsBlockHtml(insightsRange)}
      </div>
    `;

    container.querySelectorAll('[data-ins-range]').forEach((b) => b.addEventListener('click', () => { insightsRange = Number(b.dataset.insRange); renderStatsView(container); }));
    container.querySelectorAll('[data-stat-toggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.statToggle;
        prefs[k] = !prefs[k];
        Storage.set('stats_visible_cards', prefs);
        renderStatsView(container);
      });
    });
    container.querySelector('#stats-recap-btn')?.addEventListener('click', openDailyRecapModal);
  }

  // ==================== 5. DAILY RECAP ====================
  function openDailyRecapModal() {
    const today = Storage.todayStr();
    const st = computeStats();
    const notes = Storage.get('daily_recaps', {});
    const note = notes[today] || '';
    const upcoming = ScheduleModule.getUpcomingEvents().slice(0, 3);

    const body = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="stats-grid" style="grid-template-columns:repeat(3,1fr);">
          <div class="panel stat-card" style="padding:12px;"><div class="stat-label">Focus</div><div class="stat-val" style="font-size:22px;">${st.todayFocusMins}m</div></div>
          <div class="panel stat-card" style="padding:12px;"><div class="stat-label">Tasks</div><div class="stat-val" style="font-size:22px;">${st.doneTasks}/${st.totalTasks}</div></div>
          <div class="panel stat-card" style="padding:12px;"><div class="stat-label">Streak</div><div class="stat-val" style="font-size:22px;">${st.streak}d</div></div>
        </div>
        <div>
          <label class="form-label" for="recap-note-input">Today's win / reflection (${today})</label>
          <textarea id="recap-note-input" class="textarea" rows="3" placeholder="What moved the needle today?">${esc(note)}</textarea>
        </div>
        ${upcoming.length ? `
          <div>
            <div class="form-label" style="margin-bottom:6px;">Up next on your schedule</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${upcoming.map((e) => `<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:7px 10px;border-radius:8px;background:var(--bg-surface-hover);"><span>${esc(e.title)}</span><span style="color:var(--ink-tertiary);">${ScheduleModule.formatRelativeDay(e.date)} · ${e.start}</span></div>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
    App.openModal({
      title: 'Daily Recap',
      body,
      confirmText: 'Save reflection',
      onConfirm: () => {
        const val = document.getElementById('recap-note-input').value.trim();
        const all = Storage.get('daily_recaps', {});
        all[today] = val;
        Storage.set('daily_recaps', all);
        App.toast('Daily recap saved');
        return true;
      }
    });
  }

  // ==================== 6. QUICK CAPTURE ====================
  function openQuickCaptureModal() {
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="segmented" id="qc-type-seg">
          <button type="button" class="segmented-btn active" data-qc="task">Task</button>
          <button type="button" class="segmented-btn" data-qc="daily">Daily</button>
          <button type="button" class="segmented-btn" data-qc="event">Event (Today)</button>
          <button type="button" class="segmented-btn" data-qc="note">Quick Note</button>
        </div>
        <input id="qc-input" class="input" type="text" placeholder="Capture anything in 2 seconds..." autofocus />
        <div id="qc-time-row" class="form-row" style="display:none;">
          <div class="form-group"><label class="form-label">Start</label><input id="qc-start" class="input" type="time" value="14:00" /></div>
          <div class="form-group"><label class="form-label">End</label><input id="qc-end" class="input" type="time" value="15:00" /></div>
        </div>
      </div>
    `;
    let kind = 'task';
    App.openModal({
      title: 'Quick Capture',
      body,
      confirmText: 'Capture',
      onConfirm: () => {
        const text = document.getElementById('qc-input').value.trim();
        if (!text) return false;
        if (kind === 'task' || kind === 'daily') {
          TasksModule.addTask({ title: text, type: kind, priority: 'medium', category: 'Work' });
          App.toast(kind === 'daily' ? 'Daily task captured' : 'Task captured');
        } else if (kind === 'event') {
          ScheduleModule.openEventModal(null, { date: Storage.todayStr(), start: document.getElementById('qc-start').value, end: document.getElementById('qc-end').value });
          return true;
        } else if (kind === 'note') {
          const notes = Storage.get('quick_notes', []);
          notes.unshift({ id: Storage.uid('note'), text, createdAt: Date.now() });
          Storage.set('quick_notes', notes.slice(0, 50));
          App.toast('Note saved');
        }
        return true;
      }
    });
    setTimeout(() => {
      document.getElementById('qc-input')?.focus();
      document.querySelectorAll('#qc-type-seg [data-qc]').forEach((b) => {
        b.addEventListener('click', () => {
          kind = b.dataset.qc;
          document.querySelectorAll('#qc-type-seg [data-qc]').forEach((x) => x.classList.toggle('active', x === b));
          const tr = document.getElementById('qc-time-row');
          if (tr) tr.style.display = kind === 'event' ? 'grid' : 'none';
        });
      });
    }, 30);
  }

  // ==================== 7. SHORTCUT KEYS REFERENCE ====================
  function openShortcutsModal() {
    const shortcuts = [
      ['Space', 'Start / Pause Focus Timer'],
      ['R', 'Reset Focus Timer'],
      ['T', 'Create New Task'],
      ['E', 'Create New Schedule Event'],
        ['D', 'Toggle Light / Dark Theme'],
      ['1 – 7', 'Jump to Home, Tasks, Schedule, Stats, Projects, Music, Personalisation'],
      ['⌘K / Ctrl+K', 'Open Global Command Palette'],
      ['?', 'Show this Shortcut Keys guide']
    ];
    const body = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${shortcuts.map(([k, desc]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 10px;border-radius:8px;background:var(--bg-surface-hover);">
            <span style="font-size:12.5px;color:var(--ink-primary);">${desc}</span>
            <kbd class="cmd-kbd">${k}</kbd>
          </div>
        `).join('')}
      </div>
    `;
    App.openModal({ title: 'Keyboard Shortcuts', body, confirmText: 'Got it', onConfirm: () => true });
  }

  applyTaskTheme();

  return {
    getTaskTheme,
    applyTaskTheme,
    openTaskThemeModal,
    getCustomWidgets,
    updateCustomWidget,
    deleteCustomWidget,
    openAddCustomWidgetModal,
    getProfiles,
    getActiveProfileId,
    switchProfile,
    openProfilesModal,
    startAccountOnboarding,
    computeStats,
    renderStatsView,
    openDailyRecapModal,
    openQuickCaptureModal,
    openShortcutsModal
  };
})();
