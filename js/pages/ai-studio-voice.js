/**
 * js/pages/ai-studio-voice.js
 * Voice interaction controller for AI Studio:
 * - Speech-to-Text dictation (SpeechTranscriber) with live mic meter & barge-in
 * - Streaming sentence-by-sentence TTS (Voice Mode / Auto-Read)
 * - TTS Pause/Resume & inline playback speed control
 */
(function (global) {
  'use strict';

  var RATE_STEPS = [1.0, 1.25, 1.5, 0.8];
  var _isListening = false;
  var _activeTarget = 'prompt'; // 'prompt' | 'followup'
  var _voiceMode = false;
  var _streamActive = false;
  var _streamSentLen = 0;
  var _streamInThink = false;
  var _currentRate = 1.0;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _setMicUi(listening, target) {
    _isListening = Boolean(listening);
    var pBtn = document.getElementById('ais-mic-btn');
    var fBtn = document.getElementById('ais-followup-mic-btn');
    var meter = document.getElementById('ais-mic-meter');
    var fill = document.getElementById('ais-mic-meter-fill');
    if (pBtn) {
      pBtn.classList.toggle('is-recording', _isListening && target === 'prompt');
      pBtn.setAttribute('aria-pressed', (_isListening && target === 'prompt') ? 'true' : 'false');
    }
    if (fBtn) {
      fBtn.classList.toggle('is-recording', _isListening && target === 'followup');
      fBtn.setAttribute('aria-pressed', (_isListening && target === 'followup') ? 'true' : 'false');
    }
    if (meter) meter.hidden = !_isListening;
    if (fill && !_isListening) fill.style.transform = 'scaleX(0)';
  }

  function _updateMeter(level) {
    var fill = document.getElementById('ais-mic-meter-fill');
    if (!fill) return;
    var clamped = Math.max(0.03, Math.min(1, Number(level) || 0));
    fill.style.transform = 'scaleX(' + clamped.toFixed(3) + ')';
  }

  function stopListening() {
    if (!_isListening) return;
    _setMicUi(false, _activeTarget);
    if (global.SpeechTranscriber && typeof global.SpeechTranscriber.stop === 'function') {
      try { global.SpeechTranscriber.stop(); } catch (_) {}
    }
  }

  async function toggleDictation(target) {
    if (!global.SpeechTranscriber) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisSttUnavailable', 'Speech-to-Text service is unavailable.'), true);
      }
      return;
    }
    if (_isListening) {
      var sameTarget = (_activeTarget === target);
      stopListening();
      if (sameTarget) return;
    }

    // Barge-in: stop TTS immediately when user starts dictating
    if (global.TtsService && typeof global.TtsService.stop === 'function') {
      global.TtsService.stop();
    }

    _activeTarget = target === 'followup' ? 'followup' : 'prompt';
    var inputEl = document.getElementById(_activeTarget === 'followup' ? 'ais-followup-input' : 'ais-question-input');
    _setMicUi(true, _activeTarget);

    global.SpeechTranscriber.on('onStateChange', function (st) {
      if (st === 'idle' || st === 'error') {
        _setMicUi(false, _activeTarget);
      }
    });
    global.SpeechTranscriber.on('onMicLevel', function (lvl) {
      if (_isListening) _updateMeter(lvl);
      // Barge-in if TTS somehow restarted
      if (lvl > 0.18 && global.TtsService && global.TtsService.isSpeaking()) {
        global.TtsService.stop();
      }
    });
    global.SpeechTranscriber.on('onInterimResult', null);
    global.SpeechTranscriber.on('onFinalResult', function (fullText, finalChunk) {
      var text = String(finalChunk || fullText || '').trim();
      if (!text) return;
      if (inputEl) {
        if (global.AiStudioMentions && typeof global.AiStudioMentions.appendText === 'function' && inputEl.isContentEditable) {
          global.AiStudioMentions.appendText(inputEl, text);
        } else {
          var prev = inputEl.value.trim();
          inputEl.value = prev ? (prev + ' ' + text) : text;
        }
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      // In Voice Mode, auto-submit finalized dictation and stop mic during reply
      if (_voiceMode && global.AiStudioApp) {
        stopListening();
        if (_activeTarget === 'followup' && typeof global.AiStudioApp.sendFollowUp === 'function') {
          global.AiStudioApp.sendFollowUp();
        } else if (typeof global.AiStudioApp.runGeneration === 'function') {
          global.AiStudioApp.runGeneration();
        }
      }
    });
    global.SpeechTranscriber.on('onError', function (msg) {
      _setMicUi(false, _activeTarget);
      if (msg && typeof global.showToast === 'function') {
        global.showToast(msg, true);
      }
    });

    var ok = await global.SpeechTranscriber.start({});

    if (!ok) {
      _setMicUi(false, _activeTarget);
    }
  }

  // ── Streaming Sentence-by-Sentence TTS for Voice Mode ──────────────────
  function onGenerationStart() {
    _streamActive = false;
    _streamSentLen = 0;
    _streamInThink = false;
    if (!_voiceMode || !global.TtsService || typeof global.TtsService.startStream !== 'function') return;
    _streamActive = true;
    global.TtsService.startStream();
  }

  function _stripThinkForSpeech(text) {
    // Remove complete <think>...</think> blocks and anything after an unclosed <think>
    var cleaned = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, ' ');
    var openIdx = cleaned.toLowerCase().indexOf('<think>');
    if (openIdx !== -1) {
      cleaned = cleaned.slice(0, openIdx);
    }
    return cleaned;
  }

  function onGenerationToken(fullText) {
    if (!_streamActive || !global.TtsService || typeof global.TtsService.pushStreamText !== 'function') return;
    var speakable = _stripThinkForSpeech(fullText);
    if (speakable.length <= _streamSentLen) return;
    var pending = speakable.slice(_streamSentLen);
    // Find last sentence boundary (. ! ? ; \n)
    var lastBoundary = -1;
    var re = /[.!?;\n]+(?:\s|$)/g;
    var m;
    while ((m = re.exec(pending)) !== null) {
      lastBoundary = m.index + m[0].length;
    }
    if (lastBoundary > 0) {
      var chunk = pending.slice(0, lastBoundary).trim();
      _streamSentLen += lastBoundary;
      if (chunk) global.TtsService.pushStreamText(chunk);
    }
  }

  function onGenerationEnd(finalText, aborted) {
    if (!_streamActive || !global.TtsService) return;
    _streamActive = false;
    if (aborted) {
      global.TtsService.stop();
      return;
    }
    var speakable = _stripThinkForSpeech(finalText);
    var remaining = speakable.slice(_streamSentLen).trim();
    if (remaining && typeof global.TtsService.pushStreamText === 'function') {
      global.TtsService.pushStreamText(remaining);
    }
    if (typeof global.TtsService.endStream === 'function') {
      global.TtsService.endStream();
    }
  }

  function _syncTtsControls(state) {
    var pauseBtn = document.getElementById('ais-tts-pause-btn');
    var pauseImg = pauseBtn ? pauseBtn.querySelector('img') : null;
    var pauseLbl = pauseBtn ? pauseBtn.querySelector('span') : null;
    var speakBtn = document.getElementById('ais-speak-btn');
    var speakLbl = speakBtn ? speakBtn.querySelector('span') : null;

    var active = (state === 'speaking' || state === 'synthesizing' || state === 'paused');
    if (pauseBtn) {
      pauseBtn.hidden = !active;
      pauseBtn.disabled = (state === 'synthesizing');
    }
    if (pauseImg) {
      pauseImg.src = state === 'paused' ? '../assets/icons/play.svg' : '../assets/icons/pause.svg';
    }
    if (pauseLbl) {
      pauseLbl.textContent = state === 'paused'
        ? _t('aisTtsResumeBtn', 'Resume')
        : _t('aisTtsPauseBtn', 'Pause');
    }
    if (speakLbl) {
      speakLbl.textContent = active
        ? _t('aisTtsStopBtn', 'Stop')
        : _t('ttsReadAloudBtn', 'Read aloud');
    }
  }

  function _syncRateLabel(rate) {
    _currentRate = rate || 1.0;
    var btn = document.getElementById('ais-tts-rate-btn');
    if (btn) btn.textContent = _currentRate + 'x';
  }

  function init() {
    try {
      _voiceMode = global.localStorage && global.localStorage.getItem('cmt-ais-voice-mode') === '1';
    } catch (_) {}

    var vmChk = document.getElementById('ais-voice-mode-chk');
    if (vmChk) {
      vmChk.checked = _voiceMode;
      vmChk.addEventListener('change', function () {
        _voiceMode = Boolean(vmChk.checked);
        try { global.localStorage.setItem('cmt-ais-voice-mode', _voiceMode ? '1' : '0'); } catch (_) {}
        if (!_voiceMode && _streamActive && global.TtsService) {
          _streamActive = false;
          global.TtsService.stop();
        }
      });
    }

    var micBtn = document.getElementById('ais-mic-btn');
    if (micBtn) micBtn.addEventListener('click', function () { toggleDictation('prompt'); });

    var fuMicBtn = document.getElementById('ais-followup-mic-btn');
    if (fuMicBtn) fuMicBtn.addEventListener('click', function () { toggleDictation('followup'); });

    var pauseBtn = document.getElementById('ais-tts-pause-btn');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', function () {
        if (!global.TtsService) return;
        if (global.TtsService.getState() === 'paused') global.TtsService.resume();
        else global.TtsService.pause();
      });
    }

    var rateBtn = document.getElementById('ais-tts-rate-btn');
    if (rateBtn) {
      rateBtn.addEventListener('click', async function () {
        if (!global.TtsService) return;
        var sorted = RATE_STEPS.slice().sort(function (a, b) { return a - b; });
        var idx = RATE_STEPS.indexOf(_currentRate);
        var nextRate;
        if (idx !== -1) {
          nextRate = RATE_STEPS[(idx + 1) % RATE_STEPS.length];
        } else {
          nextRate = sorted.find(function (r) { return r > _currentRate + 0.001; }) || sorted[0];
        }
        _syncRateLabel(nextRate);
        if (typeof global.TtsService.setRate === 'function') {
          await global.TtsService.setRate(nextRate);
        } else {
          await global.TtsService.setConfig({ rate: nextRate });
        }
      });
    }

    if (global.TtsService) {
      if (typeof global.TtsService.getConfig === 'function') {
        global.TtsService.getConfig(false).then(function (cfg) {
          if (cfg && typeof cfg.rate === 'number') _syncRateLabel(cfg.rate);
        }).catch(function () {});
      }
      if (typeof global.TtsService.onRateChange === 'function') {
        global.TtsService.onRateChange(_syncRateLabel);
      }
      if (typeof global.TtsService.onStateChange === 'function') {
        global.TtsService.onStateChange(_syncTtsControls);
      }
    }
  }

  global.AiStudioVoice = {
    init: init,
    toggleDictation: toggleDictation,
    stopListening: stopListening,
    onGenerationStart: onGenerationStart,
    onGenerationToken: onGenerationToken,
    onGenerationEnd: onGenerationEnd,
    isVoiceMode: function () { return _voiceMode; }
  };
})(typeof window !== 'undefined' ? window : this);
