// ============================================================
// Learning Tools — Scoring, Auto-Reveal & Tabbed Settings Modal
// ============================================================
(function () {
  'use strict';

  const STORAGE_KEY = 'cmt-lt-scoring-settings';
  const DEFAULTS = {
    goodPoints: 20,
    badPenalty: 2,
    cluePenalty: 5,
    autoCluePenalties: 0,
    autoDisclosurePenalties: 0
  };

  let _settings = { ...DEFAULTS };
  window._ltAutoRevealSuppressCluePenalty = false;

  function _clampInt(val, min, max, fallback) {
    const n = parseInt(val, 10);
    if (isNaN(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function normalize(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    return {
      goodPoints: _clampInt(src.goodPoints, 0, 500, DEFAULTS.goodPoints),
      badPenalty: _clampInt(src.badPenalty, 0, 500, DEFAULTS.badPenalty),
      cluePenalty: _clampInt(src.cluePenalty, 0, 500, DEFAULTS.cluePenalty),
      autoCluePenalties: _clampInt(src.autoCluePenalties, 0, 50, DEFAULTS.autoCluePenalties),
      autoDisclosurePenalties: _clampInt(src.autoDisclosurePenalties, 0, 50, DEFAULTS.autoDisclosurePenalties)
    };
  }

  function applyToGlobals(cfg) {
    const s = normalize(cfg);
    if (typeof POINTS_WIN !== 'undefined') window.POINTS_WIN = POINTS_WIN = s.goodPoints;
    if (typeof POINTS_WRONG_PENALTY !== 'undefined') window.POINTS_WRONG_PENALTY = POINTS_WRONG_PENALTY = -Math.abs(s.badPenalty);
    if (typeof POINTS_CLUE_PENALTY !== 'undefined') window.POINTS_CLUE_PENALTY = POINTS_CLUE_PENALTY = -Math.abs(s.cluePenalty);

    if (typeof timerCfg !== 'undefined' && timerCfg) {
      timerCfg.autoCluePenalties = s.autoCluePenalties;
      timerCfg.autoDisclosurePenalties = s.autoDisclosurePenalties;
    }

    if (typeof _clueUpdatePotentialBadge === 'function') {
      try { _clueUpdatePotentialBadge(); } catch (_) {}
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      _settings = raw ? normalize(JSON.parse(raw)) : { ...DEFAULTS };
    } catch (_) {
      _settings = { ...DEFAULTS };
    }
    applyToGlobals(_settings);
    return { ..._settings };
  }

  function save(next, persistToStorage = true) {
    _settings = normalize(next);
    applyToGlobals(_settings);
    if (persistToStorage) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_settings)); } catch (_) {}
    }
    return { ..._settings };
  }

  function get() {
    return { ..._settings };
  }

  const GAME_AUTO_ACTIONS = {
    'hangman-game-section': {
      clue: () => typeof revealHangmanClue === 'function' && revealHangmanClue(),
      reveal: () => typeof revealHangmanAnswer === 'function' && revealHangmanAnswer()
    },
    'scramble-game-section': {
      clue: () => typeof revealScrambleClue === 'function' && revealScrambleClue(),
      reveal: () => typeof revealScrambleAnswer === 'function' && revealScrambleAnswer()
    },
    'clue-game-section': {
      clue: () => typeof unlockClue === 'function' && unlockClue(),
      reveal: () => typeof revealClueAnswer === 'function' && revealClueAnswer()
    },
    'sentence-game-section': {
      clue: () => typeof getWordHint === 'function' && getWordHint(),
      reveal: () => typeof revealSentenceAnswer === 'function' && revealSentenceAnswer()
    },
    'gap-game-section': {
      clue: () => typeof revealGapClue === 'function' && revealGapClue(),
      reveal: () => typeof revealGap === 'function' && revealGap()
    },
    'error-game-section': {
      clue: () => typeof showErrorHint === 'function' && showErrorHint(),
      reveal: () => typeof revealError === 'function' && revealError()
    },
    'ipa-game-section': {
      clue: () => typeof ipaRevealHint === 'function' && ipaRevealHint(),
      reveal: () => typeof ipaRevealAnswer === 'function' && ipaRevealAnswer()
    },
    'synonym-game-section': {
      clue: () => typeof synRevealHint === 'function' && synRevealHint(),
      reveal: () => typeof synRevealAnswer === 'function' && synRevealAnswer()
    },
    'wordsearch-game-section': {
      clue: () => typeof wsHintFirstLetter === 'function' && wsHintFirstLetter(),
      reveal: () => typeof wsRevealAll === 'function' && wsRevealAll()
    },
    'dictation-section': {
      clue: null,
      reveal: () => typeof dictRevealAll === 'function' && dictRevealAll()
    },
    'order-sentences-section': {
      clue: null,
      reveal: () => typeof osReveal === 'function' && osReveal()
    },
    'quiz-section': {
      clue: null,
      reveal: () => typeof quizRevealAnswer === 'function' && quizRevealAnswer()
    }
  };

  function triggerAutoClue() {
    const sec = (typeof activeSection !== 'undefined') ? activeSection : '';
    const entry = GAME_AUTO_ACTIONS[sec];
    if (!entry || typeof entry.clue !== 'function') return false;
    window._ltAutoRevealSuppressCluePenalty = true;
    try {
      entry.clue();
      return true;
    } catch (e) {
      console.warn('Auto-clue trigger failed:', e);
      return false;
    } finally {
      window._ltAutoRevealSuppressCluePenalty = false;
    }
  }

  function triggerAutoDisclosure() {
    const sec = (typeof activeSection !== 'undefined') ? activeSection : '';
    const entry = GAME_AUTO_ACTIONS[sec];
    if (!entry || typeof entry.reveal !== 'function') return false;
    try {
      entry.reveal();
      return true;
    } catch (e) {
      console.warn('Auto-disclosure trigger failed:', e);
      return false;
    }
  }

  function _setVal(id, v) { const el = document.getElementById(id); if (el) el.value = String(v); }
  function _setChecked(id, v) { const el = document.getElementById(id); if (el) el.checked = !!v; }
  function _getVal(id, fb) { const el = document.getElementById(id); return el ? el.value : fb; }
  function _getChecked(id, fb) { const el = document.getElementById(id); return el ? !!el.checked : fb; }

  function _renderSoundEventsList(audioCfg) {
    const container = document.getElementById('lt-sound-events-list');
    if (!container || !window.ltAudioFx) return;
    const labels = {
      good: 'Good Answer',
      bad: 'Bad Answer',
      clue: 'Clue Unlocked',
      streak: 'Streak Milestone',
      penalty: 'Time Penalty',
      turn: 'Turn Switch',
      countdown: 'Countdown',
      victory: 'Victory Fanfare'
    };
    const packOptions = [
      { v: 'pack', l: 'Follow Theme' },
      { v: 'chime', l: 'Classroom Chime' },
      { v: 'arcade', l: 'Classic Arcade' },
      { v: 'quizshow', l: 'Quiz Show' },
      { v: 'minimal', l: 'Minimal' },
      { v: 'off', l: 'Off' }
    ];
    container.innerHTML = '';
    window.ltAudioFx.EVENTS.forEach(ev => {
      const row = document.createElement('div');
      row.className = 'lt-sound-event-row';
      row.setAttribute('data-hover-help', (typeof window.t === 'function' && window.t('ltHelpSoundEventRow') !== 'ltHelpSoundEventRow')
        ? window.t('ltHelpSoundEventRow')
        : 'Choose a sound theme or turn off audio for this event, then click Play to preview.');
      row.setAttribute('data-hover-help-accent', 'purple');
      const lbl = document.createElement('label');
      lbl.textContent = labels[ev] || ev;
      const sel = document.createElement('select');
      sel.id = 'lt-cfg-snd-ev-' + ev;
      packOptions.forEach(opt => {
        const o = document.createElement('option');
        o.value = opt.v;
        o.textContent = opt.l;
        if ((audioCfg.events && audioCfg.events[ev]) === opt.v) o.selected = true;
        sel.appendChild(o);
      });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lt-sound-preview-btn';
      btn.textContent = 'Play';
      btn.addEventListener('click', () => {
        const chosen = sel.value === 'pack' ? _getVal('lt-cfg-sound-pack', audioCfg.pack) : sel.value;
        window.ltAudioFx.play(ev, chosen);
      });
      row.appendChild(lbl);
      row.appendChild(sel);
      row.appendChild(btn);
      container.appendChild(row);
    });
  }

  function _populateAllTabs() {
    // Tab 1: Scoring
    const cur = {
      goodPoints: (typeof POINTS_WIN !== 'undefined') ? POINTS_WIN : _settings.goodPoints,
      badPenalty: (typeof POINTS_WRONG_PENALTY !== 'undefined') ? Math.abs(POINTS_WRONG_PENALTY) : _settings.badPenalty,
      cluePenalty: (typeof POINTS_CLUE_PENALTY !== 'undefined') ? Math.abs(POINTS_CLUE_PENALTY) : _settings.cluePenalty,
      autoCluePenalties: (typeof timerCfg !== 'undefined' && timerCfg && timerCfg.autoCluePenalties != null)
        ? timerCfg.autoCluePenalties : _settings.autoCluePenalties,
      autoDisclosurePenalties: (typeof timerCfg !== 'undefined' && timerCfg && timerCfg.autoDisclosurePenalties != null)
        ? timerCfg.autoDisclosurePenalties : _settings.autoDisclosurePenalties
    };
    _setVal('lt-cfg-good-pts', cur.goodPoints);
    _setVal('lt-cfg-bad-pts', cur.badPenalty);
    _setVal('lt-cfg-clue-pts', cur.cluePenalty);
    _setVal('lt-cfg-auto-clue', cur.autoCluePenalties);
    _setVal('lt-cfg-auto-disclosure', cur.autoDisclosurePenalties);

    // Tab 2: Games
    if (window.ltGameRules) {
      const r = window.ltGameRules.get();
      _setVal('lt-cfg-max-wrong', r.maxWrongAttempts);
      _setVal('lt-cfg-input-mode', r.inputModeOverride);
      _setChecked('lt-cfg-deck-lock', r.deckLock);
      _setVal('lt-cfg-hangman-lives', r.hangmanLives);
      _setVal('lt-cfg-match-pairs', r.matchPairs);
      _setVal('lt-cfg-match-mode', r.matchMode);
      _setVal('lt-cfg-clue-start', r.clueStartUnlocked);
      _setVal('lt-cfg-ws-size', r.wsGridSize);
      _setVal('lt-cfg-ws-dir', r.wsDirections);
      _setVal('lt-cfg-describe-sec', r.describeDuration);
      _setVal('lt-cfg-describe-mode', r.describeMode);
      _setChecked('lt-cfg-hangman-fl', r.hangmanShowFirstLast);
      _setChecked('lt-cfg-scramble-lock', r.scrambleLockFirst);
      _setChecked('lt-cfg-quiz-shuffle', r.quizShuffle);
      _setChecked('lt-cfg-quiz-explain', r.quizShowExplanation);
    }

    // Tab 3: Animations
    if (window.ltAnimations) {
      const a = window.ltAnimations.get();
      _setChecked('lt-cfg-anim-enabled', a.enabled);
      _setVal('lt-cfg-anim-overlay', a.overlayStyle);
      _setVal('lt-cfg-anim-countdown', a.countdownStyle);
      _setChecked('lt-cfg-anim-confetti', a.confettiEnabled);
      _setChecked('lt-cfg-anim-shake', a.shakeEnabled);
      _setChecked('lt-cfg-anim-turn', a.turnBannerAnim);
    }

    // Tab 4: Sounds
    if (window.ltAudioFx) {
      const s = window.ltAudioFx.get();
      _setVal('lt-cfg-sound-pack', s.pack);
      _setVal('lt-cfg-sound-volume', s.volume);
      const volSpan = document.getElementById('lt-cfg-sound-volume-val');
      if (volSpan) volSpan.textContent = String(s.volume);
      _setChecked('lt-cfg-sound-tick', s.warningTick);
      _renderSoundEventsList(s);
    }
  }

  let _ltScoringAutosaveCtrl = null;
  function _getLtScoringAutosaveCtrl() {
    if (_ltScoringAutosaveCtrl) return _ltScoringAutosaveCtrl;
    if (!window.ModalAutosave) return null;
    _ltScoringAutosaveCtrl = window.ModalAutosave.create({
      modalEl: 'lt-scoring-settings-modal',
      statusEl: 'lt-scoring-autosave-status',
      revertBtn: 'lt-scoring-revert-btn',
      debounceMs: 450,
      isActive: () => {
        const ov = document.getElementById('lt-scoring-settings-overlay');
        return !!(ov && ov.classList.contains('active'));
      },
      getSnapshot: () => ({ ..._settings }),
      restoreSnapshot: (snap) => {
        if (!snap) return;
        save(snap, true);
        _populateAllTabs();
      },
      saveFn: () => {
        saveFromModal({ silent: true, keepOpen: true });
        return true;
      }
    });
    return _ltScoringAutosaveCtrl;
  }

  function openModal() {
    const ov = document.getElementById('lt-scoring-settings-overlay');
    if (!ov) return;
    _populateAllTabs();
    ov.classList.add('active');
    const ctrl = _getLtScoringAutosaveCtrl();
    if (ctrl) ctrl.beginSession({ isCreate: false });
  }

  async function closeModal() {
    const ctrl = _getLtScoringAutosaveCtrl();
    if (ctrl) await ctrl.flush('close');
    const ov = document.getElementById('lt-scoring-settings-overlay');
    if (ov) ov.classList.remove('active');
  }

  function saveFromModal(options = {}) {
    const silent = !!(options && options.silent);
    const keepOpen = !!(options && options.keepOpen);
    save({
      goodPoints: _getVal('lt-cfg-good-pts', DEFAULTS.goodPoints),
      badPenalty: _getVal('lt-cfg-bad-pts', DEFAULTS.badPenalty),
      cluePenalty: _getVal('lt-cfg-clue-pts', DEFAULTS.cluePenalty),
      autoCluePenalties: _getVal('lt-cfg-auto-clue', DEFAULTS.autoCluePenalties),
      autoDisclosurePenalties: _getVal('lt-cfg-auto-disclosure', DEFAULTS.autoDisclosurePenalties)
    }, true);

    if (window.ltGameRules) {
      const curRules = window.ltGameRules.get();
      window.ltGameRules.save({
        ...curRules,
        maxWrongAttempts: _getVal('lt-cfg-max-wrong', curRules.maxWrongAttempts),
        inputModeOverride: _getVal('lt-cfg-input-mode', curRules.inputModeOverride),
        deckLock: _getChecked('lt-cfg-deck-lock', curRules.deckLock),
        hangmanLives: _getVal('lt-cfg-hangman-lives', curRules.hangmanLives),
        matchPairs: _getVal('lt-cfg-match-pairs', curRules.matchPairs),
        matchMode: _getVal('lt-cfg-match-mode', curRules.matchMode),
        clueStartUnlocked: _getVal('lt-cfg-clue-start', curRules.clueStartUnlocked),
        wsGridSize: _getVal('lt-cfg-ws-size', curRules.wsGridSize),
        wsDirections: _getVal('lt-cfg-ws-dir', curRules.wsDirections),
        describeDuration: _getVal('lt-cfg-describe-sec', curRules.describeDuration),
        describeMode: _getVal('lt-cfg-describe-mode', curRules.describeMode),
        hangmanShowFirstLast: _getChecked('lt-cfg-hangman-fl', curRules.hangmanShowFirstLast),
        scrambleLockFirst: _getChecked('lt-cfg-scramble-lock', curRules.scrambleLockFirst),
        quizShuffle: _getChecked('lt-cfg-quiz-shuffle', curRules.quizShuffle),
        quizShowExplanation: _getChecked('lt-cfg-quiz-explain', curRules.quizShowExplanation)
      }, true);
    }

    if (window.ltAnimations) {
      window.ltAnimations.save({
        enabled: _getChecked('lt-cfg-anim-enabled', true),
        overlayStyle: _getVal('lt-cfg-anim-overlay', 'pop'),
        countdownStyle: _getVal('lt-cfg-anim-countdown', 'pop'),
        confettiEnabled: _getChecked('lt-cfg-anim-confetti', true),
        shakeEnabled: _getChecked('lt-cfg-anim-shake', true),
        turnBannerAnim: _getChecked('lt-cfg-anim-turn', true)
      });
    }

    if (window.ltAudioFx) {
      const evMap = {};
      window.ltAudioFx.EVENTS.forEach(ev => {
        evMap[ev] = _getVal('lt-cfg-snd-ev-' + ev, 'pack');
      });
      window.ltAudioFx.save({
        pack: _getVal('lt-cfg-sound-pack', 'chime'),
        volume: _getVal('lt-cfg-sound-volume', 75),
        warningTick: _getChecked('lt-cfg-sound-tick', true),
        events: evMap
      });
    }

    if (!keepOpen) closeModal();
    if (!silent && typeof showToast === 'function') {
      const msg = (typeof t === 'function' && t('ltScoringSaved') !== 'ltScoringSaved')
        ? t('ltScoringSaved') : 'Game & scoring settings saved.';
      showToast(msg);
    }
  }

  function resetModalDefaults() {
    _setVal('lt-cfg-good-pts', DEFAULTS.goodPoints);
    _setVal('lt-cfg-bad-pts', DEFAULTS.badPenalty);
    _setVal('lt-cfg-clue-pts', DEFAULTS.cluePenalty);
    _setVal('lt-cfg-auto-clue', DEFAULTS.autoCluePenalties);
    _setVal('lt-cfg-auto-disclosure', DEFAULTS.autoDisclosurePenalties);

    if (window.ltGameRules) {
      const d = window.ltGameRules.DEFAULTS;
      _setVal('lt-cfg-max-wrong', d.maxWrongAttempts);
      _setVal('lt-cfg-input-mode', d.inputModeOverride);
      _setChecked('lt-cfg-deck-lock', d.deckLock);
      _setVal('lt-cfg-hangman-lives', d.hangmanLives);
      _setVal('lt-cfg-match-pairs', d.matchPairs);
      _setVal('lt-cfg-match-mode', d.matchMode);
      _setVal('lt-cfg-clue-start', d.clueStartUnlocked);
      _setVal('lt-cfg-ws-size', d.wsGridSize);
      _setVal('lt-cfg-ws-dir', d.wsDirections);
      _setVal('lt-cfg-describe-sec', d.describeDuration);
      _setVal('lt-cfg-describe-mode', d.describeMode);
      _setChecked('lt-cfg-hangman-fl', d.hangmanShowFirstLast);
      _setChecked('lt-cfg-scramble-lock', d.scrambleLockFirst);
      _setChecked('lt-cfg-quiz-shuffle', d.quizShuffle);
      _setChecked('lt-cfg-quiz-explain', d.quizShowExplanation);
    }

    if (window.ltAnimations) {
      const a = window.ltAnimations.DEFAULTS;
      _setChecked('lt-cfg-anim-enabled', a.enabled);
      _setVal('lt-cfg-anim-overlay', a.overlayStyle);
      _setVal('lt-cfg-anim-countdown', a.countdownStyle);
      _setChecked('lt-cfg-anim-confetti', a.confettiEnabled);
      _setChecked('lt-cfg-anim-shake', a.shakeEnabled);
      _setChecked('lt-cfg-anim-turn', a.turnBannerAnim);
    }

    if (window.ltAudioFx) {
      const s = window.ltAudioFx.DEFAULTS;
      _setVal('lt-cfg-sound-pack', s.pack);
      _setVal('lt-cfg-sound-volume', s.volume);
      const volSpan = document.getElementById('lt-cfg-sound-volume-val');
      if (volSpan) volSpan.textContent = String(s.volume);
      _setChecked('lt-cfg-sound-tick', s.warningTick);
      _renderSoundEventsList(s);
    }
  }

  function wireUI() {
    const navBtn = document.getElementById('nav-scoring-settings-btn');
    if (navBtn) navBtn.addEventListener('click', openModal);

    const closeBtn = document.getElementById('lt-scoring-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const cancelBtn = document.getElementById('lt-scoring-cancel-btn');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

    const resetBtn = document.getElementById('lt-scoring-reset-btn');
    if (resetBtn) resetBtn.addEventListener('click', resetModalDefaults);

    const saveBtn = document.getElementById('lt-scoring-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', saveFromModal);

    const tabsWrap = document.getElementById('lt-settings-tabs');
    if (tabsWrap) {
      tabsWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tab]');
        if (!btn) return;
        const tab = btn.getAttribute('data-tab');
        tabsWrap.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('#lt-scoring-settings-modal [data-tab-panel]').forEach(p => {
          p.classList.toggle('active', p.getAttribute('data-tab-panel') === tab);
        });
      });
    }

    const volSlider = document.getElementById('lt-cfg-sound-volume');
    if (volSlider) {
      volSlider.addEventListener('input', () => {
        const volSpan = document.getElementById('lt-cfg-sound-volume-val');
        if (volSpan) volSpan.textContent = volSlider.value;
      });
    }

    const ov = document.getElementById('lt-scoring-settings-overlay');
    if (ov) {
      ov.addEventListener('click', (e) => {
        if (e.target === ov) closeModal();
      });
    }
  }

  window.ltScoringSettings = {
    load,
    save,
    get,
    applyToGlobals,
    triggerAutoClue,
    triggerAutoDisclosure,
    openModal,
    closeModal,
    DEFAULTS: { ...DEFAULTS }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      load();
      wireUI();
    });
  } else {
    load();
    wireUI();
  }
})();
