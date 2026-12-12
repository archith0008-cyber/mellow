window.TimerEngine = (() => {
  const DEFAULT_CONFIG = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    autoTransition: false,
    alarmSound: 'chime',
    alarmVolume: 0.7
  };

  let config = Storage.get('timer_config', DEFAULT_CONFIG);
  let mode = 'focus'; // 'focus' | 'shortBreak' | 'longBreak'
  let totalMs = config.focusMinutes * 60 * 1000;
  let remainingMs = totalMs;
  let running = false;
  let endTime = null;
  let intervalId = null;
  let audioCtx = null;
  let customAlarmDataUrl = null;
  let customAlarmName = Storage.get('custom_alarm_name', '');
  let focusSessions = Storage.get('focus_sessions', []);
  window.addEventListener('mellow:synced', () => {
    focusSessions = Storage.get('focus_sessions', []);
    customAlarmName = Storage.get('custom_alarm_name', '');
    const next = Storage.get('timer_config', DEFAULT_CONFIG);
    if (JSON.stringify(next) !== JSON.stringify(config)) updateConfig(next);
  });
  window.addEventListener('mellow:assets-synced', () => {
    Storage.idbGet('media', 'custom_alarm_sound').then((rec) => {
      customAlarmDataUrl = rec?.dataUrl || null;
      if (rec?.name) customAlarmName = rec.name;
      notify();
    }).catch(() => {});
  });
  const listeners = new Set();

  if (Storage.idbGet) {
    Storage.idbGet('media', 'custom_alarm_sound').then((rec) => {
      if (rec && rec.dataUrl) {
        customAlarmDataUrl = rec.dataUrl;
        customAlarmName = rec.name || customAlarmName || 'Custom sound';
        notify();
      }
    }).catch(() => {});
  }

  function setCustomAlarm(file) {
    return new Promise((resolve, reject) => {
      if (!file) { resolve(false); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = reader.result;
          customAlarmDataUrl = dataUrl;
          customAlarmName = file.name || 'Custom sound';
          Storage.set('custom_alarm_name', customAlarmName);
          await Storage.idbPut('media', { key: 'custom_alarm_sound', dataUrl, name: customAlarmName });
          updateConfig({ alarmSound: 'custom' });
          resolve(true);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function clearCustomAlarm() {
    customAlarmDataUrl = null;
    customAlarmName = '';
    Storage.set('custom_alarm_name', '');
    try { await Storage.idbDelete('media', 'custom_alarm_sound'); } catch {}
    if (config.alarmSound === 'custom') updateConfig({ alarmSound: 'chime' });
    else notify();
  }

  function getCustomAlarmName() { return customAlarmName; }
  function getFocusSessions() { return focusSessions; }

  function getModeDurationMs(m) {
    if (m === 'shortBreak') return Math.max(1, config.shortBreakMinutes) * 60 * 1000;
    if (m === 'longBreak') return Math.max(1, config.longBreakMinutes) * 60 * 1000;
    return Math.max(1, config.focusMinutes) * 60 * 1000;
  }

  function getState() {
    const rem = running && endTime ? Math.max(0, endTime - Date.now()) : remainingMs;
    return {
      mode,
      running,
      totalMs,
      remainingMs: rem,
      progress: totalMs > 0 ? 1 - rem / totalMs : 0,
      config: { ...config }
    };
  }

  function notify() {
    const state = getState();
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    fn(getState());
    return () => listeners.delete(fn);
  }

  function playAlarm(soundName = config.alarmSound, volume = config.alarmVolume) {
    if (soundName === 'custom' && customAlarmDataUrl) {
      try {
        const audio = new Audio(customAlarmDataUrl);
        audio.volume = Math.max(0, Math.min(1, Number(volume)));
        audio.play().catch(() => {});
        return;
      } catch (err) {
        console.error('Custom alarm playback failed:', err);
      }
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const gainVal = Math.max(0.01, Math.min(1, Number(volume)));

      const playTone = (freq, start, dur, type = 'sine', peak = gainVal) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(peak, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.05);
      };

      if (soundName === 'bell') {
        playTone(880, now, 0.9, 'sine', gainVal);
        playTone(1760, now, 0.5, 'sine', gainVal * 0.35);
      } else if (soundName === 'pulse') {
        playTone(587.33, now, 0.18, 'triangle', gainVal);
        playTone(587.33, now + 0.25, 0.18, 'triangle', gainVal);
        playTone(880, now + 0.5, 0.35, 'triangle', gainVal);
      } else if (soundName === 'gong') {
        playTone(220, now, 1.4, 'sine', gainVal);
        playTone(330, now + 0.02, 1.2, 'sine', gainVal * 0.45);
      } else {
        // chime
        playTone(523.25, now, 0.45, 'sine', gainVal);
        playTone(659.25, now + 0.18, 0.55, 'sine', gainVal);
        playTone(783.99, now + 0.36, 0.75, 'sine', gainVal);
      }
    } catch (err) {
      console.error('Alarm playback failed:', err);
    }
  }

  function onComplete() {
    running = false;
    endTime = null;
    remainingMs = 0;
    clearInterval(intervalId);
    intervalId = null;

    if (mode === 'focus') {
      const mins = Math.max(1, Math.round(totalMs / 60000));
      focusSessions.push({ id: Storage.uid('fs'), date: Storage.todayStr(), minutes: mins, completedAt: Date.now(), taskId: Storage.get('focus_task_id', '') || null });
      if (focusSessions.length > 500) focusSessions = focusSessions.slice(-500);
      Storage.set('focus_sessions', focusSessions);
    }
    if (mode === 'focus' && window.PlatformModule) {
      PlatformModule.logActivity('Completed a focus session', 'focus');
    }
    playAlarm();
    const label = mode === 'focus' ? 'Focus session complete' : 'Break complete';
    if (window.App && window.App.toast) {
      window.App.toast(label);
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Mellow', { body: label });
    }

    if (config.autoTransition) {
      const nextMode = mode === 'focus' ? 'shortBreak' : 'focus';
      setMode(nextMode);
      start();
    } else {
      notify();
    }
  }

  function tick() {
    if (!running || !endTime) return;
    const rem = endTime - Date.now();
    if (rem <= 0) {
      onComplete();
    } else {
      remainingMs = rem;
      notify();
    }
  }

  function start() {
    if (running) return;
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    if (remainingMs <= 0) {
      totalMs = getModeDurationMs(mode);
      remainingMs = totalMs;
    }
    running = true;
    endTime = Date.now() + remainingMs;
    if (intervalId) clearInterval(intervalId);
    intervalId = setInterval(tick, 250);
    notify();
  }

  function pause() {
    if (!running) return;
    remainingMs = Math.max(0, endTime - Date.now());
    running = false;
    endTime = null;
    clearInterval(intervalId);
    intervalId = null;
    notify();
  }

  function toggle() {
    if (running) pause();
    else start();
  }

  function reset() {
    running = false;
    endTime = null;
    clearInterval(intervalId);
    intervalId = null;
    totalMs = getModeDurationMs(mode);
    remainingMs = totalMs;
    notify();
  }

  function setMode(newMode) {
    mode = newMode;
    running = false;
    endTime = null;
    clearInterval(intervalId);
    intervalId = null;
    totalMs = getModeDurationMs(mode);
    remainingMs = totalMs;
    notify();
  }

  function updateConfig(partial) {
    config = { ...config, ...partial };
    Storage.set('timer_config', config);
    if (!running) {
      totalMs = getModeDurationMs(mode);
      remainingMs = totalMs;
    }
    notify();
  }

  function formatMs(ms) {
    return window.Fmt ? Fmt.timer(ms) : '00:00';
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && running) tick();
  });

  return {
    getState,
    subscribe,
    start,
    pause,
    toggle,
    reset,
    setMode,
    updateConfig,
    playAlarm,
    setCustomAlarm,
    clearCustomAlarm,
    getCustomAlarmName,
    getFocusSessions,
    formatMs
  };
})();
