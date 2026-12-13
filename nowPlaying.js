// "Music Player" home card: cover art, scrolling title, progress, transport and volume.
// It is a normal dashboard widget (move, resize, card style and the music card settings all apply).
// Covers are looked up by song name (Apple's public music search), can be replaced per song, and fall back to a drawn placeholder.
window.NowPlaying = (() => {
  const pending = new Set();
  let subscribed = false;
  const card = () => document.querySelector('.mp');
  const opts = () => ({ art: 'grey', online: document.querySelector('.widget-music')?.dataset.fxCovers !== 'off' });


  // Placeholder cover: an eighth note on grey, or on a colour derived from the song name.
  function placeholder(name, mode) {
    let hue = 0;
    for (const ch of String(name)) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
    const [a, b] = mode === 'song' && name ? [`hsl(${hue},55%,58%)`, `hsl(${(hue + 50) % 360},60%,32%)`] : ['#b5b5b5', '#b5b5b5'];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><rect width="512" height="512" fill="url(#g)"/><g fill="#fff"><ellipse cx="208" cy="356" rx="56" ry="42" transform="rotate(-18 208 356)"/><path d="M242 100h22c6 54 98 66 86 156-2 16-9 30-16 36 14-64-26-92-70-96v158h-22z"/></g></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  const queryFor = (name) => String(name || '')
    .replace(/[_.]+/g, ' ')
    .replace(/[([{][^)\]}]*[)\]}]/g, ' ')
    .replace(/^\s*\d{1,3}\s*[-–]?\s+/, '')
    .replace(/\b(official|lyrics?|audio|video|hd|hq|\d{3}\s?kbps)\b/gi, ' ')
    .replace(/\s*[-–|]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Returns { art, artist } or null. Only the cleaned track name is sent, to Apple's public music search.
  async function lookup(q) {
    const cache = Storage.get('cover_cache', {});
    if (q in cache) return cache[q];
    if (pending.has(q)) return undefined;
    pending.add(q);
    try {
      const res = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=1&term=${encodeURIComponent(q)}`);
      if (!res.ok) return null;
      const hit = (await res.json()).results?.[0];
      const out = hit ? { art: String(hit.artworkUrl100 || '').replace('100x100', '600x600'), artist: hit.artistName || '' } : null;
      Storage.set('cover_cache', Object.fromEntries([...Object.entries(Storage.get('cover_cache', {})), [q, out]].slice(-200)));
      return out;
    } catch { return null; } // offline: try again next time
    finally { pending.delete(q); }
  }

  function setArt(el, src) {
    el.querySelector('.np-cover').src = src;
    el.style.setProperty('--np-img', `url("${src}")`);
  }

  async function update(st, force) {
    const el = card();
    if (!el) return;
    el.classList.toggle('is-playing', !!st.isPlaying);
    const name = st.currentTrack?.name || '';
    if (!force && el.dataset.track === name) return;
    el.dataset.track = name;
    const o = opts();
    const artist = el.querySelector('.np-artist');
    const own = Storage.get('np_covers', {})[name];
    const fileArtist = name.includes(' - ') ? name.split(' - ')[0].replace(/^\d+\s*/, '') : '';
    setArt(el, own || placeholder(name, o.art));
    artist.textContent = fileArtist || (name ? 'Unknown artist' : 'Add a song to start');
    const q = queryFor(name);
    if (!q || !o.online) return;
    const found = await lookup(q);
    if (!found || el.dataset.track !== name || !el.isConnected) return;
    if (found.art && !own) setArt(el, found.art);
    if (found.artist) artist.textContent = found.artist;
  }

  const BARS = 5;
  const ic = (d) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor" aria-hidden="true">${d}</svg>`;

  // st: MusicModule state. Uses the same data-music-* hooks as the other player so MusicModule drives it.
  function cardHtml(st) {
    const esc = TasksModule.escapeHtml;
    const n = st.tracks.length;
    return `
      <div class="mp ${st.isPlaying ? 'is-playing' : ''}">
        <div class="mp-art">
          <img class="np-cover" alt="Cover art" draggable="false" />
          <div class="mp-art-actions">
            <label class="mp-mini" title="Choose a picture for this song">Cover<input type="file" accept="image/*" data-np-file hidden /></label>
            <button type="button" class="mp-mini" data-np-clear title="Back to the automatic cover">Reset</button>
          </div>
        </div>
        <div class="mp-main">
          <div class="mp-top">
            <div class="mp-titles">
              <div class="mp-marquee"><span class="music-track-title" data-music-title>${st.currentTrack ? esc(st.currentTrack.name) : 'No track selected'}</span></div>
              <div class="music-track-sub mp-sub"><span class="np-artist"></span><span data-music-sub>${n ? `${n} local track${n > 1 ? 's' : ''}` : 'Upload MP3, WAV, or OGG files'}</span></div>
            </div>
            <div class="mp-eq" aria-hidden="true">${'<i></i>'.repeat(BARS)}</div>
          </div>
          <div class="music-progress-row">
            <span class="music-time" data-music-cur>0:00</span>
            <input type="range" class="range-slider" data-music-seek min="0" max="${st.duration || 100}" step="0.5" value="${st.currentTime || 0}" ${st.currentTrack ? '' : 'disabled'} aria-label="Seek" />
            <span class="music-time" data-music-dur></span>
          </div>
          <div class="mp-bottom">
            <div class="music-transport">
              <button class="btn-icon" data-music-prev title="Previous" aria-label="Previous">${ic('<path d="M6 6h2v12H6zM9.5 12 18 6v12z"/>')}</button>
              <button class="play-icon-btn ${st.isPlaying ? 'is-playing' : ''}" data-music-toggle aria-label="${st.isPlaying ? 'Pause' : 'Play'}" title="${st.isPlaying ? 'Pause' : 'Play'}">
                <span class="morph-icon"><span class="icon-play">${Icons.play()}</span><span class="icon-pause">${Icons.pause()}</span></span>
              </button>
              <button class="btn-icon" data-music-next title="Next" aria-label="Next">${ic('<path d="M16 6h2v12h-2zM6 18V6l8.5 6z"/>')}</button>
            </div>
            <div class="music-volume">
              <button class="btn-icon" data-music-mute title="Mute" aria-label="Mute">${st.muted || st.volume === 0 ? Icons.mute() : Icons.volume()}</button>
              <input type="range" class="range-slider" data-music-vol min="0" max="1" step="0.02" value="${st.muted ? 0 : st.volume}" aria-label="Volume" />
            </div>
          </div>
        </div>
      </div>`;
  }

  // Long titles scroll slowly; short ones stay put. Reduced motion is handled in CSS.
  function fitTitle(el) {
    const wrap = el.querySelector('.mp-marquee');
    const t = wrap && wrap.firstElementChild;
    if (!t) return;
    t.style.removeProperty('--mp-shift');
    wrap.classList.remove('is-scrolling');
    const over = t.scrollWidth - wrap.clientWidth;
    if (over > 4) {
      t.style.setProperty('--mp-shift', `-${over + 24}px`);
      t.style.setProperty('--mp-dur', `${Math.max(6, (over + 24) / 28)}s`);
      wrap.classList.add('is-scrolling');
    }
  }

  async function ownCover(file) {
    const name = card()?.dataset.track;
    if (!file || !name) return App.toast?.('Play a song first, then choose its picture.');
    try {
      const bmp = await createImageBitmap(file);
      const side = Math.min(bmp.width, bmp.height);
      const cv = Object.assign(document.createElement('canvas'), { width: 360, height: 360 });
      cv.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 360, 360);
      const all = Object.entries(Storage.get('np_covers', {})).filter(([k]) => k !== name);
      Storage.set('np_covers', Object.fromEntries([...all, [name, cv.toDataURL('image/jpeg', 0.82)]].slice(-40)));
      update(MusicModule.getState(), true);
    } catch { App.toast?.('That picture could not be read.'); }
  }

  function bindCard(root) {
    const el = root.querySelector('.mp');
    if (!el) return;
    const img = el.querySelector('.np-cover');
    img.addEventListener('error', () => { const s = placeholder(el.dataset.track, opts().art); if (img.getAttribute('src') !== s) setArt(el, s); });
    el.querySelector('[data-np-file]').addEventListener('change', (e) => { ownCover(e.target.files[0]); e.target.value = ''; });
    el.querySelector('[data-np-clear]').addEventListener('click', () => {
      const all = Storage.get('np_covers', {});
      delete all[el.dataset.track];
      Storage.set('np_covers', all);
      update(MusicModule.getState(), true);
    });
    if (window.ResizeObserver) new ResizeObserver(() => fitTitle(el)).observe(el);
    update(MusicModule.getState(), true).then(() => fitTitle(el));
    if (!subscribed) {
      subscribed = true;
      MusicModule.subscribe((st) => { update(st).then(() => { const c = card(); if (c) fitTitle(c); }); });
    }
  }

  return { cardHtml, bindCard };
})();
