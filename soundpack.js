window.KeyboardSoundModule = (() => {
  let ctx = null;
  let audioBuffer = null;
  let definitions = null;
  let loadingPromise = null;
  let disabledByProtocol = false;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  async function loadPack() {
    if (audioBuffer && definitions) return true;
    if (disabledByProtocol) return false;
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
      try {
        const audioCtx = ensureCtx();
        if (!audioCtx) return false;

        let cfg = window.__mellowKeyPack || null;
        let wavBuf = window.__mellowKeyAudio || null;

        if (!cfg || !wavBuf) {
          if (/^(blob|data):/i.test(window.location.protocol)) {
            disabledByProtocol = true;
            return false;
          }
          const [cfgRes, wavRes] = await Promise.all([
            fetch('config.json'),
            fetch('concatenated_audio.wav')
          ]);
          if (!cfgRes.ok || !wavRes.ok) throw new Error('Sound pack assets unavailable');
          cfg = await cfgRes.json();
          wavBuf = await wavRes.arrayBuffer();
        }

        definitions = cfg.definitions || {};
        // Clone ArrayBuffer because decodeAudioData detaches it
        const copy = wavBuf.slice(0);
        audioBuffer = await audioCtx.decodeAudioData(copy);
        return true;
      } catch (err) {
        console.warn('Keyboard sound pack could not load:', err);
        return false;
      } finally {
        loadingPromise = null;
      }
    })();

    return loadingPromise;
  }

  function playKey(code = 'KeyA') {
    const settings = window.PersonalisationModule?.getSettings?.() || {};
    if (settings.keyboardSounds === false) return;

    const vol = Math.max(0, Math.min(1, settings.keyboardVolume ?? 0.7));
    if (vol <= 0.01) return;

    if (!audioBuffer || !definitions) {
      loadPack().then((ok) => {
        if (ok) triggerSlice(code, vol);
      });
      return;
    }
    triggerSlice(code, vol);
  }

  function triggerSlice(code, vol) {
    if (!audioBuffer || !definitions) return;
    const audioCtx = ensureCtx();
    if (!audioCtx) return;

    const entry = definitions[code] || definitions.KeyA || definitions.Space;
    const timing = entry?.timing?.[0];
    if (!timing || timing.length < 2) return;

    const startSec = Math.max(0, timing[0] / 1000);
    const durSec = Math.max(0.02, (timing[1] - timing[0]) / 1000);

    try {
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      const gain = audioCtx.createGain();
      gain.gain.value = vol;
      src.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(0, startSec, durSec);
    } catch {}
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    playKey(e.code || 'KeyA');
  }, { passive: true });

  return {
    loadPack,
    playKey,
    preview: () => playKey('Space')
  };
})();
