// Shared message list rendering for workspace chat and direct messages.
window.MessageUI = (() => {
  const esc = (v) => TasksModule.escapeHtml(String(v ?? ''));
  const GROUP_MS = 5 * 60 * 1000;

  function dayLabel(d) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const that = new Date(d); that.setHours(0, 0, 0, 0);
    const diff = Math.round((today - that) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function linkify(text) {
    return esc(text)
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\n/g, '<br>');
  }

  /**
   * opts: {
   *   messages, userId, authorOf(m)->profile, authorIdOf(m), avatar(profile,size)->html,
   *   reactions(m)->[{emoji,count,mine}], reactionChoices:[...],
   *   attrs: { react, edit, del, report }, canDelete(m), canReport(m), emptyHtml
   * }
   */
  function render(opts) {
    const { messages, userId, attrs } = opts;
    if (!messages.length) return opts.emptyHtml;
    let html = '';
    let prev = null;
    let lastDay = '';
    messages.forEach((m, idx) => {
      const t = new Date(m.created_at);
      const dKey = t.toDateString();
      if (dKey !== lastDay) {
        html += `<div class="msg-day"><span>${esc(dayLabel(t))}</span></div>`;
        lastDay = dKey;
        prev = null;
      }
      const authorId = opts.authorIdOf(m);
      const grouped = prev && opts.authorIdOf(prev) === authorId && (t - new Date(prev.created_at)) < GROUP_MS;
      const profile = opts.authorOf(m) || {};
      const name = profile.display_name || profile.username || 'Member';
      const mine = authorId === userId;
      const timeShort = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const rx = opts.reactions(m);
      const isNew = idx >= messages.length - 1 && (Date.now() - t) < 8000;

      const showName = !mine && !grouped && opts.showNames;
      html += `
        <article class="msg ${grouped ? 'is-grouped' : ''} ${mine ? 'is-mine' : ''} ${isNew ? 'is-new' : ''}" data-msg-id="${m.id}">
          <div class="msg-gutter">${!mine && !grouped && opts.showNames ? opts.avatar(profile, 30) : ''}</div>
          <div class="msg-bubble">
            ${showName ? `<div class="msg-author">${esc(name)}</div>` : ''}
            <div class="msg-text">${linkify(m.content)}<span class="msg-meta">${m.edited_at ? '<span class="msg-edited">edited</span>' : ''}<time title="${esc(t.toLocaleString())}">${esc(timeShort)}</time></span></div>
            ${rx.length ? `<div class="msg-reactions">${rx.map((r) => `
              <button type="button" class="msg-reaction ${r.mine ? 'active' : ''}" ${attrs.react}="${esc(r.emoji)}" data-message-id="${m.id}">
                <span class="msg-reaction-emoji">${esc(r.emoji)}</span><span class="msg-reaction-count">${r.count}</span>
              </button>`).join('')}</div>` : ''}
          </div>
          <div class="msg-toolbar" role="toolbar" aria-label="Message actions">
            <div class="msg-toolbar-react">
              ${opts.reactionChoices.map((e) => `<button type="button" class="msg-tool emoji" ${attrs.react}="${esc(e)}" data-message-id="${m.id}" aria-label="React ${esc(e)}">${esc(e)}</button>`).join('')}
            </div>
            ${mine && attrs.edit ? `<button type="button" class="msg-tool" ${attrs.edit}="${m.id}" title="Edit">${Icons.edit(15)}</button>` : ''}
            ${opts.canDelete(m) && attrs.del ? `<button type="button" class="msg-tool danger" ${attrs.del}="${m.id}" title="Delete">${Icons.trash(15)}</button>` : ''}
            ${!opts.canDelete(m) && attrs.report && opts.canReport(m) ? `<button type="button" class="msg-tool" ${attrs.report}="${m.id}" title="Report">${Icons.bell(15)}</button>` : ''}
          </div>
        </article>`;
      prev = m;
    });
    return html;
  }

  function scroll(list, keepPosition, prevState) {
    if (!keepPosition || prevState.nearBottom) list.scrollTop = list.scrollHeight;
    else list.scrollTop = Math.max(0, prevState.top + (list.scrollHeight - prevState.height));
  }

  function captureScroll(list) {
    return {
      nearBottom: list.scrollHeight - list.scrollTop - list.clientHeight < 120,
      height: list.scrollHeight,
      top: list.scrollTop
    };
  }

  return { render, scroll, captureScroll };
})();
