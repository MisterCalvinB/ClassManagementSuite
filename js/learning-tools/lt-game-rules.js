// ============================================================
// Learning Tools — Game Rules, Pre-Game Presets & Modifiers
// ============================================================
(function () {
  'use strict';

  const RULES_STORAGE_KEY = 'cmt-lt-game-rules';
  const PRESETS_STORAGE_KEY = 'cmt-lt-pregame-presets';

  const DEFAULTS = {
    // Pillar 1A: Win Condition
    winCondition: 'turns', // 'turns' | 'targetScore' | 'timeAttack'
    targetScore: 100,
    timeAttackMinutes: 5,
    suddenDeathTiebreaker: false,

    // Pillar 1B: Turn & Roster
    turnOrder: 'sequential', // 'sequential' | 'snake' | 'lowest' | 'random'
    autoPickStudent: false,
    allowSteal: true,
    passCost: 0, // 0 or -2

    // Pillar 1C: Bonuses & Mercy
    streakBonusEnabled: true,
    streakThreshold: 3,
    streakBonusPts: 5,
    speedBonusEnabled: false,
    speedBonusSec: 5,
    speedBonusPts: 5,
    cleanSweepBonusEnabled: false,
    cleanSweepBonusPts: 5,
    mercyFloorZero: false,

    // Pillar 1D: Countdown & Pacing
    countdownSeconds: 5, // 5 | 3 | 0
    countdownSilent: false,
    autoAdvanceMs: 0, // 0 = manual | 1500 | 2500

    // Pillar 2A: Universal Modifiers (NO auto-TTS per user preference)
    maxWrongAttempts: 0, // 0 = unlimited | 1 | 2 | 3
    inputModeOverride: 'default', // 'default' | 'typing' | 'mc' | 'oral'
    deckLock: true,

    // Pillar 2B: Per-Game Quick Controls
    hangmanLives: 8,
    hangmanShowFirstLast: false,
    scrambleLockFirst: false,
    clueStartUnlocked: 0,
    matchPairs: 6,
    matchMode: 'def',
    wsGridSize: 12,
    wsDirections: 'easy',
    describeDuration: 60,
    describeMode: 'taboo',
    quizShuffle: true,
    quizShowExplanation: true
  };

  let _rules = { ...DEFAULTS };
  let _snakeDir = 1;
  let _timeAttackInterval = null;
  let _timeAttackRemainingSec = 0;
  let _inSuddenDeath = false;

  function _clamp(v, min, max, fb) {
    const n = parseInt(v, 10);
    return isNaN(n) ? fb : Math.max(min, Math.min(max, n));
  }

  function normalize(raw) {
    const s = (raw && typeof raw === 'object') ? raw : {};
    return {
      winCondition: ['turns', 'targetScore', 'timeAttack'].includes(s.winCondition) ? s.winCondition : DEFAULTS.winCondition,
      targetScore: _clamp(s.targetScore, 20, 2000, DEFAULTS.targetScore),
      timeAttackMinutes: _clamp(s.timeAttackMinutes, 1, 60, DEFAULTS.timeAttackMinutes),
      suddenDeathTiebreaker: !!s.suddenDeathTiebreaker,

      turnOrder: ['sequential', 'snake', 'lowest', 'random'].includes(s.turnOrder) ? s.turnOrder : DEFAULTS.turnOrder,
      autoPickStudent: !!s.autoPickStudent,
      allowSteal: s.allowSteal !== false,
      passCost: _clamp(s.passCost, -50, 0, DEFAULTS.passCost),

      streakBonusEnabled: s.streakBonusEnabled !== false,
      streakThreshold: _clamp(s.streakThreshold, 2, 10, DEFAULTS.streakThreshold),
      streakBonusPts: _clamp(s.streakBonusPts, 1, 100, DEFAULTS.streakBonusPts),
      speedBonusEnabled: !!s.speedBonusEnabled,
      speedBonusSec: _clamp(s.speedBonusSec, 1, 60, DEFAULTS.speedBonusSec),
      speedBonusPts: _clamp(s.speedBonusPts, 1, 100, DEFAULTS.speedBonusPts),
      cleanSweepBonusEnabled: !!s.cleanSweepBonusEnabled,
      cleanSweepBonusPts: _clamp(s.cleanSweepBonusPts, 1, 100, DEFAULTS.cleanSweepBonusPts),
      mercyFloorZero: !!s.mercyFloorZero,

      countdownSeconds: [0, 3, 5].includes(Number(s.countdownSeconds)) ? Number(s.countdownSeconds) : DEFAULTS.countdownSeconds,
      countdownSilent: !!s.countdownSilent,
      autoAdvanceMs: [0, 1500, 2500].includes(Number(s.autoAdvanceMs)) ? Number(s.autoAdvanceMs) : DEFAULTS.autoAdvanceMs,

      maxWrongAttempts: _clamp(s.maxWrongAttempts, 0, 10, DEFAULTS.maxWrongAttempts),
      inputModeOverride: ['default', 'typing', 'mc', 'oral'].includes(s.inputModeOverride) ? s.inputModeOverride : DEFAULTS.inputModeOverride,
      deckLock: s.deckLock !== false,

      hangmanLives: _clamp(s.hangmanLives, 4, 12, DEFAULTS.hangmanLives),
      hangmanShowFirstLast: !!s.hangmanShowFirstLast,
      scrambleLockFirst: !!s.scrambleLockFirst,
      clueStartUnlocked: _clamp(s.clueStartUnlocked, 0, 3, DEFAULTS.clueStartUnlocked),
      matchPairs: _clamp(s.matchPairs, 4, 10, DEFAULTS.matchPairs),
      matchMode: ['def', 'trans', 'syn'].includes(s.matchMode) ? s.matchMode : DEFAULTS.matchMode,
      wsGridSize: _clamp(s.wsGridSize, 8, 18, DEFAULTS.wsGridSize),
      wsDirections: ['easy', 'all'].includes(s.wsDirections) ? s.wsDirections : DEFAULTS.wsDirections,
      describeDuration: _clamp(s.describeDuration, 15, 180, DEFAULTS.describeDuration),
      describeMode: ['taboo', 'standard', 'mime'].includes(s.describeMode) ? s.describeMode : DEFAULTS.describeMode,
      quizShuffle: s.quizShuffle !== false,
      quizShowExplanation: s.quizShowExplanation !== false
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(RULES_STORAGE_KEY);
      _rules = raw ? normalize(JSON.parse(raw)) : { ...DEFAULTS };
    } catch (_) {
      _rules = { ...DEFAULTS };
    }
    return get();
  }

  function save(next, persist = true) {
    _rules = normalize(next);
    if (persist) {
      try { localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(_rules)); } catch (_) {}
    }
    applyPerGameSettings();
    return get();
  }

  function get() {
    return { ..._rules };
  }

  function applyPerGameSettings() {
    try {
      if (typeof hMaxMistakes !== 'undefined') window.hMaxMistakes = hMaxMistakes = _rules.hangmanLives;
      if (typeof matchPairCount !== 'undefined') window.matchPairCount = matchPairCount = _rules.matchPairs;
      if (typeof matchMode !== 'undefined') window.matchMode = matchMode = _rules.matchMode;
      if (typeof wsDirections !== 'undefined') window.wsDirections = wsDirections = _rules.wsDirections;
      if (typeof describeMode !== 'undefined') window.describeMode = describeMode = _rules.describeMode;
      if (typeof describeTurnSec !== 'undefined') window.describeTurnSec = describeTurnSec = _rules.describeDuration;
    } catch (_) {}
  }

  function getBuiltInPresets() {
    return [
      { id: '_warmup', name: 'Quick Warmup (3 turns)', rules: { winCondition: 'turns', turnsPerTeam: 3, countdownSeconds: 3, streakBonusEnabled: true } },
      { id: '_blitz', name: 'Speed Blitz (100 pts)', rules: { winCondition: 'targetScore', targetScore: 100, speedBonusEnabled: true, speedBonusSec: 5, speedBonusPts: 5, countdownSeconds: 3, autoAdvanceMs: 1500 } },
      { id: '_exam', name: 'Exam Review (Clean Sweep)', rules: { winCondition: 'turns', turnsPerTeam: 5, cleanSweepBonusEnabled: true, cleanSweepBonusPts: 5, mercyFloorZero: true, maxWrongAttempts: 2 } }
    ];
  }

  function getCustomPresets() {
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCustomPreset(name, rulesObj) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return false;
    const list = getCustomPresets().filter(p => p && p.name !== cleanName);
    list.push({ id: 'cp_' + Date.now(), name: cleanName, rules: { ...normalize(rulesObj), turnsPerTeam: typeof turnsPerTeam !== 'undefined' ? turnsPerTeam : 5 } });
    try { localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(list)); } catch (_) {}
    return true;
  }

  function startTimeAttackClock() {
    stopTimeAttackClock();
    if (_rules.winCondition !== 'timeAttack') return;
    _timeAttackRemainingSec = Math.max(60, _rules.timeAttackMinutes * 60);
    _updateClockBadge();
    _timeAttackInterval = setInterval(() => {
      _timeAttackRemainingSec = Math.max(0, _timeAttackRemainingSec - 1);
      _updateClockBadge();
      if (_timeAttackRemainingSec <= 0) {
        stopTimeAttackClock();
        if (typeof timerStop === 'function') timerStop();
        if (typeof endgameShow === 'function') endgameShow();
      }
    }, 1000);
  }

  function stopTimeAttackClock() {
    if (_timeAttackInterval) {
      clearInterval(_timeAttackInterval);
      _timeAttackInterval = null;
    }
    const badge = document.getElementById('lt-match-clock-badge');
    if (badge) badge.classList.add('hidden');
  }

  function _updateClockBadge() {
    const badge = document.getElementById('lt-match-clock-badge');
    if (!badge) return;
    if (_rules.winCondition !== 'timeAttack' || _timeAttackRemainingSec <= 0) {
      badge.classList.add('hidden');
      return;
    }
    const m = Math.floor(_timeAttackRemainingSec / 60);
    const s = _timeAttackRemainingSec % 60;
    badge.textContent = `${m}:${String(s).padStart(2, '0')}`;
    badge.classList.remove('hidden');
  }

  function computeNextTeamIndex(curIdx, teamList, turnsUsedMap, maxTurns) {
    const n = Array.isArray(teamList) ? teamList.length : 0;
    if (n <= 1) return 0;

    if (_rules.turnOrder === 'lowest') {
      let bestIdx = (curIdx + 1) % n;
      let minScore = Infinity;
      for (let i = 0; i < n; i++) {
        if (i === curIdx) continue;
        if (_rules.winCondition === 'turns' && (turnsUsedMap[i] || 0) >= maxTurns) continue;
        const sc = teamList[i].score || 0;
        if (sc < minScore) { minScore = sc; bestIdx = i; }
      }
      return bestIdx;
    }

    if (_rules.turnOrder === 'random') {
      const candidates = [];
      for (let i = 0; i < n; i++) {
        if (i === curIdx) continue;
        if (_rules.winCondition === 'turns' && (turnsUsedMap[i] || 0) >= maxTurns) continue;
        candidates.push(i);
      }
      if (candidates.length > 0) {
        return candidates[Math.floor(Math.random() * candidates.length)];
      }
    }

    if (_rules.turnOrder === 'snake') {
      let next = curIdx + _snakeDir;
      if (next >= n) {
        _snakeDir = -1;
        next = Math.max(0, n - 1);
      } else if (next < 0) {
        _snakeDir = 1;
        next = Math.min(n - 1, 0);
      }
      return next;
    }

    // Sequential
    let next = (curIdx + 1) % n;
    let tries = 0;
    while (_rules.winCondition === 'turns' && (turnsUsedMap[next] || 0) >= maxTurns && tries < n) {
      next = (next + 1) % n;
      tries++;
    }
    return next;
  }

  function checkShouldEndGame(teamList, turnsUsedMap, maxTurns) {
    if (!Array.isArray(teamList) || teamList.length === 0) return false;
    if (_inSuddenDeath) {
      const top = Math.max(...teamList.map(t => t.score || 0));
      const tied = teamList.filter(t => (t.score || 0) === top);
      if (tied.length === 1) {
        _inSuddenDeath = false;
        return true;
      }
      return false;
    }

    let ended = false;
    if (_rules.winCondition === 'targetScore') {
      ended = teamList.some(t => (t.score || 0) >= _rules.targetScore);
    } else if (_rules.winCondition === 'timeAttack') {
      ended = _timeAttackRemainingSec <= 0;
    } else {
      ended = teamList.length >= 2 && teamList.every((_, i) => (turnsUsedMap[i] || 0) >= maxTurns);
    }

    if (ended && _rules.suddenDeathTiebreaker && teamList.length >= 2) {
      const top = Math.max(...teamList.map(t => t.score || 0));
      const tied = teamList.filter(t => (t.score || 0) === top);
      if (tied.length > 1) {
        _inSuddenDeath = true;
        if (typeof showToast === 'function') {
          const msg = (typeof window.t === 'function' && window.t('ltSuddenDeathToast') !== 'ltSuddenDeathToast')
            ? window.t('ltSuddenDeathToast')
            : 'Tiebreaker! Sudden-death round!';
          showToast(msg);
        }
        return false;
      }
    }
    return ended;
  }

  function resetMatchState() {
    _snakeDir = 1;
    _inSuddenDeath = false;
  }

  load();

  window.ltGameRules = {
    DEFAULTS: { ...DEFAULTS },
    load,
    save,
    get,
    applyPerGameSettings,
    getBuiltInPresets,
    getCustomPresets,
    saveCustomPreset,
    startTimeAttackClock,
    stopTimeAttackClock,
    computeNextTeamIndex,
    checkShouldEndGame,
    resetMatchState
  };
})();
