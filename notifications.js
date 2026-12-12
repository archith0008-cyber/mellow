window.NotificationsModule = (() => {
  let items = Storage.get('notifications', []);
  let rules = Object.assign({ quietMode: false, deadlineAlerts: true, automationAlerts: true, workspaceAlerts: true, eventAlerts: true }, Storage.get('notification_rules', {}));
  let filterCat = 'all';
  const listeners = new Set();

  function save() {
    Storage.set('notifications', items);
    listeners.forEach((fn) => fn(items));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function add({ title, body = '', type = 'general', priority = 'normal', key = null }) {
    if (type === 'automation' && !rules.automationAlerts) return;
    if (type === 'deadline' && !rules.deadlineAlerts) return;
    if (type === 'workspace' && !rules.workspaceAlerts) return;
    if (key) {
      const seen = Storage.get('notification_seen', {});
      if (seen[key]) return;
      const cutoff = Date.now() - 14 * 864e5;
      Object.keys(seen).forEach((k) => { if (seen[k] < cutoff) delete seen[k]; });
      seen[key] = Date.now();
      Storage.set('notification_seen', seen);
    }
    const item = {
      id: Storage.uid('ntf'),
      title,
      body,
      type, // 'deadline' | 'automation' | 'workspace' | 'timer' | 'general'
      priority, // 'urgent' | 'normal' | 'low'
      read: false,
      at: Date.now()
    };
    items.unshift(item);
    items = items.slice(0, 80);
    save();
    if (!rules.quietMode && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  }

  function unreadCount() {
    return items.filter((n) => !n.read).length;
  }

  function markAllRead() {
    items = items.map((n) => ({ ...n, read: true }));
    save();
  }

  function dismiss(id) {
    items = items.filter((n) => n.id !== id);
    save();
  }

  function markRead(id) {
    items = items.map((n) => (n.id === id ? { ...n, read: true } : n));
    save();
  }

  // Reminders are generated from real tasks and events, once each (deduplicated by key).
  function checkReminders() {
    if (!window.TasksModule || !window.Storage) return;
    const today = Storage.todayStr();
    if (rules.deadlineAlerts) {
      TasksModule.getAll().forEach((t) => {
        if (t.completed || !t.deadline) return;
        if (t.deadline === today) add({ title: 'Due today', body: t.title, type: 'deadline', priority: t.priority === 'high' ? 'urgent' : 'normal', key: `due:${t.id}:${today}` });
        else if (t.deadline < today) add({ title: 'Overdue', body: `${t.title} (was due ${t.deadline})`, type: 'deadline', priority: 'urgent', key: `over:${t.id}:${t.deadline}` });
      });
    }
    if (rules.eventAlerts) {
      const now = new Date();
      Storage.get('schedule_events', []).forEach((e) => {
        if (!e.date || e.date !== today || !e.start) return;
        const [h, m] = e.start.split(':').map(Number);
        const mins = (h * 60 + m) - (now.getHours() * 60 + now.getMinutes());
        if (mins >= 0 && mins <= 10) add({ title: `Starting ${mins === 0 ? 'now' : `in ${mins} min`}`, body: e.title, type: 'general', key: `ev:${e.id}:${today}` });
      });
    }
  }
  setInterval(checkReminders, 60000);
  setTimeout(checkReminders, 4000);

  function clearAll() {
    items = [];
    save();
  }

  function openModal() {
    const cats = ['all', 'deadline', 'automation', 'workspace', 'timer', 'general'];
    const visible = filterCat === 'all' ? items : items.filter((n) => n.type === filterCat);

    const listHtml = visible.length
      ? visible.map((n) => `
          <div data-ntf-item="${n.id}" style="padding:9px 11px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);opacity:${n.read ? 0.65 : 1};">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <div style="font-size:13px;font-weight:500;">${TasksModule.escapeHtml(n.title)}</div>
              <div style="display:flex;gap:4px;align-items:center;">
                <button type="button" class="link-btn" data-ntf-dismiss="${n.id}" aria-label="Dismiss notification">Dismiss</button>
                ${n.priority === 'urgent' ? '<span class="pill pill-high">Urgent</span>' : ''}
                <span class="pill">${TasksModule.escapeHtml(n.type || 'general')}</span>
              </div>
            </div>
            ${n.body ? `<div style="font-size:12px;color:var(--ink-secondary);margin-top:2px;">${TasksModule.escapeHtml(n.body)}</div>` : ''}
            <div style="font-size:11px;color:var(--ink-tertiary);margin-top:4px;">${new Date(n.at).toLocaleString()}</div>
          </div>
        `).join('')
      : '<div class="empty-state" style="padding:20px 0;">No notifications in this category.</div>';

    App.openModal({
      title: 'Notification Centre',
      body: `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div class="segmented" style="flex-wrap:wrap;">
            ${cats.map((c) => `<button type="button" class="segmented-btn ${filterCat === c ? 'active' : ''}" data-ntf-cat="${c}">${c[0].toUpperCase() + c.slice(1)}</button>`).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <div style="display:flex;gap:12px;font-size:12px;color:var(--ink-secondary);">
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="ntf-rule-quiet" ${rules.quietMode ? 'checked' : ''} /> Quiet mode</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="ntf-rule-auto" ${rules.automationAlerts ? 'checked' : ''} /> Automations</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="ntf-rule-dl" ${rules.deadlineAlerts ? 'checked' : ''} /> Deadlines</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="ntf-rule-ev" ${rules.eventAlerts ? 'checked' : ''} /> Events</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="ntf-rule-ws" ${rules.workspaceAlerts ? 'checked' : ''} /> Workspaces</label>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm" id="ntf-mark-read">Mark read</button>
              <button type="button" class="btn btn-danger btn-sm" id="ntf-clear-all">Clear</button>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;">${listHtml}</div>
        </div>
      `,
      confirmText: 'Close',
      onConfirm: () => true
    });

    setTimeout(() => {
      document.querySelectorAll('[data-ntf-cat]').forEach((b) => b.addEventListener('click', () => {
        filterCat = b.dataset.ntfCat;
        App.closeModal();
        openModal();
      }));
      document.getElementById('ntf-rule-quiet')?.addEventListener('change', (e) => {
        rules.quietMode = e.target.checked;
        Storage.set('notification_rules', rules);
      });
      document.getElementById('ntf-rule-auto')?.addEventListener('change', (e) => {
        rules.automationAlerts = e.target.checked;
        Storage.set('notification_rules', rules);
      });
      [['ntf-rule-dl', 'deadlineAlerts'], ['ntf-rule-ev', 'eventAlerts'], ['ntf-rule-ws', 'workspaceAlerts']].forEach(([id, k]) => {
        document.getElementById(id)?.addEventListener('change', (e) => { rules[k] = e.target.checked; Storage.set('notification_rules', rules); });
      });
      document.querySelectorAll('[data-ntf-dismiss]').forEach((b) => b.addEventListener('click', () => { dismiss(b.dataset.ntfDismiss); App.closeModal(); openModal(); }));
      document.querySelectorAll('[data-ntf-item]').forEach((el) => el.addEventListener('click', () => markRead(el.dataset.ntfItem)));
      document.getElementById('ntf-mark-read')?.addEventListener('click', () => { markAllRead(); App.closeModal(); });
      document.getElementById('ntf-clear-all')?.addEventListener('click', () => { clearAll(); App.closeModal(); });
    }, 20);
  }

  return { add, dismiss, markRead, checkReminders, unreadCount, markAllRead, clearAll, openModal, subscribe };
})();
