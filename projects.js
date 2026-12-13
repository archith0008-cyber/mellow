window.ProjectsModule = (() => {
  let projects = Storage.get('local_projects', []);
  window.addEventListener('mellow:synced', () => { projects = Storage.get('local_projects', []); });
  let activeProjectId = Storage.get('active_project_id', null);
  let activeSubTab = 'board'; // 'board' | 'notes' | 'comments' | 'activity'
  let draggedTaskId = null;

  function save() {
    Storage.set('local_projects', projects);
    if (activeProjectId) Storage.set('active_project_id', activeProjectId);
  }

  function getActive() {
    if (!projects.length) return null;
    return projects.find((p) => p.id === activeProjectId) || projects[0];
  }

  function createProject(name, description = '') {
    const proj = {
      id: Storage.uid('proj'),
      name: name.trim(),
      description: description.trim(),
      notes: '',
      notesUpdatedAt: Date.now(),
      tasks: [],
      milestones: [],
      resources: [],
      comments: [],
      activity: [{ id: Storage.uid('act'), text: `Project "${name.trim()}" created`, at: Date.now() }],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    projects.unshift(proj);
    activeProjectId = proj.id;
    save();
    return proj;
  }

  function addActivity(proj, text) {
    proj.activity = [{ id: Storage.uid('act'), text, at: Date.now() }, ...(proj.activity || [])].slice(0, 40);
    proj.updatedAt = Date.now();
  }

  function openNewProjectModal(container) {
    App.openModal({
      title: 'New project',
      body: `
        <div class="form-group">
          <label class="form-label">Project name</label>
          <input id="proj-name-inp" class="input" type="text" placeholder="e.g. Website Launch" />
        </div>
        <div class="form-group">
          <label class="form-label">Overview / Goal</label>
          <textarea id="proj-desc-inp" class="textarea" placeholder="Brief summary of this project"></textarea>
        </div>
      `,
      confirmText: 'Create project',
      onConfirm: () => {
        const name = document.getElementById('proj-name-inp').value.trim();
        if (!name) return false;
        createProject(name, document.getElementById('proj-desc-inp').value);
        App.toast(`Created "${name}"`);
        renderView(container);
        return true;
      }
    });
    setTimeout(() => document.getElementById('proj-name-inp')?.focus(), 30);
  }

  function openTaskModal(proj, status = 'todo', container) {
    App.openModal({
      title: 'Add board task',
      body: `
        <div class="form-group">
          <label class="form-label">Title</label>
          <input id="pt-title" class="input" type="text" placeholder="Task title" />
        </div>
        <div class="form-group">
          <label class="form-label">Description</label>
          <textarea id="pt-desc" class="textarea" placeholder="Details..."></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Priority</label>
            <select id="pt-prio" class="select">
              <option value="high">High</option>
              <option value="medium" selected>Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Due date</label>
            <input id="pt-due" class="input" type="date" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Assignee</label>
            <input id="pt-assignee" class="input" type="text" placeholder="e.g. @alex" />
          </div>
          <div class="form-group">
            <label class="form-label">Label</label>
            <input id="pt-label" class="input" type="text" placeholder="e.g. Design, Backend" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Est. hours</label><input id="pt-hours" class="input" type="number" min="1" max="200" value="2" /></div>
          <div class="form-group"><label class="form-label">Depends on (optional)</label><select id="pt-blocked" class="select"><option value="">No dependency</option>${(proj.tasks || []).filter((x) => x.status !== 'completed').map((x) => `<option value="${x.id}">${TasksModule.escapeHtml(x.title)}</option>`).join('')}</select></div>
        </div>
        <div class="form-group">
          <label class="form-label">Subtasks (comma-separated)</label>
          <input id="pt-subs" class="input" type="text" placeholder="e.g. Draft spec, Review, Ship" />
          </div>
        </div>
      `,
      confirmText: 'Add task',
      onConfirm: () => {
        const title = document.getElementById('pt-title').value.trim();
        if (!title) return false;
        const task = {
          id: Storage.uid('pt'),
          title,
          description: document.getElementById('pt-desc').value.trim(),
          status,
          priority: document.getElementById('pt-prio').value,
          due: document.getElementById('pt-due').value,
          assignee: document.getElementById('pt-assignee').value.trim(),
          label: document.getElementById('pt-label').value.trim(),
          estHours: Math.max(1, Number(document.getElementById('pt-hours')?.value) || 2),
          dependsOn: document.getElementById('pt-blocked')?.value || '',
          subtasks: (document.getElementById('pt-subs')?.value || '').split(',').map((x) => x.trim()).filter(Boolean).map((st) => ({ title: st, done: false })),
          createdAt: Date.now()
        };
        proj.tasks.push(task);
        addActivity(proj, `Added task "${title}"`);
        save();
        renderView(container);
        return true;
      }
    });
    setTimeout(() => document.getElementById('pt-title')?.focus(), 30);
  }


  // A task is blocked while the task it depends on is not completed.
  function blockerOf(proj, t) {
    if (t.status === 'completed') return null;
    if (t.dependsOn) {
      const d = (proj.tasks || []).find((x) => x.id === t.dependsOn);
      return d && d.status !== 'completed' ? d : null;
    }
    if (t.blockedBy) {
      const d = (proj.tasks || []).find((x) => x.title.toLowerCase() === String(t.blockedBy).toLowerCase());
      if (d) return d.status !== 'completed' ? d : null;
      return { title: t.blockedBy, legacy: true };
    }
    return null;
  }

  function computeHealth(proj) {
    const today = Storage.todayStr();
    const active = (proj.tasks || []).filter((t) => t.status !== 'completed');
    const overdue = active.filter((t) => t.due && t.due < today).length;
    const blocked = active.filter((t) => blockerOf(proj, t)).length;
    if (overdue >= 2 || blocked >= 3) return { label: 'Behind', cls: 'pill-high' };
    if (overdue === 1 || blocked >= 1) return { label: 'At Risk', cls: 'pill-medium' };
    return { label: 'On Track', cls: 'pill-low' };
  }

  function renderGantt(proj, tasks, milestones) {
    const DAY = 864e5;
    const toTs = (d) => (d ? Date.parse(`${d}T00:00:00`) : NaN);
    const today = Date.parse(`${Storage.todayStr()}T00:00:00`);
    const rows = tasks.map((t) => {
      const due = toTs(t.due);
      const created = Date.parse(new Date(t.createdAt || today).toISOString().slice(0, 10) + 'T00:00:00');
      return { t, due, start: isNaN(due) ? created : Math.min(created, due) };
    });
    const stamps = [today];
    rows.forEach((r) => { if (!isNaN(r.due)) stamps.push(r.due, r.start); });
    milestones.forEach((m) => { const d = toTs(m.due); if (!isNaN(d)) stamps.push(d); });
    const min = Math.min(...stamps), max = Math.max(...stamps, min + 7 * DAY);
    const span = max - min + DAY;
    const pct = (ts) => (((ts - min) / span) * 100).toFixed(2);
    const fmt = (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const msMarks = milestones.filter((m) => !isNaN(toTs(m.due))).map((m) => `<span class="gantt-ms ${m.completed ? 'done' : ''}" style="left:${pct(toTs(m.due))}%" title="${TasksModule.escapeHtml(m.title)} · ${m.due}"></span>`).join('');
    return `
      <div class="panel">
        <div class="panel-header"><div class="panel-title">Timeline</div><span style="font-size:11.5px;color:var(--ink-tertiary);">${fmt(min)} to ${fmt(max)}</span></div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
          ${tasks.length ? rows.map(({ t, due, start }) => {
            const col = t.status === 'completed' ? 'var(--color-success)' : (!isNaN(due) && due < today ? 'var(--color-danger)' : (t.status === 'in_progress' ? 'var(--color-primary)' : 'var(--ink-muted)'));
            const b = blockerOf(proj, t);
            const bar = isNaN(due) ? '' : `<div class="gantt-bar" style="position:absolute;left:${pct(start)}%;width:${Math.max(1.5, ((due - start + DAY) / span) * 100).toFixed(2)}%;background:${col};"></div>`;
            return `<div class="gantt-row">
              <div class="gantt-label" title="${TasksModule.escapeHtml(t.title)}">${TasksModule.escapeHtml(t.title)}${b ? ' <span class="pill pill-high">blocked</span>' : ''}</div>
              <div class="gantt-track gantt-dated">${bar}<span class="gantt-today" style="left:${pct(today)}%"></span>${msMarks}</div>
              <div class="gantt-due">${t.due || 'No due date'}</div>
            </div>`;
          }).join('') : '<div class="empty-state" style="padding:14px 0;">Add board tasks with due dates to see them on the timeline.</div>'}
          <div style="font-size:11.5px;color:var(--ink-tertiary);">Bars run from when a task was created to its due date. The vertical line is today; diamonds are milestones.</div>
        </div>
      </div>`;
  }

  function renderTimeline(proj) {
    const tasks = [...(proj.tasks || [])].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const milestones = proj.milestones || [];
    return `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Milestones</div>
            <button type="button" class="btn btn-sm btn-primary" id="proj-add-ms-btn">${Icons.plus()} Milestone</button>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
            ${milestones.length ? milestones.map((m) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:8px;border:1px solid var(--border-subtle);">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:500;">
                  <input type="checkbox" data-ms-toggle="${m.id}" ${m.completed ? 'checked' : ''} />
                  <span style="${m.completed ? 'text-decoration:line-through;opacity:.6;' : ''}">${TasksModule.escapeHtml(m.title)}</span>
                </label>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:11.5px;color:var(--ink-tertiary);">${m.due || 'No date'}</span>
                  <button type="button" class="btn-icon" data-ms-del="${m.id}" style="width:24px;height:24px;">${Icons.trash()}</button>
                </div>
              </div>
            `).join('') : '<div class="empty-state" style="padding:12px 0;">No milestones yet. Add key project checkpoints.</div>'}
          </div>
        </div>

        ${renderGantt(proj, tasks, milestones)}
      </div>
    `;
  }

  function renderResources(proj) {
    const res = proj.resources || [];
    return `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Project Resource Manager</div>
          <button type="button" class="btn btn-sm btn-primary" id="proj-add-res-btn">${Icons.plus()} Add resource</button>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
          ${res.length ? res.map((r) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:9px;border:1px solid var(--border-subtle);">
              <div style="min-width:0;">
                <div style="font-size:13px;font-weight:600;">${TasksModule.escapeHtml(r.title)}</div>
                <div style="font-size:11.5px;color:var(--ink-tertiary);">${TasksModule.escapeHtml(r.kind)} · ${TasksModule.escapeHtml(r.url || r.note || '')}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                ${r.url && /^https?:\/\//i.test(r.url) ? `<a class="btn btn-sm" href="${TasksModule.escapeHtml(r.url)}" target="_blank" rel="noopener">Open</a>` : ''}
                <button type="button" class="btn-icon" data-res-del="${r.id}" style="width:26px;height:26px;">${Icons.trash()}</button>
              </div>
            </div>
          `).join('') : '<div class="empty-state" style="padding:18px 0;">Store project links, Figma specs, docs, and reference materials here.</div>'}
        </div>
      </div>
    `;
  }

  function renderWorkload(proj) {
    const map = {};
    (proj.tasks || []).forEach((t) => {
      if (t.status === 'completed') return;
      const who = t.assignee || 'Unassigned';
      if (!map[who]) map[who] = { count: 0, hours: 0 };
      map[who].count += 1;
      map[who].hours += Number(t.estHours) || 2;
    });
    const entries = Object.entries(map);
    return `
      <div class="panel">
        <div class="panel-header"><div class="panel-title">Workload &amp; Capacity</div><span style="font-size:12px;color:var(--ink-tertiary);">Active tasks &amp; est. hours</span></div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;">
          ${entries.length ? entries.map(([who, info]) => {
            const pct = Math.min(100, Math.round((info.hours / 24) * 100));
            const overloaded = info.hours > 16;
            return `
              <div>
                <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
                  <span><strong>${TasksModule.escapeHtml(who)}</strong> (${info.count} active)</span>
                  <span style="color:${overloaded ? 'var(--color-danger)' : 'var(--ink-secondary)'};">${info.hours}h ${overloaded ? '· Overloaded' : ''}</span>
                </div>
                <div style="height:8px;border-radius:999px;background:var(--bg-surface-hover);overflow:hidden;">
                  <div style="height:100%;width:${pct}%;background:${overloaded ? 'var(--color-danger)' : 'var(--color-primary)'};border-radius:999px;"></div>
                </div>
              </div>
            `;
          }).join('') : '<div class="empty-state" style="padding:18px 0;">No active tasks to calculate workload.</div>'}
        </div>
      </div>
    `;
  }

  function renderBoard(proj) {
    const cols = [
      { id: 'todo', label: 'To Do' },
      { id: 'in_progress', label: 'In Progress' },
      { id: 'completed', label: 'Completed' }
    ];
    return `
      <div class="kanban-grid">
        ${cols.map((col) => {
          const items = proj.tasks.filter((t) => t.status === col.id);
          return `
            <div class="panel kanban-col" data-kanban-col="${col.id}">
              <div class="panel-header">
                <div class="panel-title">${col.label} <span class="nav-badge">${items.length}</span></div>
                <button class="btn-icon" data-add-col-task="${col.id}" title="Add task">${Icons.plus()}</button>
              </div>
              <div class="panel-body kanban-list" style="display:flex;flex-direction:column;gap:8px;padding:10px;min-height:260px;">
                ${items.length ? items.map((t) => `
                  <div class="kanban-card" draggable="true" data-kanban-task="${t.id}">
                    <div style="display:flex;justify-content:space-between;gap:6px;">
                      <div style="font-size:13.5px;font-weight:500;">${TasksModule.escapeHtml(t.title)}</div>
                      <button class="btn-icon" data-del-pt="${t.id}" style="width:22px;height:22px;" title="Delete">${Icons.close()}</button>
                    </div>
                    ${t.description ? `<div style="font-size:12px;color:var(--ink-secondary);margin-top:4px;">${TasksModule.escapeHtml(t.description)}</div>` : ''}
                    <div class="task-meta" style="margin-top:8px;">
                      <span class="pill pill-${t.priority}">${t.priority}</span>
                      ${t.label ? `<span class="pill">${TasksModule.escapeHtml(t.label)}</span>` : ''}
                      ${t.assignee ? `<span class="pill">${TasksModule.escapeHtml(t.assignee)}</span>` : ''}
                      ${(() => { const b = blockerOf(proj, t); return b ? `<span class="pill pill-high" title="Waiting on: ${TasksModule.escapeHtml(b.title)}">Blocked by ${TasksModule.escapeHtml(b.title).slice(0, 24)}</span>` : ''; })()}${t.subtasks?.length ? `<span class="pill">${t.subtasks.filter((x) => x.done).length}/${t.subtasks.length} sub</span>` : ''}${t.due ? `<span>${t.due}</span>` : ''}
                    </div>
                  </div>
                `).join('') : '<div class="empty-state" style="padding:20px 8px;">Drop tasks here</div>'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderView(container) {
    const proj = getActive();

    if (!proj) {
      container.innerHTML = `
        <div class="view-inner" style="max-width:640px;">
          <div class="panel">
            <div class="panel-header">
              <div class="panel-title">Projects</div>
              <button class="btn btn-primary btn-sm" id="proj-new-btn">${Icons.plus()} New project</button>
            </div>
            <div class="panel-body">
              <div class="empty-state">Create a project to manage a Kanban board (To Do, In Progress, Completed), shared notes, discussions, and activity history.</div>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#proj-new-btn')?.addEventListener('click', () => openNewProjectModal(container));
      return;
    }

    const total = proj.tasks.length;
    const done = proj.tasks.filter((t) => t.status === 'completed').length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const health = computeHealth(proj);

    container.innerHTML = `
      <div class="view-inner" style="display:flex;flex-direction:column;gap:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <select id="proj-switcher" class="select" style="width:auto;min-width:190px;font-weight:600;">
              ${projects.map((p) => `<option value="${p.id}" ${p.id === proj.id ? 'selected' : ''}>${TasksModule.escapeHtml(p.name)}</option>`).join('')}
            </select>
            <div class="segmented">
              <button class="segmented-btn ${activeSubTab === 'board' ? 'active' : ''}" data-proj-tab="board">Board</button>
              <button class="segmented-btn ${activeSubTab === 'timeline' ? 'active' : ''}" data-proj-tab="timeline">Timeline</button>
              <button class="segmented-btn ${activeSubTab === 'resources' ? 'active' : ''}" data-proj-tab="resources">Resources</button>
              <button class="segmented-btn ${activeSubTab === 'workload' ? 'active' : ''}" data-proj-tab="workload">Workload</button>
              <button class="segmented-btn ${activeSubTab === 'notes' ? 'active' : ''}" data-proj-tab="notes">Notes</button>
              <button class="segmented-btn ${activeSubTab === 'comments' ? 'active' : ''}" data-proj-tab="comments">Discussion (${proj.comments.length})</button>
              <button class="segmented-btn ${activeSubTab === 'activity' ? 'active' : ''}" data-proj-tab="activity">Activity</button>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="pill ${health.cls}">${health.label}</span>
            <span style="font-size:12px;font-family:var(--font-mono);color:var(--ink-secondary);">${pct}% (${done}/${total})</span>
            <button class="btn btn-sm btn-danger-ghost" id="proj-delete-btn">${Icons.trash(14)} Delete</button>
            <button class="btn btn-primary btn-sm" id="proj-new-btn">${Icons.plus()} New project</button>
          </div>
        </div>

        ${activeSubTab === 'board' ? renderBoard(proj) : ''}
        ${activeSubTab === 'timeline' ? renderTimeline(proj) : ''}
        ${activeSubTab === 'resources' ? renderResources(proj) : ''}
        ${activeSubTab === 'workload' ? renderWorkload(proj) : ''}

        ${activeSubTab === 'notes' ? `
          <div class="panel">
            <div class="panel-header">
              <div class="panel-title">Shared project notes</div>
              <span style="font-size:12px;color:var(--ink-tertiary);" id="proj-notes-status">Saved</span>
            </div>
            <div class="panel-body">
              <textarea class="notes-editor" id="proj-notes-editor" placeholder="Write project specifications, meeting notes, or links...">${TasksModule.escapeHtml(proj.notes || '')}</textarea>
            </div>
          </div>
        ` : ''}

        ${activeSubTab === 'comments' ? `
          <div class="panel">
            <div class="panel-header"><div class="panel-title">Discussion</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
              <form id="proj-comment-form" style="display:flex;gap:8px;">
                <input id="proj-comment-inp" class="input" type="text" placeholder="Write a comment..." />
                <button class="btn btn-primary" type="submit">Post</button>
              </form>
              ${proj.comments.length ? proj.comments.map((c) => `
                <div style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
                  <div style="font-size:12px;color:var(--ink-tertiary);margin-bottom:4px;">${TasksModule.escapeHtml(c.author)} · ${new Date(c.at).toLocaleString()}</div>
                  <div style="font-size:13.5px;">${TasksModule.escapeHtml(c.text)}</div>
                </div>
              `).join('') : '<div class="empty-state" style="padding:16px 0;">No comments yet.</div>'}
            </div>
          </div>
        ` : ''}

        ${activeSubTab === 'activity' ? `
          <div class="panel">
            <div class="panel-header"><div class="panel-title">Activity history</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
              ${(proj.activity || []).map((a) => `
                <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border-subtle);">
                  <span>${TasksModule.escapeHtml(a.text)}</span>
                  <span style="font-size:11.5px;color:var(--ink-tertiary);">${new Date(a.at).toLocaleString()}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#proj-new-btn')?.addEventListener('click', () => openNewProjectModal(container));
    container.querySelector('#proj-delete-btn')?.addEventListener('click', () => {
      App.openModal({
        title: 'Delete project',
        body: `<p style="margin:0;color:var(--ink-secondary);font-size:13.5px;">Delete <strong>${TasksModule.escapeHtml(proj.name)}</strong> with its board, notes and activity? This cannot be undone.</p>`,
        confirmText: 'Delete',
        onConfirm: () => {
          projects = projects.filter((p) => p.id !== proj.id);
          activeProjectId = projects[0]?.id || null;
          Storage.set('active_project_id', activeProjectId);
          save();
          renderView(container);
          App.toast('Project deleted');
          return true;
        }
      });
    });
    container.querySelector('#proj-switcher')?.addEventListener('change', (e) => {
      activeProjectId = e.target.value;
      save();
      renderView(container);
    });
    container.querySelectorAll('[data-proj-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.projTab;
        renderView(container);
      });
    });


    // Milestones
    container.querySelector('#proj-add-ms-btn')?.addEventListener('click', () => {
      App.openModal({
        title: 'Add milestone',
        body: '<div class="form-group"><label class="form-label">Title</label><input id="ms-title" class="input" type="text" placeholder="e.g. Beta release" /></div><div class="form-group"><label class="form-label">Target date</label><input id="ms-due" class="input" type="date" /></div>',
        confirmText: 'Add',
        onConfirm: () => {
          const title = document.getElementById('ms-title').value.trim();
          if (!title) return false;
          proj.milestones = proj.milestones || [];
          proj.milestones.push({ id: Storage.uid('ms'), title, due: document.getElementById('ms-due').value, completed: false });
          addActivity(proj, `Added milestone "${title}"`);
          save(); renderView(container); return true;
        }
      });
    });
    container.querySelectorAll('[data-ms-toggle]').forEach((cb) => cb.addEventListener('change', () => {
      const m = (proj.milestones || []).find((x) => x.id === cb.dataset.msToggle);
      if (m) { m.completed = cb.checked; save(); renderView(container); }
    }));
    container.querySelectorAll('[data-ms-del]').forEach((b) => b.addEventListener('click', () => {
      proj.milestones = (proj.milestones || []).filter((x) => x.id !== b.dataset.msDel);
      save(); renderView(container);
    }));

    // Resources
    container.querySelector('#proj-add-res-btn')?.addEventListener('click', () => {
      App.openModal({
        title: 'Add project resource',
        body: '<div class="form-group"><label class="form-label">Title</label><input id="res-title" class="input" type="text" placeholder="e.g. Architecture Spec" /></div><div class="form-group"><label class="form-label">Type</label><select id="res-kind" class="select"><option>Link</option><option>Document</option><option>Design</option><option>Repo</option></select></div><div class="form-group"><label class="form-label">URL or Reference</label><input id="res-url" class="input" type="text" placeholder="https://..." /></div>',
        confirmText: 'Add resource',
        onConfirm: () => {
          const title = document.getElementById('res-title').value.trim();
          if (!title) return false;
          proj.resources = proj.resources || [];
          proj.resources.unshift({ id: Storage.uid('res'), title, kind: document.getElementById('res-kind').value, url: document.getElementById('res-url').value.trim() });
          addActivity(proj, `Added resource "${title}"`);
          save(); renderView(container); return true;
        }
      });
    });
    container.querySelectorAll('[data-res-del]').forEach((b) => b.addEventListener('click', () => {
      proj.resources = (proj.resources || []).filter((x) => x.id !== b.dataset.resDel);
      save(); renderView(container);
    }));

    // Board events
    container.querySelectorAll('[data-add-col-task]').forEach((btn) => {
      btn.addEventListener('click', () => openTaskModal(proj, btn.dataset.addColTask, container));
    });
    container.querySelectorAll('[data-del-pt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        proj.tasks = proj.tasks.filter((t) => t.id !== btn.dataset.delPt);
        save();
        renderView(container);
      });
    });

    // Kanban Drag & Drop
    container.querySelectorAll('.kanban-card').forEach((card) => {
      card.addEventListener('dragstart', () => { draggedTaskId = card.dataset.kanbanTask; });
      card.addEventListener('dragend', () => { draggedTaskId = null; });
    });
    container.querySelectorAll('.kanban-col').forEach((col) => {
      col.addEventListener('dragover', (e) => e.preventDefault());
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!draggedTaskId) return;
        const targetStatus = col.dataset.kanbanCol;
        const task = proj.tasks.find((t) => t.id === draggedTaskId);
        if (task && task.status !== targetStatus) {
          if (targetStatus !== 'todo' && blockerOf(proj, task)) App.toast('Heads up: this task depends on "' + blockerOf(proj, task).title + '", which is not finished.');
          task.status = targetStatus;
          addActivity(proj, `Moved "${task.title}" to ${targetStatus.replace('_', ' ')}`);
          if (window.PlatformModule) {
            PlatformModule.logActivity(`Project "${proj.name}": "${task.title}" → ${targetStatus.replace('_', ' ')}`, 'projects');
          }
          save();
          renderView(container);
        }
      });
    });

    // Silent notes auto-save (never loses focus)
    container.querySelector('#proj-notes-editor')?.addEventListener('input', (e) => {
      proj.notes = e.target.value;
      proj.notesUpdatedAt = Date.now();
      save();
      const st = container.querySelector('#proj-notes-status');
      if (st) st.textContent = 'Saved';
    });

    // Comments
    container.querySelector('#proj-comment-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = container.querySelector('#proj-comment-inp');
      const text = inp.value.trim();
      if (!text) return;
      const author = AuthModule.getProfile()?.display_name || 'You';
      proj.comments.unshift({ id: Storage.uid('cmt'), author, text, at: Date.now() });
      addActivity(proj, `${author} commented`);
      save();
      renderView(container);
    });
  }

  return { renderView };
})();
