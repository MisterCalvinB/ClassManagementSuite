// ============================================================
// Learning Tools — Web Audio FX Engine & Sound Packs
// ============================================================
(function () {
  'use strict';

  const STORAGE_KEY = 'cmt-lt-audio-fx';
  const PACKS = ['arcade', 'chime', 'quizshow', 'minimal', 'off'];
  const EVENTS = ['good', 'bad', 'clue', 'streak', 'penalty', 'turn', 'countdown', 'victory'];

  const DEFAULTS = {
    pack: 'chime',
    volume: 75, // 0..100
    warningTick: true,
    events: {
      good: 'pack',
      bad: 'pack',
      clue: 'pack',
      streak: 'pack',
      penalty: 'pack',
      turn: 'pack',
      countdown: 'pack',
      victory: 'pack'
    }
  };

  let _cfg = JSON.parse(JSON.stringify(DEFAULTS));
  let _ctx = null;

  function _getCtx() {
    if (typeof window.getAudioCtx === 'function') {
      try { return window.getAudioCtx(); } catch (_) {}
    }
    if (typeof window.getAudioContext === 'function') {
      try { return window.getAudioContext(); } catch (_) {}
    }
    if (!_ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) _ctx = new AC();
    }
    if (_ctx && _ctx.state === 'suspended') {
      try { _ctx.resume(); } catch (_) {}
    }
    return _ctx;
  }

  function _isMuted() {
    return typeof soundMuted !== 'undefined' && !!soundMuted;
  }

  function _masterGain() {
    return Math.max(0, Math.min(1, (_cfg.volume || 0) / 100));
  }

  function normalize(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const pack = PACKS.includes(src.pack) ? src.pack : DEFAULTS.pack;
    const volNum = parseInt(src.volume, 10);
    const volume = isNaN(volNum) ? DEFAULTS.volume : Math.max(0, Math.min(100, volNum));
    const events = { ...DEFAULTS.events };
    if (src.events && typeof src.events === 'object') {
      EVENTS.forEach(ev => {
        const v = src.events[ev];
        if (v === 'pack' || v === 'off' || PACKS.includes(v)) {
          events[ev] = v;
        }
      });
    }
    return {
      pack,
      volume,
      warningTick: src.warningTick !== false,
      events
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      _cfg = raw ? normalize(JSON.parse(raw)) : JSON.parse(JSON.stringify(DEFAULTS));
    } catch (_) {
      _cfg = JSON.parse(JSON.stringify(DEFAULTS));
    }
    return get();
  }

  function save(next) {
    _cfg = normalize(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_cfg)); } catch (_) {}
    return get();
  }

  function get() {
    return JSON.parse(JSON.stringify(_cfg));
  }

  function _tone(ctx, freq, startOffset, duration, type, peakGain, endFreq) {
    const vol = _masterGain();
    if (vol <= 0) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type || 'sine';
    const t0 = ctx.currentTime + (startOffset || 0);
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    const g = Math.max(0.0005, (peakGain || 0.2) * vol);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(g, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function _playPackEvent(ctx, pack, eventName) {
    if (pack === 'off') return;
    if (pack === 'arcade') {
      switch (eventName) {
        case 'good':
          _tone(ctx, 523.25, 0, 0.09, 'square', 0.14);
          _tone(ctx, 659.25, 0.08, 0.09, 'square', 0.14);
          _tone(ctx, 783.99, 0.16, 0.16, 'square', 0.16);
          break;
        case 'bad':
          _tone(ctx, 200, 0, 0.15, 'sawtooth', 0.12, 130);
          _tone(ctx, 140, 0.14, 0.22, 'sawtooth', 0.12, 95);
          break;
        case 'clue':
          _tone(ctx, 587.33, 0, 0.07, 'square', 0.11);
          _tone(ctx, 880, 0.07, 0.11, 'square', 0.11);
          break;
        case 'streak':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.06, 0.12, 'square', 0.14));
          break;
        case 'penalty':
          _tone(ctx, 310, 0, 0.12, 'triangle', 0.14, 210);
          break;
        case 'turn':
          _tone(ctx, 440, 0, 0.07, 'square', 0.09);
          _tone(ctx, 554.37, 0.06, 0.08, 'square', 0.09);
          break;
        case 'countdown':
          _tone(ctx, 880, 0, 0.12, 'square', 0.12);
          break;
        case 'countdownGo':
          [523.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.07, 0.2, 'square', 0.15));
          break;
        case 'victory':
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => _tone(ctx, f, i * 0.09, 0.26, 'square', 0.15));
          break;
        case 'tick':
          _tone(ctx, 1050, 0, 0.04, 'square', 0.06);
          break;
      }
      return;
    }

    if (pack === 'quizshow') {
      switch (eventName) {
        case 'good':
          _tone(ctx, 587.33, 0, 0.14, 'triangle', 0.22);
          _tone(ctx, 880, 0.1, 0.28, 'triangle', 0.24);
          break;
        case 'bad':
          _tone(ctx, 165, 0, 0.25, 'sawtooth', 0.14);
          _tone(ctx, 155, 0.02, 0.28, 'triangle', 0.16);
          break;
        case 'clue':
          _tone(ctx, 698.46, 0, 0.1, 'sine', 0.18);
          _tone(ctx, 1046.5, 0.09, 0.16, 'sine', 0.16);
          break;
        case 'streak':
          [440, 554.37, 659.25, 880].forEach((f, i) => _tone(ctx, f, i * 0.07, 0.2, 'triangle', 0.2));
          break;
        case 'penalty':
          _tone(ctx, 240, 0, 0.18, 'sawtooth', 0.11, 160);
          break;
        case 'turn':
          _tone(ctx, 523.25, 0, 0.08, 'triangle', 0.14);
          _tone(ctx, 659.25, 0.07, 0.12, 'triangle', 0.14);
          break;
        case 'countdown':
          _tone(ctx, 784, 0, 0.15, 'triangle', 0.18);
          break;
        case 'countdownGo':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.06, 0.26, 'triangle', 0.2));
          break;
        case 'victory':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.11, 0.35, 'triangle', 0.22));
          _tone(ctx, 1046.5, 0.45, 0.5, 'sine', 0.22);
          break;
        case 'tick':
          _tone(ctx, 920, 0, 0.05, 'triangle', 0.08);
          break;
      }
      return;
    }

    if (pack === 'minimal') {
      switch (eventName) {
        case 'good':
          _tone(ctx, 660, 0, 0.14, 'sine', 0.14);
          _tone(ctx, 880, 0.08, 0.16, 'sine', 0.12);
          break;
        case 'bad':
          _tone(ctx, 220, 0, 0.14, 'sine', 0.11, 180);
          break;
        case 'clue':
          _tone(ctx, 587.33, 0, 0.1, 'sine', 0.1);
          break;
        case 'streak':
          _tone(ctx, 660, 0, 0.1, 'sine', 0.12);
          _tone(ctx, 990, 0.08, 0.16, 'sine', 0.14);
          break;
        case 'penalty':
          _tone(ctx, 280, 0, 0.1, 'sine', 0.09);
          break;
        case 'turn':
          _tone(ctx, 520, 0, 0.06, 'sine', 0.08);
          break;
        case 'countdown':
          _tone(ctx, 740, 0, 0.08, 'sine', 0.1);
          break;
        case 'countdownGo':
          _tone(ctx, 880, 0, 0.18, 'sine', 0.14);
          break;
        case 'victory':
          [523.25, 659.25, 783.99].forEach((f, i) => _tone(ctx, f, i * 0.1, 0.22, 'sine', 0.14));
          break;
        case 'tick':
          _tone(ctx, 800, 0, 0.03, 'sine', 0.05);
          break;
      }
      return;
    }

    // Default: 'chime' (warm classroom bell)
    switch (eventName) {
      case 'good':
        _tone(ctx, 523.25, 0, 0.16, 'sine', 0.2);
        _tone(ctx, 659.25, 0.09, 0.18, 'sine', 0.2);
        _tone(ctx, 783.99, 0.18, 0.26, 'sine', 0.22);
        break;
      case 'bad':
        _tone(ctx, 220, 0, 0.16, 'triangle', 0.11, 170);
        _tone(ctx, 155, 0.12, 0.22, 'triangle', 0.1, 125);
        break;
      case 'clue':
        _tone(ctx, 659.25, 0, 0.14, 'sine', 0.14);
        _tone(ctx, 987.77, 0.08, 0.18, 'sine', 0.12);
        break;
      case 'streak':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.08, 0.22, 'sine', 0.18));
        break;
      case 'penalty':
        _tone(ctx, 300, 0, 0.14, 'triangle', 0.1, 220);
        break;
      case 'turn':
        _tone(ctx, 440, 0, 0.09, 'sine', 0.11);
        _tone(ctx, 587.33, 0.07, 0.13, 'sine', 0.11);
        break;
      case 'countdown':
        _tone(ctx, 880, 0, 0.16, 'sine', 0.18);
        break;
      case 'countdownGo':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => _tone(ctx, f, i * 0.08, 0.26, 'sine', 0.18));
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => _tone(ctx, f, i * 0.1, 0.34, 'sine', 0.19));
        break;
      case 'tick':
        _tone(ctx, 880, 0, 0.04, 'sine', 0.06);
        break;
    }
  }

  function play(eventName, overridePack) {
    if (_isMuted()) return;
    if (_masterGain() <= 0) return;
    const baseKey = eventName === 'countdownGo' ? 'countdown' : (eventName === 'tick' ? 'countdown' : eventName);
    const mapped = overridePack || (_cfg.events && _cfg.events[baseKey]) || 'pack';
    if (mapped === 'off') return;
    const pack = mapped === 'pack' ? _cfg.pack : mapped;
    if (pack === 'off') return;
    try {
      const ctx = _getCtx();
      if (!ctx) return;
      _playPackEvent(ctx, pack, eventName);
    } catch (_) {}
  }

  function playWarningTick() {
    if (!_cfg.warningTick) return;
    play('tick');
  }

  load();

  window.ltAudioFx = {
    PACKS: PACKS.slice(),
    EVENTS: EVENTS.slice(),
    DEFAULTS: JSON.parse(JSON.stringify(DEFAULTS)),
    load,
    save,
    get,
    play,
    playWarningTick
  };
})();
