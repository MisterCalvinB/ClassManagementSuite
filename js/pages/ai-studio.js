/**
 * js/pages/ai-studio.js
 * Standalone AI Studio application controller.
 * Uses the shared SlmService host, manages global + per-tool system prompts,
 * custom preset prompts, history, and cross-tool destinations (Board, Document Editor, Export).
 */
(function (global) {
  'use strict';

  var _studioConfig = {
    systemPrompt: '',
    variationMode: 'balanced',
    customPresets: [],
    toolOverrides: {},
    history: []
  };
  var _isGenerating = false;
  var _answerLength = 'brief';
  var _lastAnswerText = '';
  var _lastSysPrompt = '';
  var _lastUserPrompt = '';
  var _activePresetId = null;
  var _editingPresetId = null;
  var _genStartTime = 0;
  var _timerInterval = null;
  var _channel = null;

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

  function _escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _formatAnswerHtml(rawText) {
    var escaped = _escapeHtml(String(rawText || '').trim());
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    escaped = escaped.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g, '$1<i>$2</i>');
    return escaped.replace(/\r?\n/g, '<br>');
  }

  function _getBuiltInPresets() {
    var teacher = (global.SlmService && typeof global.SlmService.getTeacherPresets === 'function')
      ? global.SlmService.getTeacherPresets()
      : [];
    var quick = [
      { id: 'meaning', label: _t('boardAiQuickMeaning', 'Meaning'), prompt: _t('boardAiQuickMeaningPrompt', 'Give a clear, simple definition of this word:') },
      { id: 'explain', label: _t('boardAiQuickExplain', 'Explain'), prompt: _t('boardAiQuickExplainPrompt', 'Explain this concept clearly in simple terms:') },
      { id: 'translate', label: _t('boardAiQuickTranslate', 'Translate'), prompt: _t('boardAiQuickTranslatePrompt', 'Translate this into French (or English if already French) and note its part of speech:') },
      { id: 'example', label: _t('boardAiQuickExample', 'Example'), prompt: _t('boardAiQuickExamplePrompt', 'Write 2 short, natural example sentences that each include the target word:') },
      { id: 'synonyms', label: _t('boardAiQuickSynonyms', 'Synonyms'), prompt: _t('boardAiQuickSynonymsPrompt', 'List 4-5 common synonyms for this word:') },
      { id: 'antonyms', label: _t('boardAiQuickAntonyms', 'Antonyms'), prompt: _t('boardAiQuickAntonymsPrompt', 'List 4-5 common antonyms for this word:') }
    ];
    return teacher.concat(quick);
  }

  function _updateStatusPill(state, progress) {
    var pill = document.getElementById('ais-status-pill');
    var txt = document.getElementById('ais-status-pill-text');
    if (!pill || !txt) return;
    pill.classList.remove('is-idle', 'is-loading', 'is-ready');
    if (state === 'loading') {
      pill.classList.add('is-loading');
      var pct = typeof progress === 'number' ? (' ' + Math.round(progress) + '%') : '';
      txt.textContent = _t('slmStatusWarmingUp', 'Warming up AI model…') + pct;
    } else if (state === 'ready' || state === 'generating') {
      pill.classList.add('is-ready');
      txt.textContent = _t('slmStatusReady', 'AI Ready');
    } else {
      pill.classList.add('is-idle');
      txt.textContent = _t('aisStatusIdle', 'AI Not Loaded');
    }
  }

  async function _refreshModelChip() {
    var chipLabel = document.getElementById('ais-model-chip-label');
    if (!chipLabel || !global.SlmService) return;
    try {
      var st = await global.SlmService.getStatus();
      var activeId = st.activeModelId || st.activeModel;
      var activeSpec = (st.models || []).find(function (m) { return m.id === activeId; });
      if (activeSpec) {
        var isInstalled = Boolean(activeSpec.isInstalled || activeSpec.installed);
        chipLabel.textContent = (activeSpec.name || activeSpec.id) + (isInstalled ? '' : ' (!)');
      }
      if (global.SlmService.isReady && global.SlmService.isReady()) {
        _updateStatusPill('ready');
      } else if (global.SlmService.isLoading && global.SlmService.isLoading()) {
        _updateStatusPill('loading');
      } else {
        _updateStatusPill('idle');
      }
    } catch (_) {}
  }

  function _renderPresets() {
    var listEl = document.getElementById('ais-presets-list');
    if (!listEl) return;
    var custom = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    var builtIn = _getBuiltInPresets();

    var html = [];
    custom.forEach(function (p) {
      var scopeBadge = (p.scope && p.scope !== 'all') ? p.scope : _t('aisCustomBadge', 'Custom');
      html.push(
        '<div class="ais-preset-item' + (_activePresetId === p.id ? ' active' : '') + '" data-preset-id="' + _escapeHtml(p.id) + '" data-preset-custom="1">' +
          '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(p.label) + '</span>' +
          '<span class="ais-preset-meta">' + _escapeHtml(scopeBadge) + '</span>' +
          '<span class="ais-preset-actions">' +
            '<button type="button" class="ais-mini-btn" data-edit-preset="' + _escapeHtml(p.id) + '" title="' + _escapeHtml(_t('aisEditBtn', 'Edit')) + '"><img src="../assets/icons/edit.svg" style="width:11px;height:11px;" alt="" /></button>' +
            '<button type="button" class="ais-mini-btn danger" data-del-preset="' + _escapeHtml(p.id) + '" title="' + _escapeHtml(_t('aisDeleteBtn', 'Delete')) + '"><img src="../assets/icons/close.svg" style="width:11px;height:11px;" alt="" /></button>' +
          '</span>' +
        '</div>'
      );
    });
    builtIn.forEach(function (p) {
      html.push(
        '<button type="button" class="ais-preset-item' + (_activePresetId === p.id ? ' active' : '') + '" data-preset-id="' + _escapeHtml(p.id) + '">' +
          '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(p.label) + '</span>' +
        '</button>'
      );
    });
    listEl.innerHTML = html.join('');
  }

  function _renderHistory() {
    var listEl = document.getElementById('ais-history-list');
    if (!listEl) return;
    var hist = Array.isArray(_studioConfig.history) ? _studioConfig.history : [];
    if (hist.length === 0) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#777;padding:4px 2px;">' + _escapeHtml(_t('aisNoHistory', 'No recent prompts yet.')) + '</div>';
      return;
    }
    listEl.innerHTML = hist.map(function (item, idx) {
      var title = String(item.question || '').slice(0, 56);
      return '<button type="button" class="ais-preset-item" data-history-idx="' + idx + '">' +
        '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(title) + '</span>' +
      '</button>';
    }).join('');
  }

  function _syncSysPromptField() {
    var scopeSel = document.getElementById('ais-sys-scope-select');
    var sysInput = document.getElementById('ais-sys-prompt-input');
    if (!scopeSel || !sysInput || document.activeElement === sysInput) return;
    var scope = scopeSel.value || 'global';
    if (global.SlmService && typeof global.SlmService.resolveSystemPrompt === 'function') {
      sysInput.value = global.SlmService.resolveSystemPrompt(scope === 'global' ? '' : scope, _studioConfig);
    } else if (scope === 'global') {
      sysInput.value = _studioConfig.systemPrompt || '';
    } else {
      var ov = (_studioConfig.toolOverrides && _studioConfig.toolOverrides[scope]) || {};
      sysInput.value = ov.systemPrompt || '';
    }
  }

  async function _saveConfig() {
    if (global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
      _studioConfig = await global.SlmService.saveStudioConfig(_studioConfig);
    }
  }

  function _openPresetForm(presetId) {
    var form = document.getElementById('ais-preset-form');
    var nameIn = document.getElementById('ais-preset-name-input');
    var promptIn = document.getElementById('ais-preset-prompt-input');
    var scopeSel = document.getElementById('ais-preset-scope-select');
    if (!form) return;
    _editingPresetId = presetId || null;
    if (presetId) {
      var found = (_studioConfig.customPresets || []).find(function (p) { return p.id === presetId; });
      if (found) {
        if (nameIn) nameIn.value = found.label || '';
        if (promptIn) promptIn.value = found.prompt || '';
        if (scopeSel) scopeSel.value = found.scope || 'all';
      }
    } else {
      if (nameIn) nameIn.value = '';
      if (promptIn) promptIn.value = '';
      if (scopeSel) scopeSel.value = 'all';
    }
    form.classList.add('visible');
    if (nameIn) nameIn.focus();
  }

  function _closePresetForm() {
    var form = document.getElementById('ais-preset-form');
    if (form) form.classList.remove('visible');
    _editingPresetId = null;
  }

  async function _savePresetFromForm() {
    var nameIn = document.getElementById('ais-preset-name-input');
    var promptIn = document.getElementById('ais-preset-prompt-input');
    var scopeSel = document.getElementById('ais-preset-scope-select');
    var label = nameIn ? nameIn.value.trim() : '';
    var prompt = promptIn ? promptIn.value.trim() : '';
    var scope = scopeSel ? scopeSel.value : 'all';
    if (!label || !prompt) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisPresetValidation', 'Please enter both a preset name and prompt.'), true);
      }
      return;
    }
    _studioConfig.customPresets = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    if (_editingPresetId) {
      var idx = _studioConfig.customPresets.findIndex(function (p) { return p.id === _editingPresetId; });
      if (idx !== -1) {
        _studioConfig.customPresets[idx] = { id: _editingPresetId, label: label, prompt: prompt, scope: scope };
      }
    } else {
      _studioConfig.customPresets.unshift({
        id: 'custom-' + Date.now().toString(36),
        label: label,
        prompt: prompt,
        scope: scope
      });
    }
    await _saveConfig();
    _closePresetForm();
    _renderPresets();
  }

  async function _deletePreset(presetId) {
    _studioConfig.customPresets = (_studioConfig.customPresets || []).filter(function (p) { return p.id !== presetId; });
    if (_activePresetId === presetId) _activePresetId = null;
    await _saveConfig();
    _renderPresets();
  }

  function _applyPreset(presetId) {
    var all = (_studioConfig.customPresets || []).concat(_getBuiltInPresets());
    var found = all.find(function (p) { return p.id === presetId; });
    if (!found) return;
    _activePresetId = found.id;
    var qIn = document.getElementById('ais-question-input');
    var ctxIn = document.getElementById('ais-context-input');
    var promptText = found.prompt || '';
    if (promptText.indexOf('{word}') !== -1 && ctxIn && ctxIn.value.trim()) {
      promptText = promptText.replace(/\{word\}/g, '"' + ctxIn.value.trim() + '"');
    }
    if (qIn) {
      qIn.value = promptText;
      qIn.focus();
    }
    _renderPresets();
  }

  function _setGenerating(running, statusMsg) {
    _isGenerating = !!running;
    var runBtn = document.getElementById('ais-run-btn');
    var stopBtn = document.getElementById('ais-stop-btn');
    var statusEl = document.getElementById('ais-gen-status');
    var hasAns = Boolean(_lastAnswerText && _lastAnswerText.trim());
    if (runBtn) runBtn.disabled = _isGenerating;
    if (stopBtn) stopBtn.style.display = _isGenerating ? 'inline-flex' : 'none';
    if (statusEl && statusMsg !== undefined) statusEl.textContent = statusMsg;
    ['ais-continue-btn', 'ais-use-as-ctx-btn', 'ais-copy-btn', 'ais-send-board-btn', 'ais-send-doc-btn', 'ais-export-btn'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.disabled = _isGenerating || !hasAns;
    });
  }

  function _startTimer() {
    _stopTimer();
    _genStartTime = performance.now();
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '0.0s';
    _timerInterval = setInterval(function () {
      if (!_isGenerating) return;
      if (timeEl) timeEl.textContent = ((performance.now() - _genStartTime) / 1000).toFixed(1) + 's';
    }, 200);
  }

  function _stopTimer() {
    if (_timerInterval) {
      clearInterval(_timerInterval);
      _timerInterval = null;
    }
  }

  function _getSamplingParams(isLong) {
    var varSel = document.getElementById('ais-variation-select');
    var mode = (varSel && varSel.value) || _studioConfig.variationMode || 'balanced';
    if (mode === 'focused') return { temperature: 0.1, doSample: false, topK: 20 };
    if (mode === 'creative') return { temperature: isLong ? 0.8 : 0.7, doSample: true, topK: 50 };
    return { temperature: isLong ? 0.55 : 0.4, doSample: true, topK: 40 };
  }

  async function runGeneration() {
    if (_isGenerating || !global.SlmService) return;
    var qIn = document.getElementById('ais-question-input');
    var ctxIn = document.getElementById('ais-context-input');
    var question = qIn ? qIn.value.trim() : '';
    if (!question) {
      if (qIn) qIn.focus();
      return;
    }

    var ctxText = ctxIn ? ctxIn.value.trim() : '';
    var userPrompt = ctxText ? ('Context:\n' + ctxText + '\n\nTask: ' + question) : question;
    var isLong = _answerLength === 'long';
    var maxTokens = isLong ? 420 : 140;
    var limitWords = 0;
    var chk = document.getElementById('ais-word-limit-chk');
    var num = document.getElementById('ais-word-limit-num');
    if (chk && chk.checked && num) {
      limitWords = Math.max(5, Math.min(500, parseInt(num.value, 10) || 60));
      maxTokens = Math.max(40, Math.ceil(limitWords * 1.8) + 20);
    }

    var sysPrompt = global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig);
    if (limitWords && sysPrompt.indexOf(limitWords + ' words') === -1) {
      sysPrompt = (sysPrompt ? sysPrompt + ' ' : '') + 'Strict limit: at most ' + limitWords + ' words.';
    }

    var answerEl = document.getElementById('ais-answer-content');
    var timeEl = document.getElementById('ais-answer-time');
    if (answerEl) answerEl.textContent = _t('slmStatusGenerating', 'Generating…');
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _lastSysPrompt = sysPrompt;
    _lastUserPrompt = userPrompt;
    _startTimer();
    var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));

    var sampling = _getSamplingParams(isLong);
    try {
      var res = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        temperature: sampling.temperature,
        doSample: sampling.doSample,
        topK: sampling.topK,
        repetitionPenalty: 1.15,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true
      });
      if (res && res.aborted) {
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || '').trim();
      if (answerEl) answerEl.innerHTML = _formatAnswerHtml(_lastAnswerText);
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      if (timeEl) timeEl.textContent = elapsed + 's';
      _setGenerating(false, _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed));

      // Save to history (max 25)
      _studioConfig.history = Array.isArray(_studioConfig.history) ? _studioConfig.history : [];
      _studioConfig.history.unshift({
        question: question,
        context: ctxText,
        answer: _lastAnswerText,
        ts: Date.now()
      });
      if (_studioConfig.history.length > 25) _studioConfig.history.length = 25;
      _renderHistory();
      _saveConfig();
    } catch (err) {
      if (answerEl) answerEl.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  async function continueGeneration() {
    if (_isGenerating || !_lastAnswerText || !global.SlmService) return;
    var baseText = _lastAnswerText;
    var isLong = _answerLength === 'long';
    var sampling = _getSamplingParams(isLong);
    _startTimer();
    _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
    try {
      var res = await global.SlmService.generateText({
        messages: [
          { role: 'system', content: _lastSysPrompt || '' },
          { role: 'user', content: _lastUserPrompt || 'Answer the question.' },
          { role: 'assistant', content: baseText },
          { role: 'user', content: 'Continue directly from where you stopped without repeating previous text.' }
        ],
        temperature: sampling.temperature,
        doSample: sampling.doSample,
        topK: sampling.topK,
        repetitionPenalty: 1.15,
        maxNewTokens: isLong ? 420 : 140
      });
      if (res && res.ok && res.text) {
        var chunk = String(res.text || '').trim();
        var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
        _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
        var answerEl = document.getElementById('ais-answer-content');
        if (answerEl) answerEl.innerHTML = _formatAnswerHtml(_lastAnswerText);
      }
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      var timeEl = document.getElementById('ais-answer-time');
      if (timeEl) timeEl.textContent = elapsed + 's';
      _setGenerating(false, _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed));
    } catch (_) {
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  async function copyAnswer() {
    if (!_lastAnswerText) return;
    var ok = false;
    if (global.Desktop && typeof global.Desktop.clipboardWriteText === 'function') {
      try { await global.Desktop.clipboardWriteText(_lastAnswerText); ok = true; } catch (_) {}
    }
    if (!ok && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { await navigator.clipboard.writeText(_lastAnswerText); ok = true; } catch (_) {}
    }
    if (!ok) {
      try {
        var tmp = document.createElement('textarea');
        tmp.value = _lastAnswerText;
        tmp.style.cssText = 'position:fixed;left:-9999px;opacity:0;';
        document.body.appendChild(tmp);
        tmp.select();
        ok = document.execCommand('copy');
        tmp.remove();
      } catch (_) {}
    }
    if (ok && typeof global.showToast === 'function') {
      global.showToast(_t('boardAiCopied', 'Copied to clipboard'));
    }
  }

  function sendToBoard() {
    if (!_lastAnswerText) return;
    var payload = {
      type: 'send-to-board-note',
      text: _lastAnswerText,
      html: _formatAnswerHtml(_lastAnswerText),
      ts: Date.now()
    };
    if (_channel) _channel.postMessage(payload);
    try { localStorage.setItem('cmt-ai-pending-board-note', JSON.stringify(payload)); } catch (_) {}
    if (typeof global.showToast === 'function') {
      global.showToast(_t('aisSentToBoardToast', 'Sent to Board as sticky note'));
    }
  }

  function sendToDocEditor() {
    if (!_lastAnswerText) return;
    var payload = {
      type: 'insert-to-doc-editor',
      text: _lastAnswerText,
      ts: Date.now()
    };
    if (_channel) _channel.postMessage(payload);
    try { localStorage.setItem('cmt-ai-pending-doc-insert', JSON.stringify(payload)); } catch (_) {}
    if (typeof global.showToast === 'function') {
      global.showToast(_t('aisSentToDocToast', 'Sent to Document Editor'));
    }
  }

  async function exportAnswer() {
    if (!_lastAnswerText) return;
    var qIn = document.getElementById('ais-question-input');
    var promptTxt = qIn ? qIn.value.trim() : '';
    var mdContent = (promptTxt ? ('## ' + promptTxt + '\n\n') : '') + _lastAnswerText + '\n';
    var ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    var filename = 'ai-studio-' + ts + '.md';

    if (typeof global.saveExportWithDestination === 'function') {
      await global.saveExportWithDestination({
        filename: filename,
        content: mdContent,
        format: 'md',
        title: _t('aisExportBtn', 'Export'),
        docEditorTitle: 'AI Studio Export'
      });
    } else if (global.Desktop && typeof global.Desktop.saveText === 'function') {
      var res = await global.Desktop.saveText('docEditorDocs', filename, mdContent);
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function' && res.path) {
        global.showExportSuccessPopup(res.path, filename);
      }
    }
  }

  async function init() {
    if (global.SlmService && typeof global.SlmService.getStudioConfig === 'function') {
      _studioConfig = await global.SlmService.getStudioConfig(true);
      global.SlmService.onStudioConfigChange(function (cfg) {
        if (cfg) {
          _studioConfig = cfg;
          _renderPresets();
          _syncSysPromptField();
        }
      });
      global.SlmService.onStatusChange(function (evt) {
        if (!evt) return;
        _updateStatusPill(evt.state || evt.status, evt.progress);
      });
    }

    var varSel = document.getElementById('ais-variation-select');
    if (varSel && _studioConfig.variationMode) varSel.value = _studioConfig.variationMode;

    _renderPresets();
    _renderHistory();
    _syncSysPromptField();
    _refreshModelChip();

    // Check incoming URLSearchParams
    try {
      var params = new URLSearchParams(global.location.search || '');
      var ctxParam = params.get('context');
      var promptParam = params.get('prompt');
      var autoRunParam = params.get('autorun') === '1';
      if (ctxParam) {
        var ctxBox = document.getElementById('ais-context-box');
        var ctxIn = document.getElementById('ais-context-input');
        if (ctxBox) ctxBox.classList.add('visible');
        if (ctxIn) ctxIn.value = ctxParam;
      }
      if (promptParam) {
        var qIn = document.getElementById('ais-question-input');
        if (qIn) qIn.value = promptParam;
        if (autoRunParam) {
          setTimeout(function () { runGeneration(); }, 50);
        }
      }
    } catch (_) {}

    if (_channel) {
      _channel.onmessage = function (e) {
        var msg = e && e.data;
        if (!msg) return;
        if (msg.type === 'open-with-context') {
          if (msg.context) {
            var ctxBox = document.getElementById('ais-context-box');
            var ctxIn = document.getElementById('ais-context-input');
            if (ctxBox) ctxBox.classList.add('visible');
            if (ctxIn) ctxIn.value = msg.context;
          }
          if (msg.prompt) {
            var qIn = document.getElementById('ais-question-input');
            if (qIn) qIn.value = msg.prompt;
            if (msg.autorun && !_isGenerating) {
              runGeneration();
            }
          }
        }
      };
    }
  }

  global.AiStudioApp = {
    init: init,
    runGeneration: runGeneration,
    continueGeneration: continueGeneration,
    useAnswerAsInput: function () {
      if (!_lastAnswerText) return;
      var ctxBox = document.getElementById('ais-context-box');
      var ctxIn = document.getElementById('ais-context-input');
      var qIn = document.getElementById('ais-question-input');
      if (ctxBox) ctxBox.classList.add('visible');
      if (ctxIn) ctxIn.value = _lastAnswerText;
      if (qIn) {
        qIn.value = '';
        qIn.focus();
      }
    },
    copyAnswer: copyAnswer,
    sendToBoard: sendToBoard,
    sendToDocEditor: sendToDocEditor,
    exportAnswer: exportAnswer,
    openPresetForm: _openPresetForm,
    closePresetForm: _closePresetForm,
    savePresetFromForm: _savePresetFromForm,
    deletePreset: _deletePreset,
    applyPreset: _applyPreset,
    syncSysPromptField: _syncSysPromptField,
    refreshModelChip: _refreshModelChip,
    getConfig: function () { return _studioConfig; },
    saveConfig: _saveConfig,
    setAnswerLength: function (len) { _answerLength = len === 'long' ? 'long' : 'brief'; },
    restoreHistory: function (idx) {
      var item = (_studioConfig.history || [])[idx];
      if (!item) return;
      var qIn = document.getElementById('ais-question-input');
      var ctxIn = document.getElementById('ais-context-input');
      var ctxBox = document.getElementById('ais-context-box');
      var ansEl = document.getElementById('ais-answer-content');
      if (qIn) qIn.value = item.question || '';
      if (ctxIn) ctxIn.value = item.context || '';
      if (ctxBox) ctxBox.classList.toggle('visible', Boolean(item.context));
      _lastAnswerText = item.answer || '';
      if (ansEl) ansEl.innerHTML = _formatAnswerHtml(_lastAnswerText);
      _setGenerating(false);
    },
    clearHistory: async function () {
      _studioConfig.history = [];
      await _saveConfig();
      _renderHistory();
    }
  };
})(typeof window !== 'undefined' ? window : this);
