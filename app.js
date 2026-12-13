window.App = (() => {
  let currentRoute = Storage.get('last_route', 'home');
  if (currentRoute === 'workspaces' || currentRoute === 'chat' || currentRoute === 'friends') currentRoute = 'home';
  let modalConfirmHandler = null;
  let modalCancelHandler = null;
  let modalDismissHandler = null;

  const els = {
    sidebar: () => document.getElementById('sidebar'),
    sidebarBackdrop: () => document.getElementById('sidebar-backdrop'),
    navMain: () => document.getElementById('nav-main'),
    viewTitle: () => document.getElementById('view-title'),
    viewContainer: () => document.getElementById('view-container'),
    themeQuickBtn: () => document.getElementById('theme-quick-btn'),
    miniTimerPill: () => document.getElementById('mini-timer-pill'),
    modalBackdrop: () => document.getElementById('modal-backdrop'),
    modalTitle: () => document.getElementById('modal-title'),
    modalBody: () => document.getElementById('modal-body'),
    modalConfirm: () => document.getElementById('modal-confirm'),
    toastContainer: () => document.getElementById('toast-container')
  };

  function toast(message) {
    const container = els.toastContainer();
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function openModal({ title, body, confirmText = 'Save', onConfirm, cancelText = 'Cancel', onCancel = null, onDismiss = null, variant = '' }) {
    modalCancelHandler = onCancel;
    modalDismissHandler = onDismiss;
    els.modalBackdrop().dataset.variant = variant;
    els.modalTitle().textContent = title;
    els.modalBody().innerHTML = body;
    els.modalConfirm().textContent = confirmText;
    els.modalConfirm().style.display = '';
    document.getElementById('modal-cancel').style.display = '';
    document.getElementById('modal-cancel').textContent = cancelText;
    els.modalBackdrop().querySelector('.modal-card')?.classList.toggle('modal-card-scroll', /help-content|feedback-form/.test(body));
    els.modalBackdrop().setAttribute('aria-labelledby', 'modal-title');
    modalConfirmHandler = onConfirm;
    els.modalBackdrop().classList.remove('hidden');
    document.getElementById('modal-close')?.focus();
  }

  function closeModal() {
    els.modalBackdrop().classList.add('hidden');
    modalConfirmHandler = null;
    modalCancelHandler = null;
    modalDismissHandler = null;
    els.modalBackdrop().dataset.variant = '';
    const c = document.getElementById('modal-cancel');
    if (c) c.onclick = null;
  }

  // X button and backdrop click.
  function dismissModal() {
    const fn = modalDismissHandler;
    closeModal();
    fn?.();
  }


  // ---- Command Palette (Cmd+K / Ctrl+K) ----
  function openCommandPalette() {
    const appShell = document.getElementById('app-shell');
    if (!appShell || appShell.hidden) return;
    const existing = document.getElementById('cmd-palette-backdrop');
    if (existing) { existing.remove(); return; }

    const commands = [
      { id: 'new-task', label: 'New task', hint: 'Create daily or general task', kbd: 'T', run: () => TasksModule.openTaskModal() },
      { id: 'new-event', label: 'New schedule event', hint: 'Add event to calendar', kbd: 'E', run: () => ScheduleModule.openEventModal() },
      { id: 'toggle-timer', label: TimerEngine.getState().running ? 'Pause focus timer' : 'Start focus timer', hint: 'Focus Pomodoro', kbd: 'Space', run: () => TimerEngine.toggle() },
      { id: 'reset-timer', label: 'Reset focus timer', hint: 'Reset current session', kbd: 'R', run: () => TimerEngine.reset() },
      { id: 'daily-recap', label: 'Daily Recap', hint: 'Review today & save reflection', run: () => FeaturesModule.openDailyRecapModal() },
      { id: 'profiles', label: 'Switch Mellow Profile', hint: 'Instant workspace configuration', run: () => FeaturesModule.openProfilesModal() },
      { id: 'add-widget', label: 'Add Custom Widget', hint: 'Note, counter, countdown or stats', run: () => FeaturesModule.openAddCustomWidgetModal() },
      { id: 'task-theme', label: 'Custom Task Theme', hint: 'Customize task colours & labels', run: () => FeaturesModule.openTaskThemeModal() },
      { id: 'shortcuts', label: 'Keyboard Shortcuts', hint: 'View all shortcut keys', kbd: '?', run: () => FeaturesModule.openShortcutsModal() },
      { id: 'toggle-theme', label: 'Toggle light / dark theme', hint: 'Switch appearance', kbd: 'D', run: () => { PersonalisationModule.toggleTheme(); updateThemeButton(); if (currentRoute === 'settings') renderCurrentView(); } },
      { id: 'go-home', label: 'Go to Home', hint: 'Dashboard widgets', kbd: '1', run: () => navigate('home') },
      { id: 'go-tasks', label: 'Go to Tasks', hint: 'Daily & general tasks', kbd: '2', run: () => navigate('tasks') },
      { id: 'go-schedule', label: 'Go to Schedule', hint: 'Month, week & day view', kbd: '3', run: () => navigate('schedule') },
      { id: 'go-stats', label: 'Go to Statistics', hint: 'Personal productivity analytics', kbd: '4', run: () => navigate('stats') },
      { id: 'go-projects', label: 'Go to Projects', hint: 'Boards & milestones', kbd: '5', run: () => navigate('projects') },
      { id: 'go-music', label: 'Go to Music', hint: 'Focus tracks & ambient', kbd: '6', run: () => navigate('music') },
      { id: 'go-archive', label: 'Go to Archive', hint: 'Notes, folders & pinned docs', run: () => navigate('archive') },
      { id: 'go-diary', label: 'Go to Diary', hint: 'Daily reflections & notes', run: () => navigate('diary') },
      { id: 'focus-env', label: 'Focus Environment & Zen Mode', hint: 'Ambient sound mixer & session goal', run: () => PlatformModule.openFocusEnvironmentModal() },
      { id: 'smart-plan', label: 'Smart Daily Planner', hint: 'Auto-schedule tasks into open slots', run: () => PlatformModule.openSmartPlannerModal() },
      { id: 'snapshots', label: 'Workspace Snapshots', hint: 'Save or restore workspace state', run: () => PlatformModule.openSnapshotsModal() },
      { id: 'user-tpls', label: 'Custom Workspace Templates', hint: 'Save, duplicate, or import setups', run: () => PlatformModule.openUserTemplatesModal() },
      { id: 'custom-sc', label: 'Personal Command Shortcuts', hint: 'Bind custom shortcut keys', run: () => PlatformModule.openCustomShortcutsModal() },
      { id: 'backup', label: 'Data Export & Backup Centre', hint: 'Export JSON/CSV/ICS/MD or restore', run: () => PlatformModule.openBackupCenterModal() },
      { id: 'replay-tour', label: 'Replay the interactive tour', hint: 'Hand-drawn walkthrough of Mellow', run: () => TourModule.start(true) },
      { id: 'go-settings', label: 'Go to Personalisation', hint: 'Themes, glass & layout', kbd: '7', run: () => navigate('settings') }
    ];

    const backdrop = document.createElement('div');
    backdrop.id = 'cmd-palette-backdrop';
    backdrop.className = 'cmd-backdrop';
    backdrop.innerHTML = `
      <div class="cmd-card" role="dialog" aria-label="Command palette">
        <div class="cmd-input-row">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="cmd-input" class="cmd-input" type="text" placeholder="Type a command or jump to..." autocomplete="off" />
          <kbd class="cmd-esc">ESC</kbd>
        </div>
        <div class="cmd-list" id="cmd-list"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const input = backdrop.querySelector('#cmd-input');
    const list = backdrop.querySelector('#cmd-list');
    let activeIdx = 0;
    let filtered = [...commands];

    const close = () => {
      backdrop.classList.add('is-closing');
      setTimeout(() => backdrop.remove(), 160);
    };

    const renderList = () => {
      list.innerHTML = filtered.length
        ? filtered.map((c, i) => `
            <button type="button" class="cmd-item ${i === activeIdx ? 'is-active' : ''}" data-cmd-idx="${i}">
              <span class="cmd-item-main">
                <span class="cmd-item-title">${c.label}</span>
                <span class="cmd-item-hint">${c.hint}</span>
              </span>
              ${c.kbd ? `<kbd class="cmd-kbd">${c.kbd}</kbd>` : ''}
            </button>
          `).join('')
        : '<div class="cmd-empty">No matching commands</div>';
    };

    const runIdx = (idx) => {
      const cmd = filtered[idx];
      if (!cmd) return;
      close();
      cmd.run();
    };

    renderList();
    setTimeout(() => input.focus(), 10);

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        filtered = [...commands];
      } else {
        const cmdMatches = commands.filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
        const taskMatches = TasksModule.getAll().filter((t) => t.title.toLowerCase().includes(q)).slice(0, 4).map((t) => ({
          id: 'ut_' + t.id, label: t.title, hint: `Task · ${t.priority} · ${t.category}`, kbd: 'Task', run: () => navigate('tasks')
        }));
        const noteMatches = (window.PlatformModule ? PlatformModule.getNotes() : []).filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)).slice(0, 4).map((n) => ({
          id: 'un_' + n.id, label: n.title, hint: `Archive · ${n.folder}`, kbd: 'Note', run: () => navigate('archive')
        }));
        const evMatches = ScheduleModule.getUpcomingEvents().filter((e) => e.title.toLowerCase().includes(q)).slice(0, 4).map((e) => ({
          id: 'ue_' + e.id, label: e.title, hint: `Schedule · ${e.date} ${e.start}`, kbd: 'Event', run: () => navigate('schedule')
        }));
        filtered = [...cmdMatches, ...taskMatches, ...noteMatches, ...evMatches];
      }
      activeIdx = 0;
      renderList();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = Math.min(filtered.length - 1, activeIdx + 1); renderList(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = Math.max(0, activeIdx - 1); renderList(); }
      else if (e.key === 'Enter') { e.preventDefault(); runIdx(activeIdx); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });

    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd-idx]');
      if (btn) runIdx(Number(btn.dataset.cmdIdx));
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
  }

  function closeMobileSidebar() {
    els.sidebar()?.classList.remove('open');
    els.sidebarBackdrop()?.classList.remove('open');
  }

  function renderSidebar() {
    const activeTasksCount = TasksModule.getAll().filter((t) => !t.completed).length;
    const mainItems = [
      { id: 'home', label: 'Home', icon: Icons.home() },
      { id: 'tasks', label: 'Tasks', icon: Icons.tasks(), badge: activeTasksCount || null },
      { id: 'schedule', label: 'Schedule', icon: Icons.calendar() },
      { id: 'stats', label: 'Statistics', icon: Icons.sliders ? Icons.sliders(16) : Icons.tasks() },
      { id: 'projects', label: 'Projects', icon: Icons.folder() },
      { id: 'archive', label: 'Archive', icon: Icons.folder() },
      { id: 'diary', label: 'Diary', icon: Icons.clock ? Icons.clock(16) : Icons.home() },
      { id: 'music', label: 'Music', icon: Icons.music() },
      { id: 'messages', label: 'Messages', icon: Icons.message() },
      { id: 'settings', label: 'Personalisation', icon: Icons.settings() }
    ];

    els.navMain().innerHTML = mainItems.map((item) => `
      <button class="nav-item ${currentRoute === item.id ? 'active' : ''}" data-route="${item.id}">
        <span class="nav-icon">${item.icon}</span>
        <span class="nav-item-label">${item.label}</span>
        ${item.badge ? `<span class="nav-badge">${item.badge}</span>` : ''}
      </button>
    `).join('');


    document.querySelectorAll('[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(btn.dataset.route);
        closeMobileSidebar();
      });
    });
  }

  function updateThemeButton() {
    const btn = els.themeQuickBtn();
    if (!btn) return;
    const isDark = PersonalisationModule.getSettings().theme === 'dark';
    btn.innerHTML = isDark ? Icons.sun() : Icons.moon();
    btn.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  }

  function renderCurrentView() {
    DashboardModule.cleanup();
    if (currentRoute !== 'messages' && window.DirectMessagesModule) DirectMessagesModule.cleanup();
    const container = els.viewContainer();
    const titleEl = els.viewTitle();

    if (currentRoute === 'home') {
      titleEl.textContent = 'Home';
      DashboardModule.renderView(container);
    } else if (currentRoute === 'tasks') {
      titleEl.textContent = 'Tasks';
      TasksModule.renderView(container);
    } else if (currentRoute === 'schedule') {
      titleEl.textContent = 'Schedule';
      ScheduleModule.renderView(container);
    } else if (currentRoute === 'stats') {
      titleEl.textContent = 'Personal Statistics';
      if (window.FeaturesModule) FeaturesModule.renderStatsView(container);
    } else if (currentRoute === 'projects') {
      titleEl.textContent = 'Projects';
      ProjectsModule.renderView(container);
    } else if (currentRoute === 'archive' || currentRoute === 'knowledge') {
      currentRoute = 'archive';
      titleEl.textContent = 'Archive';
      if (window.PlatformModule) PlatformModule.renderArchiveView(container);
    } else if (currentRoute === 'diary' || currentRoute === 'activity') {
      currentRoute = 'diary';
      titleEl.textContent = 'Diary';
      if (window.PlatformModule) PlatformModule.renderDiaryView(container);
    } else if (currentRoute === 'music') {
      titleEl.textContent = 'Music';
      MusicModule.renderView(container);
    } else if (currentRoute === 'friends') {
      currentRoute = 'messages';
      titleEl.textContent = 'Messages';
      DirectMessagesModule.renderView(container);
      setTimeout(() => FriendsModule.openManager(), 200);
    } else if (currentRoute === 'messages') {
      titleEl.textContent = 'Direct Messages';
      DirectMessagesModule.renderView(container);
    } else if (currentRoute === 'account') {
      titleEl.textContent = 'Account';
      AuthModule.renderView(container);
    } else if (currentRoute === 'settings') {
      titleEl.textContent = 'Personalisation';
      PersonalisationModule.renderView(container);
    } else if (currentRoute.startsWith('tab:')) {
      const tabId = currentRoute.slice(4);
      const tab = CustomTabsModule.getById(tabId);
      if (!tab) {
        currentRoute = 'home';
        renderCurrentView();
        return;
      }
      titleEl.textContent = tab.name;
      CustomTabsModule.renderView(container, tabId);
    } else {
      currentRoute = 'home';
      titleEl.textContent = 'Home';
      DashboardModule.renderView(container);
    }

    if (container) {
      container.classList.remove('view-enter');
      void container.offsetWidth;
      container.classList.add('view-enter');
    }
    renderSidebar();
    updateThemeButton();
  }

  function navigate(route) {
    currentRoute = route;
    Storage.set('last_route', route);
    renderCurrentView();
  }

  function enterFromWelcome(route = 'home', startTour = false) {
    try { sessionStorage.setItem('fd_entered_welcome', '1'); } catch {}
    document.getElementById('public-welcome').hidden = true;
    document.getElementById('app-shell').hidden = false;
    navigate(route);
    if (startTour) setTimeout(() => window.FeaturesModule ? FeaturesModule.startAccountOnboarding(null, false) : HelpModule.startTour(), 80);
  }

  async function init() {
    // Existing users from before this fix have saved data but may lack the completion flag.
    if (!Storage.get('intro_complete', false) && ['settings', 'tasks', 'workspace_profiles'].some((k) => Storage.get(k, null) !== null)) {
      Storage.set('intro_complete', true);
    }
    PersonalisationModule.applySettings();
    const previewIconFns = { home: Icons.home, tasks: Icons.tasks, calendar: Icons.calendar, folder: Icons.folder, tab: Icons.tab, settings: Icons.settings };
    document.querySelectorAll('[data-preview-icon]').forEach((slot) => {
      const icon = previewIconFns[slot.dataset.previewIcon];
      if (icon) slot.innerHTML = icon();
    });
    const featureIconFns = { clock: Icons.clock, tasks: Icons.tasks, users: Icons.users, settings: Icons.settings };
    document.querySelectorAll('[data-feature-icon]').forEach((slot) => {
      const icon = featureIconFns[slot.dataset.featureIcon];
      if (icon) slot.innerHTML = icon(17);
    });
    await Promise.all([
      PersonalisationModule.initMedia(),
      MusicModule.init(),
      AuthModule.init()
    ]);


    document.querySelectorAll('[data-welcome-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.welcomeAction;
        if (action === 'guest') enterFromWelcome('home', true);
        else if (action === 'help') {
          enterFromWelcome('home');
          setTimeout(() => HelpModule.open(), 80);
        } else {
          enterFromWelcome('account');
          if (action === 'signup') setTimeout(() => document.getElementById('auth-tab-signup')?.click(), 80);
        }
      });
    });


    // Desktop PWA install prompt & standalone launch
    let deferredInstallPrompt = null;
    const installBtn = document.getElementById('install-app-btn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) installBtn.hidden = false;
    });
    installBtn?.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch {}
      deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBtn) installBtn.hidden = true;
      toast('Mellow installed as desktop app');
    });

    const isStandaloneDesktop = window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: window-controls-overlay)').matches
      || window.location.search.includes('source=pwa');
    if (isStandaloneDesktop) {
      enterFromWelcome(currentRoute || 'home', false);
    }

    document.getElementById('help-open-btn')?.addEventListener('click', () => HelpModule.open());
    document.getElementById('feedback-open-btn')?.addEventListener('click', () => HelpModule.openFeedback());

    document.getElementById('notif-quick-btn')?.addEventListener('click', () => {
      NotificationsModule.openModal();
    });
    AuthModule.subscribe((user) => {
      renderSidebar();
      if (['account', 'messages', 'friends', 'projects'].includes(currentRoute)) renderCurrentView();
      if (user) {
        if (window.PersonalisationModule?.startBgMusic) PersonalisationModule.startBgMusic();
        if (window.FeaturesModule) setTimeout(() => FeaturesModule.startAccountOnboarding(user, false), 180);
      }
    });

    // A restored session was announced before the subscription above, so check it here too.
    const restored = AuthModule.getUser();
    if (restored && window.FeaturesModule) setTimeout(() => FeaturesModule.startAccountOnboarding(restored, false), 180);

    document.getElementById('shortcuts-open-btn')?.addEventListener('click', () => {
      if (window.FeaturesModule) FeaturesModule.openShortcutsModal();
    });
    window.addEventListener('keydown', (e) => {
      const appShell = document.getElementById('app-shell');
      if (!appShell || appShell.hidden) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      const modalOpen = !els.modalBackdrop()?.classList.contains('hidden') || !!document.getElementById('cmd-palette-backdrop');
      if (modalOpen) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') { e.preventDefault(); TimerEngine.toggle(); }
      else if (k === 'r') { e.preventDefault(); TimerEngine.reset(); }
      else if (k === 't') { e.preventDefault(); TasksModule.openTaskModal(); }
      else if (k === 'e') { e.preventDefault(); ScheduleModule.openEventModal(); }
      else if (k === 'd') { e.preventDefault(); PersonalisationModule.toggleTheme(); updateThemeButton(); if (currentRoute === 'settings') renderCurrentView(); }
      else if (e.key === '?' && window.FeaturesModule) { e.preventDefault(); FeaturesModule.openShortcutsModal(); }
      else if (e.key === '1') navigate('home');
      else if (e.key === '2') navigate('tasks');
      else if (e.key === '3') navigate('schedule');
      else if (e.key === '4') navigate('stats');
      else if (e.key === '5') navigate('projects');
      else if (e.key === '6') navigate('music');
      else if (e.key === '7') navigate('settings');
      else if (window.PlatformModule) {
        const custom = PlatformModule.getCustomShortcuts().find((x) => x.key === k);
        if (custom) {
          e.preventDefault();
          if (custom.action.startsWith('go:')) navigate(custom.action.slice(3));
          else if (custom.action === 'act:focus_env') PlatformModule.openFocusEnvironmentModal();
          else if (custom.action === 'act:smart_plan') PlatformModule.openSmartPlannerModal();
          else if (custom.action === 'act:daily_recap') FeaturesModule.openDailyRecapModal();
        }
      }
    });

    // Mobile drawer
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
      els.sidebar()?.classList.toggle('open');
      els.sidebarBackdrop()?.classList.toggle('open');
    });
    els.sidebarBackdrop()?.addEventListener('click', closeMobileSidebar);

    // Quick theme toggle
    els.themeQuickBtn()?.addEventListener('click', () => {
      PersonalisationModule.toggleTheme();
      updateThemeButton();
      if (currentRoute === 'settings') renderCurrentView();
    });

    // Sidebar account avatar opens Account page
    document.getElementById('sidebar-avatar-btn')?.addEventListener('click', () => {
      navigate('account');
      closeMobileSidebar();
    });

    // Modal controls
    document.getElementById('modal-close')?.addEventListener('click', dismissModal);
    document.getElementById('modal-cancel')?.addEventListener('click', () => {
      if (modalCancelHandler) modalCancelHandler(); // the handler decides whether to close
      else closeModal();
    });
    els.modalBackdrop()?.addEventListener('click', (e) => {
      if (e.target !== els.modalBackdrop() || els.modalBackdrop().dataset.variant === 'onboarding') return;
      dismissModal();
    });
    els.modalConfirm()?.addEventListener('click', () => {
      if (modalConfirmHandler) {
        const ok = modalConfirmHandler();
        if (ok !== false) closeModal();
      } else {
        closeModal();
      }
    });

    // Reactive updates
    TasksModule.subscribe(() => {
      renderSidebar();
      if (currentRoute === 'tasks') renderCurrentView();
    });
    ScheduleModule.subscribe(() => {
      if (currentRoute === 'schedule') renderCurrentView();
    });
    CustomTabsModule.subscribe(() => {
      renderSidebar();
      if (currentRoute.startsWith('tab:') || currentRoute === 'settings') renderCurrentView();
    });

    // Live sidebar mini-timer
    TimerEngine.subscribe((st) => {
      const pill = els.miniTimerPill();
      if (!pill) return;
      if (st.running) {
        pill.style.display = 'flex';
        pill.innerHTML = `<span>${st.mode === 'focus' ? 'Focus' : 'Break'}</span><span class="mono">${TimerEngine.formatMs(st.remainingMs)}</span>`;
      } else {
        pill.style.display = 'none';
      }
    });

    let enteredWelcome = false;
    try { enteredWelcome = sessionStorage.getItem('fd_entered_welcome') === '1'; } catch {}
    // Anyone who finished (or skipped) onboarding on this device goes straight to the app.
    let justSignedOut = false;
    try { justSignedOut = sessionStorage.getItem('mellow_show_welcome') === '1'; sessionStorage.removeItem('mellow_show_welcome'); } catch {}
    const showPublicWelcome = !AuthModule.getUser() && !enteredWelcome && (justSignedOut || !Storage.get('intro_complete', false));
    document.getElementById('public-welcome').hidden = !showPublicWelcome;
    document.getElementById('app-shell').hidden = showPublicWelcome;
    renderCurrentView();

    // Register offline service worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    navigate,
    getRoute: () => currentRoute,
    openModal,
    closeModal,
    toast
  };
})();
