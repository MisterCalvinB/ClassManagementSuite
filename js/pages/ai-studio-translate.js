/**
 * js/pages/ai-studio-translate.js
 * DeepL-style Translate tab controller for pages/ai-studio.html.
 * Uses TranslateService + SlmService with rAF-throttled in-place streaming updates.
 */
(function (global) {
  'use strict';

  var _activeTab = 'chat';
  var _activeAbort = null;
  var _isRunning = false;
  var _lastOutput = '';
  var _pendingText = '';
  var _rafId = 0;
  var _autoTimer = null;
  var _channel = null;
  var _segmentCache = Object.create(null);
  var _segmentCacheKey = '';

  function _resetSegmentCache() {
    _segmentCache = Object.create(null);
    _segmentCacheKey = '';
  }

  function _splitSegments(raw) {
    var s = String(raw || '');
    if (!s.trim()) return [];
    // Split on paragraph/line breaks or sentence-ending punctuation followed by whitespace,
    // preserving exact separators so spacing and line breaks round-trip cleanly.
    var re = /([^\r\n.!?…]+(?:[.!?…]+(?=\s|$)|(?=\r?\n|$)))(\s*)/g;
    var parts = [];
    var m;
    while ((m = re.exec(s)) !== null) {
      var body = (m[1] || '').trim();
      var lead = '';
      if (parts.length > 0 && m[1]) {
        var lm = m[1].match(/^\s*/);
        lead = lm ? lm[0] : '';
      }
      if (!body) continue;
      parts.push({
        sepBefore: parts.length === 0 ? '' : (lead || ''),
        text: body,
        sepAfter: m[2] || ''
      });
    }
    return parts.length ? parts : [{ sepBefore: '', text: s.trim(), sepAfter: '' }];
  }

  function _assembleSegments(segments, streamingIdx, streamingText) {
    var out = '';
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      var val = (i === streamingIdx) ? streamingText : _segmentCache[seg.text];
      if (typeof val !== 'string' || !val) continue;
      if (out) out += (seg.sepBefore || segments[i - 1].sepAfter || ' ');
      out += val;
    }
    return out;
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      _channel = new BroadcastChannel('cmt-ai-studio');
    }
  } catch (_) {}

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _el(id) {
    return document.getElementById(id);
  }

  function _countWords(text) {
    var s = String(text || '').trim();
    return s ? s.split(/\s+/).length : 0;
  }

  function _formatTokenStats(tokenCount, tokensPerSec) {
    var tok = Math.max(0, Math.round(Number(tokenCount) || 0));
    var spd = Number(tokensPerSec) || 0;
    var parts = [];
    if (tok > 0) {
      var key = tok === 1 ? 'aisTokenCountOne' : 'aisTokenCountMany';
      var fb = tok === 1 ? '{count} token' : '{count} tokens';
      parts.push(_t(key, fb).replace('{count}', String(tok)));
    }
    if (spd > 0) {
      parts.push(_t('aisTokenSpeed', '{speed} tok/s').replace('{speed}', spd.toFixed(1)));
    }
    return parts.join(' \u00b7 ');
  }

  function _updateCounts() {
    var srcIn = _el('ais-tr-source-input');
    var countEl = _el('ais-tr-source-count');
    if (srcIn && countEl) {
      var words = _countWords(srcIn.value);
      var chars = srcIn.value.length;
      countEl.textContent = words + ' ' + _t(words === 1 ? 'aisWordCountPlainOne' : 'aisWordCountPlainMany', words === 1 ? 'word' : 'words') + ' \u00b7 ' + chars + ' chars';
    }
  }

  function _setTab(tab) {
    var next = tab === 'translate' ? 'translate' : 'chat';
    _activeTab = next;
    var chatShell = _el('ais-chat-shell');
    var trPanel = _el('ais-translate-panel');
    var tabChat = _el('ais-tab-chat');
    var tabTr = _el('ais-tab-translate');

    if (chatShell) chatShell.hidden = (next !== 'chat');
    if (trPanel) trPanel.hidden = (next !== 'translate');
    if (tabChat) {
      tabChat.classList.toggle('active', next === 'chat');
      tabChat.setAttribute('aria-selected', next === 'chat' ? 'true' : 'false');
    }
    if (tabTr) {
      tabTr.classList.toggle('active', next === 'translate');
      tabTr.setAttribute('aria-selected', next === 'translate' ? 'true' : 'false');
    }

    if (next === 'translate') {
      _refreshModels();
      _renderLangPills();
      _updateCounts();
    }
  }

  function _fillLangSelect(sel, includeAuto, selectedCode) {
    if (!sel || !global.TranslateService) return;
    sel.textContent = '';
    var langs = global.TranslateService.getLanguages(includeAuto);
    langs.forEach(function (l) {
      var opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = global.TranslateService.getLanguageLabel(l.code);
      sel.appendChild(opt);
    });
    if (selectedCode && langs.some(function (l) { return l.code === selectedCode; })) {
      sel.value = selectedCode;
    }
  }

  function _renderLangPills() {
    if (!global.TranslateService) return;
    var prefs = global.TranslateService.getPrefs();
    var srcSel = _el('ais-tr-source-lang');
    var tgtSel = _el('ais-tr-target-lang');
    var srcPillsHost = _el('ais-tr-source-pills');
    var tgtPillsHost = _el('ais-tr-target-pills');

    if (srcPillsHost && srcSel) {
      var curSrc = srcSel.value || prefs.sourceLang || 'auto';
      var srcCodes = ['auto'].concat((prefs.recentSourceLangs || ['en', 'fr', 'de']).slice(0, 3));
      srcPillsHost.textContent = '';
      srcCodes.forEach(function (code) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ais-tr-lang-pill' + (curSrc === code ? ' active' : '');
        btn.setAttribute('data-lang-code', code);
        btn.textContent = code === 'auto'
          ? _t('trAutoDetect', 'Auto-detect')
          : global.TranslateService.getLanguageName(code);
        srcPillsHost.appendChild(btn);
      });
    }

    if (tgtPillsHost && tgtSel) {
      var curTgt = tgtSel.value || prefs.targetLang || 'fr';
      var tgtCodes = (prefs.recentTargetLangs || ['fr', 'en', 'de']).slice(0, 3);
      if (tgtCodes.indexOf(curTgt) === -1) {
        tgtCodes = [curTgt].concat(tgtCodes.slice(0, 2));
      }
      tgtPillsHost.textContent = '';
      tgtCodes.forEach(function (code) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ais-tr-lang-pill' + (curTgt === code ? ' active' : '');
        btn.setAttribute('data-lang-code', code);
        btn.textContent = global.TranslateService.getLanguageName(code);
        tgtPillsHost.appendChild(btn);
      });
    }
  }

  async function _refreshModels() {
    var sel = _el('ais-tr-model-select');
    if (!sel || !global.TranslateService) return;
    var prefs = global.TranslateService.getPrefs();
    var prev = sel.value || prefs.lastModelId || '';
    var res = await global.TranslateService.listInstalledModels();
    var models = res.models || [];
    sel.textContent = '';
    if (!models.length) {
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = _t('trNoModels', 'No local LLM installed');
      sel.appendChild(empty);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    models.forEach(function (m) {
      var opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name || m.id;
      sel.appendChild(opt);
    });
    if (prev && models.some(function (m) { return m.id === prev; })) {
      sel.value = prev;
    } else if (res.activeModelId && models.some(function (m) { return m.id === res.activeModelId; })) {
      sel.value = res.activeModelId;
    } else {
      sel.value = models[0].id;
    }
  }

  function _setOutputButtonsEnabled(enabled) {
    ['ais-tr-copy-btn', 'ais-tr-target-speak-btn', 'ais-tr-send-board-btn',
      'ais-tr-send-board-nodes-btn', 'ais-tr-send-doc-btn', 'ais-tr-export-btn',
      'ais-tr-use-in-chat-btn'].forEach(function (id) {
      var btn = _el(id);
      if (btn) btn.disabled = !enabled;
    });
  }

  function _setRunning(running) {
    _isRunning = running;
    var runBtn = _el('ais-tr-run-btn');
    var stopBtn = _el('ais-tr-stop-btn');
    if (runBtn) runBtn.style.display = running ? 'none' : '';
    if (stopBtn) stopBtn.style.display = running ? '' : 'none';
  }

  var _pendingStatus = '';

  function _flushOutput() {
    _rafId = 0;
    var outEl = _el('ais-tr-target-output');
    if (outEl && outEl.textContent !== _pendingText) {
      outEl.textContent = _pendingText;
    }
    if (_pendingStatus) {
      var stEl = _el('ais-tr-status');
      if (stEl && stEl.textContent !== _pendingStatus) {
        stEl.textContent = _pendingStatus;
      }
    }
  }

  async function runTranslate(options) {
    if (!global.TranslateService) return;
    var opts = options || {};
    var incremental = Boolean(opts.incremental);
    var srcIn = _el('ais-tr-source-input');
    var outEl = _el('ais-tr-target-output');
    var statusEl = _el('ais-tr-status');
    var srcSel = _el('ais-tr-source-lang');
    var tgtSel = _el('ais-tr-target-lang');
    var formSel = _el('ais-tr-formality-select');
    var modelSel = _el('ais-tr-model-select');

    var text = srcIn ? srcIn.value.trim() : '';
    if (!text) {
      if (statusEl) {
        statusEl.textContent = _t('trEmptySource', 'Enter text to translate.');
        statusEl.classList.add('is-error');
      }
      return;
    }

    if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }

    var srcLang = (srcSel && srcSel.value) || 'auto';
    var tgtLang = (tgtSel && tgtSel.value) || 'fr';
    var formality = (formSel && formSel.value) || 'default';
    var modelId = (modelSel && modelSel.value) || '';
    var cacheKey = srcLang + '|' + tgtLang + '|' + formality + '|' + modelId;

    if (cacheKey !== _segmentCacheKey || !incremental) {
      _segmentCache = Object.create(null);
      _segmentCacheKey = cacheKey;
    }

    global.TranslateService.savePrefs({
      sourceLang: srcLang,
      targetLang: tgtLang,
      formality: formality,
      lastModelId: modelId
    });
    _renderLangPills();

    var segments = _splitSegments(text);
    var missing = [];
    for (var i = 0; i < segments.length; i++) {
      if (typeof _segmentCache[segments[i].text] !== 'string') {
        missing.push(i);
      }
    }

    if (incremental && missing.length === 0) {
      var cachedOut = _assembleSegments(segments, -1, '');
      _lastOutput = cachedOut;
      if (outEl && outEl.textContent !== cachedOut) outEl.textContent = cachedOut;
      _setOutputButtonsEnabled(Boolean(cachedOut));
      return;
    }

    // Keep already-translated sentences intact while streaming only new/changed ones
    if (!incremental) {
      _lastOutput = '';
      _pendingText = '';
      if (outEl) outEl.textContent = '';
      _setOutputButtonsEnabled(false);
    } else {
      var baseOut = _assembleSegments(segments, -1, '');
      _lastOutput = baseOut;
      _pendingText = baseOut;
      if (outEl && outEl.textContent !== baseOut) outEl.textContent = baseOut;
      _setOutputButtonsEnabled(Boolean(baseOut));
    }

    _setRunning(true);
    if (statusEl) {
      statusEl.classList.remove('is-error');
      statusEl.textContent = _t('trTranslating', 'Translating\u2026');
    }

    var t0 = Date.now();
    var runAborted = false;
    var lastError = '';
    var completedTokens = 0;
    var curSegTokens = 0;
    var lastSpeed = 0;
    _pendingStatus = '';

    for (var mIdx = 0; mIdx < missing.length; mIdx++) {
      var segIndex = missing[mIdx];
      var segText = segments[segIndex].text;
      curSegTokens = 0;

      var req = global.TranslateService.translate({
        text: segText,
        sourceLang: srcLang,
        targetLang: tgtLang,
        formality: formality,
        modelId: modelId || undefined,
        onToken: function (_delta, fullSoFar, meta) {
          _pendingText = _assembleSegments(segments, segIndex, fullSoFar);
          if (meta) {
            if (meta.tokenCount > 0) curSegTokens = meta.tokenCount;
            if (meta.tokensPerSec > 0) lastSpeed = meta.tokensPerSec;
            var liveStats = _formatTokenStats(completedTokens + curSegTokens, lastSpeed);
            if (liveStats) _pendingStatus = liveStats;
          }
          if (!_rafId) _rafId = requestAnimationFrame(_flushOutput);
        }
      });

      _activeAbort = typeof req.abort === 'function' ? function () { req.abort(); } : null;

      try {
        var res = await req;
        if (_rafId) { cancelAnimationFrame(_rafId); _rafId = 0; }
        _activeAbort = null;
        if (res && res.ok) {
          if (res.tokenCount > 0) completedTokens += res.tokenCount;
          else completedTokens += curSegTokens;
          if (res.tokensPerSec > 0) lastSpeed = res.tokensPerSec;
          var cleanSeg = (res.text || '').trim();
          _segmentCache[segText] = cleanSeg;
          _lastOutput = _assembleSegments(segments, -1, '');
          if (outEl) outEl.textContent = _lastOutput;
        } else if (res && res.aborted) {
          completedTokens += curSegTokens;
          runAborted = true;
          break;
        } else {
          lastError = (res && res.error) || _t('slmStatusError', 'Translation failed.');
          break;
        }
      } catch (err) {
        _activeAbort = null;
        lastError = (err && err.message) || _t('slmStatusError', 'Translation failed.');
        break;
      }
    }

    _pendingStatus = '';
    _setRunning(false);
    var finalStats = _formatTokenStats(completedTokens, lastSpeed);
    if (runAborted) {
      if (statusEl) statusEl.textContent = _t('trStopped', 'Stopped') + (finalStats ? (' \u00b7 ' + finalStats) : '');
      var partial = outEl ? (outEl.innerText || outEl.textContent || '').trim() : '';
      _setOutputButtonsEnabled(Boolean(partial));
    } else if (lastError) {
      if (statusEl) {
        statusEl.textContent = lastError;
        statusEl.classList.add('is-error');
      }
      _setOutputButtonsEnabled(Boolean(_lastOutput));
    } else {
      var elapsedStr = ((Date.now() - t0) / 1000).toFixed(1) + 's';
      if (statusEl) statusEl.textContent = elapsedStr + (finalStats ? (' \u00b7 ' + finalStats) : '');
      _setOutputButtonsEnabled(Boolean(_lastOutput));
    }
  }

  function _getCurrentOutput() {
    var outEl = _el('ais-tr-target-output');
    return (outEl ? (outEl.innerText || outEl.textContent || '') : _lastOutput).trim();
  }

  function _speakText(txt) {
    if (!txt || !global.TtsService) return;
    if (global.TtsService.isSpeaking()) {
      global.TtsService.stop();
      return;
    }
    global.TtsService.speak(txt).then(function (res) {
      if (res && !res.ok && !res.aborted && res.error && typeof global.showToast === 'function') {
        global.showToast(res.error, true);
      }
    });
  }

  function _sendToBoard(type) {
    var txt = _getCurrentOutput();
    if (!txt) return;
    var payload = {
      type: type,
      text: txt,
      html: txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>'),
      ts: Date.now()
    };
    if (_channel) _channel.postMessage(payload);
    try { localStorage.setItem('cmt-ai-pending-board-note', JSON.stringify(payload)); } catch (_) {}
    if (typeof global.showToast === 'function') {
      global.showToast(type === 'send-to-board-nodes'
        ? _t('aisSentToBoardNodesToast', 'Sent to Board as node(s)')
        : _t('aisSentToBoardToast', 'Sent to Board as sticky note'));
    }
  }

  function _sendToDocEditor() {
    var txt = _getCurrentOutput();
    if (!txt) return;
    var payload = { type: 'insert-to-doc-editor', text: txt, ts: Date.now() };
    if (_channel) _channel.postMessage(payload);
    try { localStorage.setItem('cmt-ai-pending-doc-insert', JSON.stringify(payload)); } catch (_) {}
    if (typeof global.showToast === 'function') {
      global.showToast(_t('aisSentToDocToast', 'Sent to Document Editor'));
    }
  }

  async function _exportTranslation() {
    var txt = _getCurrentOutput();
    if (!txt) return;
    var tgtSel = _el('ais-tr-target-lang');
    var code = (tgtSel && tgtSel.value) || 'out';
    var fname = 'translation-' + code + '-' + Date.now() + '.txt';
    if (typeof global.saveExportWithDestination === 'function') {
      await global.saveExportWithDestination({
        defaultFilename: fname,
        content: txt,
        mimeType: 'text/plain;charset=utf-8',
        target: 'export'
      });
    } else if (global.Desktop && typeof global.Desktop.saveText === 'function') {
      var res = await global.Desktop.saveText('export', fname, txt);
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function' && res.path) {
        global.showExportSuccessPopup(res.path);
      }
    }
  }

  function _bindEvents() {
    var tabChat = _el('ais-tab-chat');
    var tabTr = _el('ais-tab-translate');
    if (tabChat) tabChat.addEventListener('click', function () { _setTab('chat'); });
    if (tabTr) tabTr.addEventListener('click', function () { _setTab('translate'); });

    var srcSel = _el('ais-tr-source-lang');
    var tgtSel = _el('ais-tr-target-lang');
    var formSel = _el('ais-tr-formality-select');
    var modelSel = _el('ais-tr-model-select');
    var autoChk = _el('ais-tr-auto-chk');
    var srcIn = _el('ais-tr-source-input');
    var outEl = _el('ais-tr-target-output');

    if (srcSel) srcSel.addEventListener('change', function () {
      _resetSegmentCache();
      global.TranslateService.savePrefs({ sourceLang: srcSel.value });
      _renderLangPills();
    });
    if (tgtSel) tgtSel.addEventListener('change', function () {
      _resetSegmentCache();
      global.TranslateService.savePrefs({ targetLang: tgtSel.value });
      _renderLangPills();
      if (autoChk && autoChk.checked && srcIn && srcIn.value.trim()) runTranslate({ incremental: false });
    });
    if (formSel) formSel.addEventListener('change', function () {
      _resetSegmentCache();
      global.TranslateService.savePrefs({ formality: formSel.value });
    });
    if (modelSel) modelSel.addEventListener('change', function () {
      _resetSegmentCache();
      global.TranslateService.savePrefs({ lastModelId: modelSel.value });
    });
    if (autoChk) autoChk.addEventListener('change', function () {
      global.TranslateService.savePrefs({ autoTranslate: autoChk.checked });
    });

    var srcPills = _el('ais-tr-source-pills');
    if (srcPills) srcPills.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-lang-code]');
      if (!btn || !srcSel) return;
      srcSel.value = btn.getAttribute('data-lang-code');
      _resetSegmentCache();
      global.TranslateService.savePrefs({ sourceLang: srcSel.value });
      _renderLangPills();
    });

    var tgtPills = _el('ais-tr-target-pills');
    if (tgtPills) tgtPills.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-lang-code]');
      if (!btn || !tgtSel) return;
      tgtSel.value = btn.getAttribute('data-lang-code');
      _resetSegmentCache();
      global.TranslateService.savePrefs({ targetLang: tgtSel.value });
      _renderLangPills();
      if (autoChk && autoChk.checked && srcIn && srcIn.value.trim()) runTranslate({ incremental: false });
    });

    var swapBtn = _el('ais-tr-swap-btn');
    if (swapBtn && srcSel && tgtSel) {
      swapBtn.addEventListener('click', function () {
        var oldSrc = srcSel.value;
        var oldTgt = tgtSel.value;
        if (oldSrc === 'auto') {
          srcSel.value = oldTgt;
          tgtSel.value = oldTgt === 'en' ? 'fr' : 'en';
        } else {
          srcSel.value = oldTgt;
          tgtSel.value = oldSrc;
        }
        var currentOut = _getCurrentOutput();
        _resetSegmentCache();
        if (currentOut && srcIn) {
          srcIn.value = currentOut;
          if (outEl) outEl.textContent = '';
          _lastOutput = '';
          _setOutputButtonsEnabled(false);
          _updateCounts();
        }
        global.TranslateService.savePrefs({ sourceLang: srcSel.value, targetLang: tgtSel.value });
        _renderLangPills();
      });
    }

    if (srcIn) {
      srcIn.addEventListener('input', function () {
        _updateCounts();
        if (autoChk && autoChk.checked) {
          clearTimeout(_autoTimer);
          _autoTimer = setTimeout(function () {
            if (srcIn.value.trim() && !_isRunning) runTranslate({ incremental: true });
          }, 700);
        }
      });
      srcIn.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !_isRunning) {
          e.preventDefault();
          runTranslate({ incremental: false });
        }
      });
    }

    if (outEl) {
      outEl.addEventListener('input', function () {
        _setOutputButtonsEnabled(Boolean(_getCurrentOutput()));
      });
    }

    var clearBtn = _el('ais-tr-clear-btn');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      _resetSegmentCache();
      if (srcIn) srcIn.value = '';
      if (outEl) outEl.textContent = '';
      _lastOutput = '';
      _setOutputButtonsEnabled(false);
      var st = _el('ais-tr-status');
      if (st) st.textContent = '';
      _updateCounts();
    });

    var pasteBtn = _el('ais-tr-paste-btn');
    if (pasteBtn && srcIn) pasteBtn.addEventListener('click', async function () {
      try {
        if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.readText === 'function') {
          var txt = await global.navigator.clipboard.readText();
          if (txt) {
            srcIn.value = txt;
            _updateCounts();
            if (autoChk && autoChk.checked) runTranslate();
          }
        }
      } catch (_) {}
    });

    var srcSpeakBtn = _el('ais-tr-source-speak-btn');
    if (srcSpeakBtn && srcIn) srcSpeakBtn.addEventListener('click', function () { _speakText(srcIn.value.trim()); });
    var tgtSpeakBtn = _el('ais-tr-target-speak-btn');
    if (tgtSpeakBtn) tgtSpeakBtn.addEventListener('click', function () { _speakText(_getCurrentOutput()); });

    var copyBtn = _el('ais-tr-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var txt = _getCurrentOutput();
      if (txt && global.AiStudioApp && typeof global.AiStudioApp.copyRawText === 'function') {
        global.AiStudioApp.copyRawText(txt);
      }
    });

    var runBtn = _el('ais-tr-run-btn');
    if (runBtn) runBtn.addEventListener('click', function () { runTranslate({ incremental: false }); });
    var stopBtn = _el('ais-tr-stop-btn');
    if (stopBtn) stopBtn.addEventListener('click', function () {
      if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }
      _setRunning(false);
    });

    var sendBoardBtn = _el('ais-tr-send-board-btn');
    if (sendBoardBtn) sendBoardBtn.addEventListener('click', function () { _sendToBoard('send-to-board-note'); });
    var sendNodesBtn = _el('ais-tr-send-board-nodes-btn');
    if (sendNodesBtn) sendNodesBtn.addEventListener('click', function () { _sendToBoard('send-to-board-nodes'); });
    var sendDocBtn = _el('ais-tr-send-doc-btn');
    if (sendDocBtn) sendDocBtn.addEventListener('click', _sendToDocEditor);
    var exportBtn = _el('ais-tr-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', _exportTranslation);

    var useInChatBtn = _el('ais-tr-use-in-chat-btn');
    if (useInChatBtn) useInChatBtn.addEventListener('click', function () {
      var txt = _getCurrentOutput();
      if (!txt) return;
      _setTab('chat');
      if (global.AiStudioApp && typeof global.AiStudioApp.setContextFromSource === 'function') {
        global.AiStudioApp.setContextFromSource(txt, _t('trTabTranslate', 'Translate'), false, 20000);
      }
    });
  }

  function _applyIncoming(payload) {
    if (!payload) return;
    var srcIn = _el('ais-tr-source-input');
    var srcSel = _el('ais-tr-source-lang');
    var tgtSel = _el('ais-tr-target-lang');
    if (payload.sourceLang && srcSel) srcSel.value = payload.sourceLang;
    if (payload.targetLang && payload.targetLang !== 'auto' && tgtSel) tgtSel.value = payload.targetLang;
    if (typeof payload.text === 'string' && srcIn) srcIn.value = payload.text;
    _setTab('translate');
    if (payload.autorun && srcIn && srcIn.value.trim()) {
      setTimeout(function () { runTranslate(); }, 120);
    }
  }

  function init() {
    if (!global.TranslateService) return;
    var prefs = global.TranslateService.getPrefs();
    _fillLangSelect(_el('ais-tr-source-lang'), true, prefs.sourceLang || 'auto');
    _fillLangSelect(_el('ais-tr-target-lang'), false, prefs.targetLang || 'fr');
    var formSel = _el('ais-tr-formality-select');
    if (formSel) formSel.value = prefs.formality || 'default';
    var autoChk = _el('ais-tr-auto-chk');
    if (autoChk) autoChk.checked = Boolean(prefs.autoTranslate);

    _renderLangPills();
    _updateCounts();
    _refreshModels();
    _bindEvents();

    if (global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
      global.SlmService.onStatusChange(function (evt) {
        if (evt && (evt.state === 'ready' || evt.status === 'ready')) {
          _refreshModels();
        }
      });
    }

    try {
      var params = new URLSearchParams(global.location.search || '');
      if (params.get('tab') === 'translate') {
        _applyIncoming({
          text: params.get('text') || '',
          sourceLang: params.get('source') || '',
          targetLang: params.get('target') || '',
          autorun: params.get('autorun') === '1'
        });
      }
    } catch (_) {}

    if (_channel) {
      _channel.addEventListener('message', function (e) {
        var msg = e && e.data;
        if (msg && msg.type === 'open-translate') {
          _applyIncoming(msg);
        }
      });
    }
  }

  global.AiStudioTranslate = {
    init: init,
    setTab: _setTab,
    getActiveTab: function () { return _activeTab; },
    runTranslate: runTranslate,
    refreshModels: _refreshModels
  };
})(typeof window !== 'undefined' ? window : this);
