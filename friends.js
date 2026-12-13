window.FriendsModule = (() => {
  async function searchByUsername(query) {
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user) return [];
    const clean = query.trim().toLowerCase();
    if (!clean) return [];
    const { data, error } = await sb
      .from('profiles')
      .select('id, username, display_name, avatar_url, status')
      .ilike('username', `%${clean}%`)
      .eq('is_public', true)
      .neq('id', user.id)
      .limit(12);
    if (error) { console.error(error); return []; }
    return data || [];
  }

  async function listFriendships() {
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user) return [];
    const { data, error } = await sb
      .from('friendships')
      .select('id, requester_id, addressee_id, status, created_at')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    if (error) { console.error(error); return []; }
    const rows = data || [];
    const peerIds = [...new Set(rows.map((row) => row.requester_id === user.id ? row.addressee_id : row.requester_id))];
    if (!peerIds.length) return rows;
    const { data: profiles, error: profileError } = await sb
      .from('profiles')
      .select('id, username, display_name, avatar_url, status')
      .in('id', peerIds);
    if (profileError) console.warn('Could not load friend profiles:', profileError.message);
    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    return rows.map((row) => ({
      ...row,
      profile: profileMap.get(row.requester_id === user.id ? row.addressee_id : row.requester_id) || null
    }));
  }

  async function sendRequest(targetUserId) {
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user || targetUserId === user.id) return false;
    const { error } = await sb.from('friendships').insert({
      requester_id: user.id,
      addressee_id: targetUserId,
      status: 'pending'
    });
    if (error) { console.error('Friend request failed:', error); App.toast('Could not send that request. Check whether a request or friendship already exists.'); return false; }
    App.toast('Friend request sent');
    return true;
  }

  async function updateStatus(friendshipId, status) {
    const sb = SupabaseClient.get();
    if (!sb) return false;
    const { error } = await sb.rpc('set_friendship_status', {
      p_friendship_id: friendshipId,
      p_status: status
    });
    if (error) { console.error('Friendship update failed:', error); App.toast('That friend request could not be updated. Please refresh and try again.'); return false; }
    App.toast(status === 'accepted' ? 'Friend request accepted' : 'User blocked');
    return true;
  }

  async function removeFriendship(friendshipId) {
    const sb = SupabaseClient.get();
    if (!sb) return false;
    const { error } = await sb.from('friendships').delete().eq('id', friendshipId);
    if (error) { console.error('Friend removal failed:', error); App.toast('Could not remove that connection. Please try again.'); return false; }
    App.toast('Removed');
    return true;
  }

  async function listAcceptedFriends() {
    const user = AuthModule.getUser();
    if (!user) return [];
    const rows = await listFriendships();
    return rows.filter((row) => row.status === 'accepted').map((row) => ({
      ...row,
      id: row.requester_id === user.id ? row.addressee_id : row.requester_id
    }));
  }

  const esc = (s) => TasksModule.escapeHtml(String(s == null ? '' : s));
  const nameOf = (p) => esc((p && (p.display_name || (p.username ? `@${p.username}` : ''))) || 'Mellow member');

  // Friends now live inside Messages: the plus beside "Friends" opens this window.
  async function drawManager(box) {
    const user = AuthModule.getUser();
    const rows = await listFriendships();
    const accepted = rows.filter((r) => r.status === 'accepted');
    const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === user.id);
    const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === user.id);
    const row = (f, actions) => `<div class="widget-order-row"><div style="min-width:0;"><div style="font-size:13.5px;font-weight:500;">${nameOf(f.profile)}</div>${f.profile && f.profile.username ? `<div style="font-size:12px;color:var(--ink-tertiary);">@${esc(f.profile.username)}</div>` : ''}</div><div style="display:flex;gap:6px;">${actions}</div></div>`;
    const section = (title, items) => items ? `<div><div class="dm-list-label" style="padding:10px 0 6px;">${title}</div><div style="display:flex;flex-direction:column;gap:6px;">${items}</div></div>` : '';
    box.innerHTML = `
      <form id="fr-search-form" style="display:flex;gap:8px;">
        <input id="fr-search-input" class="input" type="text" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Add a friend by username" aria-label="Username" />
        <button class="btn btn-primary" type="submit">Search</button>
      </form>
      <div id="fr-search-results" style="display:flex;flex-direction:column;gap:6px;margin-top:10px;"></div>
      ${section(`Requests (${incoming.length})`, incoming.map((f) => row(f, `<button class="btn btn-primary btn-sm" data-fr-accept="${f.id}">Accept</button><button class="btn btn-sm" data-fr-remove="${f.id}">Reject</button>`)).join(''))}
      ${section('Sent', outgoing.map((f) => row(f, `<button class="btn btn-sm" data-fr-remove="${f.id}">Cancel</button>`)).join(''))}
      ${section(`Your friends (${accepted.length})`, accepted.map((f) => row(f, `<button class="btn btn-sm" data-fr-block="${f.id}">Block</button><button class="btn btn-danger btn-sm" data-fr-remove="${f.id}">Remove</button>`)).join(''))}`;
    const refresh = async () => { await drawManager(box); window.dispatchEvent(new CustomEvent('mellow:friends-changed')); };
    box.querySelector('#fr-search-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = box.querySelector('#fr-search-results');
      const q = box.querySelector('#fr-search-input').value;
      if (!q.trim()) return;
      out.innerHTML = '<div style="font-size:12.5px;color:var(--ink-tertiary);">Searching...</div>';
      const res = await searchByUsername(q);
      const known = new Set(rows.map((r) => (r.requester_id === user.id ? r.addressee_id : r.requester_id)));
      out.innerHTML = res.length ? res.map((u) => `<div class="widget-order-row"><div style="min-width:0;"><div style="font-size:13.5px;font-weight:500;">${esc(u.display_name || u.username)}</div><div style="font-size:12px;color:var(--ink-tertiary);">@${esc(u.username)}</div></div>${known.has(u.id) ? '<span style="font-size:12px;color:var(--ink-tertiary);">Already connected</span>' : `<button class="btn btn-primary btn-sm" data-fr-add="${u.id}">Add</button>`}</div>`).join('') : '<div style="font-size:12.5px;color:var(--ink-tertiary);">No public user with that username.</div>';
      out.querySelectorAll('[data-fr-add]').forEach((btn) => btn.addEventListener('click', async () => { btn.disabled = true; await sendRequest(btn.dataset.frAdd); App.toast('Friend request sent'); refresh(); }));
    });
    const wire = (attr, fn) => box.querySelectorAll(`[${attr}]`).forEach((btn) => btn.addEventListener('click', async () => { btn.disabled = true; await fn(btn.getAttribute(attr)); refresh(); }));
    wire('data-fr-accept', (id) => updateStatus(id, 'accepted'));
    wire('data-fr-block', (id) => updateStatus(id, 'blocked'));
    wire('data-fr-remove', (id) => removeFriendship(id));
  }

  function openManager() {
    if (!AuthModule.isSignedIn()) { App.toast('Sign in to add friends'); App.navigate('account'); return; }
    App.openModal({ title: 'Friends', confirmText: 'Done', body: '<div id="fr-manager" style="display:flex;flex-direction:column;gap:10px;min-width:min(440px,80vw);max-height:60vh;overflow:auto;"><div class="chat-loading">Loading...</div></div>', onConfirm: () => true });
    setTimeout(() => { const box = document.getElementById('fr-manager'); if (box) drawManager(box).catch((e) => { console.error(e); box.textContent = 'Could not load friends. Try again.'; }); document.getElementById('fr-search-input')?.focus(); }, 30);
  }

  async function pendingCount() {
    try {
      const user = AuthModule.getUser();
      if (!user) return 0;
      return (await listFriendships()).filter((r) => r.status === 'pending' && r.addressee_id === user.id).length;
    } catch { return 0; }
  }

  // Kept so old links to the Friends page still work: show Messages with the window open.
  async function renderView() { App.navigate('messages'); setTimeout(openManager, 200); }

  return { renderView, openManager, pendingCount, listFriendships, listAcceptedFriends };
})();
