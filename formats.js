// Central display formats (time, date, timer, music time). Read from settings.looks.
window.Fmt = (() => {
  const L = () => PersonalisationModule.getSettings().looks || {};
  const S = () => PersonalisationModule.getSettings();
  const p2 = (n) => String(n).padStart(2, '0');

  function time(d = new Date(), opts = {}) {
    const l = L();
    const fmt = l.timeFormat || S().clockFormat || '24h';
    const sec = opts.seconds ?? (l.showSeconds !== false);
    return d.toLocaleTimeString(undefined, { hour: fmt === '12h' ? 'numeric' : '2-digit', minute: '2-digit', second: sec ? '2-digit' : undefined, hour12: fmt === '12h' });
  }

  function date(d = new Date()) {
    const f = L().dateFormat || 'long';
    const y = d.getFullYear(), m = p2(d.getMonth() + 1), dd = p2(d.getDate());
    switch (f) {
      case 'medium': return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      case 'weekday': return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      case 'dmy': return `${dd}/${m}/${y}`;
      case 'mdy': return `${m}/${dd}/${y}`;
      case 'iso': return `${y}-${m}-${dd}`;
      case 'hidden': return '';
      default: return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }
  }

  function timer(ms) {
    const t = Math.ceil(Math.max(0, ms) / 1000);
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    switch (L().timerFormat || 'mm:ss') {
      case 'hh:mm:ss': return `${p2(h)}:${p2(m)}:${p2(s)}`;
      case 'minutes': return `${Math.ceil(t / 60)} min`;
      case 'compact': return h ? `${h}h ${p2(m)}m` : `${m}m ${p2(s)}s`;
      default: return `${p2(Math.floor(t / 60))}:${p2(s)}`;
    }
  }

  // Music times: current / duration. Remaining mode shows "-m:ss" for the duration slot.
  function track(sec, kind, cur) {
    const base = (v) => { v = Math.max(0, Math.floor(v || 0)); return `${Math.floor(v / 60)}:${p2(v % 60)}`; };
    if (kind === 'dur' && L().musicTime === 'remaining') return `-${base((sec || 0) - (cur || 0))}`;
    return base(sec);
  }

  return { time, date, timer, track };
})();
