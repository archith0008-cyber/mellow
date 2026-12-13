window.TasksModule = (() => {
  const DEFAULT_CATEGORIES = ['Work', 'Personal', 'Study', 'Health'];
  let tasks = Storage.get('tasks', []);
  window.addEventListener('mellow:synced', () => { tasks = Storage.get('tasks', []); categories = Storage.get('task_categories', DEFAULT_CATEGORIES); });
  let categories = Storage.get('task_categories', DEFAULT_CATEGORIES);
  let lastResetDate = Storage.get('tasks_last_reset', null);
  let filterType = 'all'; // 'all' | 'daily' | 'general'
  let filterCategory = 'all';
  let filterStatus = 'all'; // 'all' | 'active' | 'completed'
  let viewMode = Storage.get('tasks_view_mode', 'list'); // 'list' | 'table' | 'kanban' | 'grouped'
  let savedFilters = Storage.get('tasks_saved_filters', []);
  let midnightTimer = null;
  const listeners = new Set();

  function persistResetDate(today) {
    lastResetDate = today;
    Storage.set('tasks_last_reset', today);
  }

  function checkDailyReset(notify = false) {
    const today = Storage.todayStr();
    if (!lastResetDate) {
      persistResetDate(today);
    }
    const dayChanged = lastResetDate !== today;
    let changed = false;

    tasks = tasks.map((t) => {
      if (t.type === 'daily' && t.completed && (dayChanged || (t.lastCompletedDate && t.lastCompletedDate !== today))) {
        changed = true;
        return { ...t, completed: false, lastCompletedDate: null };
      }
      return t;
    });

    if (dayChanged) {
      persistResetDate(today);
    }
    if (changed) {
      Storage.set('tasks', tasks);
      if (notify) {
        listeners.forEach((fn) => fn());
        if (window.App && window.App.toast) {
          App.toast('Daily tasks reset for a new day');
        }
      }
    } else if (dayChanged && notify) {
      listeners.forEach((fn) => fn());
    }
    return changed;
  }

  function scheduleMidnightReset() {
    if (midnightTimer) clearTimeout(midnightTimer);
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 150);
    const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
    midnightTimer = setTimeout(() => {
      checkDailyReset(true);
      scheduleMidnightReset();
    }, delay);
  }

  function getMsUntilMidnight() {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, nextMidnight.getTime() - now.getTime());
  }

  function formatResetCountdown() {
    const ms = getMsUntilMidnight();
    const totalMins = Math.ceil(ms / 60000);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h <= 0) return `Resets in ${m}m`;
    return `Resets in ${h}h ${m}m`;
  }

  checkDailyReset(false);
  scheduleMidnightReset();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDailyReset(true);
  });
  window.addEventListener('focus', () => checkDailyReset(true));

  function save() {
    Storage.set('tasks', tasks);
    Storage.set('task_categories', categories);
    listeners.forEach((fn) => fn());
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getAll() {
    checkDailyReset(false);
    return tasks;
  }

  function getTodayTasks() {
    checkDailyReset(false);
    const today = Storage.todayStr();
    return tasks.filter((t) => t.type === 'daily' || t.deadline === today || (!t.completed && !t.deadline));
  }

  function addTask(data) {
    const cat = (data.category || 'Personal').trim();
    if (cat && !categories.includes(cat)) {
      categories.push(cat);
    }
    const task = {
      id: Storage.uid('task'),
      title: data.title.trim(),
      type: data.type === 'daily' ? 'daily' : 'general',
      priority: ['high', 'medium', 'low'].includes(data.priority) ? data.priority : 'medium',
      category: cat || 'Personal',
      deadline: data.deadline || '',
      estMinutes: Math.max(5, Number(data.estMinutes) || 30),
      completed: false,
      lastCompletedDate: null,
      createdAt: Date.now()
    };
    tasks.unshift(task);
    save();
    return task;
  }

  function updateTask(id, updates) {
    const cat = (updates.category || '').trim();
    if (cat && !categories.includes(cat)) {
      categories.push(cat);
    }
    tasks = tasks.map((t) => (t.id === id ? { ...t, ...updates } : t));
    save();
  }

  function toggleTask(id) {
    const today = Storage.todayStr();
    let completedTitle = null;
    tasks = tasks.map((t) => {
      if (t.id !== id) return t;
      const nextDone = !t.completed;
      if (nextDone) completedTitle = t.title;
      return {
        ...t,
        completed: nextDone,
        lastCompletedDate: nextDone ? today : null,
        updatedAt: Date.now()
      };
    });
    // Persistent completion history (daily tasks reset every day, so this is what insights read).
    const log = Storage.get('task_completion_log', []).filter((e) => !(e.taskId === id && e.date === today));
    if (completedTitle) log.push({ id: Storage.uid('tc'), taskId: id, date: today, at: Date.now() });
    Storage.set('task_completion_log', log.slice(-3000));
    save();
    if (completedTitle && window.PlatformModule) {
      PlatformModule.logActivity(`Completed task "${completedTitle}"`, 'tasks');
    }
  }

  function deleteTask(id) {
    tasks = tasks.filter((t) => t.id !== id);
    save();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openTaskModal(existingTask = null) {
    const isEdit = Boolean(existingTask);
    const body = `
      <form id="task-modal-form" style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-group">
          <label class="form-label" for="task-title-input">Task title</label>
          <input id="task-title-input" class="input" type="text" required placeholder="Enter task title" value="${isEdit ? escapeHtml(existingTask.title) : ''}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="task-type-input">Type</label>
            <select id="task-type-input" class="select">
              <option value="general" ${!isEdit || existingTask.type === 'general' ? 'selected' : ''}>General</option>
              <option value="daily" ${isEdit && existingTask.type === 'daily' ? 'selected' : ''}>Daily (resets at midnight)</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="task-priority-input">Priority</label>
            <select id="task-priority-input" class="select">
              <option value="high" ${isEdit && existingTask.priority === 'high' ? 'selected' : ''}>High</option>
              <option value="medium" ${!isEdit || existingTask.priority === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="low" ${isEdit && existingTask.priority === 'low' ? 'selected' : ''}>Low</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="task-category-input">Category</label>
            <input id="task-category-input" class="input" list="task-cat-list" value="${isEdit ? escapeHtml(existingTask.category) : 'Work'}" placeholder="Category" />
            <datalist id="task-cat-list">
              ${categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-label" for="task-deadline-input">Deadline</label>
            <input id="task-deadline-input" class="input" type="date" value="${isEdit ? existingTask.deadline : ''}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="task-est-input">Est. min</label>
            <input id="task-est-input" class="input" type="number" min="5" max="480" value="${isEdit ? (existingTask.estMinutes || 30) : 30}" />
          </div>
        </div>
      </form>
    `;

    App.openModal({
      title: isEdit ? 'Edit task' : 'New task',
      body,
      confirmText: isEdit ? 'Save changes' : 'Add task',
      onConfirm: () => {
        const title = document.getElementById('task-title-input').value.trim();
        if (!title) return false;
        const payload = {
          title,
          type: document.getElementById('task-type-input').value,
          priority: document.getElementById('task-priority-input').value,
          category: document.getElementById('task-category-input').value.trim() || 'Personal',
          deadline: document.getElementById('task-deadline-input').value,
          estMinutes: Math.max(5, Number(document.getElementById('task-est-input')?.value) || 30)
        };
        if (isEdit) {
          updateTask(existingTask.id, payload);
          App.toast('Task updated');
        } else {
          addTask(payload);
          App.toast('Task added');
        }
        return true;
      }
    });
    setTimeout(() => document.getElementById('task-title-input')?.focus(), 30);
  }

  function renderCheckSvg() {
    return `<svg class="task-check-svg" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7.5L5.5 10.5L11.5 3.5"/></svg>`;
  }

  function renderTaskRow(t) {
    return `
      <div class="task-row ${t.completed ? 'completed' : ''}" data-task-id="${t.id}">
        <button class="task-check ${t.completed ? 'checked' : ''}" data-action="toggle" aria-label="Toggle task">
          ${renderCheckSvg()}
        </button>
        <div class="task-content">
          <div class="task-title">${escapeHtml(t.title)}</div>
          <div class="task-meta">
            ${(() => {
              const tt = window.FeaturesModule ? FeaturesModule.getTaskTheme() : { highLabel: 'High', mediumLabel: 'Medium', lowLabel: 'Low', dailyLabel: 'Daily' };
              const pLbl = t.priority === 'high' ? tt.highLabel : (t.priority === 'low' ? tt.lowLabel : tt.mediumLabel);
              return `${t.type === 'daily' ? `<span class="pill pill-daily">${escapeHtml(tt.dailyLabel)}</span>` : ''}<span class="pill pill-${t.priority}">${escapeHtml(pLbl)}</span>`;
            })()}
            <span class="pill">${escapeHtml(t.category)}</span>
            ${t.deadline ? `<span>Due ${t.deadline}</span>` : ''}
          </div>
        </div>
        <div class="task-actions">
          <button class="btn-icon" data-action="edit" title="Edit task">${Icons.edit()}</button>
          <button class="btn-icon" data-action="delete" title="Delete task">${Icons.trash()}</button>
        </div>
      </div>
    `;
  }

  function renderView(container) {
    checkDailyReset(false);
    const filtered = tasks.filter((t) => {
      if (filterType !== 'all' && t.type !== filterType) return false;
      if (filterCategory !== 'all' && t.category !== filterCategory) return false;
      if (filterStatus === 'active' && t.completed) return false;
      if (filterStatus === 'completed' && !t.completed) return false;
      return true;
    });

    const priorityRank = { high: 0, medium: 1, low: 2 };
    filtered.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (priorityRank[a.priority] !== priorityRank[b.priority]) {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      return b.createdAt - a.createdAt;
    });

    const dailyCount = tasks.filter((t) => t.type === 'daily').length;

    const renderBody = () => {
      if (!filtered.length) return '<div class="panel"><div class="empty-state">No tasks match the current filter.</div></div>';
      if (viewMode === 'table') {
        return `
          <div class="panel" style="overflow-x:auto;">
            <table class="fd-table">
              <thead><tr><th></th><th>Task</th><th>Type</th><th>Priority</th><th>Category</th><th>Est.</th><th>Deadline</th><th></th></tr></thead>
              <tbody id="tasks-list-el">
                ${filtered.map((t) => `
                  <tr data-task-id="${t.id}" class="${t.completed ? 'completed' : ''}">
                    <td><button class="task-check ${t.completed ? 'checked' : ''}" data-action="toggle">${renderCheckSvg()}</button></td>
                    <td style="font-weight:500;">${escapeHtml(t.title)}</td>
                    <td>${t.type}</td>
                    <td><span class="pill pill-${t.priority}">${t.priority}</span></td>
                    <td><span class="pill">${escapeHtml(t.category)}</span></td>
                    <td>${t.estMinutes || 30}m</td>
                    <td>${t.deadline || '—'}</td>
                    <td><button class="btn-icon" data-action="edit">${Icons.edit()}</button> <button class="btn-icon" data-action="delete">${Icons.trash()}</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
      if (viewMode === 'kanban') {
        const cols = [
          { id: 'high', label: 'High Priority', items: filtered.filter((t) => !t.completed && t.priority === 'high') },
          { id: 'medium', label: 'Medium / Low', items: filtered.filter((t) => !t.completed && t.priority !== 'high') },
          { id: 'done', label: 'Completed', items: filtered.filter((t) => t.completed) }
        ];
        return `
          <div class="kanban-grid" id="tasks-list-el">
            ${cols.map((c) => `
              <div class="panel kanban-col">
                <div class="panel-header"><div class="panel-title">${c.label} <span class="nav-badge">${c.items.length}</span></div></div>
                <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;padding:10px;">
                  ${c.items.length ? c.items.map(renderTaskRow).join('') : '<div class="empty-state" style="padding:16px 8px;">Empty</div>'}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }
      if (viewMode === 'grouped') {
        const groups = {};
        filtered.forEach((t) => { const k = t.category || 'Personal'; (groups[k] = groups[k] || []).push(t); });
        return `
          <div id="tasks-list-el" style="display:flex;flex-direction:column;gap:12px;">
            ${Object.entries(groups).map(([cat, list]) => `
              <div class="panel">
                <div class="panel-header"><div class="panel-title">${escapeHtml(cat)} <span class="nav-badge">${list.length}</span></div></div>
                <div class="task-list">${list.map(renderTaskRow).join('')}</div>
              </div>
            `).join('')}
          </div>
        `;
      }
      return `<div class="panel"><div class="task-list" id="tasks-list-el">${filtered.map(renderTaskRow).join('')}</div></div>`;
    };

    container.innerHTML = `
      <div class="view-inner">
        <div class="tasks-toolbar">
          <div class="tasks-filters">
            <div class="segmented" role="group" aria-label="Task view">
              ${[['list', 'List'], ['table', 'Table'], ['kanban', 'Kanban'], ['grouped', 'Grouped']].map(([m, lbl]) => `
                <button class="segmented-btn ${viewMode === m ? 'active' : ''}" data-task-view="${m}">${lbl}</button>
              `).join('')}
            </div>
            <div class="segmented" role="group" aria-label="Task type">
              <button class="segmented-btn ${filterType === 'all' ? 'active' : ''}" data-filter-type="all">All</button>
              <button class="segmented-btn ${filterType === 'daily' ? 'active' : ''}" data-filter-type="daily">Daily</button>
              <button class="segmented-btn ${filterType === 'general' ? 'active' : ''}" data-filter-type="general">General</button>
            </div>
            <select id="tasks-cat-filter" class="select" style="width:auto;min-width:120px;height:32px;padding:0 10px;">
              <option value="all">All categories</option>
              ${categories.map((c) => `<option value="${escapeHtml(c)}" ${filterCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
            <select id="tasks-status-filter" class="select" style="width:auto;min-width:110px;height:32px;padding:0 10px;">
              <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>All status</option>
              <option value="active" ${filterStatus === 'active' ? 'selected' : ''}>Active</option>
              <option value="completed" ${filterStatus === 'completed' ? 'selected' : ''}>Completed</option>
            </select>
            ${dailyCount > 0 ? `<span class="daily-reset-pill" title="Daily tasks automatically reset at local midnight">${formatResetCountdown()}</span>` : ''}
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button class="btn btn-sm" id="task-save-filter-btn" title="Save current filter">Save filter</button>
            <button class="btn btn-sm" id="task-smart-plan-btn">Smart plan</button>
            <button class="btn btn-sm" id="task-theme-btn">Task theme</button>
            <button class="btn btn-primary" id="add-task-btn">${Icons.plus()} New task</button>
          </div>
        </div>
        ${savedFilters.length ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
            ${savedFilters.map((sf, idx) => `<button type="button" class="pill" style="cursor:pointer;border:1px solid var(--border-subtle);" data-apply-sf="${idx}">${escapeHtml(sf.name)}</button>`).join('')}
          </div>
        ` : ''}
        ${renderBody()}
      </div>
    `;

    container.querySelectorAll('[data-task-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.taskView;
        Storage.set('tasks_view_mode', viewMode);
        renderView(container);
      });
    });
    container.querySelector('#task-smart-plan-btn')?.addEventListener('click', () => window.PlatformModule && PlatformModule.openSmartPlannerModal());
    container.querySelector('#task-save-filter-btn')?.addEventListener('click', () => {
      const name = `${filterType}/${filterCategory}/${filterStatus}`;
      savedFilters.push({ name, filterType, filterCategory, filterStatus });
      Storage.set('tasks_saved_filters', savedFilters.slice(-8));
      renderView(container);
      App.toast('Filter preset saved');
    });
    container.querySelectorAll('[data-apply-sf]').forEach((b) => {
      b.addEventListener('click', () => {
        const sf = savedFilters[Number(b.dataset.applySf)];
        if (!sf) return;
        filterType = sf.filterType; filterCategory = sf.filterCategory; filterStatus = sf.filterStatus;
        renderView(container);
      });
    });

    container.querySelectorAll('[data-filter-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterType = btn.dataset.filterType;
        renderView(container);
      });
    });

    container.querySelector('#tasks-cat-filter')?.addEventListener('change', (e) => {
      filterCategory = e.target.value;
      renderView(container);
    });

    container.querySelector('#tasks-status-filter')?.addEventListener('change', (e) => {
      filterStatus = e.target.value;
      renderView(container);
    });

    container.querySelector('#add-task-btn')?.addEventListener('click', () => openTaskModal());
    container.querySelector('#task-theme-btn')?.addEventListener('click', () => window.FeaturesModule && FeaturesModule.openTaskThemeModal());

    container.querySelector('#tasks-list-el')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const row = btn.closest('[data-task-id]');
      if (!row) return;
      const id = row.dataset.taskId;
      const action = btn.dataset.action;
      if (action === 'toggle') {
        toggleTask(id);
      } else if (action === 'edit') {
        const task = tasks.find((t) => t.id === id);
        if (task) openTaskModal(task);
      } else if (action === 'delete') {
        deleteTask(id);
        App.toast('Task deleted');
      }
    });
  }

  return {
    getAll,
    getTodayTasks,
    addTask,
    updateTask,
    toggleTask,
    deleteTask,
    openTaskModal,
    renderView,
    renderCheckSvg,
    formatResetCountdown,
    checkDailyReset,
    subscribe,
    escapeHtml
  };
})();
