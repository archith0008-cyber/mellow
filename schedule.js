window.ScheduleModule = (() => {
  const EVENT_COLORS = [
    { id: 'blue', label: 'Blue', hex: '#2563eb' },
    { id: 'teal', label: 'Teal', hex: '#0d9488' },
    { id: 'amber', label: 'Amber', hex: '#d97706' },
    { id: 'rose', label: 'Rose', hex: '#e11d48' },
    { id: 'emerald', label: 'Green', hex: '#16a34a' },
    { id: 'slate', label: 'Slate', hex: '#475569' }
  ];

  const START_HOUR = 6;
  const END_HOUR = 24;
  const HOUR_HEIGHT = 56;

  let events = Storage.get('schedule_events', []);
  window.addEventListener('mellow:synced', () => { events = Storage.get('schedule_events', []); });
  let viewMode = Storage.get('schedule_view_mode', 'month'); // 'month' | 'week' | 'day'
  let anchorDate = new Date();
  anchorDate.setHours(0, 0, 0, 0);
  const listeners = new Set();

  function save() {
    Storage.set('schedule_events', events);
    listeners.forEach((fn) => fn());
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function formatDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getWeekDays(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const cur = new Date(d);
      cur.setDate(d.getDate() + i);
      days.push(cur);
    }
    return days;
  }

  function getMonthGridDays(date) {
    const year = date.getFullYear();
    const month = date.getMonth();
    const first = new Date(year, month, 1);
    const day = first.getDay(); // 0=Sun..6=Sat
    const mondayOffset = day === 0 ? 6 : day - 1; // Consistent Monday start
    const start = new Date(year, month, 1 - mondayOffset);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + i);
      cells.push({ date: cur, inMonth: cur.getMonth() === month });
    }
    return cells;
  }

  function timeToMinutes(t) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + (m || 0);
  }

  function occursOn(ev, dateStr) {
    if (ev.date === dateStr) return true;
    const rec = ev.recurrence || 'none';
    if (rec === 'none' || dateStr < ev.date) return false;
    const [y1, m1, d1] = ev.date.split('-').map(Number);
    const [y2, m2, d2] = dateStr.split('-').map(Number);
    const dt1 = new Date(y1, m1 - 1, d1);
    const dt2 = new Date(y2, m2 - 1, d2);
    if (rec === 'daily') return true;
    if (rec === 'weekdays') { const wd = dt2.getDay(); return wd >= 1 && wd <= 5; }
    if (rec === 'weekly') return dt1.getDay() === dt2.getDay();
    return false;
  }

  function eventsForDate(dateStr) {
    return events
      .filter((e) => occursOn(e, dateStr))
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  }

  function getUpcomingToday() {
    const today = Storage.todayStr();
    return events
      .filter((e) => e.date === today)
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  }

  function getUpcomingEvents() {
    const today = Storage.todayStr();
    const out = [];
    const seen = new Set();
    // Next 14 days for recurring events
    const base = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const ds = formatDateStr(d);
      eventsForDate(ds).forEach((ev) => {
        const key = `${ev.id}_${ds}`;
        if (!seen.has(key)) { seen.add(key); out.push({ ...ev, date: ds }); }
      });
    }
    // Any future one-offs beyond 14 days
    events.filter((e) => e.date >= today).forEach((ev) => {
      const key = `${ev.id}_${ev.date}`;
      if (!seen.has(key)) { seen.add(key); out.push(ev); }
    });
    return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : timeToMinutes(a.start) - timeToMinutes(b.start)));
  }

  function getEventById(id) {
    return events.find((e) => e.id === id) || null;
  }

  function formatRelativeDay(dateStr) {
    const today = Storage.todayStr();
    if (dateStr === today) return 'Today';
    const parts = dateStr.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    if (formatDateStr(tom) === dateStr) return 'Tomorrow';
    const sameYear = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString(undefined, sameYear
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function addEvent(data) {
    const ev = {
      id: Storage.uid('ev'),
      title: data.title.trim(),
      date: data.date,
      start: data.start,
      end: data.end,
      color: data.color || '#2563eb',
      recurrence: data.recurrence || 'none'
    };
    events.push(ev);
    save();
    return ev;
  }

  function updateEvent(id, data) {
    events = events.map((e) => (e.id === id ? { ...e, ...data } : e));
    save();
  }

  function deleteEvent(id) {
    events = events.filter((e) => e.id !== id);
    save();
  }

  function hexToSoftBg(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, 0.16)`;
  }

  function openEventModal(existing = null, defaults = {}) {
    const isEdit = Boolean(existing);
    const dateVal = isEdit ? existing.date : (defaults.date || Storage.todayStr());
    const startVal = isEdit ? existing.start : (defaults.start || '09:00');
    const endVal = isEdit ? existing.end : (defaults.end || '10:00');
    const colorVal = isEdit ? existing.color : '#2563eb';
    const recVal = isEdit ? (existing.recurrence || 'none') : 'none';

    const body = `
      <form id="event-modal-form" style="display:flex;flex-direction:column;gap:12px;">
        <div class="form-group">
          <label class="form-label" for="ev-title">Event name</label>
          <input id="ev-title" class="input" type="text" required placeholder="e.g. Deep work session" value="${isEdit ? TasksModule.escapeHtml(existing.title) : ''}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="ev-date">Date</label>
          <input id="ev-date" class="input" type="date" required value="${dateVal}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="ev-start">Start time</label>
            <input id="ev-start" class="input" type="time" required value="${startVal}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="ev-end">End time</label>
            <input id="ev-end" class="input" type="time" required value="${endVal}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="ev-recur">Repeat</label>
          <select id="ev-recur" class="select">
            <option value="none" ${recVal === 'none' ? 'selected' : ''}>Does not repeat</option>
            <option value="daily" ${recVal === 'daily' ? 'selected' : ''}>Every day</option>
            <option value="weekdays" ${recVal === 'weekdays' ? 'selected' : ''}>Weekdays (Mon–Fri)</option>
            <option value="weekly" ${recVal === 'weekly' ? 'selected' : ''}>Weekly</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Color</label>
          <div class="preset-swatches">
            ${EVENT_COLORS.map((c) => `
              <button type="button" class="preset-swatch ${colorVal === c.hex ? 'active' : ''}" data-ev-color="${c.hex}" style="background:${c.hex};" title="${c.label}"></button>
            `).join('')}
          </div>
          <input type="hidden" id="ev-color" value="${colorVal}" />
        </div>
        ${isEdit ? `<div style="padding-top:4px;"><button type="button" class="btn btn-danger btn-sm" id="ev-delete-btn">${Icons.trash()} Delete event</button></div>` : ''}
      </form>
    `;

    App.openModal({
      title: isEdit ? 'Edit event' : 'New event',
      body,
      confirmText: isEdit ? 'Save changes' : 'Add event',
      onConfirm: () => {
        const title = document.getElementById('ev-title').value.trim();
        const date = document.getElementById('ev-date').value;
        const start = document.getElementById('ev-start').value;
        const end = document.getElementById('ev-end').value;
        const color = document.getElementById('ev-color').value;
        const recurrence = document.getElementById('ev-recur')?.value || 'none';
        if (!title || !date || !start || !end) return false;
        if (timeToMinutes(end) <= timeToMinutes(start)) {
          App.toast('End time must be after start time');
          return false;
        }
        if (isEdit) {
          updateEvent(existing.id, { title, date, start, end, color, recurrence });
          App.toast('Event updated');
        } else {
          addEvent({ title, date, start, end, color, recurrence });
          App.toast('Event added');
        }
        return true;
      }
    });

    setTimeout(() => {
      document.getElementById('ev-title')?.focus();
      document.querySelectorAll('[data-ev-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-ev-color]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          document.getElementById('ev-color').value = btn.dataset.evColor;
        });
      });
      document.getElementById('ev-delete-btn')?.addEventListener('click', () => {
        deleteEvent(existing.id);
        App.closeModal();
        App.toast('Event deleted');
      });
    }, 30);
  }

  function renderMonthView(todayStr) {
    const cells = getMonthGridDays(anchorDate);
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return `
      <div class="cal-month-wrap">
        <div class="cal-weekdays">
          ${weekdays.map((d) => `<div class="cal-weekday">${d}</div>`).join('')}
        </div>
        <div class="cal-month-grid">
          ${cells.map(({ date, inMonth }) => {
            const ds = formatDateStr(date);
            const dayEvs = eventsForDate(ds);
            const dueCount = window.TasksModule ? TasksModule.getAll().filter((t) => !t.completed && t.deadline === ds).length : 0;
            return `
              <div class="cal-day-cell ${inMonth ? '' : 'other-month'} ${ds === todayStr ? 'today' : ''}" data-cal-date="${ds}">
                <div class="cal-day-num-row">
                  <span class="cal-day-num">${date.getDate()}</span>${dueCount ? `<span class="pill pill-high" style="font-size:9px;padding:1px 5px;" title="${dueCount} task(s) due">${dueCount} due</span>` : ""}
                </div>
                ${dayEvs.slice(0, 3).map((ev) => `
                  <div class="cal-event-chip" data-event-id="${ev.id}" style="border-left-color:${ev.color};background:${hexToSoftBg(ev.color)};" title="${TasksModule.escapeHtml(ev.title)} (${ev.start}–${ev.end})">
                    ${ev.start} ${TasksModule.escapeHtml(ev.title)}
                  </div>
                `).join('')}
                ${dayEvs.length > 3 ? `<div style="font-size:11px;color:var(--ink-tertiary);padding-left:4px;">+${dayEvs.length - 3} more</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderDayColumn(dateStr) {
    const dayEvents = eventsForDate(dateStr);
    const evHtml = dayEvents.map((ev) => {
      const startMin = Math.max(START_HOUR * 60, timeToMinutes(ev.start));
      const endMin = Math.min(END_HOUR * 60, timeToMinutes(ev.end));
      const top = ((startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT;
      const height = Math.max(24, ((endMin - startMin) / 60) * HOUR_HEIGHT - 2);
      return `
        <div class="schedule-event" data-event-id="${ev.id}" style="top:${top}px;height:${height}px;border-left-color:${ev.color};background:${hexToSoftBg(ev.color)};">
          <div class="schedule-event-title">${TasksModule.escapeHtml(ev.title)}</div>
          <div class="schedule-event-time">${ev.start} – ${ev.end}</div>
        </div>
      `;
    }).join('');
    return `<div class="schedule-day-col" data-date="${dateStr}">${evHtml}</div>`;
  }

  function renderView(container) {
    const todayStr = Storage.todayStr();
    const days = viewMode === 'week' ? getWeekDays(anchorDate) : [new Date(anchorDate)];

    let rangeLabel = '';
    if (viewMode === 'month') {
      rangeLabel = anchorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } else if (viewMode === 'week') {
      rangeLabel = `${days[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    } else {
      rangeLabel = anchorDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }

    const hoursHtml = [];
    for (let h = START_HOUR; h < END_HOUR; h++) {
      hoursHtml.push(`<div class="schedule-hour-label">${String(h).padStart(2, '0')}:00</div>`);
    }

    container.innerHTML = `
      <div class="view-inner">
        <div class="schedule-toolbar">
          <div class="schedule-nav">
            <button class="btn btn-sm" id="sched-prev" title="Previous">${Icons.chevronLeft()}</button>
            <button class="btn btn-sm" id="sched-today">Today</button>
            <button class="btn btn-sm" id="sched-next" title="Next">${Icons.chevronRight()}</button>
            <div class="schedule-range-label">${rangeLabel}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="segmented">
              <button class="segmented-btn ${viewMode === 'month' ? 'active' : ''}" data-sched-mode="month">Month</button>
              <button class="segmented-btn ${viewMode === 'week' ? 'active' : ''}" data-sched-mode="week">Week</button>
              <button class="segmented-btn ${viewMode === 'day' ? 'active' : ''}" data-sched-mode="day">Day</button>
            </div>
            <button class="btn btn-sm" id="sched-smart-plan-btn">Smart plan</button>
            <button class="btn btn-primary" id="sched-add-btn">${Icons.plus()} New event</button>
          </div>
        </div>

        ${viewMode === 'month' ? renderMonthView(todayStr) : `
          <div class="schedule-grid-wrap">
            ${viewMode === 'week' ? `
              <div class="schedule-week-header">
                <div></div>
                ${days.map((d) => {
                  const ds = formatDateStr(d);
                  return `
                    <div class="schedule-day-header ${ds === todayStr ? 'today' : ''}">
                      <div>${d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
                      <div class="schedule-day-num">${d.getDate()}</div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}

            <div class="schedule-body ${viewMode === 'day' ? 'daily-view' : ''}">
              <div class="schedule-time-col">${hoursHtml.join('')}</div>
              ${days.map((d) => renderDayColumn(formatDateStr(d))).join('')}
            </div>
          </div>
        `}
      </div>
    `;

    container.querySelector('#sched-prev')?.addEventListener('click', () => {
      if (viewMode === 'month') {
        anchorDate = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1);
      } else {
        anchorDate.setDate(anchorDate.getDate() - (viewMode === 'week' ? 7 : 1));
      }
      renderView(container);
    });

    container.querySelector('#sched-next')?.addEventListener('click', () => {
      if (viewMode === 'month') {
        anchorDate = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1);
      } else {
        anchorDate.setDate(anchorDate.getDate() + (viewMode === 'week' ? 7 : 1));
      }
      renderView(container);
    });

    container.querySelector('#sched-today')?.addEventListener('click', () => {
      anchorDate = new Date();
      anchorDate.setHours(0, 0, 0, 0);
      renderView(container);
    });

    container.querySelectorAll('[data-sched-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.schedMode;
        Storage.set('schedule_view_mode', viewMode);
        renderView(container);
      });
    });

    container.querySelector('#sched-smart-plan-btn')?.addEventListener('click', () => window.PlatformModule && PlatformModule.openSmartPlannerModal());
    container.querySelector('#sched-add-btn')?.addEventListener('click', () => {
      openEventModal(null, { date: formatDateStr(anchorDate) });
    });

    // Month cell click
    container.querySelectorAll('.cal-day-cell').forEach((cell) => {
      cell.addEventListener('click', (e) => {
        const chip = e.target.closest('.cal-event-chip');
        if (chip) {
          const ev = events.find((x) => x.id === chip.dataset.eventId);
          if (ev) openEventModal(ev);
          return;
        }
        openEventModal(null, { date: cell.dataset.calDate });
      });
    });

    // Day/Week column click
    container.querySelectorAll('.schedule-day-col').forEach((col) => {
      col.addEventListener('click', (e) => {
        const evEl = e.target.closest('.schedule-event');
        if (evEl) {
          const ev = events.find((x) => x.id === evEl.dataset.eventId);
          if (ev) openEventModal(ev);
          return;
        }
        const rect = col.getBoundingClientRect();
        const offsetY = e.clientY - rect.top;
        const hour = Math.min(22, Math.max(START_HOUR, START_HOUR + Math.floor(offsetY / HOUR_HEIGHT)));
        const start = `${String(hour).padStart(2, '0')}:00`;
        const end = `${String(hour + 1).padStart(2, '0')}:00`;
        openEventModal(null, { date: col.dataset.date, start, end });
      });
    });
  }

  return {
    getUpcomingToday,
    getUpcomingEvents,
    getEventById,
    formatRelativeDay,
    openEventModal,
    renderView,
    subscribe
  };
})();
