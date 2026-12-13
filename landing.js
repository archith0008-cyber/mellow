(() => {
  'use strict';
  const LANDING_FAVICON = 'logo-white.png';
  const APP_FAVICON = 'logo-white.png';

  function init() {
    const root = document.getElementById('public-welcome');
    if (!root) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const syncFavicon = () => {
      const fav = document.getElementById('app-favicon');
      if (!fav) return;
      const logoSrc = document.querySelector('.lp-logo img')?.getAttribute('src');
      const landingIcon = (logoSrc && logoSrc.startsWith('data:')) ? logoSrc : (/^(blob|data):/i.test(location.protocol) ? APP_FAVICON : LANDING_FAVICON);
      fav.type = root.hidden ? 'image/svg+xml' : (landingIcon.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png');
      fav.href = root.hidden ? APP_FAVICON : landingIcon;
    };
    syncFavicon();
    new MutationObserver(syncFavicon).observe(root, { attributes: true, attributeFilter: ['hidden'] });

    // Chapter reveal + deterministic scroll-based rail state
    const chapters = [...root.querySelectorAll('.lp-ch')];
    const railLinks = [...root.querySelectorAll('#lp-rail a')];
    let activeChapter = 0;

    function syncActiveChapter() {
      if (root.hidden || !chapters.length) return;
      const mid = window.scrollY + window.innerHeight * 0.45;
      let best = Number(chapters[0].dataset.ch ?? 0);
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i];
        if (ch.offsetTop <= mid) best = Number(ch.dataset.ch ?? i);
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 20) {
        best = Number(chapters[chapters.length - 1].dataset.ch ?? (chapters.length - 1));
      }
      activeChapter = best;
      railLinks.forEach((a) => a.classList.toggle('is-on', Number(a.dataset.i) === activeChapter));
      chapters.forEach((ch) => {
        const r = ch.getBoundingClientRect();
        const inView = r.bottom > window.innerHeight * 0.08 && r.top < window.innerHeight * 0.92;
        if (inView || Number(ch.dataset.ch) === activeChapter) {
          ch.classList.add('is-in');
        } else {
          ch.classList.remove('is-in');
        }
      });
    }

    const io = new IntersectionObserver(() => syncActiveChapter(), { threshold: [0, 0.2, 0.5] });
    chapters.forEach((c) => io.observe(c));
    syncActiveChapter();

    root.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#lp-"]');
      if (!a) return;
      e.preventDefault();
      document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    });


    // Top scroll progress hairline (GPU transform)
    const prog = document.getElementById('lp-progress');
    let progRaf = 0;
    const updateProg = () => {
      progRaf = 0;
      if (!prog || root.hidden) return;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / max));
      prog.style.setProperty('--lp-p', ratio.toFixed(4));
    };
    window.addEventListener('scroll', () => { if (!progRaf) progRaf = requestAnimationFrame(() => { updateProg(); syncActiveChapter(); }); }, { passive: true });
    window.addEventListener('resize', () => syncActiveChapter(), { passive: true });
    updateProg();



    // Snap scrolling only while the landing page is showing
    const syncSnap = () => document.documentElement.classList.toggle('lp-snap', !root.hidden);
    syncSnap();
    new MutationObserver(syncSnap).observe(root, { attributes: true, attributeFilter: ['hidden'] });

    // Final section: keep scrolling at the bottom to charge the ring, then step into the guest workspace
    const enterBtn = document.getElementById('lp-enter');
    let charge = 0, entering = false, lastInput = 0, decayRaf = 0;
    const setCharge = (v) => { charge = Math.max(0, Math.min(1, v)); enterBtn?.style.setProperty('--c', charge.toFixed(3)); };
    const atEnd = () => activeChapter === 5 && window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 4;
    function enter() {
      if (entering || !enterBtn) return;
      entering = true;
      root.classList.add('is-entering');
      setTimeout(() => {
        enterBtn.click();
        setTimeout(() => { root.classList.remove('is-entering'); entering = false; setCharge(0); }, 600);
      }, reduced ? 0 : 560);
    }
    function decay() {
      decayRaf = 0;
      if (charge <= 0 || entering) return;
      if (performance.now() - lastInput > 350) setCharge(charge - 0.03);
      decayRaf = requestAnimationFrame(decay);
    }
    function push(d) {
      if (root.hidden || entering) return;
      if (d < 0) { setCharge(0); return; }
      if (!atEnd()) return;
      lastInput = performance.now();
      setCharge(charge + d / 700);
      if (charge >= 1) enter();
      else if (!decayRaf) decayRaf = requestAnimationFrame(decay);
    }
    window.addEventListener('wheel', (e) => push(e.deltaY), { passive: true });
    let ty = 0;
    window.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
    window.addEventListener('touchmove', (e) => { const y = e.touches[0].clientY; push((ty - y) * 1.6); ty = y; }, { passive: true });
    window.addEventListener('keydown', (e) => { if (['ArrowDown', 'PageDown', 'End', ' '].includes(e.key) && atEnd() && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) push(260); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
