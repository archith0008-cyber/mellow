window.HelpModule = (() => {
  const topics = [
    ['Tasks', 'Capture a task from the Tasks page or a dashboard widget. Add a due date and priority when useful, then check it off as you go. Tasks can be edited or removed later.'],
    ['Schedules', 'Open Schedule to plan events by day or week. Use the arrows to move between dates and add an event for a time block you want to protect.'],
    ['Projects', 'Create a project to group related work. Its board keeps project tasks together, while notes, comments and activity help you keep context close.'],
    ['Collaboration', 'Add friends, exchange invitations and use Messages for private conversations. '],
    ['Personalisation', 'Open Personalisation to choose a theme, accent, background and layout. On Home, you can move and resize dashboard widgets; use their settings to adjust individual cards.']
  ];

  function open() {
    const body = `<div class="help-content"><p>Quick guides for the main parts of Mellow. Open any section to see the basics.</p>${topics.map(([title, text]) => `<details><summary>${title}</summary><p>${text}</p></details>`).join('')}<div class="help-tip">You can keep using Mellow as a guest. Create an account when you want cloud sync and collaboration.</div></div>`;
    App.openModal({ title: 'Help & guides', body, confirmText: 'Done', onConfirm: () => true });
    document.getElementById('modal-cancel').style.display = 'none';
  }

  function openFeedback() {
    const body = `<form class="feedback-form" id="fd-feedback-form" name="mellow-feedback" method="POST" data-netlify="true" netlify-honeypot="bot-field">
      <input type="hidden" name="form-name" value="mellow-feedback" />
      <p>Tell us what’s working or what would make Mellow better. Your feedback is sent directly to the Mellow team.</p>
      <p hidden><label>Leave this empty: <input name="bot-field" /></label></p>
      <div class="form-group"><label class="form-label" for="fd-feedback-category">What is this about?</label><select class="input" id="fd-feedback-category" name="category"><option>Suggestion</option><option>Bug report</option><option>Something I like</option></select></div>
      <div class="form-group"><label class="form-label" for="fd-feedback-email">Your email (optional)</label><input class="input" id="fd-feedback-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" /></div>
      <div class="form-group"><label class="form-label" for="fd-feedback-message">Your feedback</label><textarea class="textarea" id="fd-feedback-message" name="message" required maxlength="3000" placeholder="Share a specific idea or tell us what happened…"></textarea></div>
      <div class="feedback-status" id="fd-feedback-status" role="status" aria-live="polite"></div>
      <button class="btn btn-primary" type="submit">Send feedback</button>
    </form>`;
    App.openModal({ title: 'Send feedback', body, confirmText: 'Close', onConfirm: () => true });
    document.getElementById('modal-cancel').style.display = 'none';
    document.getElementById('modal-confirm').style.display = 'none';
    document.getElementById('fd-feedback-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const status = form.querySelector('#fd-feedback-status');
      const submit = form.querySelector('[type="submit"]');
      if (!form.reportValidity()) return;
      submit.disabled = true;
      status.textContent = 'Sending…';
      const category = form.querySelector('#fd-feedback-category')?.value || 'Suggestion';
      const userEmail = (form.querySelector('#fd-feedback-email')?.value || '').trim();
      const message = (form.querySelector('#fd-feedback-message')?.value || '').trim();
      try {
        const endpoint = ['https:/', 'formsubmit.co', 'ajax', 'archith.0008' + '@gmail.com'].join('/');
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            _subject: `Mellow Feedback (${category})`,
            category,
            email: userEmail || 'anonymous@mellow.app',
            _replyto: userEmail || undefined,
            message
          })
        });
        if (!res.ok) throw new Error('Primary delivery failed');
        form.reset();
        status.textContent = 'Thanks — your feedback has been sent.';
      } catch {
        try {
          const fallback = await fetch('/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(new FormData(form)).toString()
          });
          if (!fallback.ok) throw new Error('Fallback failed');
          form.reset();
          status.textContent = 'Thanks — your feedback has been sent.';
        } catch {
          status.textContent = 'Could not send right now. Please check your connection and try again.';
        }
      } finally {
        submit.disabled = false;
      }
    });
  }

  const tour = [
    ['Your dashboard', 'Home brings your clock, focus timer, tasks and schedule together. Arrange the widgets to suit the way you work.'],
    ['Plan the work', 'Use Tasks for next actions, Schedule for time blocks, and Projects to keep a bigger piece of work organised.'],
    ['Make it yours', 'Personalisation lets you change the theme, colours, background and dashboard layout. You can skip this intro and explore at your own pace.']
  ];
  function startTour(force = false) {
    if (window.TourModule) TourModule.start(force);
  }

  return { open, openFeedback, startTour };
})();
