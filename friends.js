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

  async function renderView(container) {
    if (!AuthModule.isSignedIn()) {
      container.innerHTML = `
        <div class="view-inner" style="max-width:640px;">
          <div class="panel">
            <div class="panel-header">
              <div class="panel-title">Friends</div>
              <button class="btn btn-primary btn-sm" id="fr-go-auth">Sign in</button>
            </div>
            <div class="panel-body">
              <div class="empty-state">Sign in with a Mellow cloud account to search usernames, add friends, see online status, and message them privately.</div>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#fr-go-auth')?.addEventListener('click', () => App.navigate('account'));
      return;
    }

    const user = AuthModule.getUser();
    const rows = await listFriendships();
    const accepted = rows.filter((r) => r.status === 'accepted');
    const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === user.id);
    const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === user.id);

    container.innerHTML = `
      <div class="view-inner" style="display:flex;flex-direction:column;gap:16px;max-width:860px;">
        <div class="panel">
          <div class="panel-header"><div class="panel-title">Find people by username</div></div>
          <div class="panel-body">
            <form id="fr-search-form" style="display:flex;gap:8px;">
              <input id="fr-search-input" class="input" type="text" placeholder="Search unique username..." />
              <button class="btn btn-primary" type="submit">Search</button>
            </form>
            <div id="fr-search-results" style="margin-top:12px;display:flex;flex-direction:column;gap:8px;"></div>
          </div>
        </div>

        <div class="settings-grid">
          <div class="panel">
            <div class="panel-header"><div class="panel-title">Friends (${accepted.length})</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
              ${accepted.length ? accepted.map((f) => {
                const otherId = f.requester_id === user.id ? f.addressee_id : f.requester_id;
                const person = f.profile || {};
                const label = person.display_name || (person.username ? `@${person.username}` : 'Mellow member');
                return `
                  <div class="widget-order-row">
                    <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                      <span class="avatar-circle" style="width:30px;height:30px;font-size:10px;">${person.avatar_url ? `<img src="${TasksModule.escapeHtml(person.avatar_url)}" alt="" referrerpolicy="no-referrer" />` : Icons.person(16)}</span>
                      <span style="font-size:13px;min-width:0;overflow:hidden;text-overflow:ellipsis;">${TasksModule.escapeHtml(label)}</span>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                      <button class="btn btn-primary btn-sm" data-fr-message="${otherId}">Message</button>
                      <button class="btn btn-sm" data-fr-block="${f.id}">Block</button>
                      <button class="btn btn-danger btn-sm" data-fr-remove="${f.id}">Remove</button>
                    </div>
                  </div>
                `;
              }).join('') : '<div class="empty-state" style="padding:12px 0;">No friends added yet.</div>'}
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><div class="panel-title">Requests (${incoming.length + outgoing.length})</div></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
              ${incoming.map((f) => `
                <div class="widget-order-row">
                  <span style="font-size:12.5px;">From ${TasksModule.escapeHtml(f.profile?.display_name || (f.profile?.username ? `@${f.profile.username}` : 'a user'))}</span>
                  <div style="display:flex;gap:6px;">
                    <button class="btn btn-primary btn-sm" data-fr-accept="${f.id}">Accept</button>
                    <button class="btn btn-sm" data-fr-remove="${f.id}">Reject</button>
                  </div>
                </div>
              `).join('')}
              ${outgoing.map((f) => `
                <div class="widget-order-row">
                  <span style="font-size:12.5px;color:var(--ink-tertiary);">Sent to ${TasksModule.escapeHtml(f.profile?.display_name || (f.profile?.username ? `@${f.profile.username}` : 'a user'))}</span>
                  <button class="btn btn-sm" data-fr-remove="${f.id}">Cancel</button>
                </div>
              `).join('')}
              ${!incoming.length && !outgoing.length ? '<div class="empty-state" style="padding:12px 0;">No pending requests.</div>' : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#fr-search-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = container.querySelector('#fr-search-input').value;
      const res = await searchByUsername(q);
      const box = container.querySelector('#fr-search-results');
      if (!res.length) {
        box.innerHTML = '<div style="font-size:12.5px;color:var(--ink-tertiary);">No matching public users found.</div>';
        return;
      }
      box.innerHTML = res.map((u) => `
        <div class="widget-order-row">
          <div>
            <div style="font-size:13.5px;font-weight:500;">${TasksModule.escapeHtml(u.display_name || u.username)}</div>
            <div style="font-size:12px;color:var(--ink-tertiary);">@${TasksModule.escapeHtml(u.username)}</div>
          </div>
          <button class="btn btn-primary btn-sm" data-fr-add="${u.id}">Add friend</button>
        </div>
      `).join('');
      box.querySelectorAll('[data-fr-add]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await sendRequest(btn.dataset.frAdd);
          renderView(container);
        });
      });
    });

    container.querySelectorAll('[data-fr-accept]').forEach((btn) => {
      btn.addEventListener('click', async () => { await updateStatus(btn.dataset.frAccept, 'accepted'); renderView(container); });
    });
    container.querySelectorAll('[data-fr-message]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const friend = accepted.find((row) => (row.requester_id === user.id ? row.addressee_id : row.requester_id) === btn.dataset.frMessage);
        if (friend) DirectMessagesModule.openWithFriend(btn.dataset.frMessage, friend.profile);
      });
    });
    container.querySelectorAll('[data-fr-block]').forEach((btn) => {
      btn.addEventListener('click', async () => { await updateStatus(btn.dataset.frBlock, 'blocked'); renderView(container); });
    });
    container.querySelectorAll('[data-fr-remove]').forEach((btn) => {
      btn.addEventListener('click', async () => { await removeFriendship(btn.dataset.frRemove); renderView(container); });
    });
  }

  return { renderView, listFriendships, listAcceptedFriends };
})();
