/* Mellow Platform Suite:
   Diary (Daily Reflections), Archive, Smart Daily Planner, Focus Environment,
   Workspace Snapshots, Custom User Templates, Personal Command Shortcuts & Backup Centre */
window.PlatformModule = (() => {
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ==================== 1. DIARY (DAILY REFLECTIONS) ====================
  let activityFeed = Storage.get('activity_feed', []);
  let diaryQuery = '';
  let selectedDiaryDate = Storage.todayStr();

  function logActivity(message, category = 'general', meta = {}) {
    const entry = {
      id: Storage.uid('act'),
      message,
      category,
      meta,
      at: Date.now()
    };
    activityFeed.unshift(entry);
    activityFeed = activityFeed.slice(0, 200);
    Storage.set('activity_feed', activityFeed);
    return entry;
  }

  function renderDiaryView(container) {
    const recaps = Storage.get('daily_recaps', {});
    const today = Storage.todayStr();
    if (!recaps[today]) {
      const doneToday = TasksModule.getAll().filter((t) => t.completed && (!t.lastCompletedDate || t.lastCompletedDate === today)).length;
      const focusToday = Storage.get('focus_sessions', []).filter((s) => s.date === today).reduce((a, b) => a + (b.minutes || 0), 0);
      recaps[today] = { date: today, note: '', mood: 'Steady', completedCount: doneToday, focusMinutes: focusToday, updatedAt: Date.now() };
    }

    const q = diaryQuery.trim().toLowerCase();
    const dates = Object.keys(recaps)
      .sort((a, b) => b.localeCompare(a))
      .filter((d) => {
        if (!q) return true;
        const r = recaps[d] || {};
        return d.includes(q) || (r.note || '').toLowerCase().includes(q) || (r.mood || '').toLowerCase().includes(q);
      });

    if (!recaps[selectedDiaryDate]) selectedDiaryDate = dates[0] || today;
    const current = recaps[selectedDiaryDate] || { date: selectedDiaryDate, note: '', mood: 'Steady', completedCount: 0, focusMinutes: 0 };

    const pinSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';

    container.innerHTML = `
      <div class="view-inner">
        <div class="tasks-toolbar">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex:1;">
            <input id="diary-search" class="input" type="search" placeholder="Search reflections..." value="${esc(diaryQuery)}" style="max-width:260px;height:32px;" />
            <input id="diary-date-pick" class="input" type="date" value="${esc(selectedDiaryDate)}" style="width:auto;height:32px;" />
          </div>
          <button type="button" class="btn btn-primary" id="diary-today-btn">Today</button>
        </div>
        <div class="diary-layout">
          <div class="panel kh-sidebar">
            ${dates.length ? dates.map((d) => {
              const r = recaps[d] || {};
              const preview = (r.note || '').trim().slice(0, 64) || 'No reflection written yet';
              return `
                <button type="button" class="kh-note-item ${d === selectedDiaryDate ? 'active' : ''}" data-diary-date="${d}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span style="font-size:13px;font-weight:600;">${d === today ? 'Today · ' + d : d}</span>
                    ${r.mood ? `<span class="pill">${esc(r.mood)}</span>` : ''}
                  </div>
                  <div style="font-size:11.5px;color:var(--ink-tertiary);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(preview)}</div>
                </button>`;
            }).join('') : '<div class="empty-state" style="padding:24px 12px;">No reflections match your search.</div>'}
          </div>
          <div class="panel">
            <div class="panel-header" style="gap:10px;flex-wrap:wrap;">
              <div>
                <div class="panel-title">${selectedDiaryDate === today ? "Today's reflection" : 'Reflection · ' + selectedDiaryDate}</div>
                <div style="font-size:12px;color:var(--ink-tertiary);margin-top:2px;">${current.completedCount || 0} tasks completed · ${current.focusMinutes || 0}m focused</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                ${['Energised', 'Steady', 'Focused', 'Tired'].map((m) => `
                  <button type="button" class="btn btn-sm ${current.mood === m ? 'btn-primary' : ''}" data-diary-mood="${m}">${m}</button>
                `).join('')}
              </div>
            </div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
              <textarea id="diary-note-inp" class="textarea" style="min-height:280px;line-height:1.65;" placeholder="What went well today? What did you learn, notice, or want to carry into tomorrow?">${esc(current.note || '')}</textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <span id="diary-save-hint" style="font-size:11.5px;color:var(--ink-tertiary);">${current.updatedAt ? 'Saved ' + new Date(current.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unsaved'}</span>
                <button type="button" class="btn btn-primary btn-sm" id="diary-save-btn">Save reflection</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const persistEntry = (silent = false) => {
      const noteEl = container.querySelector('#diary-note-inp');
      const all = Storage.get('daily_recaps', {});
      const doneCount = selectedDiaryDate === today
        ? TasksModule.getAll().filter((t) => t.completed && (!t.lastCompletedDate || t.lastCompletedDate === today)).length
        : (current.completedCount || 0);
      const focusMin = selectedDiaryDate === today
        ? Storage.get('focus_sessions', []).filter((s) => s.date === today).reduce((a, b) => a + (b.minutes || 0), 0)
        : (current.focusMinutes || 0);
      all[selectedDiaryDate] = {
        ...current,
        date: selectedDiaryDate,
        note: noteEl ? noteEl.value : (current.note || ''),
        completedCount: doneCount,
        focusMinutes: focusMin,
        updatedAt: Date.now()
      };
      Storage.set('daily_recaps', all);
      const hint = container.querySelector('#diary-save-hint');
      if (hint) hint.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (!silent) App.toast('Reflection saved to Diary');
    };

    container.querySelector('#diary-search')?.addEventListener('input', (e) => {
      diaryQuery = e.target.value;
      renderDiaryView(container);
    });
    container.querySelector('#diary-date-pick')?.addEventListener('change', (e) => {
      if (e.target.value) {
        selectedDiaryDate = e.target.value;
        const all = Storage.get('daily_recaps', {});
        if (!all[selectedDiaryDate]) {
          all[selectedDiaryDate] = { date: selectedDiaryDate, note: '', mood: 'Steady', completedCount: 0, focusMinutes: 0, updatedAt: Date.now() };
          Storage.set('daily_recaps', all);
        }
        renderDiaryView(container);
      }
    });
    container.querySelector('#diary-today-btn')?.addEventListener('click', () => {
      selectedDiaryDate = today;
      renderDiaryView(container);
    });
    container.querySelectorAll('[data-diary-date]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedDiaryDate = b.dataset.diaryDate;
        renderDiaryView(container);
      });
    });
    container.querySelectorAll('[data-diary-mood]').forEach((b) => {
      b.addEventListener('click', () => {
        current.mood = b.dataset.diaryMood;
        persistEntry(true);
        renderDiaryView(container);
      });
    });
    let autoT = null;
    container.querySelector('#diary-note-inp')?.addEventListener('input', () => {
      clearTimeout(autoT);
      autoT = setTimeout(() => persistEntry(true), 450);
    });
    container.querySelector('#diary-save-btn')?.addEventListener('click', () => persistEntry(false));
  }

  // ==================== 2. ARCHIVE ====================
  let notes = Storage.get('knowledge_notes', []);
  window.addEventListener('mellow:synced', () => { notes = Storage.get('knowledge_notes', []); });
  let activeNoteId = notes[0]?.id || null;
  let noteFolderFilter = 'All';
  let noteSearch = '';

  function saveNotes() {
    Storage.set('knowledge_notes', notes);
  }

  function getNotes() {
    return notes;
  }

  function addNote({ title, folder = 'General', body = '', tags = [] }) {
    const n = {
      id: Storage.uid('note'),
      title: title.trim() || 'Untitled note',
      folder: folder.trim() || 'General',
      body,
      tags,
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    notes.unshift(n);
    activeNoteId = n.id;
    saveNotes();
    logActivity(`Created note "${n.title}" in Archive`, 'general');
    return n;
  }

  // Small, safe Markdown renderer (input is escaped first; only http(s) links allowed).
  function renderMarkdown(src) {
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    const inline = (t) => esc(t)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const out = [];
    let list = null, code = false, buf = [], para = [];
    const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
    const flushList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of lines) {
      if (/^```/.test(raw)) {
        if (code) { out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`); buf = []; code = false; }
        else { flushPara(); flushList(); code = true; }
        continue;
      }
      if (code) { buf.push(raw); continue; }
      let m;
      if (!raw.trim()) { flushPara(); flushList(); continue; }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(raw))) { flushPara(); flushList(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); continue; }
      if (/^(-{3,}|\*{3,})$/.test(raw.trim())) { flushPara(); flushList(); out.push('<hr>'); continue; }
      if ((m = /^>\s?(.*)$/.exec(raw))) { flushPara(); flushList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
      if ((m = /^\s*[-*]\s+(?:\[( |x)\]\s+)?(.*)$/i.exec(raw))) {
        flushPara();
        if (list !== 'ul') { flushList(); out.push('<ul>'); list = 'ul'; }
        const box = m[1] === undefined ? '' : `<input type="checkbox" disabled ${m[1].toLowerCase() === 'x' ? 'checked' : ''}> `;
        out.push(`<li>${box}${inline(m[2])}</li>`); continue;
      }
      if ((m = /^\s*\d+\.\s+(.*)$/.exec(raw))) {
        flushPara();
        if (list !== 'ol') { flushList(); out.push('<ol>'); list = 'ol'; }
        out.push(`<li>${inline(m[1])}</li>`); continue;
      }
      flushList(); para.push(raw.trim());
    }
    if (code) out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
    flushPara(); flushList();
    return out.join('');
  }

  let notePreview = false;

  function folderList() {
    const set = new Set();
    notes.forEach((n) => {
      const parts = (n.folder || 'General').split('/').map((p) => p.trim()).filter(Boolean);
      parts.forEach((_, i) => set.add(parts.slice(0, i + 1).join('/')));
    });
    return ['All', ...[...set].sort((a, b) => a.localeCompare(b))];
  }
  const inFolder = (n, f) => { const nf = n.folder || 'General'; return f === 'All' || nf === f || nf.startsWith(f + '/'); };

  function renderArchiveView(container) {
    const folders = folderList();
    const allProjects = Storage.get('local_projects', []);
    const allTasks = TasksModule.getAll();
    const q = noteSearch.trim().toLowerCase();
    const visible = notes
      .filter((n) => inFolder(n, noteFolderFilter))
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || (n.tags || []).some((t) => t.toLowerCase().includes(q)))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);

    const current = notes.find((n) => n.id === activeNoteId) || visible[0] || null;
    if (current) activeNoteId = current.id;

    container.innerHTML = `
      <div class="view-inner">
        <div class="tasks-toolbar">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex:1;">
            <input id="kh-search" class="input" type="search" placeholder="Search notes &amp; tags..." value="${esc(noteSearch)}" style="max-width:240px;height:32px;" />
            <select id="kh-folder" class="select" style="width:auto;height:32px;">
              ${folders.map((f) => `<option value="${esc(f)}" ${noteFolderFilter === f ? 'selected' : ''}>${esc(f === 'All' ? 'All folders' : '\u00A0\u00A0'.repeat(f.split('/').length - 1) + f.split('/').pop())}</option>`).join('')}
            </select>
          </div>
          <button type="button" class="btn btn-primary" id="kh-new-btn">${Icons.plus()} New note</button>
        </div>

        <div class="kh-layout">
          <div class="panel kh-sidebar">
            ${visible.length ? visible.map((n) => `
              <button type="button" class="kh-note-item ${current && current.id === n.id ? 'active' : ''}" data-kh-select="${n.id}">
                <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                  <span style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${n.pinned ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex:none;vertical-align:-1px;margin-right:4px;"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>' : ''}${esc(n.title)}</span>
                </div>
                <div style="font-size:11px;color:var(--ink-tertiary);margin-top:2px;">${esc(n.folder || 'General')} · ${new Date(n.updatedAt).toLocaleDateString()}${n.projectId ? ' · project' : ''}${n.taskId ? ' · task' : ''}</div>
              </button>
            `).join('') : '<div class="empty-state" style="padding:24px 12px;">No notes yet.</div>'}
          </div>

          <div class="panel kh-editor">
            ${current ? `
              <div class="panel-header" style="gap:8px;flex-wrap:wrap;">
                <input id="kh-title-inp" class="input" type="text" value="${esc(current.title)}" style="font-weight:600;font-size:15px;flex:1;min-width:180px;" />
                <input id="kh-folder-inp" class="input" type="text" value="${esc(current.folder || 'General')}" placeholder="Folder" style="width:120px;" />
                <button type="button" class="btn btn-sm ${current.pinned ? 'btn-primary' : ''}" id="kh-pin-btn">${current.pinned ? 'Pinned' : 'Pin'}</button>
                <button type="button" class="btn-icon" id="kh-del-btn" title="Delete note">${Icons.trash()}</button>
              </div>
              <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <input id="kh-tags-inp" class="input" type="text" value="${esc((current.tags || []).join(', '))}" placeholder="Tags (comma-separated)" style="font-size:12px;flex:1;min-width:140px;" />
                  <select id="kh-proj-sel" class="select" style="width:auto;max-width:170px;font-size:12px;"><option value="">No project</option>${allProjects.map((p) => `<option value="${esc(p.id)}" ${current.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
                  <select id="kh-task-sel" class="select" style="width:auto;max-width:170px;font-size:12px;"><option value="">No task</option>${allTasks.filter((t) => !t.completed || t.id === current.taskId).map((t) => `<option value="${esc(t.id)}" ${current.taskId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select>
                  <div class="segmented"><button type="button" class="segmented-btn ${notePreview ? '' : 'active'}" id="kh-mode-edit">Write</button><button type="button" class="segmented-btn ${notePreview ? 'active' : ''}" id="kh-mode-prev">Preview</button></div>
                </div>
                ${notePreview
                  ? `<div class="kh-md" style="min-height:300px;flex:1;line-height:1.6;">${renderMarkdown(current.body) || '<span style="color:var(--ink-muted)">Nothing to preview yet. Markdown is supported.</span>'}</div>`
                  : `<textarea id="kh-body-inp" class="textarea" style="min-height:300px;flex:1;line-height:1.6;" placeholder="Write in Markdown: # headings, **bold**, - lists, [ ] checklists, \`code\`. Use Folder/Subfolder for nested folders.">${esc(current.body)}</textarea>`}
              </div>
            ` : '<div class="empty-state" style="padding:48px 16px;">Create your first Archive note to organize docs, specs, and pinned references.</div>'}
          </div>
        </div>
      </div>
    `;

    container.querySelector('#kh-search')?.addEventListener('input', (e) => { noteSearch = e.target.value; renderArchiveView(container); });
    container.querySelector('#kh-folder')?.addEventListener('change', (e) => { noteFolderFilter = e.target.value; renderArchiveView(container); });
    container.querySelector('#kh-new-btn')?.addEventListener('click', () => {
      addNote({ title: 'Untitled note', folder: noteFolderFilter === 'All' ? 'General' : noteFolderFilter }); notePreview = false;
      renderArchiveView(container);
    });
    container.querySelectorAll('[data-kh-select]').forEach((b) => {
      b.addEventListener('click', () => { activeNoteId = b.dataset.khSelect; renderArchiveView(container); });
    });

    if (current) {
      let saveT = null;
      const touch = () => {
        current.updatedAt = Date.now();
        clearTimeout(saveT);
        saveT = setTimeout(saveNotes, 200);
      };
      container.querySelector('#kh-title-inp')?.addEventListener('input', (e) => { current.title = e.target.value; touch(); });
      container.querySelector('#kh-folder-inp')?.addEventListener('input', (e) => { current.folder = e.target.value.trim() || 'General'; touch(); });
      container.querySelector('#kh-tags-inp')?.addEventListener('input', (e) => {
        current.tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean);
        touch();
      });
      container.querySelector('#kh-body-inp')?.addEventListener('input', (e) => { current.body = e.target.value; touch(); });
      container.querySelector('#kh-proj-sel')?.addEventListener('change', (e) => { current.projectId = e.target.value || null; touch(); });
      container.querySelector('#kh-task-sel')?.addEventListener('change', (e) => { current.taskId = e.target.value || null; touch(); });
      container.querySelector('#kh-mode-edit')?.addEventListener('click', () => { notePreview = false; renderArchiveView(container); });
      container.querySelector('#kh-mode-prev')?.addEventListener('click', () => { notePreview = true; renderArchiveView(container); });
      container.querySelector('#kh-pin-btn')?.addEventListener('click', () => {
        current.pinned = !current.pinned; saveNotes(); renderArchiveView(container);
      });
      container.querySelector('#kh-del-btn')?.addEventListener('click', () => {
        notes = notes.filter((n) => n.id !== current.id);
        activeNoteId = notes[0]?.id || null;
        saveNotes();
        renderArchiveView(container);
        App.toast('Note deleted');
      });
    }
  }

  // ==================== 4. SMART DAILY PLANNER ====================
  function openSmartPlannerModal() {
    const today = Storage.todayStr();
    const activeTasks = TasksModule.getAll().filter((t) => !t.completed);
    const todayEvents = ScheduleModule.getUpcomingToday();

    const prioWeight = { high: 0, medium: 1, low: 2 };
    const sorted = [...activeTasks].sort((a, b) => {
      const aDue = a.deadline === today ? -1 : (a.deadline ? 0 : 1);
      const bDue = b.deadline === today ? -1 : (b.deadline ? 0 : 1);
      if (aDue !== bDue) return aDue - bDue;
      return (prioWeight[a.priority] ?? 1) - (prioWeight[b.priority] ?? 1);
    });

    const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
    const toStr = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

    const busy = todayEvents.map((e) => [toMin(e.start), toMin(e.end)]).sort((a, b) => a[0] - b[0]);
    let cursor = Math.max(9 * 60, new Date().getHours() * 60 + 15);
    const proposals = [];

    for (const task of sorted.slice(0, 6)) {
      const dur = Math.max(15, Number(task.estMinutes) || 45);
      while (cursor + dur <= 20 * 60) {
        const hit = busy.find(([s, e]) => cursor < e && cursor + dur > s);
        if (!hit) break;
        cursor = hit[1] + 10;
      }
      if (cursor + dur <= 20 * 60) {
        proposals.push({
          taskId: task.id,
          title: task.title,
          priority: task.priority,
          start: toStr(cursor),
          end: toStr(cursor + dur),
          dur
        });
        busy.push([cursor, cursor + dur]);
        cursor += dur + 15;
      }
    }

    const body = proposals.length ? `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Proposed time blocks for <b>Today (${today})</b> based on priority, deadlines, estimated duration, and open calendar slots. Uncheck any block you don't want.</div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;">
          ${proposals.map((p, i) => `
            <label style="display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:10px;border:1px solid var(--border-subtle);background:var(--bg-surface);cursor:pointer;">
              <input type="checkbox" data-sp-idx="${i}" checked />
              <div style="flex:1;min-width:0;">
                <div style="font-size:13px;font-weight:500;">${esc(p.title)}</div>
                <div style="font-size:11.5px;color:var(--ink-tertiary);">${p.start} – ${p.end} (${p.dur}m) · ${p.priority}</div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>
    ` : '<div class="empty-state">No uncompleted tasks or open slots left between 09:00 and 20:00 today.</div>';

    App.openModal({
      title: 'Smart Daily Planner',
      body,
      confirmText: proposals.length ? 'Apply selected blocks' : 'Close',
      onConfirm: () => {
        if (!proposals.length) return true;
        let added = 0;
        document.querySelectorAll('[data-sp-idx]').forEach((cb) => {
          if (!cb.checked) return;
          const p = proposals[Number(cb.dataset.spIdx)];
          if (p) {
            ScheduleModule.addEvent({ title: p.title, date: today, start: p.start, end: p.end, color: '#2563eb' });
            added++;
          }
        });
        if (added) {
          logActivity(`Smart Planner scheduled ${added} task blocks for today`, 'tasks');
          App.toast(`Scheduled ${added} focus block${added === 1 ? '' : 's'}`);
        }
        return true;
      }
    });
  }

  // ==================== 5. FOCUS ENVIRONMENT (Ambient Mixer + Zen Mode) ====================
  let ambientCtx = null;
  const ambientNodes = {};
  const ambientState = Storage.get('ambient_vols', { brown: 0, rain: 0, binaural: 0 });
  let sessionGoal = Storage.get('focus_session_goal', '');
  let associatedTaskId = Storage.get('focus_task_id', '');

  function ensureAmbientCtx() {
    if (!ambientCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) ambientCtx = new Ctx();
    }
    if (ambientCtx && ambientCtx.state === 'suspended') ambientCtx.resume();
    return ambientCtx;
  }

  function setAmbientChannel(kind, vol) {
    ambientState[kind] = Number(vol);
    Storage.set('ambient_vols', ambientState);
    const ctx = ensureAmbientCtx();
    if (!ctx) return;

    if (vol <= 0.01) {
      if (ambientNodes[kind]) {
        try { ambientNodes[kind].stop(); } catch {}
        delete ambientNodes[kind];
      }
      return;
    }

    if (!ambientNodes[kind]) {
      const gain = ctx.createGain();
      gain.gain.value = vol * 0.25;
      gain.connect(ctx.destination);

      if (kind === 'binaural') {
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        oscL.frequency.value = 200;
        oscR.frequency.value = 240; // 40Hz gamma focus
        oscL.connect(gain);
        oscR.connect(gain);
        oscL.start();
        oscR.start();
        ambientNodes[kind] = { gain, stop: () => { oscL.stop(); oscR.stop(); } };
      } else {
        const bufferSize = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          if (kind === 'brown') {
            data[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = data[i];
            data[i] *= 3.2;
          } else {
            data[i] = white * 0.35;
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = kind === 'brown' ? 420 : 1400;
        src.connect(filter);
        filter.connect(gain);
        src.start();
        ambientNodes[kind] = { gain, stop: () => src.stop() };
      }
    } else {
      ambientNodes[kind].gain.gain.value = vol * 0.25;
    }
  }

  function openFocusEnvironmentModal() {
    const tasks = TasksModule.getAll().filter((t) => !t.completed);
    const body = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="form-group">
          <label class="form-label">Session goal</label>
          <input id="fe-goal" class="input" type="text" value="${esc(sessionGoal)}" placeholder="What will you finish this session?" />
        </div>
        <div class="form-group">
          <label class="form-label">Associate with task</label>
          <select id="fe-task" class="select">
            <option value="">None</option>
            ${tasks.map((t) => `<option value="${t.id}" ${associatedTaskId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;padding-top:6px;border-top:1px solid var(--border-subtle);">
          <div class="form-label">Offline Ambient Soundscape Mixer</div>
          ${[['brown', 'Warm Brown Noise'], ['rain', 'Soft Rain'], ['binaural', '40Hz Focus Tone']].map(([k, lbl]) => `
            <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12.5px;">
              <span>${lbl}</span>
              <input type="range" class="range-slider" data-amb="${k}" min="0" max="1" step="0.05" value="${ambientState[k] || 0}" style="width:150px;" />
            </label>
          `).join('')}
        </div>
        <button type="button" class="btn btn-primary" id="fe-zen-btn">Enter Distraction-Free Zen Mode</button>
      </div>
    `;
    App.openModal({
      title: 'Focus Environment',
      body,
      confirmText: 'Save & Close',
      onConfirm: () => {
        sessionGoal = document.getElementById('fe-goal').value.trim();
        associatedTaskId = document.getElementById('fe-task').value;
        Storage.set('focus_session_goal', sessionGoal);
        Storage.set('focus_task_id', associatedTaskId);
        return true;
      }
    });
    setTimeout(() => {
      document.querySelectorAll('[data-amb]').forEach((sl) => {
        sl.addEventListener('input', () => setAmbientChannel(sl.dataset.amb, sl.value));
      });
      document.getElementById('fe-zen-btn')?.addEventListener('click', () => {
        sessionGoal = document.getElementById('fe-goal').value.trim();
        associatedTaskId = document.getElementById('fe-task').value;
        Storage.set('focus_session_goal', sessionGoal);
        Storage.set('focus_task_id', associatedTaskId);
        App.closeModal();
        openZenOverlay();
      });
    }, 30);
  }

  function openZenOverlay() {
    document.getElementById('fd-zen-overlay')?.remove();
    const st = TimerEngine.getState();
    const task = TasksModule.getAll().find((t) => t.id === associatedTaskId);
    const ov = document.createElement('div');
    ov.id = 'fd-zen-overlay';
    ov.className = 'zen-overlay';
    ov.innerHTML = `
      <div class="zen-inner">
        <div class="zen-tag">${task ? 'Task: ' + esc(task.title) : 'Deep Focus'}</div>
        <div class="zen-digits" id="zen-digits">${TimerEngine.formatMs(st.remainingMs)}</div>
        ${sessionGoal ? `<div class="zen-goal">${esc(sessionGoal)}</div>` : ''}
        <div style="display:flex;gap:12px;margin-top:24px;">
          <button type="button" class="btn btn-primary" id="zen-toggle">${st.running ? 'Pause' : 'Start'}</button>
          <button type="button" class="btn" id="zen-exit">Exit Zen</button>
        </div>
      </div>
    `;
    document.body.appendChild(ov);
    const unsub = TimerEngine.subscribe((next) => {
      const d = ov.querySelector('#zen-digits');
      const b = ov.querySelector('#zen-toggle');
      if (d) d.textContent = TimerEngine.formatMs(next.remainingMs);
      if (b) b.textContent = next.running ? 'Pause' : 'Start';
    });
    ov.querySelector('#zen-toggle')?.addEventListener('click', () => TimerEngine.toggle());
    ov.querySelector('#zen-exit')?.addEventListener('click', () => { unsub(); ov.remove(); });
  }

  // ==================== 6. WORKSPACE SNAPSHOTS & CUSTOM USER TEMPLATES ====================
  function openSnapshotsModal() {
    let snaps = Storage.get('workspace_snapshots', []);
    const renderBody = () => `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Save your current dashboard layout, theme, task theme &amp; shortcuts as a restore point.</div>
        <div style="display:flex;gap:8px;">
          <input id="snap-name" class="input" type="text" placeholder="Snapshot name (e.g. Before redesign)" />
          <button type="button" class="btn btn-primary" id="snap-save-btn">Save snapshot</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;">
          ${snaps.length ? snaps.map((sn) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border-radius:10px;border:1px solid var(--border-subtle);background:var(--bg-surface);">
              <div>
                <div style="font-size:13px;font-weight:600;">${esc(sn.name)}</div>
                <div style="font-size:11px;color:var(--ink-tertiary);">${new Date(sn.at).toLocaleString()}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-sm btn-primary" data-snap-restore="${sn.id}">Restore</button>
                <button type="button" class="btn-icon" data-snap-del="${sn.id}" style="width:28px;height:28px;">${Icons.trash()}</button>
              </div>
            </div>
          `).join('') : '<div class="empty-state" style="padding:16px 0;">No snapshots saved yet.</div>'}
        </div>
      </div>
    `;
    App.openModal({ title: 'Workspace Snapshots', body: renderBody(), confirmText: 'Close', onConfirm: () => true });
    setTimeout(() => {
      document.getElementById('snap-save-btn')?.addEventListener('click', () => {
        const name = document.getElementById('snap-name').value.trim() || `Snapshot ${snaps.length + 1}`;
        snaps.unshift({
          id: Storage.uid('snap'),
          name,
          at: Date.now(),
          data: {
            settings: PersonalisationModule.getSettings(),
            taskTheme: FeaturesModule.getTaskTheme(),
            customWidgets: FeaturesModule.getCustomWidgets(),
            timerConfig: TimerEngine.getState().config
          }
        });
        snaps = snaps.slice(0, 20);
        Storage.set('workspace_snapshots', snaps);
        App.closeModal();
        openSnapshotsModal();
        App.toast(`Saved snapshot "${name}"`);
      });
      document.querySelectorAll('[data-snap-restore]').forEach((b) => {
        b.addEventListener('click', () => {
          const sn = snaps.find((x) => x.id === b.dataset.snapRestore);
          if (!sn) return;
          if (sn.data.settings) PersonalisationModule.update(sn.data.settings);
          if (sn.data.taskTheme) Storage.set('task_theme', sn.data.taskTheme);
          if (sn.data.customWidgets) Storage.set('custom_widgets', sn.data.customWidgets);
          if (sn.data.timerConfig) TimerEngine.updateConfig(sn.data.timerConfig);
          App.closeModal();
          App.navigate('home');
          App.toast(`Restored "${sn.name}"`);
        });
      });
      document.querySelectorAll('[data-snap-del]').forEach((b) => {
        b.addEventListener('click', () => {
          snaps = snaps.filter((x) => x.id !== b.dataset.snapDel);
          Storage.set('workspace_snapshots', snaps);
          App.closeModal();
          openSnapshotsModal();
        });
      });
    }, 30);
  }

  function openUserTemplatesModal() {
    let tpls = Storage.get('user_workspace_templates', []);
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Save, duplicate, export, or import your own custom workspace configurations.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="utpl-name" class="input" type="text" placeholder="Save current setup as template..." style="flex:1;min-width:180px;" />
          <button type="button" class="btn btn-primary" id="utpl-save-btn">Save</button>
          <label class="btn" style="cursor:pointer;">Import JSON<input type="file" id="utpl-import" accept=".json" hidden /></label>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;">
          ${tpls.length ? tpls.map((t) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;border:1px solid var(--border-subtle);background:var(--bg-surface);">
              <div>
                <div style="font-size:13px;font-weight:600;">${esc(t.name)}</div>
                <div style="font-size:11px;color:var(--ink-tertiary);">${t.data?.settings?.theme || 'light'} · ${t.data?.timerConfig?.focusMinutes || 25}m</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-sm btn-primary" data-utpl-apply="${t.id}">Apply</button>
                <button type="button" class="btn btn-sm" data-utpl-dup="${t.id}">Duplicate</button>
                <button type="button" class="btn btn-sm" data-utpl-exp="${t.id}">Share</button>
                <button type="button" class="btn-icon" data-utpl-del="${t.id}" style="width:28px;height:28px;">${Icons.trash()}</button>
              </div>
            </div>
          `).join('') : '<div class="empty-state" style="padding:16px 0;">No custom templates saved yet. Save your current workspace to create one.</div>'}
        </div>
      </div>
    `;
    App.openModal({ title: 'Custom Workspace Templates', body, confirmText: 'Close', onConfirm: () => true });
    setTimeout(() => {
      document.getElementById('utpl-save-btn')?.addEventListener('click', () => {
        const name = document.getElementById('utpl-name').value.trim();
        if (!name) return;
        tpls.unshift({
          id: Storage.uid('tpl'),
          name,
          data: { settings: PersonalisationModule.getSettings(), timerConfig: TimerEngine.getState().config, taskTheme: FeaturesModule.getTaskTheme() }
        });
        Storage.set('user_workspace_templates', tpls);
        App.closeModal();
        openUserTemplatesModal();
        App.toast(`Saved template "${name}"`);
      });
      document.getElementById('utpl-import')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            const parsed = JSON.parse(r.result);
            if (!parsed.name || !parsed.data) throw new Error('Invalid');
            parsed.id = Storage.uid('tpl');
            tpls.unshift(parsed);
            Storage.set('user_workspace_templates', tpls);
            App.closeModal();
            openUserTemplatesModal();
            App.toast('Template imported');
          } catch { App.toast('Invalid template JSON'); }
        };
        r.readAsText(f);
      });
      document.querySelectorAll('[data-utpl-apply]').forEach((b) => b.addEventListener('click', () => {
        const t = tpls.find((x) => x.id === b.dataset.utplApply);
        if (!t) return;
        if (t.data?.settings) PersonalisationModule.update(t.data.settings);
        if (t.data?.timerConfig) TimerEngine.updateConfig(t.data.timerConfig);
        if (t.data?.taskTheme) Storage.set('task_theme', t.data.taskTheme);
        App.closeModal();
        App.navigate('home');
        App.toast(`Applied "${t.name}"`);
      }));
      document.querySelectorAll('[data-utpl-dup]').forEach((b) => b.addEventListener('click', () => {
        const t = tpls.find((x) => x.id === b.dataset.utplDup);
        if (!t) return;
        tpls.unshift({ ...structuredClone(t), id: Storage.uid('tpl'), name: t.name + ' (Copy)' });
        Storage.set('user_workspace_templates', tpls);
        App.closeModal();
        openUserTemplatesModal();
      }));
      document.querySelectorAll('[data-utpl-exp]').forEach((b) => b.addEventListener('click', () => {
        const t = tpls.find((x) => x.id === b.dataset.utplExp);
        if (!t) return;
        downloadFile(`${t.name.replace(/[^a-z0-9]/gi, '_')}.mellow-template.json`, JSON.stringify(t, null, 2), 'application/json');
      }));
      document.querySelectorAll('[data-utpl-del]').forEach((b) => b.addEventListener('click', () => {
        tpls = tpls.filter((x) => x.id !== b.dataset.utplDel);
        Storage.set('user_workspace_templates', tpls);
        App.closeModal();
        openUserTemplatesModal();
      }));
    }, 30);
  }

  // ==================== 7. PERSONAL COMMAND SHORTCUTS ====================
  function getCustomShortcuts() {
    return Storage.get('custom_shortcuts', []);
  }

  function openCustomShortcutsModal() {
    let list = getCustomShortcuts();
    const ACTIONS = {
      'go:home': 'Go to Home',
      'go:tasks': 'Go to Tasks',
      'go:schedule': 'Go to Schedule',
      'go:projects': 'Go to Projects',
      'go:archive': 'Go to Archive',
      'go:stats': 'Go to Statistics',
            'act:focus_env': 'Open Focus Environment',
      'act:smart_plan': 'Open Smart Daily Planner',
      'act:daily_recap': 'Open Daily Recap'
    };
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Bind custom single-key shortcuts (e.g. <code>k</code>, <code>n</code>, <code>f</code>) to your favourite actions.</div>
        <div style="display:flex;gap:8px;">
          <input id="cs-key" class="input" type="text" maxlength="1" placeholder="Key" style="width:64px;text-align:center;text-transform:uppercase;" />
          <select id="cs-action" class="select" style="flex:1;">
            ${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-primary" id="cs-add-btn">Bind</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:200px;overflow-y:auto;">
          ${list.length ? list.map((s) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:8px;background:var(--bg-surface-hover);">
              <span style="font-size:12.5px;">${ACTIONS[s.action] || s.action}</span>
              <div style="display:flex;align-items:center;gap:8px;">
                <kbd class="cmd-kbd">${esc(s.key.toUpperCase())}</kbd>
                <button type="button" class="btn-icon" data-cs-del="${esc(s.key)}" style="width:24px;height:24px;">${Icons.trash()}</button>
              </div>
            </div>
          `).join('') : '<div class="empty-state" style="padding:12px 0;">No custom shortcuts bound yet.</div>'}
        </div>
      </div>
    `;
    App.openModal({ title: 'Personal Command Shortcuts', body, confirmText: 'Done', onConfirm: () => true });
    setTimeout(() => {
      document.getElementById('cs-add-btn')?.addEventListener('click', () => {
        const key = (document.getElementById('cs-key').value || '').trim().toLowerCase();
        const action = document.getElementById('cs-action').value;
        if (!/^[a-z0-9]$/.test(key)) { App.toast('Enter a single letter or number'); return; }
        list = list.filter((x) => x.key !== key);
        list.push({ key, action });
        Storage.set('custom_shortcuts', list);
        App.closeModal();
        openCustomShortcutsModal();
        App.toast(`Bound "${key.toUpperCase()}"`);
      });
      document.querySelectorAll('[data-cs-del]').forEach((b) => b.addEventListener('click', () => {
        list = list.filter((x) => x.key !== b.dataset.csDel);
        Storage.set('custom_shortcuts', list);
        App.closeModal();
        openCustomShortcutsModal();
      }));
    }, 30);
  }

  // ==================== 8. DATA EXPORT & BACKUP CENTRE ====================
  function downloadFile(filename, content, mime = 'text/plain') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
  }

  // ---- Backup helpers ----
  const BACKUP_ARRAYS = ['tasks', 'schedule_events', 'local_projects', 'knowledge_notes', 'workspace_profiles', 'custom_widgets', 'focus_sessions', 'custom_shortcuts', 'task_categories', 'saved_themes', 'user_workspace_templates', 'custom_tabs'];
  const BACKUP_OBJECTS = ['task_theme', 'daily_recaps', 'notification_rules'];
  const BACKUP_LABELS = { tasks: 'tasks', schedule_events: 'schedule events', local_projects: 'projects', knowledge_notes: 'notes', workspace_profiles: 'profiles', custom_widgets: 'custom widgets', focus_sessions: 'focus sessions', custom_shortcuts: 'shortcuts', task_categories: 'task categories', saved_themes: 'saved themes', user_workspace_templates: 'templates', custom_tabs: 'custom tabs' };

  function buildBackup() {
    const dump = { app: 'mellow', version: 3, exportedAt: new Date().toISOString(), settings: PersonalisationModule.getSettings() };
    BACKUP_ARRAYS.forEach((k) => { dump[k] = Storage.get(k, []); });
    BACKUP_OBJECTS.forEach((k) => { dump[k] = Storage.get(k, {}); });
    return dump;
  }

  function validateBackup(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: 'This is not a Mellow backup. Nothing was changed.' };
    const known = [...BACKUP_ARRAYS, ...BACKUP_OBJECTS, 'settings'].filter((k) => d[k] !== undefined);
    if (!known.length) return { ok: false, error: 'No Mellow data found in that file. Nothing was changed.' };
    const counts = {};
    for (const k of BACKUP_ARRAYS) {
      if (d[k] === undefined) continue;
      if (!Array.isArray(d[k])) return { ok: false, error: `Backup is damaged: "${k}" should be a list. Nothing was changed.` };
      if (['tasks', 'schedule_events', 'local_projects', 'knowledge_notes', 'custom_widgets', 'focus_sessions'].includes(k)) {
        if (d[k].some((x) => !x || typeof x !== 'object' || x.id === undefined)) return { ok: false, error: `Backup is damaged: some "${k}" entries are invalid. Nothing was changed.` };
      }
      counts[k] = d[k].length;
    }
    for (const k of [...BACKUP_OBJECTS, 'settings']) {
      if (d[k] !== undefined && (typeof d[k] !== 'object' || d[k] === null || Array.isArray(d[k]))) return { ok: false, error: `Backup is damaged: "${k}" is invalid. Nothing was changed.` };
    }
    return { ok: true, counts, hasSettings: d.settings !== undefined, exportedAt: d.exportedAt };
  }

  function applyBackup(d, mode) {
    // Safety copy of the current state, kept locally in case the import was a mistake.
    Storage.set('pre_import_backup', buildBackup());
    BACKUP_ARRAYS.forEach((k) => {
      if (d[k] === undefined) return;
      if (mode === 'replace') { Storage.set(k, d[k]); return; }
      const cur = Storage.get(k, []);
      if (d[k].length && d[k][0] && typeof d[k][0] === 'object' && 'id' in d[k][0]) {
        const have = new Set(cur.map((x) => x && x.id));
        Storage.set(k, [...cur, ...d[k].filter((x) => !have.has(x.id))]);
      } else {
        Storage.set(k, Array.from(new Set([...cur, ...d[k]].map((x) => JSON.stringify(x)))).map((x) => JSON.parse(x)));
      }
    });
    BACKUP_OBJECTS.forEach((k) => {
      if (d[k] === undefined) return;
      Storage.set(k, mode === 'replace' ? d[k] : { ...d[k], ...Storage.get(k, {}) });
    });
    if (d.settings && mode === 'replace') PersonalisationModule.update(d.settings);
  }

  function openImportPreview(d, check) {
    const rows = Object.entries(check.counts).filter(([, n]) => n > 0).map(([k, n]) => `<li>${n} ${BACKUP_LABELS[k] || k}</li>`).join('');
    App.openModal({
      title: 'Import backup',
      confirmText: 'Import',
      body: `<div style="display:flex;flex-direction:column;gap:12px;font-size:13px;">
        <div>${check.exportedAt ? `Backup from ${esc(new Date(check.exportedAt).toLocaleString())}` : 'Backup file'} contains:</div>
        <ul style="margin:0;padding-left:18px;color:var(--ink-secondary);">${rows || '<li>No list data</li>'}${check.hasSettings ? '<li>Appearance and preferences</li>' : ''}</ul>
        <label style="display:flex;gap:8px;align-items:flex-start;"><input type="radio" name="imp-mode" value="merge" checked /><span><b>Merge</b>: add items that are missing and keep everything you have now.</span></label>
        <label style="display:flex;gap:8px;align-items:flex-start;"><input type="radio" name="imp-mode" value="replace" /><span><b>Replace</b>: overwrite current data with the backup. A safety copy of your current data is kept on this device.</span></label>
      </div>`,
      onConfirm: () => {
        const mode = document.querySelector('input[name="imp-mode"]:checked')?.value || 'merge';
        try { applyBackup(d, mode); } catch (err) { console.error(err); App.toast('Import failed. Your existing data was kept.'); return true; }
        App.toast('Backup imported. Reloading...');
        setTimeout(() => location.reload(), 600);
        return true;
      }
    });
  }

  // ---- Automatic local backups: 5 rotating snapshots per profile, kept in this browser (IndexedDB) ----
  const AB_SLOTS = 5;
  let abLastHash = '';
  const abKey = (slot) => `autobackup~${Storage.profileId() || 'default'}~${slot}`;
  const abHash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return `${h}:${s.length}`; };

  async function runAutoBackup() {
    try {
      const dump = buildBackup();
      dump.settings = undefined; // look and feel is not part of the safety snapshots
      const json = JSON.stringify(dump);
      const hv = abHash(json);
      if (hv === abLastHash) return;
      const state = Storage.get('autobackup_state', {});
      const slot = ((state[Storage.profileId()] || 0) + 1) % AB_SLOTS;
      await Storage.idbPut('media', { key: abKey(slot), json, at: Date.now(), hash: hv });
      Storage.set('autobackup_state', { ...state, [Storage.profileId()]: slot });
      abLastHash = hv;
    } catch (err) { console.warn('Automatic backup skipped:', err); }
  }

  async function listAutoBackups() {
    const out = [];
    for (let i = 0; i < AB_SLOTS; i++) {
      try { const r = await Storage.idbGet('media', abKey(i)); if (r && r.json) out.push({ slot: i, at: r.at, json: r.json }); } catch { /* ignore */ }
    }
    return out.sort((a, b) => b.at - a.at);
  }

  setTimeout(runAutoBackup, 20000);
  setInterval(runAutoBackup, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') runAutoBackup(); });

  async function openAutoBackupList() {
    const list = await listAutoBackups();
    const rows = list.map((b) => {
      let n = 0; try { const d = JSON.parse(b.json); n = (d.tasks || []).length; } catch { /* ignore */ }
      return `<div class="widget-order-row"><div><div style="font-size:13px;font-weight:500;">${esc(new Date(b.at).toLocaleString())}</div><div style="font-size:12px;color:var(--ink-tertiary);">${n} task${n === 1 ? '' : 's'} and the rest of this profile</div></div><button class="btn btn-sm" data-ab-restore="${b.slot}">Restore</button></div>`;
    }).join('');
    App.openModal({ title: 'Automatic backups', confirmText: 'Close', onConfirm: () => true, body: `<div style="display:flex;flex-direction:column;gap:8px;min-width:min(420px,80vw);"><div style="font-size:12.5px;color:var(--ink-secondary);">Mellow saves a snapshot of this profile in your browser every 10 minutes while things change. Restoring replaces current data and keeps a safety copy first.</div>${rows || '<div class="empty-state">No automatic backups yet. The first one is made a few minutes after you start working.</div>'}</div>` });
    setTimeout(() => document.querySelectorAll('[data-ab-restore]').forEach((btn) => btn.addEventListener('click', () => {
      const b = list.find((x) => String(x.slot) === btn.dataset.abRestore);
      if (!b) return;
      try {
        const d = JSON.parse(b.json);
        const check = validateBackup(d);
        if (!check.ok) { App.toast(check.error); return; }
        applyBackup(d, 'replace');
        App.toast('Restored. Reloading...');
        setTimeout(() => location.reload(), 600);
      } catch { App.toast('That backup could not be read.'); }
    })), 30);
  }

  function openBackupCenterModal() {
    const body = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:12.5px;color:var(--ink-secondary);">Export your Mellow data or restore from a previous JSON backup.</div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
          <button type="button" class="btn" id="exp-full-json">Full Backup (.json)</button>
          <button type="button" class="btn" id="exp-tasks-csv">Tasks (.csv)</button>
          <button type="button" class="btn" id="exp-sched-ics">Calendar (.ics)</button>
          <button type="button" class="btn" id="exp-notes-md">Archive (.md)</button>
        </div>
        <div style="padding-top:10px;border-top:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="font-size:12.5px;">Restore from Full Backup:</span>
          <label class="btn btn-primary" style="cursor:pointer;">Import JSON<input type="file" id="imp-full-json" accept=".json" hidden /></label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <span style="font-size:12.5px;">Automatic snapshots on this device:</span>
          <button type="button" class="btn" id="ab-open">View backups</button>
        </div>
      </div>
    `;
    App.openModal({ title: 'Data Export & Backup Centre', body, confirmText: 'Close', onConfirm: () => true });
    setTimeout(() => {
      document.getElementById('ab-open')?.addEventListener('click', openAutoBackupList);
      document.getElementById('exp-full-json')?.addEventListener('click', () => {
        const dump = buildBackup();
        downloadFile(`mellow-backup-${Storage.todayStr()}.json`, JSON.stringify(dump, null, 2), 'application/json');
        App.toast('Full backup downloaded');
      });
      document.getElementById('exp-tasks-csv')?.addEventListener('click', () => {
        const rows = [['Title', 'Type', 'Priority', 'Category', 'Deadline', 'Completed']];
        TasksModule.getAll().forEach((t) => rows.push([t.title, t.type, t.priority, t.category, t.deadline || '', t.completed ? 'Yes' : 'No']));
        const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
        downloadFile(`mellow-tasks-${Storage.todayStr()}.csv`, csv, 'text/csv');
      });
      document.getElementById('exp-sched-ics')?.addEventListener('click', () => {
        const evs = Storage.get('schedule_events', []);
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mellow//Schedule//EN'];
        evs.forEach((e) => {
          const d = e.date.replace(/-/g, '');
          const s = e.start.replace(':', '') + '00';
          const en = e.end.replace(':', '') + '00';
          lines.push('BEGIN:VEVENT', `UID:${e.id}@mellow`, `DTSTART:${d}T${s}`, `DTEND:${d}T${en}`, `SUMMARY:${e.title}`, 'END:VEVENT');
        });
        lines.push('END:VCALENDAR');
        downloadFile(`mellow-schedule-${Storage.todayStr()}.ics`, lines.join('\r\n'), 'text/calendar');
      });
      document.getElementById('exp-notes-md')?.addEventListener('click', () => {
        const md = notes.map((n) => `# ${n.title}\nFolder: ${n.folder}\nTags: ${(n.tags || []).join(', ')}\n\n${n.body}\n\n---\n`).join('\n');
        downloadFile(`mellow-knowledge-${Storage.todayStr()}.md`, md || '# Archive\n\n(No notes)', 'text/markdown');
      });
      document.getElementById('imp-full-json')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        if (f.size > 25 * 1024 * 1024) { App.toast('That file is too large to be a Mellow backup.'); return; }
        const r = new FileReader();
        r.onerror = () => App.toast('Could not read that file.');
        r.onload = () => {
          let d;
          try { d = JSON.parse(r.result); } catch { App.toast('Not a valid JSON file. Nothing was changed.'); return; }
          const check = validateBackup(d);
          if (!check.ok) { App.toast(check.error); return; }
          openImportPreview(d, check);
        };
        r.readAsText(f);
      });
    }, 30);
  }

  return {
    logActivity,
    renderDiaryView,
    getNotes,
    addNote,
    renderArchiveView,
    openSmartPlannerModal,
    openFocusEnvironmentModal,
    openZenOverlay,
    openSnapshotsModal,
    openUserTemplatesModal,
    getCustomShortcuts,
    openCustomShortcutsModal,
    openBackupCenterModal
  };
})();
