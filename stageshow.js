(() => {
  'use strict';

  function rectCenter(stage, targetSel) {
    const el = stage.querySelector(`[data-target="${targetSel}"]`);
    if (!el) return null;
    const sr = stage.getBoundingClientRect();
    const tr = el.getBoundingClientRect();
    if (!sr.width || !tr.width) return null;
    // The stage is scaled down on phones; convert measured pixels back to stage coordinates.
    const k = sr.width / (stage.offsetWidth || sr.width) || 1;
    return {
      el,
      x: (tr.left - sr.left + tr.width * 0.52) / k,
      y: (tr.top - sr.top + tr.height * 0.56) / k
    };
  }

  function createRunner(stage, scriptFn, applyPoster) {
    const cursor = stage.querySelector('[data-cursor]');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let active = false;
    let runId = 0;

    if (reduced) {
      applyPoster(stage);
      return { start() {}, stop() {} };
    }

    const sleep = (ms, id) =>
      new Promise((resolve) => {
        setTimeout(() => resolve(id === runId && active), ms);
      });

    const api = (id) => ({
      alive: () => id === runId && active,
      wait: (ms) => sleep(ms, id),
      set: (fn) => {
        if (id !== runId || !active) return;
        fn(stage);
      },
      showCursor: (x = 290, y = 210) => {
        if (!cursor || id !== runId || !active) return;
        cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        cursor.classList.add('is-visible');
      },
      hideCursor: () => {
        if (!cursor) return;
        cursor.classList.remove('is-visible', 'is-clicking');
      },
      moveTo: async (targetSel, ms = 640) => {
        if (!cursor || id !== runId || !active) return false;
        const pos = rectCenter(stage, targetSel);
        if (!pos) return sleep(ms, id);
        cursor.classList.add('is-visible');
        cursor.style.transitionDuration = `${ms}ms`;
        cursor.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
        const ok = await sleep(ms, id);
        if (ok) pos.el.classList.add('is-hovered');
        return ok;
      },
      leave: (targetSel) => {
        stage.querySelector(`[data-target="${targetSel}"]`)?.classList.remove('is-hovered');
      },
      click: async (targetSel, onClick) => {
        if (!cursor || id !== runId || !active) return false;
        const el = stage.querySelector(`[data-target="${targetSel}"]`);
        cursor.classList.add('is-clicking');
        el?.classList.add('is-pressed');
        if (!(await sleep(140, id))) return false;
        cursor.classList.remove('is-clicking');
        el?.classList.remove('is-pressed', 'is-hovered');
        if (onClick) onClick(stage, el);
        return sleep(260, id);
      },
      type: async (targetSel, text, charMs = 52) => {
        const el = stage.querySelector(`[data-target="${targetSel}"]`);
        if (!el) return false;
        for (let i = 1; i <= text.length; i++) {
          if (id !== runId || !active) return false;
          el.textContent = text.slice(0, i);
          if (!(await sleep(charMs, id))) return false;
        }
        return true;
      }
    });

    async function loop() {
      const id = ++runId;
      while (active && id === runId) {
        const ok = await scriptFn(api(id), stage);
        if (!ok || id !== runId || !active) break;
      }
    }

    return {
      start() {
        if (active) return;
        active = true;
        loop();
      },
      stop() {
        active = false;
        runId++;
        cursor?.classList.remove('is-visible', 'is-clicking');
      }
    };
  }

  function initStages() {
    const runners = new Map();

    // 1. Timer Stage
    const timerStage = document.querySelector('[data-stage="timer"]');
    if (timerStage) {
      let tickTimer = null;
      const setTimerState = (st, { running, secs }) => {
        const digits = st.querySelector('[data-ss="timer-digits"]');
        const pill = st.querySelector('[data-ss="timer-pill"]');
        const btn = st.querySelector('[data-target="timer-start"]');
        const ring = st.querySelector('[data-ss="timer-ring"]');
        const m = String(Math.floor(secs / 60)).padStart(2, '0');
        const s = String(secs % 60).padStart(2, '0');
        if (digits) digits.textContent = `${m}:${s}`;
        if (pill) {
          pill.classList.toggle('is-live', running);
          pill.innerHTML = `<i class="ss-pill-dot"></i>${running ? 'In focus' : 'Ready'}`;
        }
        if (btn) {
          btn.textContent = running ? 'Pause' : 'Start 25:00';
          btn.classList.toggle('is-primary', !running);
        }
        if (ring) {
          const prog = 1 - secs / 1500;
          ring.style.setProperty('--ring-off', String(213.6 * (1 - Math.max(0.04, prog))));
        }
      };

      const poster = (st) => setTimerState(st, { running: true, secs: 1482 });
      const runner = createRunner(
        timerStage,
        async (a, st) => {
          clearInterval(tickTimer);
          let secs = 1500;
          a.set(() => {
            setTimerState(st, { running: false, secs });
            a.hideCursor();
          });
          if (!(await a.wait(650))) return false;
          a.showCursor(310, 210);
          if (!(await a.moveTo('timer-start', 620))) return false;
          if (!(await a.wait(180))) return false;
          if (!(await a.click('timer-start', () => {
            secs = 1499;
            setTimerState(st, { running: true, secs });
            clearInterval(tickTimer);
            tickTimer = setInterval(() => {
              if (!a.alive()) { clearInterval(tickTimer); return; }
              secs = Math.max(1490, secs - 1);
              setTimerState(st, { running: true, secs });
            }, 1000);
          }))) { clearInterval(tickTimer); return false; }
          a.hideCursor();
          const ok = await a.wait(5400);
          clearInterval(tickTimer);
          return ok;
        },
        poster
      );
      runners.set(timerStage, runner);
    }

    // 2. Tasks Stage
    const tasksStage = document.querySelector('[data-stage="tasks"]');
    if (tasksStage) {
      const resetTasks = (st) => {
        st.querySelectorAll('.ss-task-row').forEach((r, idx) => {
          r.classList.toggle('is-done', idx === 2);
        });
        st.querySelector('[data-ss="tasks-count"]').textContent = '2 active';
      };
      const poster = (st) => {
        st.querySelector('[data-target="task-1"]')?.classList.add('is-done');
        st.querySelector('[data-ss="tasks-count"]').textContent = '1 active';
      };
      const runner = createRunner(
        tasksStage,
        async (a, st) => {
          a.set(() => { resetTasks(st); a.hideCursor(); });
          if (!(await a.wait(600))) return false;
          a.showCursor(320, 200);
          if (!(await a.moveTo('task-1-chk', 640))) return false;
          if (!(await a.wait(160))) return false;
          if (!(await a.click('task-1-chk', () => {
            st.querySelector('[data-target="task-1"]')?.classList.add('is-done');
            st.querySelector('[data-ss="tasks-count"]').textContent = '1 active';
          }))) return false;
          if (!(await a.wait(900))) return false;
          if (!(await a.moveTo('task-2-chk', 540))) return false;
          if (!(await a.wait(160))) return false;
          if (!(await a.click('task-2-chk', () => {
            st.querySelector('[data-target="task-2"]')?.classList.add('is-done');
            st.querySelector('[data-ss="tasks-count"]').textContent = 'All clear';
          }))) return false;
          a.hideCursor();
          return a.wait(3000);
        },
        poster
      );
      runners.set(tasksStage, runner);
    }

    // 3. Schedule Stage (multi-day + auto-extend)
    const schedStage = document.querySelector('[data-stage="schedule"]');
    if (schedStage) {
      const resetSched = (st) => {
        st.querySelector('[data-ss="sched-pop"]')?.classList.remove('is-open');
        st.querySelector('[data-ss="sched-new-ev"]')?.classList.add('is-hidden');
        const inp = st.querySelector('[data-target="sched-input"]');
        if (inp) inp.textContent = '';
      };
      const poster = (st) => {
        st.querySelector('[data-ss="sched-pop"]')?.classList.remove('is-open');
        st.querySelector('[data-ss="sched-new-ev"]')?.classList.remove('is-hidden');
      };
      const runner = createRunner(
        schedStage,
        async (a, st) => {
          a.set(() => { resetSched(st); a.hideCursor(); });
          if (!(await a.wait(650))) return false;
          a.showCursor(260, 190);
          if (!(await a.moveTo('sched-add', 620))) return false;
          if (!(await a.click('sched-add', () => {
            st.querySelector('[data-ss="sched-pop"]')?.classList.add('is-open');
          }))) return false;
          if (!(await a.wait(280))) return false;
          if (!(await a.type('sched-input', 'Design critique', 46))) return false;
          if (!(await a.moveTo('sched-save', 500))) return false;
          if (!(await a.click('sched-save', () => {
            st.querySelector('[data-ss="sched-pop"]')?.classList.remove('is-open');
            st.querySelector('[data-ss="sched-new-ev"]')?.classList.remove('is-hidden');
          }))) return false;
          a.hideCursor();
          return a.wait(3400);
        },
        poster
      );
      runners.set(schedStage, runner);
    }

    // 4. Together Stage
    const teamStage = document.querySelector('[data-stage="together"]');
    if (teamStage) {
      const resetTeam = (st) => {
        st.querySelector('[data-ss="team-reply"]')?.classList.add('is-hidden');
        st.querySelector('[data-ss="team-react"]')?.classList.remove('is-shown');
      };
      const poster = (st) => {
        st.querySelector('[data-ss="team-reply"]')?.classList.remove('is-hidden');
        st.querySelector('[data-ss="team-react"]')?.classList.add('is-shown');
      };
      const runner = createRunner(
        teamStage,
        async (a, st) => {
          a.set(() => { resetTeam(st); a.hideCursor(); });
          if (!(await a.wait(700))) return false;
          a.set(() => st.querySelector('[data-ss="team-reply"]')?.classList.remove('is-hidden'));
          if (!(await a.wait(650))) return false;
          a.showCursor(300, 210);
          if (!(await a.moveTo('team-msg-1', 600))) return false;
          if (!(await a.click('team-msg-1', () => {
            st.querySelector('[data-ss="team-react"]')?.classList.add('is-shown');
          }))) return false;
          a.hideCursor();
          return a.wait(3200);
        },
        poster
      );
      runners.set(teamStage, runner);
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const r = runners.get(entry.target);
          if (!r) return;
          if (entry.isIntersecting) r.start();
          else r.stop();
        });
      },
      { threshold: 0.2 }
    );

    runners.forEach((_, el) => io.observe(el));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStages);
  } else {
    initStages();
  }
})();
