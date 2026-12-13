// Interactive first-run tour: dims the app, spotlights real controls, and points at them with
// a hand-drawn arrow and handwritten captions. Steps that say "click" wait for the real click.
window.TourModule = (() => {
  let root = null;
  let stepIdx = 0;
  let steps = [];
  let cleanupStep = null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => matchMedia('(max-width: 900px)').matches;
  const rnd = (n) => (Math.random() - 0.5) * 2 * n;

  // The app is locked for the whole tour; the tour moves between pages itself.
  const STEPS = [
    { text: 'hey, welcome to Mellow!', sub: 'a quick look around. it takes a minute' },
    { nav: 'tasks', text: 'click Tasks', sub: 'your to-dos live here' },
    { target: '#add-task-btn', route: 'tasks', text: 'add a task here', sub: 'daily tasks reset every morning' },
    { nav: 'schedule', text: 'now click Schedule', sub: 'block out time for the things that matter' },
    { nav: 'projects', text: 'click Projects', sub: 'boards, milestones and a real timeline' },
    { target: '.widget-timer', route: 'home', text: 'your focus timer', sub: 'press Space any time to start it', optional: true },
    { nav: 'settings', text: 'click Personalisation', sub: 'themes, colours, fonts and music' },
    { text: 'press Ctrl + K', sub: 'it searches, creates and switches from one box', key: 'k', desktopOnly: true },
    { text: "you're all set!", sub: 'soft music can be changed or turned off in Personalisation' }
  ];

  function svgEl(tag, attrs) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    return e;
  }

  // Slightly wobbly cubic curve with an arrowhead, like a pen stroke.
  function arrow(svg, from, to) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const bend = Math.min(60, len * 0.28) * (Math.random() < 0.5 ? -1 : 1);
    const c1 = { x: from.x + dx * 0.3 + nx * bend + rnd(5), y: from.y + dy * 0.3 + ny * bend + rnd(5) };
    const c2 = { x: from.x + dx * 0.72 + nx * bend * 0.6 + rnd(5), y: from.y + dy * 0.72 + ny * bend * 0.6 + rnd(5) };
    svg.appendChild(svgEl('path', { class: 'draw', pathLength: 1, d: `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}` }));
    const ang = Math.atan2(to.y - c2.y, to.x - c2.x);
    const hl = 17;
    const p = (a) => `${to.x - Math.cos(ang + a) * hl + rnd(1.2)},${to.y - Math.sin(ang + a) * hl + rnd(1.2)}`;
    svg.appendChild(svgEl('path', { class: 'head', pathLength: 1, d: `M${p(0.5)} L${to.x},${to.y} L${p(-0.5)}` }));
  }

  // Hand-drawn loop around a rectangle (overshoots slightly, never perfectly closed).
  function ring(svg, r) {
    const pad = 9;
    const x = r.left - pad, y = r.top - pad, w = r.width + pad * 2, h = r.height + pad * 2;
    const j = () => rnd(3);
    const d = `M${x + w * 0.15},${y + j()} Q${x + w * 0.5},${y - 4 + j()} ${x + w - 8},${y + 2 + j()}
      Q${x + w + 5 + j()},${y + h * 0.5} ${x + w - 4},${y + h - 2 + j()}
      Q${x + w * 0.5},${y + h + 5 + j()} ${x + 6},${y + h - 1 + j()}
      Q${x - 5 + j()},${y + h * 0.5} ${x + 3},${y + 4 + j()}
      Q${x + w * 0.1},${y - 3} ${x + w * 0.3},${y + 3}`;
    svg.appendChild(svgEl('path', { class: 'ring draw', pathLength: 1, d }));
  }

  function edgePoint(rect, toward, gap) {
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const dx = toward.x - cx, dy = toward.y - cy;
    const sx = dx ? (rect.width / 2 + gap) / Math.abs(dx) : Infinity;
    const sy = dy ? (rect.height / 2 + gap) / Math.abs(dy) : Infinity;
    const s = Math.min(sx, sy);
    return { x: cx + dx * s, y: cy + dy * s };
  }

  function typeText(el, text) {
    el.textContent = '';
    let i = 0;
    text.split(' ').forEach((word, wi, all) => {
      const w = document.createElement('span');
      w.style.cssText = 'display:inline-block;white-space:nowrap;';
      [...word].forEach((c) => {
        const s = document.createElement('span');
        s.className = 'ch';
        s.textContent = c;
        s.style.animationDelay = `${reduced() ? 0 : 120 + i++ * 28}ms`;
        w.appendChild(s);
      });
      el.appendChild(w);
      if (wi < all.length - 1) { el.appendChild(document.createTextNode(' ')); i++; }
    });
  }

  function holePath(r, W, H) {
    const pad = 8, rad = 12;
    const x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad);
    const w = Math.min(W - x, r.width + pad * 2), h = Math.min(H - y, r.height + pad * 2);
    return `path(evenodd, "M0 0H${W}V${H}H0Z M${x + rad} ${y}H${x + w - rad}Q${x + w} ${y} ${x + w} ${y + rad}V${y + h - rad}Q${x + w} ${y + h} ${x + w - rad} ${y + h}H${x + rad}Q${x} ${y + h} ${x} ${y + h - rad}V${y + rad}Q${x} ${y} ${x + rad} ${y}Z")`;
  }

  function closeDrawer() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('open');
  }
  function openDrawer() {
    document.getElementById('sidebar')?.classList.add('open');
    document.getElementById('sidebar-backdrop')?.classList.add('open');
  }

  function findTarget(step) {
    if (step.nav) return document.querySelector(`#nav-main [data-route="${step.nav}"]`);
    if (step.target) return document.querySelector(step.target);
    return null;
  }

  function layout(step, el, W, H) {
    const dim = root.querySelector('.tour-dim');
    const svg = root.querySelector('.tour-svg');
    const cap = root.querySelector('.tour-cap');
    svg.innerHTML = '';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const cw = cap.offsetWidth, ch = cap.offsetHeight, M = 16;
    if (!el) {
      dim.style.clipPath = 'none';
      dim.classList.add('no-hole');
      cap.style.left = `${Math.max(M, (W - cw) / 2)}px`;
      cap.style.top = `${Math.max(M + 30, (H - ch) / 2 - 30)}px`;
      return;
    }
    dim.classList.remove('no-hole');
    const r = el.getBoundingClientRect();
    dim.style.clipPath = holePath(r, W, H);
    const gap = 96;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const options = [
      { x: r.right + gap + cw / 2, y: cy },
      { x: cx, y: r.bottom + gap * 0.9 + ch / 2 },
      { x: cx, y: r.top - gap * 0.9 - ch / 2 },
      { x: r.left - gap - cw / 2, y: cy }
    ];
    const fits = (o) => o.x - cw / 2 >= M && o.x + cw / 2 <= W - M && o.y - ch / 2 >= M + 24 && o.y + ch / 2 <= H - 70;
    const pick = (r.left < 300 ? options : [options[1], options[2], options[0], options[3]]).find(fits)
      || { x: Math.min(Math.max(cx, cw / 2 + M), W - cw / 2 - M), y: H - 70 - ch / 2 - 20 };
    const left = Math.min(Math.max(pick.x - cw / 2, M), W - cw - M);
    const top = Math.min(Math.max(pick.y - ch / 2, M + 24), H - 70 - ch);
    cap.style.left = `${left}px`;
    cap.style.top = `${top}px`;
    const capRect = { left, top, width: cw, height: ch };
    const capC = { x: left + cw / 2, y: top + ch / 2 };
    const from = edgePoint(capRect, { x: cx, y: cy }, 10);
    const to = edgePoint({ left: r.left - 8, top: r.top - 8, width: r.width + 16, height: r.height + 16 }, capC, 4);
    ring(svg, r);
    arrow(svg, from, to);
  }

  let dir = 1;
  let seq = 0;
  let locked = [];
  let observer = null;

  function lock() {
    const apply = (el) => {
      if (el === root || el.nodeType !== 1 || el.inert || /^(SCRIPT|STYLE|AUDIO)$/.test(el.tagName)) return;
      el.inert = true;
      locked.push(el);
    };
    document.activeElement?.blur?.();
    [...document.body.children].forEach(apply);
    observer = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(apply)));
    observer.observe(document.body, { childList: true });
    ['keydown', 'keyup', 'keypress'].forEach((t) => window.addEventListener(t, guardKeys, true));
  }

  function unlock() {
    observer?.disconnect();
    locked.forEach((el) => { el.inert = false; });
    locked = [];
    ['keydown', 'keyup', 'keypress'].forEach((t) => window.removeEventListener(t, guardKeys, true));
  }

  // No app shortcut may run during the tour. Only the tour's own keys work.
  function guardKeys(e) {
    e.stopImmediatePropagation();
    const onControl = root?.contains(e.target) && e.target.tagName === 'BUTTON';
    if (onControl && (e.key === 'Enter' || e.key === ' ')) return;
    const browserKey = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() !== 'k';
    if (!browserKey && !/^F\d+$/.test(e.key)) e.preventDefault();
    if (e.type !== 'keydown') return;
    const step = steps[stepIdx];
    const needsAction = Boolean(step?.nav || step?.key);
    if (step?.key && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === step.key) return show(stepIdx + 1, 1);
    if (e.key === 'Escape') finish(false);
    else if (e.key === 'ArrowRight' && !needsAction) show(stepIdx + 1, 1);
    else if (e.key === 'ArrowLeft' && stepIdx > 0) show(stepIdx - 1, -1);
    else if (e.key === 'Tab') {
      const btns = [...root.querySelectorAll('button')];
      const at = btns.indexOf(document.activeElement);
      btns[(at + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
    }
  }

  function show(i, direction = 1) {
    if (cleanupStep) { cleanupStep(); cleanupStep = null; }
    if (i >= steps.length) return finish(true);
    dir = direction;
    stepIdx = i;
    const step = steps[i];
    const mine = ++seq; // ignore timers from steps already left
    const go = () => {
      if (!root || mine !== seq) return;
      const needDrawer = step.nav && narrow();
      if (needDrawer) openDrawer(); else if (narrow()) closeDrawer();
      // Wait a tick so the sidebar / view has rendered before measuring.
      setTimeout(() => {
        if (!root || mine !== seq) return;
        const el = findTarget(step);
        if ((step.nav || step.target) && !el) return show(i + dir, dir);
        render(step, el);
      }, needDrawer ? 380 : 120);
    };
    if (step.route && App.getRoute() !== step.route) { App.navigate(step.route); setTimeout(go, 250); } else go();
  }

  function render(step, el) {
    typeText(root.querySelector('.tour-cap h2'), step.text);
    const p = root.querySelector('.tour-cap p');
    p.textContent = '';
    if (step.sub) typeText(p, step.sub);
    root.querySelectorAll('.tour-dots i').forEach((d, k) => d.classList.toggle('on', k === stepIdx));
    const bar = root.querySelector('.tour-bar');
    bar.innerHTML = '';
    const addBtn = (label, cls, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `tour-btn ${cls || ''}`; b.textContent = label; b.addEventListener('click', fn); bar.appendChild(b);
      return b;
    };
    const last = stepIdx === steps.length - 1;
    if (stepIdx > 0) addBtn('back', 'is-ghost', () => show(stepIdx - 1, -1));
    // Steps that ask for an action have no "next": only the highlighted control (or key) works.
    const nextBtn = step.nav || step.key ? null : addBtn(last ? 'start working' : 'next', 'is-next', () => show(stepIdx + 1, 1));
    root.querySelector('.tour-hit')?.remove();
    let hit = null;
    if (step.nav && el) {
      hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'tour-hit';
      hit.setAttribute('aria-label', step.text);
      hit.addEventListener('click', () => { App.navigate(step.nav); show(stepIdx + 1, 1); });
      root.appendChild(hit);
    }
    if (!last) addBtn('skip tour', 'is-ghost', () => finish(false));
    (hit || nextBtn)?.focus({ preventScroll: true });

    const place = () => {
      layout(step, el, window.innerWidth, window.innerHeight);
      if (!hit) return;
      const r = el.getBoundingClientRect();
      Object.assign(hit.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    };
    place();
    window.addEventListener('resize', place);
    cleanupStep = () => window.removeEventListener('resize', place);
  }

  function finish(completed) {
    if (!root) return;
    if (cleanupStep) { cleanupStep(); cleanupStep = null; }
    seq++;
    unlock();
    closeDrawer();
    root.remove();
    root = null;
    Storage.set('intro_complete', true);
    if (completed && window.App) App.navigate('home');
  }

  function start(force = false) {
    if (root) return;
    if (!force && Storage.get('intro_complete', false)) return;
    steps = STEPS.filter((s) => !(s.desktopOnly && (narrow() || matchMedia('(pointer: coarse)').matches)));
    App.closeModal && App.closeModal();
    document.getElementById('cmd-palette-backdrop')?.remove();
    root = document.createElement('div');
    root.id = 'tour-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Mellow tour');
    root.innerHTML = `<div class="tour-block"></div><div class="tour-dim"></div><svg class="tour-svg"></svg><div class="tour-dots">${steps.map(() => '<i></i>').join('')}</div><button type="button" class="tour-exit" aria-label="Exit tour">exit</button><div class="tour-cap" aria-live="polite"><h2></h2><p></p></div><div class="tour-bar"></div>`;
    root.querySelector('.tour-exit').addEventListener('click', () => finish(false));
    document.body.appendChild(root);
    lock();
    show(0);
  }

  return { start };
})();
