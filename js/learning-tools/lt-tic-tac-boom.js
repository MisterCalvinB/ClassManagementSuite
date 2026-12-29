// ================================================================
// GAME: TIC-TAC-BOOM (RANDOM BOMB TIMER, TEAM LOSS TRACKER & PROMPTS)
// ================================================================
(function (global) {
  'use strict';

  const SOUND_STORAGE_KEY = 'cmt-lt-ttb-sounds';
  const PROMPT_CFG_KEY = 'cmt-lt-ttb-prompt-cfg';
  const DECKS_STORAGE_KEY = 'cmt-lt-ttb-decks';
  const MAX_CUSTOM_SOUND_BYTES = 1.5 * 1024 * 1024; // ~1.5 MB per file
  const TEAM_COLORS_FALLBACK = ['#5b8fcc', '#c96b6b', '#6abf8e', '#e2c96e', '#8b7cc2', '#d48c5c'];
  const TEAM_NAMES_FALLBACK = ['Team A', 'Team B', 'Team C', 'Team D', 'Team E', 'Team F'];

  const CURATED_SYLLABLES = [
    'IN', 'ER', 'AT', 'ON', 'AN', 'EN', 'AR', 'TI', 'TE', 'AL',
    'ST', 'RE', 'PR', 'CH', 'SH', 'TH', 'PL', 'TR', 'GR', 'BL',
    'CON', 'PRO', 'ING', 'ION', 'ENT', 'ATE', 'STR', 'OUT', 'PRE',
    'MAN', 'CAR', 'PAR', 'TER', 'DER', 'FOR', 'COM', 'DIS', 'VER',
    'MIN', 'TAL', 'BAR', 'MAR', 'CAL', 'PER', 'SEN', 'MEN', 'TAN',
    'ACT', 'ART', 'EST', 'IST', 'ORT', 'URE', 'BLE', 'TLE', 'PLE'
  ];

  const DEFAULT_PROMPT_CFG = {
    mode: 'syllable', // 'syllable' | 'manual' | 'deck' | 'letter' | 'none'
    syllableRule: 'any', // 'any' | 'starts' | 'contains' | 'ends'
    cardTitle: '',
    fontSize: 'xl', // 'normal' | 'large' | 'xl'
    align: 'center', // 'left' | 'center'
    accent: 'amber', // 'neutral' | 'amber' | 'sage' | 'slate' | 'violet' | 'rose'
    masked: false,
    hideHint: false,
    fields: {
      word: true,
      pos: true,
      level: true,
      definition: true,
      example: false,
      translation: false,
      ipa: false,
      synonyms: false,
      theme: true
    }
  };

  const DEFAULT_SOUND_CFG = {
    tickId: 'classic',
    boomId: 'classic',
    customSounds: [] // { id, name, kind: 'tick'|'boom', dataUrl }
  };

  const TICK_PRESETS = [
    { id: 'classic', labelKey: 'ttbSoundTickClassic', label: 'Classic Click' },
    { id: 'clockwork', labelKey: 'ttbSoundTickClockwork', label: 'Clockwork' },
    { id: 'sonar', labelKey: 'ttbSoundTickSonar', label: 'Sonar Beep' },
    { id: 'woodblock', labelKey: 'ttbSoundTickWoodblock', label: 'Woodblock' },
    { id: 'silent', labelKey: 'ttbSoundSilent', label: 'Silent' }
  ];

  const BOOM_PRESETS = [
    { id: 'classic', labelKey: 'ttbSoundBoomClassic', label: 'Classic Boom' },
    { id: 'buzzer', labelKey: 'ttbSoundBoomBuzzer', label: 'Buzzer' },
    { id: 'gong', labelKey: 'ttbSoundBoomGong', label: 'Gong' },
    { id: 'airhorn', labelKey: 'ttbSoundBoomAirhorn', label: 'Air Horn' },
    { id: 'silent', labelKey: 'ttbSoundSilent', label: 'Silent' }
  ];

  const state = {
    phase: 'idle', // 'idle' | 'running' | 'paused' | 'boom'
    minSec: 10,
    maxSec: 45,
    hideCountdown: true,
    roundNumber: 1,
    secretDurationMs: 0,
    elapsedMs: 0,
    lastFrameAt: 0,
    tickTimeoutId: null,
    rafId: null,
    tickPulseTimeoutId: null,
    tickFlip: false,
    soundCfg: _loadSoundCfg(),
    audioCache: new Map(), // id -> HTMLAudioElement
    promptCfg: _loadPromptCfg(),
    decks: _loadDecks(),
    activeDeckId: '',
    deckQueue: [],
    currentWordObj: null,
    currentPrompt: null, // { text, hint?, meta? }
    manualPromptText: '',
    manualHintText: '',
    hintRevealed: false,
    pendingMarks: new Map(), // teamIdx -> Set<studentKey>
    pendingTeamLosses: new Map(), // teamIdx -> number
    teamLosses: new Map(), // teamIdx -> number
    studentLosses: new Map(), // studentKey -> number
    history: [], // { round, durationSec, prompt, lost: [...], snapshot }
    selectedClassGroup: '',
    aiDraftItems: [],
    aiBusy: false,
    initialized: false
  };

  function _tr(key, fallback, vars) {
    let out = fallback || key;
    if (typeof global.t === 'function') {
      const res = global.t(key);
      if (res && res !== key) out = res;
    }
    if (vars && out) {
      Object.keys(vars).forEach(k => {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _uid(prefix) {
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        return prefix + '-' + global.crypto.randomUUID().slice(0, 8);
      }
    } catch (_) {}
    return prefix + '-' + Math.random().toString(36).slice(2, 10);
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  // -------------------- Persistence --------------------

  function _loadSoundCfg() {
    try {
      const raw = localStorage.getItem(SOUND_STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SOUND_CFG));
      const parsed = JSON.parse(raw);
      return {
        tickId: String(parsed.tickId || 'classic'),
        boomId: String(parsed.boomId || 'classic'),
        customSounds: Array.isArray(parsed.customSounds)
          ? parsed.customSounds.filter(s => s && s.id && s.name && s.dataUrl && (s.kind === 'tick' || s.kind === 'boom'))
          : []
      };
    } catch (_) {
      return JSON.parse(JSON.stringify(DEFAULT_SOUND_CFG));
    }
  }

  function _saveSoundCfg() {
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(state.soundCfg));
      return true;
    } catch (_) {
      _toast(_tr('ttbSoundStorageFull', 'Could not save custom sound: browser storage is full.'), true);
      return false;
    }
  }

  function _loadPromptCfg() {
    try {
      const raw = localStorage.getItem(PROMPT_CFG_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_PROMPT_CFG));
      const parsed = JSON.parse(raw);
      const modes = ['syllable', 'manual', 'deck', 'letter', 'none'];
      const rules = ['any', 'starts', 'contains', 'ends'];
      return {
        mode: modes.includes(parsed.mode) ? parsed.mode : 'syllable',
        syllableRule: rules.includes(parsed.syllableRule) ? parsed.syllableRule : 'any',
        cardTitle: String(parsed.cardTitle || ''),
        fontSize: ['normal', 'large', 'xl'].includes(parsed.fontSize) ? parsed.fontSize : 'xl',
        align: ['left', 'center'].includes(parsed.align) ? parsed.align : 'center',
        accent: ['neutral', 'amber', 'sage', 'slate', 'violet', 'rose'].includes(parsed.accent) ? parsed.accent : 'amber',
        masked: !!parsed.masked,
        hideHint: !!parsed.hideHint,
        fields: Object.assign({}, DEFAULT_PROMPT_CFG.fields, (parsed.fields && typeof parsed.fields === 'object') ? parsed.fields : {})
      };
    } catch (_) {
      return JSON.parse(JSON.stringify(DEFAULT_PROMPT_CFG));
    }
  }

  function _savePromptCfg() {
    try { localStorage.setItem(PROMPT_CFG_KEY, JSON.stringify(state.promptCfg)); } catch (_) {}
  }

  function _loadDecks() {
    try {
      const raw = localStorage.getItem(DECKS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(d => d && d.id && d.name && Array.isArray(d.items)) : [];
    } catch (_) {
      return [];
    }
  }

  function _saveDecks() {
    try { localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(state.decks)); } catch (_) {}
  }

  // -------------------- Audio Engine --------------------

  function _isMuted() {
    return typeof soundMuted !== 'undefined' && !!soundMuted;
  }

  function _getVolume() {
    try {
      if (global.ltAudioFx && typeof global.ltAudioFx.get === 'function') {
        const cfg = global.ltAudioFx.get();
        if (cfg && typeof cfg.volume === 'number') {
          return Math.max(0, Math.min(1, cfg.volume / 100));
        }
      }
    } catch (_) {}
    return 0.75;
  }

  let _fallbackCtx = null;
  function _getAudioCtx() {
    if (typeof global.getAudioCtx === 'function') {
      try { return global.getAudioCtx(); } catch (_) {}
    }
    if (typeof global.getAudioContext === 'function') {
      try { return global.getAudioContext(); } catch (_) {}
    }
    if (!_fallbackCtx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (AC) _fallbackCtx = new AC();
    }
    if (_fallbackCtx && _fallbackCtx.state === 'suspended') {
      try { _fallbackCtx.resume(); } catch (_) {}
    }
    return _fallbackCtx;
  }

  function _tone(ctx, freq, startOffset, duration, type, peakGain, endFreq) {
    const vol = _getVolume();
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
    gain.gain.linearRampToValueAtTime(g, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function _noiseBurst(ctx, duration, peakGain, filterFreq) {
    const vol = _getVolume();
    if (vol <= 0) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.35));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq || 650, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, peakGain * vol), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime);
  }

  function _playCustomSound(soundId) {
    const entry = state.soundCfg.customSounds.find(s => s.id === soundId);
    if (!entry) return false;
    try {
      let audio = state.audioCache.get(soundId);
      if (!audio) {
        audio = new Audio(entry.dataUrl);
        audio.preload = 'auto';
        state.audioCache.set(soundId, audio);
      }
      const vol = _getVolume();
      if (vol <= 0) return true;
      audio.pause();
      audio.currentTime = 0;
      audio.volume = vol;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function _playTickSound(overrideId) {
    if (_isMuted()) return;
    const id = overrideId || state.soundCfg.tickId || 'classic';
    if (id === 'silent') return;
    if (id.startsWith('custom:')) {
      if (_playCustomSound(id)) return;
    }
    try {
      const ctx = _getAudioCtx();
      if (!ctx) return;
      state.tickFlip = !state.tickFlip;
      const alt = state.tickFlip ? 1.12 : 1.0;
      if (id === 'clockwork') {
        _tone(ctx, 1180 * alt, 0, 0.028, 'triangle', 0.16, 480);
      } else if (id === 'sonar') {
        _tone(ctx, 880 * alt, 0, 0.09, 'sine', 0.13);
      } else if (id === 'woodblock') {
        _tone(ctx, 640 * alt, 0, 0.045, 'sine', 0.22, 340);
      } else {
        _tone(ctx, 960 * alt, 0, 0.032, 'square', 0.08, 620);
      }
    } catch (_) {}
  }

  function _playBoomSound(overrideId) {
    if (_isMuted()) return;
    const id = overrideId || state.soundCfg.boomId || 'classic';
    if (id === 'silent') return;
    if (id.startsWith('custom:')) {
      if (_playCustomSound(id)) return;
    }
    try {
      const ctx = _getAudioCtx();
      if (!ctx) return;
      if (id === 'buzzer') {
        _tone(ctx, 180, 0, 0.55, 'sawtooth', 0.18, 130);
        _tone(ctx, 196, 0, 0.55, 'square', 0.1, 145);
      } else if (id === 'gong') {
        _tone(ctx, 140, 0, 1.3, 'sine', 0.28, 92);
        _tone(ctx, 210, 0, 1.1, 'triangle', 0.12, 185);
        _noiseBurst(ctx, 0.22, 0.12, 900);
      } else if (id === 'airhorn') {
        _tone(ctx, 415, 0, 0.55, 'sawtooth', 0.14);
        _tone(ctx, 523, 0, 0.55, 'sawtooth', 0.13);
        _tone(ctx, 622, 0, 0.55, 'triangle', 0.12);
      } else {
        _noiseBurst(ctx, 0.72, 0.36, 820);
        _tone(ctx, 130, 0, 0.65, 'sine', 0.34, 34);
        _tone(ctx, 92, 0.05, 0.45, 'sawtooth', 0.12, 28);
      }
    } catch (_) {}
  }

  // -------------------- Timer Engine --------------------

  function _readTimerRange() {
    const minEl = document.getElementById('ttb-min-sec');
    const maxEl = document.getElementById('ttb-max-sec');
    let minVal = parseInt(minEl && minEl.value, 10);
    let maxVal = parseInt(maxEl && maxEl.value, 10);
    if (isNaN(minVal) || minVal < 2) minVal = 2;
    if (minVal > 300) minVal = 300;
    if (isNaN(maxVal) || maxVal < minVal) maxVal = Math.max(minVal, 10);
    if (maxVal > 600) maxVal = 600;
    state.minSec = minVal;
    state.maxSec = maxVal;
    if (minEl) minEl.value = String(minVal);
    if (maxEl) maxEl.value = String(maxVal);
  }

  function _clearTimers() {
    if (state.tickTimeoutId != null) {
      clearTimeout(state.tickTimeoutId);
      state.tickTimeoutId = null;
    }
    if (state.rafId != null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    if (state.tickPulseTimeoutId != null) {
      clearTimeout(state.tickPulseTimeoutId);
      state.tickPulseTimeoutId = null;
    }
  }

  function _pulseVisualTick(progress) {
    const stage = document.getElementById('ttb-stage');
    if (!stage) return;
    stage.classList.remove('is-tick');
    // Restart animation cleanly on next frame without layout thrash
    if (state.tickPulseTimeoutId != null) clearTimeout(state.tickPulseTimeoutId);
    requestAnimationFrame(() => {
      stage.classList.add('is-tick');
      stage.classList.toggle('is-urgent', progress >= 0.7);
      const ms = Math.max(90, Math.round(240 - progress * 120));
      state.tickPulseTimeoutId = setTimeout(() => {
        stage.classList.remove('is-tick');
      }, ms);
    });
  }

  function _scheduleNextTick() {
    if (state.phase !== 'running') return;
    const progress = state.secretDurationMs > 0 ? Math.min(1, state.elapsedMs / state.secretDurationMs) : 0;
    const intervalMs = Math.round(900 - progress * 750); // 900ms -> 150ms
    const remainingMs = Math.max(0, state.secretDurationMs - state.elapsedMs);
    if (remainingMs <= 0) {
      _triggerBoom();
      return;
    }
    const wait = Math.max(120, Math.min(intervalMs, remainingMs));
    state.tickTimeoutId = setTimeout(() => {
      if (state.phase !== 'running') return;
      const p = state.secretDurationMs > 0 ? Math.min(1, state.elapsedMs / state.secretDurationMs) : 0;
      _playTickSound();
      _pulseVisualTick(p);
      _scheduleNextTick();
    }, wait);
  }

  function _updateStageVisuals() {
    const stage = document.getElementById('ttb-stage');
    const readout = document.getElementById('ttb-timer-readout');
    const fuseArc = document.getElementById('ttb-fuse-arc');
    const badge = document.getElementById('ttb-status-badge');
    const progress = state.secretDurationMs > 0 ? Math.min(1, state.elapsedMs / state.secretDurationMs) : 0;

    if (stage) {
      stage.classList.toggle('is-running', state.phase === 'running');
      stage.classList.toggle('is-paused', state.phase === 'paused');
      stage.classList.toggle('is-boom', state.phase === 'boom');
      stage.classList.toggle('is-urgent', state.phase === 'running' && progress >= 0.7);
    }

    if (fuseArc) {
      const circ = 283; // 2 * pi * 45
      fuseArc.style.strokeDashoffset = String(Math.round(circ * progress));
    }

    if (readout) {
      if (state.phase === 'boom') {
        readout.textContent = _tr('ttbBoomWord', 'BOOM!');
      } else if (state.phase === 'idle') {
        readout.textContent = `${state.minSec}-${state.maxSec}s`;
      } else if (state.hideCountdown) {
        readout.textContent = state.phase === 'paused' ? _tr('ttbPausedLabel', 'PAUSED') : '•••';
      } else {
        const rem = Math.max(0, (state.secretDurationMs - state.elapsedMs) / 1000);
        readout.textContent = rem.toFixed(1) + 's';
      }
    }

    if (badge) {
      if (state.phase === 'running') badge.textContent = _tr('ttbPhaseRunning', 'Ticking...');
      else if (state.phase === 'paused') badge.textContent = _tr('ttbPhasePaused', 'Paused');
      else if (state.phase === 'boom') badge.textContent = _tr('ttbPhaseBoom', 'BOOM! Mark who lost below');
      else badge.textContent = _tr('ttbPhaseReady', 'Ready — Round {n}', { n: state.roundNumber });
    }

    const startBtn = document.getElementById('ttb-start-btn');
    const pauseBtn = document.getElementById('ttb-pause-btn');
    const stopBtn = document.getElementById('ttb-stop-btn');
    const boomNowBtn = document.getElementById('ttb-boom-now-btn');

    if (startBtn) {
      startBtn.classList.toggle('hidden', state.phase === 'running');
      const lbl = state.phase === 'paused'
        ? _tr('ttbResumeBtn', 'Resume')
        : (state.phase === 'boom' ? _tr('ttbNextRoundBtn', 'Next Round') : _tr('ttbStartBtn', 'Start Bomb'));
      const span = startBtn.querySelector('span');
      if (span) span.textContent = lbl;
    }
    if (pauseBtn) pauseBtn.classList.toggle('hidden', state.phase !== 'running');
    if (stopBtn) stopBtn.classList.toggle('hidden', state.phase === 'idle' || state.phase === 'boom');
    if (boomNowBtn) boomNowBtn.classList.toggle('hidden', state.phase !== 'running' && state.phase !== 'paused');
  }

  function _rafLoop(now) {
    if (state.phase !== 'running') return;
    if (state.lastFrameAt) {
      state.elapsedMs += Math.max(0, now - state.lastFrameAt);
    }
    state.lastFrameAt = now;
    if (state.elapsedMs >= state.secretDurationMs) {
      state.elapsedMs = state.secretDurationMs;
      _triggerBoom();
      return;
    }
    _updateStageVisuals();
    state.rafId = requestAnimationFrame(_rafLoop);
  }

  function _ensurePromptReadyForStart() {
    const mode = state.promptCfg.mode;
    if (mode === 'none') return true;
    if (mode === 'manual') {
      const inp = document.getElementById('ttb-manual-input');
      const val = inp ? inp.value.trim() : state.manualPromptText.trim();
      state.manualPromptText = val;
      if (!val) {
        _toast(_tr('ttbManualRequiredToast', 'Enter a manual prompt first, or switch prompt mode.'), true);
        if (inp) inp.focus();
        return false;
      }
      state.currentPrompt = { text: val, hint: state.manualHintText.trim() };
      return true;
    }
    if (mode === 'deck') {
      if (!state.currentPrompt || !state.currentPrompt.text) {
        drawNewPrompt();
      }
      if (!state.currentPrompt || !state.currentPrompt.text) {
        _toast(_tr('ttbEmptyDeckToast', 'No prompts in the selected deck. Add prompts, generate with AI, or switch mode.'), true);
        return false;
      }
      return true;
    }
    if (mode === 'syllable' || mode === 'letter') {
      if (!state.currentPrompt || !state.currentPrompt.text) {
        drawNewPrompt();
      }
      return true;
    }
    return true;
  }

  function startOrResume() {
    if (state.phase === 'running') return;
    if (state.phase === 'paused') {
      state.phase = 'running';
      state.lastFrameAt = performance.now();
      _playTickSound();
      _pulseVisualTick(state.secretDurationMs > 0 ? state.elapsedMs / state.secretDurationMs : 0);
      _updateStageVisuals();
      _scheduleNextTick();
      state.rafId = requestAnimationFrame(_rafLoop);
      return;
    }
    if (state.phase === 'boom') {
      nextRound(true);
      return;
    }
    _readTimerRange();
    if (!_ensurePromptReadyForStart()) return;
    const span = Math.max(0, state.maxSec - state.minSec);
    state.secretDurationMs = Math.round((state.minSec + Math.random() * span) * 1000);
    state.elapsedMs = 0;
    state.lastFrameAt = performance.now();
    state.phase = 'running';
    _playTickSound();
    _pulseVisualTick(0);
    _updateStageVisuals();
    _scheduleNextTick();
    state.rafId = requestAnimationFrame(_rafLoop);
  }

  function pauseTimer() {
    if (state.phase !== 'running') return;
    _clearTimers();
    state.phase = 'paused';
    _updateStageVisuals();
  }

  function stopTimer() {
    _clearTimers();
    state.phase = 'idle';
    state.elapsedMs = 0;
    state.secretDurationMs = 0;
    _updateStageVisuals();
  }

  function _triggerBoom() {
    _clearTimers();
    state.phase = 'boom';
    _playBoomSound();
    _updateStageVisuals();
    const grid = document.getElementById('ttb-teams-grid');
    if (grid) {
      grid.classList.add('is-mark-prompt');
    }
  }

  // -------------------- Prompt Cards --------------------

  function _pickSyllablePrompt() {
    const rulePref = state.promptCfg.syllableRule || 'any';
    const ruleChoices = ['starts', 'contains', 'ends'];
    const posRule = rulePref === 'any'
      ? ruleChoices[Math.floor(Math.random() * ruleChoices.length)]
      : rulePref;
    const text = CURATED_SYLLABLES[Math.floor(Math.random() * CURATED_SYLLABLES.length)];
    return { text, posRule, isSyllable: true };
  }

  function drawNewPrompt() {
    const mode = state.promptCfg.mode;
    state.hintRevealed = false;
    if (mode === 'none') {
      state.currentPrompt = null;
      state.currentWordObj = null;
      _renderPromptCard();
      return;
    }
    if (mode === 'manual') {
      _renderPromptCard();
      return;
    }
    if (mode === 'syllable') {
      state.currentWordObj = null;
      state.currentPrompt = _pickSyllablePrompt();
      _renderPromptCard();
      return;
    }
    if (mode === 'letter') {
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const ch = letters[Math.floor(Math.random() * letters.length)];
      state.currentWordObj = null;
      state.currentPrompt = { text: ch, hint: '' };
      _renderPromptCard();
      return;
    }
    if (mode === 'deck') {
      const deck = state.decks.find(d => d.id === state.activeDeckId) || state.decks[0];
      if (!deck || !deck.items.length) {
        state.currentPrompt = null;
        state.currentWordObj = null;
        _renderPromptCard();
        return;
      }
      state.activeDeckId = deck.id;
      if (!state.deckQueue.length) {
        state.deckQueue = deck.items.map((_, i) => i);
        for (let i = state.deckQueue.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = state.deckQueue[i];
          state.deckQueue[i] = state.deckQueue[j];
          state.deckQueue[j] = tmp;
        }
      }
      const nextIdx = state.deckQueue.pop();
      const item = deck.items[nextIdx] || deck.items[0];
      state.currentWordObj = null;
      state.currentPrompt = { text: String(item.text || ''), hint: String(item.hint || '') };
      _renderPromptCard();
      return;
    }
    // Fallback to syllable mode
    state.promptCfg.mode = 'syllable';
    state.currentWordObj = null;
    state.currentPrompt = _pickSyllablePrompt();
    _renderPromptCard();
  }

  function _renderPromptCard() {
    const card = document.getElementById('ttb-prompt-card');
    if (!card) return;
    const cfg = state.promptCfg;
    const mode = cfg.mode;

    card.classList.toggle('hidden', mode === 'none');
    card.dataset.fontSize = cfg.fontSize;
    card.dataset.align = cfg.align;
    card.dataset.accent = cfg.accent;
    card.classList.toggle('is-masked', !!cfg.masked);

    document.querySelectorAll('#ttb-prompt-modes .ttb-mode-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    const body = document.getElementById('ttb-prompt-body');
    const manualWrap = document.getElementById('ttb-manual-wrap');
    const deckBar = document.getElementById('ttb-deck-bar');
    const sylBar = document.getElementById('ttb-syllable-bar');
    const newBtn = document.getElementById('ttb-new-prompt-btn');
    const titleEl = document.getElementById('ttb-prompt-card-title');
    const maskBtn = document.getElementById('ttb-prompt-mask-btn');

    if (titleEl) {
      const defTitle = mode === 'syllable'
        ? _tr('ttbPromptTitleSyllable', 'Say a word with this syllable:')
        : (mode === 'letter'
          ? _tr('ttbPromptTitleLetter', 'Starting letter:')
          : (mode === 'manual' ? _tr('ttbPromptTitleManual', 'Prompt:') : _tr('ttbPromptTitleDefault', 'Prompt Card')));
      titleEl.textContent = cfg.cardTitle || defTitle;
    }
    if (maskBtn) {
      maskBtn.textContent = cfg.masked ? _tr('ttbShowCard', 'Show') : _tr('ttbHideCard', 'Mask');
    }
    if (manualWrap) manualWrap.classList.toggle('hidden', mode !== 'manual');
    if (deckBar) deckBar.classList.toggle('hidden', mode !== 'deck');
    if (sylBar) sylBar.classList.toggle('hidden', mode !== 'syllable');
    if (newBtn) newBtn.classList.toggle('hidden', mode === 'manual' || mode === 'none');

    if (mode === 'deck') _renderDeckSelector();

    if (!body) return;
    if (mode === 'manual') {
      body.classList.add('hidden');
      return;
    }
    body.classList.remove('hidden');

    if (cfg.masked) {
      body.innerHTML = `<div class="ttb-prompt-masked">${_esc(_tr('ttbMaskedHint', 'Prompt hidden — click Show to reveal'))}</div>`;
      return;
    }

    const p = state.currentPrompt;
    if (!p || !p.text) {
      const msg = mode === 'deck'
        ? _tr('ttbEmptyDeckHint', 'No custom deck yet. Click Customize to create one, or use AI Generate.')
        : _tr('ttbEmptyBankHint', 'No words match your filters. Adjust filters above, switch to Manual, or use AI Generate.');
      body.innerHTML = `<div class="ttb-prompt-empty">${_esc(msg)}</div>`;
      return;
    }

    const f = cfg.fields;
    let html = '';
    if (mode === 'syllable' && p.posRule) {
      const ruleLabel = p.posRule === 'starts'
        ? _tr('ttbRuleStarts', 'Starts with')
        : (p.posRule === 'ends' ? _tr('ttbRuleEnds', 'Ends with') : _tr('ttbRuleContains', 'Contains'));
      html += `<div class="ttb-syllable-rule-badge">${_esc(ruleLabel)}</div>`;
    }
    if (f.word !== false) {
      html += `<div class="ttb-prompt-word${mode === 'syllable' ? ' is-syllable' : ''}">${_esc(p.text)}</div>`;
    }
    const badges = [];
    if (f.pos && p.pos) badges.push(`<span class="ttb-prompt-badge">${_esc(p.pos)}</span>`);
    if (f.level && p.level) badges.push(`<span class="ttb-prompt-badge ttb-badge-level">${_esc(p.level)}</span>`);
    if (f.theme && p.theme) badges.push(`<span class="ttb-prompt-badge ttb-badge-theme">${_esc(p.theme)}</span>`);
    if (f.ipa && p.ipa) badges.push(`<span class="ttb-prompt-badge ttb-badge-ipa">${_esc(p.ipa)}</span>`);
    if (badges.length) {
      html += `<div class="ttb-prompt-badges">${badges.join('')}</div>`;
    }

    const hintParts = [];
    if (mode === 'deck' && p.hint) hintParts.push(`<div class="ttb-prompt-def">${_esc(p.hint)}</div>`);
    if (f.definition && p.definition) hintParts.push(`<div class="ttb-prompt-def">${_esc(p.definition)}</div>`);
    if (f.example && p.example) hintParts.push(`<div class="ttb-prompt-extra"><em>${_esc(p.example)}</em></div>`);
    if (f.translation && p.translation) hintParts.push(`<div class="ttb-prompt-extra">${_esc(_tr('ttbFieldTranslation', 'Translation'))}: ${_esc(p.translation)}</div>`);
    if (f.synonyms && p.synonyms) hintParts.push(`<div class="ttb-prompt-extra">${_esc(_tr('ttbFieldSynonyms', 'Synonyms'))}: ${_esc(p.synonyms)}</div>`);

    if (hintParts.length) {
      if (cfg.hideHint && !state.hintRevealed) {
        html += `<button type="button" class="action-btn btn-grey ttb-peek-btn" data-ttb-action="reveal-hint">${_esc(_tr('ttbRevealHint', 'Show Hint'))}</button>`;
      } else {
        html += `<div class="ttb-prompt-hints">${hintParts.join('')}</div>`;
      }
    }
    body.innerHTML = html;
  }

  function _renderDeckSelector() {
    const sel = document.getElementById('ttb-deck-select');
    if (!sel) return;
    const prev = state.activeDeckId;
    if (!state.decks.length) {
      sel.innerHTML = `<option value="">${_esc(_tr('ttbNoDecksOption', 'No saved decks'))}</option>`;
      return;
    }
    sel.innerHTML = state.decks.map(d =>
      `<option value="${_esc(d.id)}"${d.id === prev ? ' selected' : ''}>${_esc(d.name)} (${d.items.length})</option>`
    ).join('');
  }

  function _syncCustomPanelControls() {
    const cfg = state.promptCfg;
    const titleInp = document.getElementById('ttb-custom-title');
    if (titleInp) titleInp.value = cfg.cardTitle || '';
    const fontSel = document.getElementById('ttb-custom-font');
    if (fontSel) fontSel.value = cfg.fontSize;
    const alignSel = document.getElementById('ttb-custom-align');
    if (alignSel) alignSel.value = cfg.align;
    const accentSel = document.getElementById('ttb-custom-accent');
    if (accentSel) accentSel.value = cfg.accent;
    const hideHintChk = document.getElementById('ttb-custom-hide-hint');
    if (hideHintChk) hideHintChk.checked = !!cfg.hideHint;
    const sylRuleSel = document.getElementById('ttb-syllable-rule');
    if (sylRuleSel) sylRuleSel.value = cfg.syllableRule || 'any';
    Object.keys(DEFAULT_PROMPT_CFG.fields).forEach(k => {
      const chk = document.getElementById('ttb-field-' + k);
      if (chk) chk.checked = !!cfg.fields[k];
    });
  }

  function _parseDeckText(raw) {
    return String(raw || '')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const parts = line.split('|');
        return {
          text: String(parts[0] || '').trim(),
          hint: parts.slice(1).join('|').trim()
        };
      })
      .filter(it => it.text);
  }

  function _saveDeckFromEditor() {
    const nameEl = document.getElementById('ttb-deck-name');
    const textEl = document.getElementById('ttb-deck-textarea');
    const name = nameEl ? nameEl.value.trim() : '';
    const items = _parseDeckText(textEl ? textEl.value : '');
    if (!name) {
      _toast(_tr('ttbDeckNameRequired', 'Please enter a deck name.'), true);
      if (nameEl) nameEl.focus();
      return;
    }
    if (!items.length) {
      _toast(_tr('ttbDeckItemsRequired', 'Add at least one prompt line.'), true);
      if (textEl) textEl.focus();
      return;
    }
    const existing = state.decks.find(d => d.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.items = items;
      state.activeDeckId = existing.id;
    } else {
      const id = _uid('deck');
      state.decks.push({ id, name, items });
      state.activeDeckId = id;
    }
    state.deckQueue = [];
    _saveDecks();
    state.promptCfg.mode = 'deck';
    _savePromptCfg();
    drawNewPrompt();
    _toast(_tr('ttbDeckSavedToast', 'Saved deck "{name}" ({count} prompts).', { name, count: items.length }));
  }

  function _deleteActiveDeck() {
    const idx = state.decks.findIndex(d => d.id === state.activeDeckId);
    if (idx === -1) return;
    state.decks.splice(idx, 1);
    state.activeDeckId = state.decks[0] ? state.decks[0].id : '';
    state.deckQueue = [];
    _saveDecks();
    drawNewPrompt();
  }

  // -------------------- AI Generation --------------------

  async function _generateAiDeck() {
    if (state.aiBusy) return;
    const topicEl = document.getElementById('ttb-ai-topic');
    const levelEl = document.getElementById('ttb-ai-level');
    const styleEl = document.getElementById('ttb-ai-style');
    const countEl = document.getElementById('ttb-ai-count');
    const statusEl = document.getElementById('ttb-ai-status');
    const previewEl = document.getElementById('ttb-ai-preview');

    const topic = topicEl ? topicEl.value.trim() : 'everyday life';
    const level = levelEl ? levelEl.value : 'B1';
    const style = styleEl ? styleEl.value : 'categories';
    const count = Math.max(3, Math.min(30, parseInt(countEl && countEl.value, 10) || 10));

    if (!global.SlmService || typeof global.SlmService.generate !== 'function') {
      if (statusEl) statusEl.textContent = _tr('ttbAiModelNotReady', 'AI model service is not configured. Use AI Studio or create a deck manually.');
      _toast(_tr('ttbAiModelNotReady', 'AI model service is not configured. Use AI Studio or create a deck manually.'), true);
      return;
    }

    state.aiBusy = true;
    if (statusEl) statusEl.textContent = _tr('ttbAiGenerating', 'Generating prompts...');
    try {
      const promptText = `Generate ${count} fast-paced classroom Tic-Tac-Boom prompts (${style}) about "${topic}" at CEFR level ${level}. Output ONLY a JSON array of objects: [{"text":"short prompt","hint":"optional short clue"}].`;
      const res = await global.SlmService.generate({
        system: 'You are a helpful teacher assistant. Output ONLY a valid JSON array, no markdown.',
        prompt: promptText,
        maxTokens: Math.min(1200, 90 * count + 120)
      });
      const rawText = typeof res === 'string' ? res : (res && (res.text || res.output || res.content)) || '';
      const match = String(rawText).match(/\[[\s\S]*\]/);
      if (!match) throw new Error('No JSON array returned');
      const parsed = JSON.parse(match[0]);
      state.aiDraftItems = parsed
        .map(it => ({
          text: String((it && (it.text || it.prompt || it.word)) || '').trim(),
          hint: String((it && (it.hint || it.clue || it.definition)) || '').trim()
        }))
        .filter(it => it.text);
      if (previewEl) {
        previewEl.value = state.aiDraftItems.map(it => it.hint ? `${it.text} | ${it.hint}` : it.text).join('\n');
        previewEl.classList.remove('hidden');
      }
      if (statusEl) statusEl.textContent = _tr('ttbAiReadyCount', 'Generated {count} prompts. Edit below if needed, then load into deck.', { count: state.aiDraftItems.length });
    } catch (err) {
      if (statusEl) statusEl.textContent = _tr('ttbAiError', 'Generation failed: {err}', { err: (err && err.message) || 'Unknown error' });
      _toast(_tr('ttbAiError', 'Generation failed: {err}', { err: (err && err.message) || 'Unknown error' }), true);
    } finally {
      state.aiBusy = false;
    }
  }

  function _loadAiPreviewToDeck() {
    const previewEl = document.getElementById('ttb-ai-preview');
    const topicEl = document.getElementById('ttb-ai-topic');
    const items = _parseDeckText(previewEl ? previewEl.value : '');
    if (!items.length) {
      _toast(_tr('ttbDeckItemsRequired', 'Add at least one prompt line.'), true);
      return;
    }
    const baseName = (topicEl && topicEl.value.trim()) ? `AI: ${topicEl.value.trim()}` : `AI Deck ${state.decks.length + 1}`;
    const id = _uid('deck');
    state.decks.push({ id, name: baseName, items });
    state.activeDeckId = id;
    state.deckQueue = [];
    _saveDecks();
    state.promptCfg.mode = 'deck';
    _savePromptCfg();
    drawNewPrompt();
    _toast(_tr('ttbDeckSavedToast', 'Saved deck "{name}" ({count} prompts).', { name: baseName, count: items.length }));
  }

  // -------------------- Teams & Students --------------------

  function _getTeamsRef() {
    if (typeof teams !== 'undefined' && Array.isArray(teams)) return teams;
    global.teams = [];
    return global.teams;
  }

  function _ensureDefaultTeams() {
    const list = _getTeamsRef();
    if (list.length === 0) {
      for (let i = 0; i < 2; i++) {
        const tm = {
          name: TEAM_NAMES_FALLBACK[i],
          color: TEAM_COLORS_FALLBACK[i],
          score: 0,
          students: []
        };
        if (global.ltTeamStats) global.ltTeamStats.ensureTeamStats(tm);
        list.push(tm);
      }
      if (typeof global.renderMainScoreboard === 'function') global.renderMainScoreboard();
    } else {
      list.forEach(tm => {
        if (!Array.isArray(tm.students)) tm.students = [];
      });
    }
  }

  function _studentKey(stu) {
    if (typeof stu === 'string') return 'name:' + stu.trim().toLowerCase();
    if (stu && stu.id) return 'id:' + String(stu.id);
    if (stu && stu.uuid) return 'id:' + String(stu.uuid);
    return 'name:' + String((stu && stu.name) || '').trim().toLowerCase();
  }

  function _studentObj(raw) {
    if (typeof raw === 'string') {
      return { id: _uid('stu'), name: raw.trim() };
    }
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || raw.fullName || '').trim();
    if (!name) return null;
    return { id: raw.id || raw.uuid || _uid('stu'), name, isAbsent: !!raw.isAbsent };
  }

  function _getClassGroupStudents(groupKey) {
    if (!groupKey || typeof CLASS_GROUPS === 'undefined' || !CLASS_GROUPS) return [];
    let raw = CLASS_GROUPS[groupKey];
    if (!Array.isArray(raw)) return [];
    if (typeof global._ltHalfFilter === 'function') {
      raw = global._ltHalfFilter(groupKey, raw);
    }
    return raw.map(_studentObj).filter(s => s && !s.isAbsent);
  }

  function _getUnassignedStudents() {
    const tList = _getTeamsRef();
    const assigned = new Set();
    tList.forEach(tm => {
      (tm.students || []).forEach(s => assigned.add(_studentKey(s)));
    });
    const classStudents = _getClassGroupStudents(state.selectedClassGroup);
    return classStudents.filter(s => !assigned.has(_studentKey(s)));
  }

  function _syncScoreboard() {
    if (typeof global.renderMainScoreboard === 'function') global.renderMainScoreboard();
    if (typeof global.renderTeamSetup === 'function') global.renderTeamSetup();
  }

  function _addTeam() {
    const list = _getTeamsRef();
    if (list.length >= 6) return;
    const idx = list.length;
    const tm = {
      name: TEAM_NAMES_FALLBACK[idx] || `Team ${idx + 1}`,
      color: TEAM_COLORS_FALLBACK[idx % TEAM_COLORS_FALLBACK.length],
      score: 0,
      students: []
    };
    if (global.ltTeamStats) global.ltTeamStats.ensureTeamStats(tm);
    list.push(tm);
    _syncScoreboard();
    _renderTeamsGrid();
    _renderRosterPanel();
  }

  function _removeTeam(idx) {
    const list = _getTeamsRef();
    if (list.length <= 1) return;
    list.splice(idx, 1);
    state.pendingMarks.clear();
    state.pendingTeamLosses.clear();
    _syncScoreboard();
    _renderTeamsGrid();
    _renderRosterPanel();
  }

  function _assignStudentToTeam(studentKey, targetTeamIdx) {
    const list = _getTeamsRef();
    let found = null;
    list.forEach(tm => {
      if (!Array.isArray(tm.students)) tm.students = [];
      const i = tm.students.findIndex(s => _studentKey(s) === studentKey);
      if (i !== -1) {
        found = tm.students.splice(i, 1)[0];
      }
    });
    if (!found) {
      found = _getClassGroupStudents(state.selectedClassGroup).find(s => _studentKey(s) === studentKey);
    }
    if (found && targetTeamIdx >= 0 && list[targetTeamIdx]) {
      if (!Array.isArray(list[targetTeamIdx].students)) list[targetTeamIdx].students = [];
      list[targetTeamIdx].students.push(found);
    }
    _syncScoreboard();
    _renderTeamsGrid();
    _renderRosterPanel();
  }

  function _shuffleStudentsAcrossTeams() {
    const list = _getTeamsRef();
    if (!list.length) return;
    const pool = [];
    const seen = new Set();
    list.forEach(tm => {
      (tm.students || []).forEach(s => {
        const k = _studentKey(s);
        if (!seen.has(k)) { seen.add(k); pool.push(s); }
      });
      tm.students = [];
    });
    _getClassGroupStudents(state.selectedClassGroup).forEach(s => {
      const k = _studentKey(s);
      if (!seen.has(k)) { seen.add(k); pool.push(s); }
    });
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    pool.forEach((s, idx) => {
      list[idx % list.length].students.push(s);
    });
    _syncScoreboard();
    _renderTeamsGrid();
    _renderRosterPanel();
  }

  function _addManualStudent() {
    const inp = document.getElementById('ttb-manual-student-name');
    const sel = document.getElementById('ttb-manual-student-team');
    const name = inp ? inp.value.trim() : '';
    const teamIdx = sel ? parseInt(sel.value, 10) : 0;
    if (!name) return;
    const list = _getTeamsRef();
    const target = list[teamIdx] || list[0];
    if (!target) return;
    if (!Array.isArray(target.students)) target.students = [];
    target.students.push({ id: _uid('stu'), name });
    if (inp) inp.value = '';
    _syncScoreboard();
    _renderTeamsGrid();
    _renderRosterPanel();
  }

  // -------------------- Loss Tracking --------------------

  function _toggleStudentMark(teamIdx, studentKey, btnEl) {
    let set = state.pendingMarks.get(teamIdx);
    if (!set) {
      set = new Set();
      state.pendingMarks.set(teamIdx, set);
    }
    const willMark = !set.has(studentKey);
    if (willMark) set.add(studentKey);
    else set.delete(studentKey);
    if (btnEl) {
      btnEl.classList.toggle('is-lost-this-turn', willMark);
      btnEl.setAttribute('aria-pressed', willMark ? 'true' : 'false');
    }
  }

  function _adjustPendingTeamLoss(teamIdx, delta) {
    const cur = state.pendingTeamLosses.get(teamIdx) || 0;
    const next = Math.max(0, cur + delta);
    state.pendingTeamLosses.set(teamIdx, next);
    const badge = document.getElementById(`ttb-pending-loss-${teamIdx}`);
    if (badge) badge.textContent = String(next);
  }

  function _snapshotLosses() {
    return {
      teamLosses: new Map(state.teamLosses),
      studentLosses: new Map(state.studentLosses)
    };
  }

  function confirmTurnAndNextRound() {
    const list = _getTeamsRef();
    const snapshot = _snapshotLosses();
    const lostSummary = [];

    list.forEach((tm, idx) => {
      const stuSet = state.pendingMarks.get(idx);
      const extraLoss = state.pendingTeamLosses.get(idx) || 0;
      const studentNames = [];
      let totalAdd = extraLoss;

      if (stuSet && stuSet.size > 0) {
        stuSet.forEach(sKey => {
          const prev = state.studentLosses.get(sKey) || 0;
          state.studentLosses.set(sKey, prev + 1);
          const stu = (tm.students || []).find(s => _studentKey(s) === sKey);
          if (stu) studentNames.push(stu.name);
          totalAdd += 1;
        });
      }

      if (totalAdd > 0) {
        state.teamLosses.set(idx, (state.teamLosses.get(idx) || 0) + totalAdd);
        lostSummary.push({
          teamName: tm.name,
          teamColor: tm.color,
          count: totalAdd,
          studentNames
        });
      }
    });

    const durationSec = state.secretDurationMs > 0 ? Number((state.elapsedMs / 1000).toFixed(1)) : 0;
    const promptText = state.promptCfg.mode === 'none'
      ? ''
      : (state.currentPrompt ? state.currentPrompt.text : state.manualPromptText);

    state.history.unshift({
      round: state.roundNumber,
      durationSec,
      prompt: promptText || '',
      lost: lostSummary,
      snapshot
    });

    nextRound(false);
    _renderHistory();
    _toast(_tr('ttbTurnRecordedToast', 'Round {n} recorded!', { n: state.roundNumber - 1 }));
  }

  function nextRound(autoStart) {
    _clearTimers();
    state.phase = 'idle';
    state.elapsedMs = 0;
    state.secretDurationMs = 0;
    state.roundNumber += 1;
    state.pendingMarks.clear();
    state.pendingTeamLosses.clear();
    const grid = document.getElementById('ttb-teams-grid');
    if (grid) grid.classList.remove('is-mark-prompt');
    if (state.promptCfg.mode === 'syllable' || state.promptCfg.mode === 'deck' || state.promptCfg.mode === 'letter') {
      drawNewPrompt();
    }
    _renderTeamsGrid();
    _updateStageVisuals();
    if (autoStart) startOrResume();
  }

  function undoLastTurn() {
    if (!state.history.length) return;
    const last = state.history.shift();
    if (last && last.snapshot) {
      state.teamLosses = new Map(last.snapshot.teamLosses);
      state.studentLosses = new Map(last.snapshot.studentLosses);
    }
    state.roundNumber = Math.max(1, last.round);
    _renderTeamsGrid();
    _renderHistory();
    _updateStageVisuals();
  }

  function resetAllLosses() {
    state.teamLosses.clear();
    state.studentLosses.clear();
    state.pendingMarks.clear();
    state.pendingTeamLosses.clear();
    state.history = [];
    state.roundNumber = 1;
    _renderTeamsGrid();
    _renderHistory();
    _updateStageVisuals();
  }

  // -------------------- Rendering --------------------

  function _renderSoundPanel() {
    const tickSel = document.getElementById('ttb-tick-sound-select');
    const boomSel = document.getElementById('ttb-boom-sound-select');
    const customTick = state.soundCfg.customSounds.filter(s => s.kind === 'tick');
    const customBoom = state.soundCfg.customSounds.filter(s => s.kind === 'boom');

    if (tickSel) {
      tickSel.innerHTML = TICK_PRESETS.map(p =>
        `<option value="${_esc(p.id)}"${state.soundCfg.tickId === p.id ? ' selected' : ''}>${_esc(_tr(p.labelKey, p.label))}</option>`
      ).join('') + customTick.map(s =>
        `<option value="${_esc(s.id)}"${state.soundCfg.tickId === s.id ? ' selected' : ''}>${_esc(s.name)} (${_esc(_tr('ttbCustomLabel', 'Custom'))})</option>`
      ).join('');
    }
    if (boomSel) {
      boomSel.innerHTML = BOOM_PRESETS.map(p =>
        `<option value="${_esc(p.id)}"${state.soundCfg.boomId === p.id ? ' selected' : ''}>${_esc(_tr(p.labelKey, p.label))}</option>`
      ).join('') + customBoom.map(s =>
        `<option value="${_esc(s.id)}"${state.soundCfg.boomId === s.id ? ' selected' : ''}>${_esc(s.name)} (${_esc(_tr('ttbCustomLabel', 'Custom'))})</option>`
      ).join('');
    }

    const delTick = document.getElementById('ttb-tick-delete-btn');
    const delBoom = document.getElementById('ttb-boom-delete-btn');
    if (delTick) delTick.classList.toggle('hidden', !state.soundCfg.tickId.startsWith('custom:'));
    if (delBoom) delBoom.classList.toggle('hidden', !state.soundCfg.boomId.startsWith('custom:'));
  }

  function _handleCustomSoundUpload(kind, file) {
    if (!file) return;
    if (file.size > MAX_CUSTOM_SOUND_BYTES) {
      _toast(_tr('ttbSoundTooLarge', 'Audio file is too large (max 1.5 MB).'), true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const id = 'custom:' + _uid(kind);
      const name = String(file.name || 'Sound').replace(/\.[^.]+$/, '').slice(0, 32);
      state.soundCfg.customSounds.push({ id, name, kind, dataUrl: String(reader.result || '') });
      if (kind === 'tick') state.soundCfg.tickId = id;
      else state.soundCfg.boomId = id;
      if (_saveSoundCfg()) {
        _renderSoundPanel();
        _toast(_tr('ttbSoundAddedToast', 'Custom sound "{name}" added.', { name }));
      }
    };
    reader.readAsDataURL(file);
  }

  function _deleteSelectedCustomSound(kind) {
    const id = kind === 'tick' ? state.soundCfg.tickId : state.soundCfg.boomId;
    if (!id.startsWith('custom:')) return;
    state.soundCfg.customSounds = state.soundCfg.customSounds.filter(s => s.id !== id);
    state.audioCache.delete(id);
    if (kind === 'tick') state.soundCfg.tickId = 'classic';
    else state.soundCfg.boomId = 'classic';
    _saveSoundCfg();
    _renderSoundPanel();
  }

  function _renderRosterPanel() {
    const classSel = document.getElementById('ttb-class-select');
    if (classSel) {
      const meta = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META) ? CLASS_GROUPS_META : {};
      const keys = Object.keys(meta).filter(k => !(meta[k] && meta[k].archived));
      if (!state.selectedClassGroup && typeof activeClassGroup !== 'undefined' && activeClassGroup) {
        state.selectedClassGroup = activeClassGroup;
      }
      classSel.innerHTML = `<option value="">${_esc(_tr('ttbSelectClass', 'Select class group...'))}</option>` +
        keys.map(k => {
          const label = (typeof global._ltGroupName === 'function') ? global._ltGroupName(k) : k;
          return `<option value="${_esc(k)}"${k === state.selectedClassGroup ? ' selected' : ''}>${_esc(label)}</option>`;
        }).join('');
    }

    const tList = _getTeamsRef();
    const stuTeamSel = document.getElementById('ttb-manual-student-team');
    if (stuTeamSel) {
      stuTeamSel.innerHTML = tList.map((tm, idx) =>
        `<option value="${idx}">${_esc(tm.name)}</option>`
      ).join('');
    }

    const unassignedWrap = document.getElementById('ttb-unassigned-list');
    if (unassignedWrap) {
      const unassigned = _getUnassignedStudents();
      if (!unassigned.length) {
        unassignedWrap.innerHTML = `<span class="ttb-muted">${_esc(_tr('ttbNoUnassigned', 'No unassigned students.'))}</span>`;
      } else {
        unassignedWrap.innerHTML = unassigned.map(s => {
          const key = _studentKey(s);
          const opts = tList.map((tm, idx) => `<option value="${idx}">${_esc(tm.name)}</option>`).join('');
          return `<div class="ttb-assign-row">
            <span class="ttb-assign-name">${_esc(s.name)}</span>
            <select class="ttb-assign-select" data-student-key="${_esc(key)}">
              <option value="-1">${_esc(_tr('ttbAssignTo', 'Assign...'))}</option>
              ${opts}
            </select>
          </div>`;
        }).join('');
      }
    }

    const teamEditor = document.getElementById('ttb-team-editor-list');
    if (teamEditor) {
      teamEditor.innerHTML = tList.map((tm, idx) =>
        `<div class="ttb-team-edit-row">
          <span class="ttb-color-dot" style="background:${_esc(tm.color || '#333333')}"></span>
          <input type="text" class="ttb-team-name-input" data-team-idx="${idx}" value="${_esc(tm.name)}" />
          <button type="button" class="action-btn btn-grey ttb-mini-btn" data-ttb-remove-team="${idx}"${tList.length <= 1 ? ' disabled' : ''}>x</button>
        </div>`
      ).join('');
    }
  }

  function _renderTeamsGrid() {
    const grid = document.getElementById('ttb-teams-grid');
    if (!grid) return;
    const list = _getTeamsRef();
    grid.innerHTML = list.map((tm, idx) => {
      const losses = state.teamLosses.get(idx) || 0;
      const pendingSet = state.pendingMarks.get(idx) || new Set();
      const pendingExtra = state.pendingTeamLosses.get(idx) || 0;
      const students = Array.isArray(tm.students) ? tm.students : [];
      const stuHtml = students.length
        ? students.map(s => {
            const k = _studentKey(s);
            const sLoss = state.studentLosses.get(k) || 0;
            const marked = pendingSet.has(k);
            return `<button type="button" class="ttb-student-chip${marked ? ' is-lost-this-turn' : ''}${sLoss > 0 ? ' has-losses' : ''}" data-team-idx="${idx}" data-student-key="${_esc(k)}" aria-pressed="${marked ? 'true' : 'false'}">
              <span class="ttb-student-name">${_esc(s.name)}</span>
              ${sLoss > 0 ? `<span class="ttb-student-loss-pill">${sLoss}</span>` : ''}
            </button>`;
          }).join('')
        : `<div class="ttb-team-generic-loss">
            <button type="button" class="action-btn btn-grey ttb-mini-btn" data-ttb-loss-delta="-1" data-team-idx="${idx}">-</button>
            <span id="ttb-pending-loss-${idx}" class="ttb-pending-count">${pendingExtra}</span>
            <button type="button" class="action-btn btn-orange ttb-mini-btn" data-ttb-loss-delta="1" data-team-idx="${idx}">+1</button>
          </div>`;

      return `<div class="ttb-team-card" style="border-top: 6px solid ${_esc(tm.color || '#333333')}">
        <div class="ttb-team-card-hdr">
          <span class="ttb-team-title">
            <span class="ttb-color-dot" style="background:${_esc(tm.color || '#333333')}"></span>
            <span>${_esc(tm.name)}</span>
          </span>
          <span class="ttb-loss-total">${_esc(_tr('ttbLossesCount', 'Losses: {n}', { n: losses }))}</span>
        </div>
        <div class="ttb-students-wrap">${stuHtml}</div>
      </div>`;
    }).join('');
  }

  function _renderHistory() {
    const listEl = document.getElementById('ttb-history-list');
    if (!listEl) return;
    if (!state.history.length) {
      listEl.innerHTML = `<div class="ttb-muted">${_esc(_tr('ttbNoHistory', 'No turns recorded yet.'))}</div>`;
      return;
    }
    listEl.innerHTML = state.history.slice(0, 12).map(entry => {
      const lostText = entry.lost.length
        ? entry.lost.map(l => {
            const names = l.studentNames.length ? `: ${l.studentNames.join(', ')}` : ` (${l.count})`;
            return `<span class="ttb-hist-tag" style="border-left: 4px solid ${_esc(l.teamColor || '#333')}">${_esc(l.teamName + names)}</span>`;
          }).join(' ')
        : `<span class="ttb-muted">${_esc(_tr('ttbNoLossMarked', 'No loss marked'))}</span>`;
      return `<div class="ttb-history-row">
        <span class="ttb-hist-round">R${entry.round}</span>
        ${entry.durationSec ? `<span class="ttb-hist-dur">${entry.durationSec}s</span>` : ''}
        ${entry.prompt ? `<span class="ttb-hist-prompt">${_esc(entry.prompt)}</span>` : ''}
        <span class="ttb-hist-lost">${lostText}</span>
      </div>`;
    }).join('');
  }

  function ttbInit() {
    _ensureDefaultTeams();
    _readTimerRange();
    _syncCustomPanelControls();
    _renderSoundPanel();
    _renderRosterPanel();
    _renderTeamsGrid();
    _renderHistory();
    if (!state.currentPrompt && (state.promptCfg.mode === 'syllable' || state.promptCfg.mode === 'deck' || state.promptCfg.mode === 'letter')) {
      drawNewPrompt();
    } else {
      _renderPromptCard();
    }
    _updateStageVisuals();
    state.initialized = true;
  }

  // -------------------- Events --------------------

  function _bindEvents() {
    const menuBtn = document.getElementById('menu-ttb-btn');
    if (menuBtn && !menuBtn.dataset.bound) {
      menuBtn.dataset.bound = '1';
      menuBtn.addEventListener('click', () => {
        if (typeof global.navTo === 'function') global.navTo('ttb-game-section');
      });
    }
    const backBtn = document.getElementById('ttb-back-btn');
    if (backBtn && !backBtn.dataset.bound) {
      backBtn.dataset.bound = '1';
      backBtn.addEventListener('click', () => {
        stopTimer();
        if (typeof global.navTo === 'function') global.navTo('main-menu');
      });
    }

    const section = document.getElementById('ttb-game-section');
    if (!section || section.dataset.ttbBound) return;
    section.dataset.ttbBound = '1';

    section.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const id = btn.id;

      if (id === 'ttb-start-btn') return startOrResume();
      if (id === 'ttb-pause-btn') return pauseTimer();
      if (id === 'ttb-stop-btn') return stopTimer();
      if (id === 'ttb-boom-now-btn') return _triggerBoom();
      if (id === 'ttb-new-prompt-btn') return drawNewPrompt();
      if (id === 'ttb-confirm-turn-btn') return confirmTurnAndNextRound();
      if (id === 'ttb-undo-btn') return undoLastTurn();
      if (id === 'ttb-reset-losses-btn') return resetAllLosses();
      if (id === 'ttb-add-team-btn') return _addTeam();
      if (id === 'ttb-shuffle-students-btn') return _shuffleStudentsAcrossTeams();
      if (id === 'ttb-add-student-btn') return _addManualStudent();
      if (id === 'ttb-deck-save-btn') return _saveDeckFromEditor();
      if (id === 'ttb-deck-delete-btn') return _deleteActiveDeck();
      if (id === 'ttb-tick-test-btn') return _playTickSound();
      if (id === 'ttb-boom-test-btn') return _playBoomSound();
      if (id === 'ttb-tick-delete-btn') return _deleteSelectedCustomSound('tick');
      if (id === 'ttb-boom-delete-btn') return _deleteSelectedCustomSound('boom');
      if (id === 'ttb-ai-generate-btn') return _generateAiDeck();
      if (id === 'ttb-ai-load-deck-btn') return _loadAiPreviewToDeck();

      if (id === 'ttb-prompt-mask-btn') {
        state.promptCfg.masked = !state.promptCfg.masked;
        _savePromptCfg();
        return _renderPromptCard();
      }
      if (id === 'ttb-toggle-sounds-btn') {
        const p = document.getElementById('ttb-sounds-panel');
        if (p) p.classList.toggle('hidden');
        return;
      }
      if (id === 'ttb-toggle-roster-btn') {
        const p = document.getElementById('ttb-roster-panel');
        if (p) {
          p.classList.toggle('hidden');
          if (!p.classList.contains('hidden')) _renderRosterPanel();
        }
        return;
      }
      if (id === 'ttb-toggle-custom-btn') {
        const p = document.getElementById('ttb-prompt-custom-panel');
        if (p) {
          p.classList.toggle('hidden');
          if (!p.classList.contains('hidden')) _syncCustomPanelControls();
        }
        return;
      }
      if (id === 'ttb-ai-gen-btn') {
        const p = document.getElementById('ttb-ai-panel');
        if (p) p.classList.toggle('hidden');
        return;
      }

      if (btn.dataset.ttbPreset) {
        const [minS, maxS] = btn.dataset.ttbPreset.split('-').map(Number);
        const minEl = document.getElementById('ttb-min-sec');
        const maxEl = document.getElementById('ttb-max-sec');
        if (minEl) minEl.value = String(minS);
        if (maxEl) maxEl.value = String(maxS);
        _readTimerRange();
        _updateStageVisuals();
        return;
      }
      if (btn.classList.contains('ttb-mode-pill') && btn.dataset.mode) {
        state.promptCfg.mode = btn.dataset.mode;
        _savePromptCfg();
        if (btn.dataset.mode === 'syllable' || btn.dataset.mode === 'deck' || btn.dataset.mode === 'letter') {
          drawNewPrompt();
        } else {
          _renderPromptCard();
        }
        return;
      }
      if (btn.dataset.ttbAction === 'reveal-hint') {
        state.hintRevealed = true;
        return _renderPromptCard();
      }
      if (btn.classList.contains('ttb-student-chip')) {
        const tIdx = parseInt(btn.dataset.teamIdx, 10);
        return _toggleStudentMark(tIdx, btn.dataset.studentKey, btn);
      }
      if (btn.dataset.ttbLossDelta) {
        const tIdx = parseInt(btn.dataset.teamIdx, 10);
        return _adjustPendingTeamLoss(tIdx, parseInt(btn.dataset.ttbLossDelta, 10));
      }
      if (btn.dataset.ttbRemoveTeam != null) {
        return _removeTeam(parseInt(btn.dataset.ttbRemoveTeam, 10));
      }
    });

    section.addEventListener('change', (e) => {
      const el = e.target;
      if (el.id === 'ttb-min-sec' || el.id === 'ttb-max-sec') {
        _readTimerRange();
        _updateStageVisuals();
      } else if (el.id === 'ttb-hide-countdown') {
        state.hideCountdown = !!el.checked;
        _updateStageVisuals();
      } else if (el.id === 'ttb-tick-sound-select') {
        state.soundCfg.tickId = el.value;
        _saveSoundCfg();
        _renderSoundPanel();
      } else if (el.id === 'ttb-boom-sound-select') {
        state.soundCfg.boomId = el.value;
        _saveSoundCfg();
        _renderSoundPanel();
      } else if (el.id === 'ttb-tick-upload' && el.files && el.files[0]) {
        _handleCustomSoundUpload('tick', el.files[0]);
        el.value = '';
      } else if (el.id === 'ttb-boom-upload' && el.files && el.files[0]) {
        _handleCustomSoundUpload('boom', el.files[0]);
        el.value = '';
      } else if (el.id === 'ttb-class-select') {
        state.selectedClassGroup = el.value;
        _renderRosterPanel();
      } else if (el.classList.contains('ttb-assign-select')) {
        const tIdx = parseInt(el.value, 10);
        if (tIdx >= 0) _assignStudentToTeam(el.dataset.studentKey, tIdx);
      } else if (el.id === 'ttb-deck-select') {
        state.activeDeckId = el.value;
        state.deckQueue = [];
        const deck = state.decks.find(d => d.id === el.value);
        if (deck) {
          const nameEl = document.getElementById('ttb-deck-name');
          const textEl = document.getElementById('ttb-deck-textarea');
          if (nameEl) nameEl.value = deck.name;
          if (textEl) textEl.value = deck.items.map(it => it.hint ? `${it.text} | ${it.hint}` : it.text).join('\n');
        }
        drawNewPrompt();
      } else if (el.id === 'ttb-syllable-rule') {
        state.promptCfg.syllableRule = el.value;
        _savePromptCfg();
        drawNewPrompt();
      } else if (el.id === 'ttb-custom-font') {
        state.promptCfg.fontSize = el.value;
        _savePromptCfg();
        _renderPromptCard();
      } else if (el.id === 'ttb-custom-align') {
        state.promptCfg.align = el.value;
        _savePromptCfg();
        _renderPromptCard();
      } else if (el.id === 'ttb-custom-accent') {
        state.promptCfg.accent = el.value;
        _savePromptCfg();
        _renderPromptCard();
      } else if (el.id === 'ttb-custom-hide-hint') {
        state.promptCfg.hideHint = !!el.checked;
        _savePromptCfg();
        _renderPromptCard();
      } else if (el.id && el.id.startsWith('ttb-field-')) {
        const key = el.id.replace('ttb-field-', '');
        state.promptCfg.fields[key] = !!el.checked;
        _savePromptCfg();
        _renderPromptCard();
      }
    });

    section.addEventListener('input', (e) => {
      const el = e.target;
      if (el.id === 'ttb-manual-input') {
        state.manualPromptText = el.value;
      } else if (el.id === 'ttb-manual-hint-input') {
        state.manualHintText = el.value;
      } else if (el.id === 'ttb-custom-title') {
        state.promptCfg.cardTitle = el.value;
        _savePromptCfg();
        _renderPromptCard();
      } else if (el.classList.contains('ttb-team-name-input')) {
        const idx = parseInt(el.dataset.teamIdx, 10);
        const list = _getTeamsRef();
        if (list[idx]) {
          list[idx].name = el.value;
          _syncScoreboard();
          _renderTeamsGrid();
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      const sec = document.getElementById('ttb-game-section');
      if (!sec || sec.classList.contains('hidden')) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.phase === 'running') pauseTimer();
        else startOrResume();
      } else if (e.key === 'r' || e.key === 'R') {
        stopTimer();
      } else if (e.key === 'Escape') {
        ['ttb-roster-panel', 'ttb-sounds-panel', 'ttb-prompt-custom-panel', 'ttb-ai-panel'].forEach(pid => {
          const p = document.getElementById(pid);
          if (p) p.classList.add('hidden');
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _bindEvents);
  } else {
    _bindEvents();
  }

  global.ttbInit = ttbInit;
  global.ttbStopTimer = stopTimer;
  global.ttbDrawNewPrompt = drawNewPrompt;
})(typeof window !== 'undefined' ? window : this);
