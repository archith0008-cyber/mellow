window.DirectMessagesModule = (() => {
  let containerRef = null;
  let conversations = [];
  let friends = [];
  let selectedConversationId = null;
  let selectedFriend = null;
  let messages = [];
  let reactions = [];
  let messageFeed = null;
  const REACTIONS = ['👍', '❤️', '😂', '🎉', '🔥', '👀'];
  let presenceFeed = null;
  let typingUsers = new Map();
  let typingTimers = new Map();
  let typingOffTimeout = null;
  let lastTypingSentAt = 0;
  let sending = false;

  function initials(value) {
    return String(value || 'M').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'M';
  }

  function safeImage(value) {
    if (!value || typeof value !== 'string') return null;
    try {
      const url = new URL(value, window.location.origin);
      return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin)
        ? url.href : null;
    } catch { return null; }
  }

  function avatar(profile, size = 34) {
    const label = profile?.display_name || profile?.username || 'Friend';
    const src = safeImage(profile?.avatar_url);
    return `<span class="dm-avatar" style="--dm-avatar-size:${size}px;">${src
      ? `<img src="${TasksModule.escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : Icons.person(Math.round(size * 0.56))}</span>`;
  }

  async function closeRealtime() {
    const sb = SupabaseClient.get();
    if (typingOffTimeout) clearTimeout(typingOffTimeout);
    typingOffTimeout = null;
    typingTimers.forEach((timer) => clearTimeout(timer));
    typingTimers.clear();
    if (sb && messageFeed) await sb.removeChannel(messageFeed);
    if (sb && presenceFeed) await sb.removeChannel(presenceFeed);
    messageFeed = null;
    presenceFeed = null;
    typingUsers.clear();
  }

  async function cleanup() {
    await closeRealtime();
    containerRef = null;
  }

  async function loadConversations() {
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user) return [];
    const { data, error } = await sb.from('direct_conversations')
      .select('id, user_low, user_high, created_at, updated_at')
      .or(`user_low.eq.${user.id},user_high.eq.${user.id}`)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) {
      console.warn('Direct conversations could not be loaded:', error.message);
      return [];
    }
    const rows = data || [];
    const peerIds = rows.map((row) => row.user_low === user.id ? row.user_high : row.user_low);
    if (!peerIds.length) return [];
    const { data: profiles, error: profileError } = await sb.from('profiles')
      .select('id, username, display_name, avatar_url, status')
      .in('id', peerIds);
    if (profileError) console.warn('Direct message profiles could not be loaded:', profileError.message);
    const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
    return rows.map((row) => {
      const peerId = row.user_low === user.id ? row.user_high : row.user_low;
      return { ...row, peerId, peer: profileMap.get(peerId) || { id: peerId, display_name: 'Friend' } };
    });
  }

  async function openWithFriend(friendId, profile = null) {
    const sb = SupabaseClient.get();
    if (!sb || !AuthModule.isSignedIn()) {
      App.navigate('account');
      App.toast('Sign in to message friends.');
      return false;
    }
    try {
      const { data, error } = await sb.rpc('get_or_create_direct_conversation', {
        p_other_user_id: friendId
      });
      if (error) throw error;
      selectedConversationId = data;
      selectedFriend = profile || friends.find((friend) => friend.id === friendId)?.profile || null;
      messages = [];
      reactions = [];
      App.navigate('messages');
      return true;
    } catch (error) {
      console.error('Direct conversation could not be opened:', error);
      App.toast(/accepted friends/i.test(error.message)
        ? 'Direct messages are available after you accept each other’s friend request.'
        : 'Could not open this conversation. Check your connection and friend status.');
      return false;
    }
  }

  async function loadReactions(messageIds) {
    const sb = SupabaseClient.get();
    if (!sb || !selectedConversationId || !messageIds.length) return [];
    const { data, error } = await sb.from('direct_message_reactions')
      .select('id, conversation_id, message_id, user_id, emoji')
      .eq('conversation_id', selectedConversationId)
      .in('message_id', messageIds);
    if (error) {
      console.warn('Direct message reactions could not be loaded:', error.message);
      return [];
    }
    return data || [];
  }

  function reactionSummary(messageId) {
    const grouped = new Map();
    reactions.filter((reaction) => reaction.message_id === messageId).forEach((reaction) => {
      const entry = grouped.get(reaction.emoji) || { count: 0, mine: false };
      entry.count += 1;
      if (reaction.user_id === AuthModule.getUser()?.id) entry.mine = true;
      grouped.set(reaction.emoji, entry);
    });
    return [...grouped.entries()].map(([emoji, value]) => ({ emoji, ...value }));
  }

  async function loadMessages() {
    const sb = SupabaseClient.get();
    if (!sb || !selectedConversationId) return;
    const { data, error } = await sb.from('direct_messages')
      .select('id, conversation_id, sender_id, content, edited_at, created_at, sender:profiles!direct_messages_sender_id_fkey(id, username, display_name, avatar_url)')
      .eq('conversation_id', selectedConversationId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      console.warn('Direct message history could not be loaded:', error.message);
      App.toast('This conversation is no longer available. You may have removed or blocked this friend.');
      messages = [];
      return;
    }
    const fetched = (data || []).reverse();
    const merged = new Map(fetched.map((message) => [message.id, message]));
    // Preserve a realtime message that arrived while the history request was in flight.
    messages.forEach((message) => merged.set(message.id, message));
    messages = [...merged.values()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    reactions = await loadReactions(messages.map((message) => message.id));
    renderMessages();
  }

  async function fetchMessage(messageId) {
    const { data, error } = await SupabaseClient.get().from('direct_messages')
      .select('id, conversation_id, sender_id, content, edited_at, created_at, sender:profiles!direct_messages_sender_id_fkey(id, username, display_name, avatar_url)')
      .eq('id', messageId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function renderMessages(keepPosition = false) {
    const list = containerRef?.querySelector('#dm-message-list');
    if (!list) return;
    const state = MessageUI.captureScroll(list);
    const userId = AuthModule.getUser()?.id;
    list.innerHTML = MessageUI.render({
      messages,
      userId,
      authorOf: (m) => m.sender,
      authorIdOf: (m) => m.sender_id,
      avatar: (p, size) => avatar(p, size),
      reactions: (m) => reactionSummary(m.id),
      reactionChoices: REACTIONS,
      attrs: { react: 'data-dm-reaction', edit: 'data-dm-edit', del: 'data-dm-delete', report: null },
      canDelete: (m) => m.sender_id === userId,
      canReport: () => false,
      emptyHtml: `<div class="msg-empty"><div class="msg-empty-icon">${Icons.message(22)}</div><strong>This is the start of your conversation</strong><span>Say hello.</span></div>`
    });
    MessageUI.scroll(list, keepPosition, state);
  }

  function renderTyping() {
    const el = containerRef?.querySelector('#dm-typing');
    if (!el) return;
    const names = [...typingUsers.values()].filter(Boolean).slice(0, 2);
    el.textContent = names.length ? `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} typing…` : '';
  }

  async function subscribeConversation(conversationId) {
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user) return;
    try { await sb.realtime.setAuth(); } catch (error) { console.warn('Realtime auth could not be refreshed:', error); }
    if (messageFeed) await sb.removeChannel(messageFeed);
    if (presenceFeed) await sb.removeChannel(presenceFeed);

    const feed = sb.channel(`direct-message-feed:${conversationId}`, { config: { private: true } });
    messageFeed = feed;
    feed
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${conversationId}` }, async (payload) => {
        try {
          const row = await fetchMessage(payload.new.id);
          if (row && !messages.some((message) => message.id === row.id)) {
            messages.push(row);
            messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            renderMessages(true);
          }
        } catch (error) { console.warn('New direct message could not be loaded:', error); }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${conversationId}` }, async (payload) => {
        try {
          const row = await fetchMessage(payload.new.id);
          if (row) {
            messages = messages.map((message) => message.id === row.id ? row : message);
            renderMessages(true);
          }
        } catch (error) { console.warn('Edited direct message could not be loaded:', error); }
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        messages = messages.filter((message) => message.id !== payload.old.id);
        reactions = reactions.filter((reaction) => reaction.message_id !== payload.old.id);
        renderMessages(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_message_reactions', filter: `conversation_id=eq.${conversationId}` }, async () => {
        reactions = await loadReactions(messages.map((message) => message.id));
        renderMessages(true);
      })
      .subscribe((status) => {
        const indicator = containerRef?.querySelector('#dm-live-status');
        if (indicator) {
          indicator.textContent = status === 'SUBSCRIBED' ? 'Live' : status === 'CHANNEL_ERROR' ? 'Reconnecting' : 'Connecting…';
          indicator.dataset.state = status === 'SUBSCRIBED' ? 'online' : 'pending';
        }
      });

    const profile = AuthModule.getProfile() || {};
    const presence = sb.channel(`direct-message-presence:${conversationId}`, {
      config: { private: true, presence: { key: user.id } }
    });
    presenceFeed = presence;
    presence
      .on('presence', { event: 'sync' }, () => {
        const otherId = selectedFriend?.id;
        const state = presence.presenceState();
        const otherOnline = Object.values(state).flat().some((entry) => (entry.userId || entry.user_id) === otherId);
        const label = containerRef?.querySelector('#dm-friend-status');
        if (label) label.textContent = otherOnline ? 'Online' : 'Offline';
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload?.userId || payload.userId === user.id) return;
        if (payload.active) {
          typingUsers.set(payload.userId, payload.displayName || 'Friend');
          const previous = typingTimers.get(payload.userId);
          if (previous) clearTimeout(previous);
          typingTimers.set(payload.userId, setTimeout(() => {
            typingUsers.delete(payload.userId);
            typingTimers.delete(payload.userId);
            renderTyping();
          }, 2200));
        } else {
          typingUsers.delete(payload.userId);
          const previous = typingTimers.get(payload.userId);
          if (previous) clearTimeout(previous);
          typingTimers.delete(payload.userId);
        }
        renderTyping();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await presence.track({
              userId: user.id,
              displayName: profile.display_name || profile.username || 'Friend',
              onlineAt: new Date().toISOString()
            });
          } catch (error) { console.warn('Direct message presence could not be published:', error); }
        }
      });
  }

  async function broadcastTyping(active) {
    if (!presenceFeed) return;
    const user = AuthModule.getUser();
    const profile = AuthModule.getProfile() || {};
    try {
      await presenceFeed.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: user?.id, displayName: profile.display_name || profile.username || 'Friend', active: Boolean(active) }
      });
    } catch (error) { console.debug('Direct-message typing update was not delivered:', error?.message || error); }
  }

  function updateComposerTyping(value) {
    if (!String(value || '').trim()) {
      if (typingOffTimeout) clearTimeout(typingOffTimeout);
      broadcastTyping(false);
      return;
    }
    if (Date.now() - lastTypingSentAt > 850) {
      lastTypingSentAt = Date.now();
      broadcastTyping(true);
    }
    if (typingOffTimeout) clearTimeout(typingOffTimeout);
    typingOffTimeout = setTimeout(() => broadcastTyping(false), 1500);
  }

  async function sendMessage() {
    if (sending || !selectedConversationId) return;
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    const input = containerRef?.querySelector('#dm-compose-input');
    const content = String(input?.value || '').trim();
    if (!sb || !user || !content) return;
    if (content.length > 2000) { App.toast('Messages can be up to 2,000 characters.'); return; }
    sending = true;
    const button = containerRef?.querySelector('#dm-send-btn');
    if (button) button.disabled = true;
    input.value = '';
    input.style.height = '';
    try {
      const { error } = await sb.from('direct_messages').insert({
        conversation_id: selectedConversationId,
        sender_id: user.id,
        content
      });
      if (error) throw error;
      const count = containerRef?.querySelector('#dm-character-count');
      if (count) count.textContent = '';
      broadcastTyping(false);
      await loadMessages();
    } catch (error) {
      if (input && !input.value) input.value = content;
      console.error('Direct message send failed:', error);
      App.toast('Message could not be sent. The friend connection may have been removed.');
    } finally {
      sending = false;
      if (button) button.disabled = false;
      input?.focus();
    }
  }

  async function toggleReaction(messageId, emoji) {
    if (!REACTIONS.includes(emoji)) return;
    const sb = SupabaseClient.get();
    const user = AuthModule.getUser();
    if (!sb || !user || !selectedConversationId) return;
    const existing = reactions.find((reaction) => reaction.message_id === messageId && reaction.user_id === user.id && reaction.emoji === emoji);
    const result = existing
      ? await sb.from('direct_message_reactions').delete().eq('id', existing.id)
      : await sb.from('direct_message_reactions').insert({
          conversation_id: selectedConversationId,
          message_id: messageId,
          user_id: user.id,
          emoji
        });
    if (result.error) {
      console.warn('Direct message reaction failed:', result.error);
      App.toast('That reaction could not be saved.');
      return;
    }
    reactions = await loadReactions(messages.map((message) => message.id));
    renderMessages(true);
  }

  function editMessage(messageId) {
    const message = messages.find((item) => item.id === messageId);
    if (!message || message.sender_id !== AuthModule.getUser()?.id) return;
    App.openModal({
      title: 'Edit direct message',
      body: `<div class="form-group"><label class="form-label" for="dm-edit-content">Message</label><textarea class="textarea" id="dm-edit-content" maxlength="2000">${TasksModule.escapeHtml(message.content)}</textarea></div>`,
      confirmText: 'Save',
      onConfirm: async () => {
        const content = String(document.getElementById('dm-edit-content')?.value || '').trim();
        if (!content || content.length > 2000) return false;
        const { error } = await SupabaseClient.get().from('direct_messages')
          .update({ content }).eq('id', messageId).eq('sender_id', AuthModule.getUser().id);
        if (error) { App.toast('Message could not be edited.'); return false; }
        await loadMessages();
        return true;
      }
    });
  }

  function deleteMessage(messageId) {
    const message = messages.find((item) => item.id === messageId);
    if (!message || message.sender_id !== AuthModule.getUser()?.id) return;
    App.openModal({
      title: 'Delete message?',
      body: '<p style="font-size:13px;color:var(--ink-secondary);margin:0;">This message will be permanently removed.</p>',
      confirmText: 'Delete',
      onConfirm: async () => {
        const { error } = await SupabaseClient.get().from('direct_messages')
          .delete().eq('id', messageId).eq('sender_id', AuthModule.getUser().id);
        if (error) { App.toast('Message could not be deleted.'); return false; }
        messages = messages.filter((item) => item.id !== messageId);
        reactions = reactions.filter((item) => item.message_id !== messageId);
        renderMessages(true);
        return true;
      }
    });
  }

  async function selectConversation(conversation) {
    selectedConversationId = conversation.id;
    selectedFriend = conversation.peer;
    messages = [];
    reactions = [];
    await renderView(containerRef);
  }

  async function renderView(container) {
    containerRef = container;
    if (!AuthModule.isSignedIn()) {
      await closeRealtime();
      container.innerHTML = `<div class="view-inner" style="max-width:640px;"><div class="panel"><div class="panel-header"><div class="panel-title">Direct messages</div><button class="btn btn-primary btn-sm" id="dm-signin-btn">Sign in</button></div><div class="panel-body"><div class="empty-state">Sign in to chat privately with friends you have accepted.</div></div></div></div>`;
      container.querySelector('#dm-signin-btn')?.addEventListener('click', () => App.navigate('account'));
      return;
    }

    await closeRealtime();
    friends = await FriendsModule.listAcceptedFriends();
    conversations = await loadConversations();
    if (!conversations.some((conversation) => conversation.id === selectedConversationId)) {
      selectedConversationId = null;
      selectedFriend = null;
      messages = [];
      reactions = [];
    }
    const selectedConversation = conversations.find((conversation) => conversation.id === selectedConversationId);
    if (selectedConversation) selectedFriend = selectedConversation.peer;

    container.innerHTML = `
      <div class="dm-shell ${selectedConversation ? 'has-selection' : ''}">
        <aside class="dm-sidebar">
          <div class="dm-sidebar-heading"><strong>Direct messages</strong><span>${conversations.length}</span></div>
          <div class="dm-list-label">Recent</div>
          <div id="dm-recent-list" class="dm-list"></div>
          <div class="dm-list-label dm-friends-label"><span class="dm-label-main">${Icons.users(15)} Friends<span class="dm-req-badge" id="dm-req-badge" hidden></span></span><button type="button" class="dm-plus" id="dm-add-friend" aria-label="Add friend" title="Add friend">${Icons.plus(16)}</button></div>
          <div id="dm-friend-list" class="dm-list"></div>
        </aside>
        <section class="dm-main">
          ${selectedFriend ? `
            <header class="dm-header"><button type="button" class="dm-back-btn" id="dm-back-btn" aria-label="Back to conversations">${Icons.chevronLeft(18)}</button>${avatar(selectedFriend, 36)}<div class="dm-header-person"><strong>${TasksModule.escapeHtml(selectedFriend.display_name || selectedFriend.username || 'Friend')}</strong><span id="dm-friend-status">Offline</span></div><span id="dm-live-status" class="chat-live-status" data-state="pending">Connecting…</span></header>
            <div id="dm-message-list" class="dm-message-list"><div class="chat-loading">Loading messages…</div></div>
            <div id="dm-typing" class="chat-typing" aria-live="polite"></div>
            <form id="dm-compose-form" class="composer"><div class="composer-box"><textarea id="dm-compose-input" rows="1" maxlength="2000" placeholder="Message ${TasksModule.escapeHtml(selectedFriend.display_name || selectedFriend.username || 'friend')}" aria-label="Write a direct message"></textarea><span class="composer-count" id="dm-character-count"></span><button type="submit" class="composer-send" id="dm-send-btn" aria-label="Send message">${Icons.send(16)}</button></div><div class="composer-hint"><kbd>Enter</kbd> to send <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line</div></form>
          ` : `<div class="dm-welcome"><div class="dm-welcome-icon">${Icons.message(24)}</div><strong>Your conversations</strong><span>Choose a friend on the left to start messaging. Direct messages are only available between accepted friends.</span></div>`}
        </section>
      </div>`;

    const recentList = container.querySelector('#dm-recent-list');
    recentList.innerHTML = conversations.length ? conversations.map((conversation) => `
      <button type="button" class="dm-list-item ${conversation.id === selectedConversationId ? 'active' : ''}" data-dm-conversation="${conversation.id}">
        ${avatar(conversation.peer, 30)}<span>${TasksModule.escapeHtml(conversation.peer.display_name || conversation.peer.username || 'Friend')}</span>
      </button>`).join('') : '<div class="dm-list-empty">No conversations yet.</div>';

    container.querySelector('#dm-add-friend')?.addEventListener('click', () => FriendsModule.openManager());
    FriendsModule.pendingCount().then((n) => { const b = container.querySelector('#dm-req-badge'); if (b && n) { b.textContent = n; b.hidden = false; } });
    if (!window.__dmFriendsBound) { window.__dmFriendsBound = true; window.addEventListener('mellow:friends-changed', () => { if (App.getRoute() === 'messages' && containerRef && containerRef.isConnected) renderView(containerRef); }); }
    const friendList = container.querySelector('#dm-friend-list');
    friendList.innerHTML = friends.length ? friends.map((friend) => {
      const profile = friend.profile || {};
      return `<button type="button" class="dm-list-item" data-dm-friend="${friend.id}">
        ${avatar(profile, 30)}<span>${TasksModule.escapeHtml(profile.display_name || profile.username || 'Friend')}</span><span class="dm-friend-dot"></span>
      </button>`;
    }).join('') : '<div class="dm-list-empty">Accept a friend request to start a private conversation.</div>';

    recentList.querySelectorAll('[data-dm-conversation]').forEach((button) => {
      button.addEventListener('click', () => {
        const conversation = conversations.find((item) => item.id === button.dataset.dmConversation);
        if (conversation) selectConversation(conversation);
      });
    });
    friendList.querySelectorAll('[data-dm-friend]').forEach((button) => {
      button.addEventListener('click', () => {
        const friend = friends.find((item) => item.id === button.dataset.dmFriend);
        if (friend) openWithFriend(friend.id, friend.profile);
      });
    });

    if (selectedConversation) {
      messages = [];
      await subscribeConversation(selectedConversationId);
      await loadMessages();
      container.querySelector('#dm-back-btn')?.addEventListener('click', async () => {
        selectedConversationId = null;
        selectedFriend = null;
        messages = [];
        reactions = [];
        await renderView(container);
      });
      const input = container.querySelector('#dm-compose-input');
      const form = container.querySelector('#dm-compose-form');
      input?.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
        const count = container.querySelector('#dm-character-count');
        if (count) count.textContent = input.value.length > 1500 ? `${2000 - input.value.length}` : '';
        container.querySelector('#dm-send-btn')?.classList.toggle('ready', input.value.trim().length > 0);
        updateComposerTyping(input.value);
      });
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          form.requestSubmit();
        }
      });
      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        sendMessage();
      });
      container.querySelector('#dm-message-list')?.addEventListener('click', (event) => {
        const reaction = event.target.closest('[data-dm-reaction]');
        const edit = event.target.closest('[data-dm-edit]');
        const remove = event.target.closest('[data-dm-delete]');
        if (reaction) toggleReaction(reaction.dataset.messageId, reaction.dataset.dmReaction);
        if (edit) editMessage(edit.dataset.dmEdit);
        if (remove) deleteMessage(remove.dataset.dmDelete);
      });
    }
  }

  return { renderView, openWithFriend, cleanup };
})();
