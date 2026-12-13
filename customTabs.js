window.CustomTabsModule = (() => {
  let tabs = Storage.get('custom_tabs', []);
  window.addEventListener('mellow:synced', () => { tabs = Storage.get('custom_tabs', []); });
  const listeners = new Set();

  function save(silent = false) {
    Storage.set('custom_tabs', tabs);
    if (!silent) listeners.forEach((fn) => fn());
  }

  function isSafeHttpUrl(raw) {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getAll() {
    return tabs;
  }

  function getById(id) {
    return tabs.find((t) => t.id === id) || null;
  }

  function createTab(name) {
    const clean = name.trim();
    if (!clean) return null;
    const tab = {
      id: Storage.uid('tab'),
      name: clean,
      notes: '',
      checklist: [],
      links: []
    };
    tabs.push(tab);
    save();
    return tab;
  }

  function renameTab(id, newName) {
    const clean = newName.trim();
    if (!clean) return;
    tabs = tabs.map((t) => (t.id === id ? { ...t, name: clean } : t));
    save();
  }

  function deleteTab(id) {
    tabs = tabs.filter((t) => t.id !== id);
    save();
  }

  function updateTab(id, updater, { silent = false } = {}) {
    tabs = tabs.map((t) => (t.id === id ? updater(t) : t));
    save(silent);
  }

  function openCreateTabModal() {
    App.openModal({
      title: 'New workspace tab',
      body: `
        <div class="form-group">
          <label class="form-label" for="new-tab-name">Tab name</label>
          <input id="new-tab-name" class="input" type="text" placeholder="e.g. Reading list, Project Alpha" />
        </div>
      `,
      confirmText: 'Create tab',
      onConfirm: () => {
        const name = document.getElementById('new-tab-name').value.trim();
        if (!name) return false;
        const tab = createTab(name);
        if (tab) {
          App.navigate(`tab:${tab.id}`);
          App.toast(`Created "${tab.name}"`);
        }
        return true;
      }
    });
    setTimeout(() => document.getElementById('new-tab-name')?.focus(), 30);
  }

  function openRenameTabModal(tab) {
    App.openModal({
      title: 'Rename tab',
      body: `
        <div class="form-group">
          <label class="form-label" for="rename-tab-input">Tab name</label>
          <input id="rename-tab-input" class="input" type="text" value="${TasksModule.escapeHtml(tab.name)}" />
        </div>
      `,
      confirmText: 'Save',
      onConfirm: () => {
        const name = document.getElementById('rename-tab-input').value.trim();
        if (!name) return false;
        renameTab(tab.id, name);
        App.toast('Tab renamed');
        return true;
      }
    });
    setTimeout(() => document.getElementById('rename-tab-input')?.focus(), 30);
  }

  function renderView(container, tabId) {
    const tab = getById(tabId);
    if (!tab) {
      App.navigate('home');
      return;
    }

    container.innerHTML = `
      <div class="view-inner">
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-bottom:16px;">
          <button class="btn btn-sm" id="ct-rename-btn">${Icons.edit()} Rename tab</button>
          <button class="btn btn-danger btn-sm" id="ct-delete-btn">${Icons.trash()} Delete tab</button>
        </div>

        <div class="custom-tab-grid">
          <div class="panel">
            <div class="panel-header">
              <div class="panel-title">Notes</div>
              <span style="font-size:12px;color:var(--ink-tertiary);" id="ct-save-status">Saved locally</span>
            </div>
            <div class="panel-body">
              <textarea class="notes-editor" id="ct-notes-input" placeholder="Write notes, outlines, or ideas...">${TasksModule.escapeHtml(tab.notes || '')}</textarea>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:16px;min-width:0;">
            <div class="panel">
              <div class="panel-header">
                <div class="panel-title">Checklist</div>
              </div>
              <div class="panel-body" style="padding:12px 16px;">
                <form id="ct-check-form" style="display:flex;gap:8px;margin-bottom:10px;">
                  <input id="ct-check-input" class="input" type="text" placeholder="Add checklist item" />
                  <button class="btn btn-primary btn-sm" type="submit" style="height:34px;">Add</button>
                </form>
                <div id="ct-check-list">
                  ${tab.checklist.length ? tab.checklist.map((item) => `
                    <div class="task-row ${item.done ? 'completed' : ''}" style="padding:8px 0;">
                      <button class="task-check ${item.done ? 'checked' : ''}" data-ct-toggle="${item.id}">${item.done ? Icons.check() : ''}</button>
                      <div class="task-content"><div class="task-title">${TasksModule.escapeHtml(item.text)}</div></div>
                      <button class="btn-icon" data-ct-del-check="${item.id}" title="Remove">${Icons.close()}</button>
                    </div>
                  `).join('') : '<div class="empty-state" style="padding:12px 0;">No items yet.</div>'}
                </div>
              </div>
            </div>

            <div class="panel">
              <div class="panel-header">
                <div class="panel-title">Quick links</div>
              </div>
              <div class="panel-body" style="padding:12px 16px;">
                <form id="ct-link-form" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
                  <div style="display:flex;gap:8px;">
                    <input id="ct-link-label" class="input" type="text" placeholder="Label" />
                    <input id="ct-link-url" class="input" type="url" placeholder="https://..." />
                    <button class="btn btn-sm" type="submit" style="height:34px;">Add</button>
                  </div>
                </form>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  ${tab.links.length ? tab.links.map((lk) => `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid var(--border-subtle);border-radius:5px;">
                      <a href="${TasksModule.escapeHtml(lk.url)}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:6px;color:var(--color-primary);text-decoration:none;font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        ${Icons.external()} ${TasksModule.escapeHtml(lk.label)}
                      </a>
                      <button class="btn-icon" data-ct-del-link="${lk.id}" title="Remove">${Icons.close()}</button>
                    </div>
                  `).join('') : '<div class="empty-state" style="padding:10px 0;">No links saved.</div>'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#ct-rename-btn')?.addEventListener('click', () => openRenameTabModal(tab));
    container.querySelector('#ct-delete-btn')?.addEventListener('click', () => {
      deleteTab(tab.id);
      App.navigate('home');
      App.toast('Tab deleted');
    });

    container.querySelector('#ct-notes-input')?.addEventListener('input', (e) => {
      updateTab(tab.id, (t) => ({ ...t, notes: e.target.value, updatedAt: Date.now() }), { silent: true });
      const status = container.querySelector('#ct-save-status');
      if (status) status.textContent = 'Saved locally';
    });

    container.querySelector('#ct-check-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = container.querySelector('#ct-check-input');
      const text = inp.value.trim();
      if (!text) return;
      updateTab(tab.id, (t) => ({
        ...t,
        checklist: [...t.checklist, { id: Storage.uid('chk'), text, done: false }]
      }));
      renderView(container, tab.id);
    });

    container.querySelectorAll('[data-ct-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.ctToggle;
        updateTab(tab.id, (t) => ({
          ...t,
          checklist: t.checklist.map((c) => (c.id === cid ? { ...c, done: !c.done } : c))
        }));
        renderView(container, tab.id);
      });
    });

    container.querySelectorAll('[data-ct-del-check]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.ctDelCheck;
        updateTab(tab.id, (t) => ({
          ...t,
          checklist: t.checklist.filter((c) => c.id !== cid)
        }));
        renderView(container, tab.id);
      });
    });

    container.querySelector('#ct-link-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = container.querySelector('#ct-link-label').value.trim();
      const url = container.querySelector('#ct-link-url').value.trim();
      if (!label || !url) return;
      if (!isSafeHttpUrl(url)) {
        App.toast('Only http:// and https:// links are allowed');
        return;
      }
      updateTab(tab.id, (t) => ({
        ...t,
        links: [...t.links, { id: Storage.uid('lnk'), label, url }]
      }));
      renderView(container, tab.id);
    });

    container.querySelectorAll('[data-ct-del-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lid = btn.dataset.ctDelLink;
        updateTab(tab.id, (t) => ({
          ...t,
          links: t.links.filter((l) => l.id !== lid)
        }));
        renderView(container, tab.id);
      });
    });
  }

  return {
    getAll,
    getById,
    createTab,
    renameTab,
    deleteTab,
    openCreateTabModal,
    openRenameTabModal,
    renderView,
    subscribe
  };
})();
