/**
 * js/shared/tts-service.js
 * Unified Hybrid Text-to-Speech Service (Offline Piper Neural TTS + Web Speech API fallback).
 */
(function (global) {
  'use strict';

  var CONFIG_STORAGE_KEY = 'cmt-tts-config';
  var state = 'idle'; // 'idle' | 'synthesizing' | 'speaking' | 'paused'
  var activeRunId = 0;
  var activeAudio = null;
  var activeAudioUrl = '';
  var activeAudioResolve = null;
  var activeAudioSynthRate = 1.0;
  var activeSleepCancel = null;
  var activeRequestId = '';
  var activeUtterance = null;
  var activeRate = 1.0;
  var listeners = [];
  var rateListeners = [];
  var cachedConfig = null;
  var cachedCatalog = null;

  function _clampRate(value, fallback) {
    var num = Number(value);
    if (!isFinite(num) || num <= 0) return fallback || 1.0;
    return Math.max(0.5, Math.min(2.0, num));
  }

  function _notifyRate(nextRate) {
    for (var i = 0; i < rateListeners.length; i++) {
      try { rateListeners[i](nextRate); } catch (_) {}
    }
  }

  function _applyLiveRate(nextRate) {
    var clamped = _clampRate(nextRate, 1.0);
    activeRate = clamped;
    if (activeStream) {
      activeStream.rate = clamped;
    }
    if (activeAudio) {
      var base = (activeAudioSynthRate > 0 && isFinite(activeAudioSynthRate)) ? activeAudioSynthRate : 1.0;
      try {
        activeAudio.playbackRate = Math.max(0.5, Math.min(2.0, clamped / base));
      } catch (_) {}
    }
    _notifyRate(clamped);
  }

  var LOCALE_MAP = {
    en: 'en-GB',
    fr: 'fr-FR',
    de: 'de-DE',
    it: 'it-IT'
  };

  function _isDesktop() {
    if (global.Desktop && typeof global.Desktop.isElectron === 'function') {
      return !!global.Desktop.isElectron();
    }
    return !!(global.electronApi && global.electronApi.isElectron === true);
  }

  function _notifyState(nextState) {
    state = nextState || 'idle';
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (_) {}
    }
  }

  function _readLocalConfig() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  function _writeLocalConfig(cfg) {
    try {
      if (global.localStorage && cfg) {
        global.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
      }
    } catch (_) {}
  }

  async function getConfig(forceRefresh) {
    if (cachedConfig && !forceRefresh) return cachedConfig;
    var local = _readLocalConfig();
    if (global.electronApi && typeof global.electronApi.ttsGetConfig === 'function') {
      try {
        var res = await global.electronApi.ttsGetConfig();
        if (res && res.ok && res.config) {
          cachedConfig = res.config;
          _writeLocalConfig(cachedConfig);
          return cachedConfig;
        }
      } catch (_) {}
    }
    cachedConfig = local || {
      engine: 'auto',
      rate: 1.0,
      voicesByLang: {
        en: 'en_GB-alba-medium',
        fr: 'fr_FR-siwis-medium',
        de: 'de_DE-thorsten-medium',
        it: 'it_IT-paola-medium'
      }
    };
    return cachedConfig;
  }

  async function setConfig(patch) {
    var current = await getConfig(false);
    var next = {
      engine: (patch && patch.engine) || current.engine || 'auto',
      rate: (patch && patch.rate !== undefined && isFinite(Number(patch.rate)))
        ? _clampRate(patch.rate, current.rate || 1.0)
        : _clampRate(current.rate, 1.0),
      voicesByLang: Object.assign({}, current.voicesByLang || {}, (patch && patch.voicesByLang) || {})
    };
    cachedConfig = next;
    _writeLocalConfig(next);
    if (patch && patch.rate !== undefined && isFinite(Number(patch.rate))) {
      _applyLiveRate(next.rate);
    }
    if (global.electronApi && typeof global.electronApi.ttsSetConfig === 'function') {
      try {
        var res = await global.electronApi.ttsSetConfig(next);
        if (res && res.ok && res.config) {
          cachedConfig = res.config;
          _writeLocalConfig(cachedConfig);
        }
      } catch (_) {}
    }
    return cachedConfig;
  }

  function setRate(rate, options) {
    var opts = options || {};
    var clamped = _clampRate(rate, activeRate || 1.0);
    _applyLiveRate(clamped);
    if (opts.persist === false) {
      return Promise.resolve(cachedConfig || { rate: clamped });
    }
    return setConfig({ rate: clamped });
  }

  async function listModels(forceRefresh) {
    if (cachedCatalog && !forceRefresh) return cachedCatalog;
    if (global.electronApi && typeof global.electronApi.ttsListModels === 'function') {
      try {
        var res = await global.electronApi.ttsListModels();
        if (res && res.ok) {
          cachedCatalog = res;
          if (res.config) {
            cachedConfig = res.config;
            _writeLocalConfig(res.config);
          }
          return res;
        }
      } catch (_) {}
    }
    return {
      ok: true,
      hasEngine: false,
      enginePath: '',
      config: await getConfig(false),
      models: []
    };
  }

  function invalidateCache() {
    cachedCatalog = null;
    cachedConfig = null;
  }

  /**
   * Strip Markdown, KaTeX math delimiters, HTML tags, and decorative brackets for clean speech.
   */
  function sanitizeText(raw) {
    if (!raw) return '';
    var text = String(raw);
    // Normalize line endings before stripping markup
    text = text.replace(/\r\n?/g, '\n');
    // Remove fenced code blocks
    text = text.replace(/```[\s\S]*?```/g, ' ');
    // Preserve breaks from block-level HTML tags and <br>
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|section|article)>/gi, '\n');
    // Remove remaining HTML tags
    text = text.replace(/<[^>]+>/g, ' ');
    // Inline code backticks -> keep inner text
    text = text.replace(/`([^`]+)`/g, '$1');
    // Images ![alt](url) -> alt
    text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    // Links [label](url) -> label
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    // Display & inline math delimiters
    text = text.replace(/\$\$([\s\S]*?)\$\$/g, ' ');
    text = text.replace(/\$([^$\n]+)\$/g, '$1');
    // Headings, blockquotes, list markers, bold/italic
    text = text.replace(/^#{1,6}\s+/gm, '');
    text = text.replace(/^>\s?/gm, '');
    text = text.replace(/^[-*+]\s+/gm, '');
    text = text.replace(/(\*\*|__|\*|_|~~)/g, '');
    // Collapse horizontal whitespace while preserving line/paragraph breaks
    text = text.replace(/[ \t\f\v]+/g, ' ');
    text = text.replace(/ *\n */g, '\n');
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim();
  }

  var LINE_BREAK_PAUSE_MS = 300;
  var PARAGRAPH_BREAK_PAUSE_MS = 550;

  function _splitLongTextIntoSegments(text, maxLen) {
    var limit = maxLen || 240;
    var clean = String(text || '').trim();
    if (!clean) return [];
    if (clean.length <= limit) return [clean];

    var sentences = clean.split(/(?<=[.!?;])\s+/);
    var chunks = [];
    var buf = '';
    for (var i = 0; i < sentences.length; i++) {
      var part = sentences[i].trim();
      if (!part) continue;
      if ((buf + ' ' + part).trim().length <= limit) {
        buf = (buf ? buf + ' ' + part : part);
      } else {
        if (buf) chunks.push(buf);
        if (part.length <= limit) {
          buf = part;
        } else {
          var words = part.split(/\s+/);
          buf = '';
          for (var w = 0; w < words.length; w++) {
            if ((buf + ' ' + words[w]).trim().length <= limit) {
              buf = buf ? buf + ' ' + words[w] : words[w];
            } else {
              if (buf) chunks.push(buf);
              buf = words[w];
            }
          }
        }
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  }

  function splitIntoChunkItems(text, maxLen) {
    var limit = maxLen || 240;
    var raw = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return [];

    var lines = raw.split(/\n/);
    var items = [];
    var blankCount = 0;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) {
        blankCount += 1;
        continue;
      }
      if (items.length > 0) {
        var prev = items[items.length - 1];
        prev.pauseAfterMs = Math.max(
          prev.pauseAfterMs || 0,
          blankCount > 0 ? PARAGRAPH_BREAK_PAUSE_MS : LINE_BREAK_PAUSE_MS
        );
      }
      blankCount = 0;
      var segments = _splitLongTextIntoSegments(line, limit);
      for (var s = 0; s < segments.length; s++) {
        items.push({ text: segments[s], pauseAfterMs: 0 });
      }
    }
    return items;
  }

  function splitIntoChunks(text, maxLen) {
    return splitIntoChunkItems(text, maxLen).map(function (item) {
      return item.text;
    });
  }

  function detectLanguage(text) {
    var s = ' ' + String(text || '').toLowerCase() + ' ';
    var scores = { en: 0, fr: 0, de: 0, it: 0 };

    var enWords = s.match(/(?:^|[\s(["'])(the|and|is|are|was|were|that|this|these|those|with|for|from|have|has|had|not|you|your|they|their|which|will|would|could|should|can|to|of|in|on|at|by|or|as|be|an|it|its|we|our|but|if|all|more|when|what|how|there|here|about|into|also|only|some|such|than|then|them|been|being|do|does|did|one|two|use|used|using)(?=[\s.,!?;:)\]"']|$)/g);
    if (enWords) scores.en += enWords.length;

    var deChars = s.match(/[äöüß]/g);
    var deWords = s.match(/(?:^|[\s(["'])(der|die|das|und|ist|nicht|ich|sie|ein|eine|mit|für|auf|hallo|guten|danke)(?=[\s.,!?;:)\]"']|$)/g);
    if (deChars) scores.de += deChars.length * 2;
    if (deWords) scores.de += deWords.length;

    var itChars = s.match(/[ì]/g);
    var itWords = s.match(/(?:^|[\s(["'])(il|lo|gli|che|non|per|una|uno|sono|con|della|delle|ciao|grazie|buongiorno|questa|questo)(?=[\s.,!?;:)\]"']|$)/g);
    if (itChars) scores.it += itChars.length * 2;
    if (itWords) scores.it += itWords.length;

    var frStrongChars = s.match(/[çêëîïûÿœ]/g);
    var frChars = s.match(/[àâéèôù]/g);
    var frWords = s.match(/(?:^|[\s(["'])(le|la|les|des|est|pour|dans|avec|une|un|qui|que|sont|bonjour|merci|vous|nous|comment)(?=[\s.,!?;:)\]"']|$)/g);
    if (frStrongChars) scores.fr += frStrongChars.length * 2;
    if (frChars) scores.fr += frChars.length;
    if (frWords) scores.fr += frWords.length;

    var appLang = '';
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      var rawLang = String(global.i18n.getLang() || 'en').slice(0, 2).toLowerCase();
      if (LOCALE_MAP[rawLang]) appLang = rawLang;
    }
    if (appLang && scores[appLang] > 0) {
      scores[appLang] += 0.5;
    }

    var bestLang = appLang || 'en';
    var bestScore = 0;
    var langs = ['en', 'fr', 'de', 'it'];
    for (var i = 0; i < langs.length; i++) {
      var code = langs[i];
      if (scores[code] > bestScore) {
        bestScore = scores[code];
        bestLang = code;
      }
    }
    return bestLang;
  }

  function _base64ToWavBlob(b64) {
    var binary = global.atob(b64);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: 'audio/wav' });
  }

  function _cleanupAudio() {
    if (activeAudioResolve) {
      var resFn = activeAudioResolve;
      activeAudioResolve = null;
      try { resFn(); } catch (_) {}
    }
    if (activeAudio) {
      try {
        activeAudio.onplay = null;
        activeAudio.onended = null;
        activeAudio.onerror = null;
        activeAudio.pause();
        activeAudio.src = '';
      } catch (_) {}
      activeAudio = null;
    }
    activeAudioSynthRate = 1.0;
    if (activeAudioUrl) {
      try { global.URL.revokeObjectURL(activeAudioUrl); } catch (_) {}
      activeAudioUrl = '';
    }
  }

  function _sleepWithPause(ms, runId) {
    var waitMs = Math.max(0, Number(ms) || 0);
    if (waitMs <= 0 || runId !== activeRunId) return Promise.resolve();
    var speedFactor = Math.max(0.75, Math.min(1.5, activeRate || 1.0));
    var remaining = Math.round(waitMs / speedFactor);
    return new Promise(function (resolve) {
      var step = 40;
      var timer = null;
      var cancel = function () {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (activeSleepCancel === cancel) activeSleepCancel = null;
        resolve();
      };
      activeSleepCancel = cancel;
      var tick = function () {
        if (runId !== activeRunId) {
          cancel();
          return;
        }
        if (state === 'paused') {
          timer = setTimeout(tick, step);
          return;
        }
        if (remaining <= 0) {
          cancel();
          return;
        }
        var d = Math.min(step, remaining);
        remaining -= d;
        timer = setTimeout(tick, d);
      };
      timer = setTimeout(tick, Math.min(step, remaining));
    });
  }

  function stop() {
    activeRunId += 1;
    if (activeSleepCancel) {
      try { activeSleepCancel(); } catch (_) {}
      activeSleepCancel = null;
    }
    if (activeStream) {
      if (activeStream._wake) {
        try { activeStream._wake(); } catch (_) {}
        activeStream._wake = null;
      }
      if (activeStream.doneResolve) {
        try { activeStream.doneResolve({ ok: false, aborted: true }); } catch (_) {}
      }
      activeStream = null;
    }
    _cleanupAudio();
    if (activeRequestId) {
      try {
        if (global.Desktop && typeof global.Desktop.ttsAbort === 'function') {
          global.Desktop.ttsAbort(activeRequestId);
        } else if (global.electronApi && typeof global.electronApi.ttsAbort === 'function') {
          global.electronApi.ttsAbort({ requestId: activeRequestId });
        }
      } catch (_) {}
      activeRequestId = '';
    }
    activeUtterance = null;
    if (typeof global.speechSynthesis !== 'undefined') {
      try {
        if (global.speechSynthesis.speaking || global.speechSynthesis.pending || global.speechSynthesis.paused) {
          global.speechSynthesis.cancel();
        }
      } catch (_) {}
    }
    _notifyState('idle');
  }

  function pause() {
    if (activeAudio && !activeAudio.paused) {
      try { activeAudio.pause(); } catch (_) {}
      _notifyState('paused');
      return;
    }
    if (typeof global.speechSynthesis !== 'undefined' && global.speechSynthesis.speaking) {
      try { global.speechSynthesis.pause(); } catch (_) {}
      _notifyState('paused');
    }
  }

  function resume() {
    if (activeAudio && activeAudio.paused && state === 'paused') {
      try { activeAudio.play(); } catch (_) {}
      _notifyState('speaking');
      return;
    }
    if (typeof global.speechSynthesis !== 'undefined' && global.speechSynthesis.paused) {
      try { global.speechSynthesis.resume(); } catch (_) {}
      _notifyState('speaking');
    }
  }

  function _pickWebSpeechVoice(langCode) {
    if (typeof global.speechSynthesis === 'undefined' || !global.speechSynthesis.getVoices) return null;
    var voices = global.speechSynthesis.getVoices() || [];
    var short = String(langCode || 'en').slice(0, 2).toLowerCase();
    var targetLocale = LOCALE_MAP[short] || 'en-GB';
    return voices.find(function (v) { return v.lang && v.lang.toLowerCase() === targetLocale.toLowerCase(); })
      || voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf(short + '-') === 0; })
      || voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf(short) === 0; })
      || null;
  }

  function _speakWebSpeechChunk(text, langCode, rate, runId) {
    return new Promise(function (resolve, reject) {
      if (typeof global.speechSynthesis === 'undefined' || typeof global.SpeechSynthesisUtterance === 'undefined') {
        reject(new Error('Web Speech API is unavailable'));
        return;
      }
      if (runId !== activeRunId) { resolve(); return; }
      var utter = new global.SpeechSynthesisUtterance(text);
      var short = String(langCode || 'en').slice(0, 2).toLowerCase();
      utter.lang = LOCALE_MAP[short] || 'en-GB';
      utter.rate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
      var voice = _pickWebSpeechVoice(short);
      if (voice) utter.voice = voice;
      utter.onstart = function () {
        if (runId === activeRunId) _notifyState('speaking');
      };
      utter.onend = function () {
        if (activeUtterance === utter) activeUtterance = null;
        resolve();
      };
      utter.onerror = function (ev) {
        if (activeUtterance === utter) activeUtterance = null;
        if (ev && ev.error === 'canceled') resolve();
        else reject(new Error((ev && ev.error) || 'Speech synthesis failed'));
      };
      if (runId !== activeRunId) { resolve(); return; }
      activeUtterance = utter;
      global.speechSynthesis.speak(utter);
    });
  }

  function _playWavBlob(blob, runId, synthRate) {
    return new Promise(function (resolve, reject) {
      if (runId !== activeRunId) { resolve(); return; }
      _cleanupAudio();
      activeAudioResolve = resolve;
      var baseRate = (synthRate > 0 && isFinite(synthRate)) ? synthRate : 1.0;
      activeAudioSynthRate = baseRate;
      var url = global.URL.createObjectURL(blob);
      activeAudioUrl = url;
      var audio = new global.Audio(url);
      try {
        audio.playbackRate = Math.max(0.5, Math.min(2.0, (activeRate || 1.0) / baseRate));
      } catch (_) {}
      activeAudio = audio;
      audio.onplay = function () {
        if (runId === activeRunId) _notifyState('speaking');
      };
      audio.onended = function () {
        activeAudioResolve = null;
        _cleanupAudio();
        resolve();
      };
      audio.onerror = function () {
        activeAudioResolve = null;
        if (runId !== activeRunId) {
          resolve();
          return;
        }
        _cleanupAudio();
        reject(new Error('Audio playback failed'));
      };
      audio.play().catch(function (err) {
        if (runId !== activeRunId) {
          activeAudioResolve = null;
          resolve();
          return;
        }
        if (err && err.name === 'AbortError' && state === 'paused') {
          return;
        }
        activeAudioResolve = null;
        _cleanupAudio();
        reject(err);
      });
    });
  }

  async function _canUsePiper(lang, voiceIdOverride) {
    if (!_isDesktop() || !global.electronApi) {
      return null;
    }
    var cfg = await getConfig(false);
    if (cfg.engine === 'system') return null;
    var catalog = await listModels(false);
    if (!catalog || !catalog.hasEngine) return null;

    var targetVoiceId = voiceIdOverride || (cfg.voicesByLang && cfg.voicesByLang[lang]);
    var installed = (catalog.models || []).filter(function (m) { return m.installed; });
    if (!installed.length) return null;

    var match = installed.find(function (m) { return m.id === targetVoiceId; })
      || installed.find(function (m) { return m.lang === lang; });
    return match ? match.id : null;
  }

  function _synthesizePiperChunk(text, lang, piperVoiceId, rate, reqId) {
    activeRequestId = reqId;
    return global.electronApi.ttsSynthesize({
      text: text,
      lang: lang,
      modelId: piperVoiceId,
      rate: rate,
      requestId: reqId
    }).finally(function () {
      if (activeRequestId === reqId) activeRequestId = '';
    });
  }

  async function speak(rawText, options) {
    var opts = options || {};
    var clean = opts.plainText ? String(rawText || '').trim() : sanitizeText(rawText);
    if (!clean) return { ok: false, error: 'Empty text' };

    stop();
    var runId = activeRunId;
    _notifyState('synthesizing');
    var cfg = await getConfig(false);
    var lang = (opts.lang && opts.lang !== 'auto') ? String(opts.lang).slice(0, 2).toLowerCase() : detectLanguage(clean);
    activeRate = (typeof opts.rate === 'number' && isFinite(opts.rate)) ? _clampRate(opts.rate, 1.0) : _clampRate(cfg.rate, 1.0);
    var chunkItems = splitIntoChunkItems(clean, 240);
    if (!chunkItems.length) {
      _notifyState('idle');
      return { ok: false, error: 'Empty text' };
    }

    try {
      if (typeof opts.onStart === 'function') opts.onStart();
      var piperVoiceId = await _canUsePiper(lang, opts.voiceId);

      if (piperVoiceId) {
        var curSynthRate = activeRate;
        var nextPromise = _synthesizePiperChunk(chunkItems[0].text, lang, piperVoiceId, curSynthRate, 'tts-' + runId + '-0');
        for (var i = 0; i < chunkItems.length; i++) {
          if (runId !== activeRunId) break;
          if (state !== 'speaking' && state !== 'paused') _notifyState('synthesizing');
          var synthRate = curSynthRate;
          var res = await nextPromise;
          if (runId !== activeRunId) break;

          // Prefetch next chunk in parallel while current chunk plays using latest live rate
          if (i + 1 < chunkItems.length) {
            curSynthRate = activeRate;
            nextPromise = _synthesizePiperChunk(chunkItems[i + 1].text, lang, piperVoiceId, curSynthRate, 'tts-' + runId + '-' + (i + 1));
          } else {
            nextPromise = null;
          }

          if (res && res.ok && res.wavBase64) {
            await _playWavBlob(_base64ToWavBlob(res.wavBase64), runId, synthRate);
          } else if (cfg.engine === 'auto') {
            await _speakWebSpeechChunk(chunkItems[i].text, lang, activeRate, runId);
          } else {
            throw new Error((res && res.error) || 'Piper synthesis failed');
          }

          if (i + 1 < chunkItems.length && chunkItems[i].pauseAfterMs > 0) {
            await _sleepWithPause(chunkItems[i].pauseAfterMs, runId);
          }
        }
      } else {
        if (cfg.engine === 'piper') {
          throw new Error('Piper engine or voice for "' + lang + '" is not installed');
        }
        for (var j = 0; j < chunkItems.length; j++) {
          if (runId !== activeRunId) break;
          await _speakWebSpeechChunk(chunkItems[j].text, lang, activeRate, runId);
          if (j + 1 < chunkItems.length && chunkItems[j].pauseAfterMs > 0) {
            await _sleepWithPause(chunkItems[j].pauseAfterMs, runId);
          }
        }
      }

      if (runId === activeRunId) {
        _notifyState('idle');
        if (typeof opts.onEnd === 'function') opts.onEnd();
      }
      return { ok: true };
    } catch (err) {
      if (runId !== activeRunId) {
        return { ok: false, aborted: true };
      }
      _notifyState('idle');
      if (typeof opts.onError === 'function') opts.onError(err);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // ── Streaming Sentence-by-Sentence TTS Queue ────────────────────────────
  var activeStream = null;

  function startStream(options) {
    stop();
    var runId = activeRunId;
    var opts = options || {};
    var streamObj = {
      runId: runId,
      opts: opts,
      queue: [],
      ended: false,
      running: false,
      cfg: null,
      piperVoiceId: null,
      lang: opts.lang && opts.lang !== 'auto' ? String(opts.lang).slice(0, 2).toLowerCase() : '',
      rate: typeof opts.rate === 'number' ? opts.rate : null,
      initPromise: null,
      doneResolve: null,
      donePromise: null,
      chunkIdx: 0
    };
    streamObj.donePromise = new Promise(function (resolve) { streamObj.doneResolve = resolve; });
    streamObj.initPromise = (async function () {
      streamObj.cfg = await getConfig(false);
      if (streamObj.rate === null) {
        streamObj.rate = _clampRate(streamObj.cfg.rate, 1.0);
      } else {
        streamObj.rate = _clampRate(streamObj.rate, 1.0);
      }
      activeRate = streamObj.rate;
    })();
    activeStream = streamObj;
    if (typeof opts.onStart === 'function') opts.onStart();
    return streamObj;
  }

  async function _pumpStream(streamObj) {
    if (!streamObj || streamObj.running || streamObj.runId !== activeRunId) return;
    streamObj.running = true;
    try {
      await streamObj.initPromise;
      while (streamObj.runId === activeRunId) {
        if (!streamObj.queue.length) {
          if (streamObj.ended) break;
          await new Promise(function (r) { streamObj._wake = r; });
          streamObj._wake = null;
          continue;
        }
        var item = streamObj.queue.shift();
        if (!streamObj.lang) streamObj.lang = detectLanguage(item.text);
        if (streamObj.piperVoiceId === null && streamObj.cfg.engine !== 'system') {
          streamObj.piperVoiceId = (await _canUsePiper(streamObj.lang, streamObj.opts.voiceId)) || '';
        }
        var usePiper = Boolean(streamObj.piperVoiceId);
        try {
          if (usePiper) {
            if (state !== 'speaking' && state !== 'paused') _notifyState('synthesizing');
            if (!item.synthPromise) {
              item.synthRate = activeRate || streamObj.rate || 1.0;
              item.synthPromise = _synthesizePiperChunk(
                item.text,
                streamObj.lang,
                streamObj.piperVoiceId,
                item.synthRate,
                'tts-s-' + streamObj.runId + '-' + (streamObj.chunkIdx++)
              );
            }
            var res = await item.synthPromise;
            if (streamObj.runId !== activeRunId) break;
            // Prefetch next item if already queued
            if (streamObj.queue.length && !streamObj.queue[0].synthPromise) {
              var nxt = streamObj.queue[0];
              nxt.synthRate = activeRate || streamObj.rate || 1.0;
              nxt.synthPromise = _synthesizePiperChunk(nxt.text, streamObj.lang, streamObj.piperVoiceId, nxt.synthRate, 'tts-s-' + streamObj.runId + '-' + (streamObj.chunkIdx++));
            }
            if (res && res.ok && res.wavBase64) {
              await _playWavBlob(_base64ToWavBlob(res.wavBase64), streamObj.runId, item.synthRate);
            } else if (streamObj.cfg.engine === 'auto') {
              await _speakWebSpeechChunk(item.text, streamObj.lang, activeRate || streamObj.rate, streamObj.runId);
            }
          } else {
            await _speakWebSpeechChunk(item.text, streamObj.lang, activeRate || streamObj.rate, streamObj.runId);
          }
          if (item.pauseAfterMs > 0 && (streamObj.queue.length > 0 || !streamObj.ended)) {
            await _sleepWithPause(item.pauseAfterMs, streamObj.runId);
          }
        } catch (itemErr) {
          if (streamObj.runId !== activeRunId) break;
          if (typeof streamObj.opts.onError === 'function') {
            streamObj.opts.onError(itemErr);
          }
        }
      }
    } catch (err) {
      if (streamObj.runId === activeRunId && typeof streamObj.opts.onError === 'function') {
        streamObj.opts.onError(err);
      }
    } finally {
      streamObj.running = false;
      if (streamObj.runId === activeRunId && streamObj.ended && !streamObj.queue.length) {
        activeStream = null;
        _notifyState('idle');
        if (typeof streamObj.opts.onEnd === 'function') streamObj.opts.onEnd();
        if (streamObj.doneResolve) streamObj.doneResolve({ ok: true });
      }
    }
  }

  function pushStreamText(rawText) {
    if (!activeStream || activeStream.runId !== activeRunId) return;
    var clean = sanitizeText(rawText);
    if (!clean) return;
    var streamObj = activeStream;
    var parts = splitIntoChunkItems(clean, 240);
    parts.forEach(function (partItem) {
      var item = { text: partItem.text, pauseAfterMs: partItem.pauseAfterMs || 0, synthPromise: null, synthRate: activeRate || streamObj.rate || 1.0 };
      if (streamObj.piperVoiceId && streamObj.queue.length === 0) {
        item.synthRate = activeRate || streamObj.rate || 1.0;
        item.synthPromise = _synthesizePiperChunk(partItem.text, streamObj.lang || detectLanguage(partItem.text), streamObj.piperVoiceId, item.synthRate, 'tts-s-' + streamObj.runId + '-' + (streamObj.chunkIdx++));
      }
      streamObj.queue.push(item);
    });
    if (streamObj._wake) {
      var w = streamObj._wake;
      streamObj._wake = null;
      w();
    }
    if (!streamObj.running) {
      streamObj.initPromise.then(function () {
        if (!streamObj.lang && parts.length) streamObj.lang = detectLanguage(parts[0].text);
        if (streamObj.piperVoiceId === null && streamObj.cfg.engine !== 'system') {
          return _canUsePiper(streamObj.lang, streamObj.opts.voiceId).then(function (v) {
            streamObj.piperVoiceId = v || '';
            if (streamObj.piperVoiceId && streamObj.queue.length && !streamObj.queue[0].synthPromise) {
              streamObj.queue[0].synthRate = activeRate || streamObj.rate || 1.0;
              streamObj.queue[0].synthPromise = _synthesizePiperChunk(streamObj.queue[0].text, streamObj.lang, streamObj.piperVoiceId, streamObj.queue[0].synthRate, 'tts-s-' + streamObj.runId + '-' + (streamObj.chunkIdx++));
            }
          });
        }
      }).then(function () {
        _pumpStream(streamObj);
      });
    }
  }

  function endStream() {
    if (!activeStream || activeStream.runId !== activeRunId) return Promise.resolve({ ok: true });
    var streamObj = activeStream;
    streamObj.ended = true;
    if (streamObj._wake) {
      var w = streamObj._wake;
      streamObj._wake = null;
      w();
    }
    if (!streamObj.running && !streamObj.queue.length) {
      activeStream = null;
      _notifyState('idle');
      if (typeof streamObj.opts.onEnd === 'function') streamObj.opts.onEnd();
      if (streamObj.doneResolve) streamObj.doneResolve({ ok: true });
    }
    return streamObj.donePromise;
  }

  async function synthesizeToWav(rawText, options) {
    var opts = options || {};
    var clean = opts.plainText ? String(rawText || '').trim() : sanitizeText(rawText);
    if (!clean) return { ok: false, error: 'Empty text' };
    if (!_isDesktop() || !global.electronApi) {
      return { ok: false, error: 'Offline WAV export requires the desktop app' };
    }
    var cfg = await getConfig(false);
    var lang = (opts.lang && opts.lang !== 'auto') ? String(opts.lang).slice(0, 2).toLowerCase() : detectLanguage(clean);
    var rate = (typeof opts.rate === 'number') ? opts.rate : (cfg.rate || 1.0);
    var piperVoiceId = await _canUsePiper(lang, opts.voiceId);
    if (!piperVoiceId) {
      return { ok: false, error: 'Please install Piper TTS and a voice for "' + lang + '" first' };
    }
    var res = await global.electronApi.ttsSynthesize({
      text: clean,
      lang: lang,
      modelId: piperVoiceId,
      rate: rate
    });
    if (!res || !res.ok || !res.wavBase64) {
      return { ok: false, error: (res && res.error) || 'Synthesis failed' };
    }
    return { ok: true, blob: _base64ToWavBlob(res.wavBase64), voiceId: piperVoiceId, lang: lang };
  }

  var api = {
    getConfig: getConfig,
    setConfig: setConfig,
    setRate: setRate,
    getRate: function () { return activeRate || 1.0; },
    listModels: listModels,
    invalidateCache: invalidateCache,
    sanitizeText: sanitizeText,
    splitIntoChunkItems: splitIntoChunkItems,
    splitIntoChunks: splitIntoChunks,
    detectLanguage: detectLanguage,
    speak: speak,
    startStream: startStream,
    pushStreamText: pushStreamText,
    endStream: endStream,
    stop: stop,
    pause: pause,
    resume: resume,
    synthesizeToWav: synthesizeToWav,
    getState: function () { return state; },
    isSpeaking: function () { return state === 'speaking' || state === 'synthesizing'; },
    onStateChange: function (cb) {
      if (typeof cb !== 'function') return function () {};
      listeners.push(cb);
      return function () {
        listeners = listeners.filter(function (fn) { return fn !== cb; });
      };
    },
    onRateChange: function (cb) {
      if (typeof cb !== 'function') return function () {};
      rateListeners.push(cb);
      return function () {
        rateListeners = rateListeners.filter(function (fn) { return fn !== cb; });
      };
    }
  };

  global.TtsService = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
