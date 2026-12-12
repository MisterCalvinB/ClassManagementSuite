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
  var _chatMessages = [];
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

  var _statusLoadTimer = null;
  var _statusLoadStartedAt = 0;
  var _statusPillState = '';
  var _statusPillPct = null;

  function _paintStudioLoadingText(txt) {
    var s = Math.max(0, Math.floor((Date.now() - _statusLoadStartedAt) / 1000));
    var pct = typeof _statusPillPct === 'number' ? (' ' + Math.round(_statusPillPct) + '%') : '';
    var nextTxt = _t('slmStatusWarmingUp', 'Warming up AI model…') + pct + ' (' + s + 's)';
    if (txt.textContent !== nextTxt) txt.textContent = nextTxt;
  }

  function _updateStatusPill(state, progress, meta) {
    var pill = document.getElementById('ais-status-pill');
    var txt = document.getElementById('ais-status-pill-text');
    if (!pill || !txt) return;
    if (state === 'generating' && _statusPillState === 'ready') return;
    var setCls = function (cls) {
      if (pill.classList.contains(cls)) return;
      pill.classList.remove('is-idle', 'is-loading', 'is-ready');
      pill.classList.add(cls);
    };
    if (state === 'loading') {
      _statusPillState = 'loading';
      setCls('is-loading');
      if (typeof progress === 'number') _statusPillPct = progress;
      var timing = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
      _statusLoadStartedAt = (meta && meta.loadStartedAt) || timing.loadStartedAt || _statusLoadStartedAt || Date.now();
      _paintStudioLoadingText(txt);
      if (!_statusLoadTimer) {
        _statusLoadTimer = setInterval(function () {
          if (_statusPillState !== 'loading') {
            clearInterval(_statusLoadTimer); _statusLoadTimer = null; return;
          }
          _paintStudioLoadingText(txt);
        }, 500);
      }
      return;
    }
    if (_statusLoadTimer) { clearInterval(_statusLoadTimer); _statusLoadTimer = null; }
    _statusLoadStartedAt = 0;
    _statusPillPct = null;
    if (state === 'ready' || state === 'generating') {
      _statusPillState = 'ready';
      setCls('is-ready');
      var t2 = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
      var durMs = (meta && meta.loadDurationMs) || t2.lastLoadDurationMs || 0;
      var nextReady = _t('slmStatusReady', 'AI Ready') + (durMs > 0 ? (' (' + (durMs / 1000).toFixed(1) + 's)') : '');
      if (txt.textContent !== nextReady) txt.textContent = nextReady;
    } else {
      _statusPillState = 'idle';
      setCls('is-idle');
      var nextIdle = _t('aisStatusIdle', 'AI Not Loaded');
      if (txt.textContent !== nextIdle) txt.textContent = nextIdle;
    }
  }

  var _lastChipModelId = '';

  async function _refreshModelChip() {
    var chipLabel = document.getElementById('ais-model-chip-label');
    if (!chipLabel || !global.SlmService) return;
    try {
      var st = await global.SlmService.getStatus();
      var activeId = st.activeModelId || st.activeModel;
      _lastChipModelId = activeId || '';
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
    if (custom.length === 0) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#777;padding:4px 2px;">' +
        _escapeHtml(_t('aisNoPresets', 'No saved prompt presets yet. Click New to create one.')) +
        '</div>';
      return;
    }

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
    var lengthSel = document.getElementById('ais-preset-length-select');
    var reasoningSel = document.getElementById('ais-preset-reasoning-select');
    var wordChk = document.getElementById('ais-preset-word-limit-chk');
    var wordNum = document.getElementById('ais-preset-word-limit-num');
    if (!form) return;
    _editingPresetId = presetId || null;
    if (presetId) {
      var found = (_studioConfig.customPresets || []).find(function (p) { return p.id === presetId; });
      if (found) {
        if (nameIn) nameIn.value = found.label || '';
        if (promptIn) promptIn.value = found.prompt || '';
        if (scopeSel) scopeSel.value = found.scope || 'all';
        if (lengthSel) lengthSel.value = found.answerLength || '';
        if (reasoningSel) {
          reasoningSel.value = typeof found.enableThinking === 'boolean'
            ? (found.enableThinking ? 'on' : 'off')
            : '';
        }
        if (wordChk) wordChk.checked = Boolean(found.wordLimitEnabled);
        var warmthSel = document.getElementById('ais-preset-warmth-select');
        if (warmthSel) warmthSel.value = found.warmth || '';
        if (wordNum) wordNum.value = found.wordLimit ? String(found.wordLimit) : '60';
      }
    } else {
      if (nameIn) nameIn.value = '';
      if (promptIn) promptIn.value = '';
      if (scopeSel) scopeSel.value = 'all';
      if (lengthSel) lengthSel.value = '';
      if (reasoningSel) reasoningSel.value = '';
      if (wordChk) wordChk.checked = false;
      var warmthSel0 = document.getElementById('ais-preset-warmth-select');
      if (warmthSel0) warmthSel0.value = '';
      if (wordNum) wordNum.value = '60';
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
    var lengthSel = document.getElementById('ais-preset-length-select');
    var reasoningSel = document.getElementById('ais-preset-reasoning-select');
    var wordChk = document.getElementById('ais-preset-word-limit-chk');
    var wordNum = document.getElementById('ais-preset-word-limit-num');
    var label = nameIn ? nameIn.value.trim() : '';
    var prompt = promptIn ? promptIn.value.trim() : '';
    var scope = scopeSel ? scopeSel.value : 'all';
    var answerLength = lengthSel ? lengthSel.value : '';
    var reasoningVal = reasoningSel ? reasoningSel.value : '';
    var enableThinking = reasoningVal === 'on' ? true : (reasoningVal === 'off' ? false : null);
    var wordLimitEnabled = wordChk ? wordChk.checked : false;
    var warmthEl = document.getElementById('ais-preset-warmth-select');
    var warmth = warmthEl ? warmthEl.value : '';
    var wordLimit = wordNum ? Math.max(5, Math.min(500, parseInt(wordNum.value, 10) || 60)) : 60;
    if (!label || !prompt) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisPresetValidation', 'Please enter both a preset name and prompt.'), true);
      }
      return;
    }
    var presetObj = {
      id: _editingPresetId || ('custom-' + Date.now().toString(36)),
      label: label,
      prompt: prompt,
      scope: scope,
      answerLength: answerLength,
      enableThinking: enableThinking,
      wordLimitEnabled: wordLimitEnabled,
      warmth: warmth,
      wordLimit: wordLimit
    };
    _studioConfig.customPresets = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    if (_editingPresetId) {
      var idx = _studioConfig.customPresets.findIndex(function (p) { return p.id === _editingPresetId; });
      if (idx !== -1) {
        _studioConfig.customPresets[idx] = presetObj;
      }
    } else {
      _studioConfig.customPresets.unshift(presetObj);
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
    var all = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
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
    if (found.answerLength === 'brief' || found.answerLength === 'long') {
      _answerLength = found.answerLength;
      document.querySelectorAll('#ais-length-toggle .ais-toggle-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-length') === _answerLength);
      });
    }
    if (typeof found.enableThinking === 'boolean') {
      _studioConfig.enableThinking = found.enableThinking;
      var reasoningChk = document.getElementById('ais-reasoning-chk');
      if (reasoningChk) reasoningChk.checked = found.enableThinking;
    }
    if (typeof found.wordLimitEnabled === 'boolean') {
      var wordChk = document.getElementById('ais-word-limit-chk');
      var wordNum = document.getElementById('ais-word-limit-num');
      if (wordChk) wordChk.checked = found.wordLimitEnabled;
      if (wordNum && found.wordLimit) wordNum.value = String(found.wordLimit);
    }
    if (found.warmth === 'focused' || found.warmth === 'balanced' || found.warmth === 'creative') {
      var varSelApply = document.getElementById('ais-variation-select');
      if (varSelApply) varSelApply.value = found.warmth;
    }
    _renderPresets();
  }

  function _renderChatThread() {
    var answerEl = document.getElementById('ais-answer-content');
    if (!answerEl) return null;
    if (!_chatMessages.length) {
      answerEl.innerHTML = '<span class="ais-answer-placeholder" data-i18n="aisAnswerPlaceholder">' +
        _escapeHtml(_t('aisAnswerPlaceholder', 'Generated output will appear here once ready.')) + '</span>';
      return null;
    }
    var thread = answerEl.querySelector('.ais-chat-thread');
    if (!thread) {
      answerEl.innerHTML = '';
      thread = document.createElement('div');
      thread.className = 'ais-chat-thread';
      answerEl.appendChild(thread);
    }
    thread.innerHTML = '';
    var lastAssistantEl = null;
    _chatMessages.forEach(function (m) {
      var bubble = document.createElement('div');
      bubble.className = 'ais-msg ' + (m.role === 'user' ? 'ais-msg-user' : 'ais-msg-assistant');
      bubble.innerHTML = m.role === 'user'
        ? _escapeHtml(m.content || '').replace(/\r?\n/g, '<br>')
        : _formatAnswerHtml(m.content || '…');
      thread.appendChild(bubble);
      if (m.role === 'assistant') lastAssistantEl = bubble;
    });
    answerEl.scrollTop = answerEl.scrollHeight;
    return lastAssistantEl;
  }

  function _setGenerating(running, statusMsg) {
    _isGenerating = !!running;
    var runBtn = document.getElementById('ais-run-btn');
    var stopBtn = document.getElementById('ais-stop-btn');
    var statusEl = document.getElementById('ais-gen-status');
    var hasAns = Boolean(_lastAnswerText && _lastAnswerText.trim());
    var hasThread = _chatMessages.length > 0 || hasAns;
    if (runBtn) runBtn.disabled = _isGenerating;
    if (stopBtn) stopBtn.style.display = _isGenerating ? 'inline-flex' : 'none';
    if (statusEl && statusMsg !== undefined) statusEl.textContent = statusMsg;
    ['ais-continue-btn', 'ais-use-as-ctx-btn', 'ais-copy-btn', 'ais-speak-btn', 'ais-send-board-btn', 'ais-send-board-nodes-btn', 'ais-send-doc-btn', 'ais-export-btn'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.disabled = _isGenerating || !hasAns;
    });
    var followBar = document.getElementById('ais-followup-bar');
    var followIn = document.getElementById('ais-followup-input');
    var followBtn = document.getElementById('ais-followup-btn');
    var newChatBtn = document.getElementById('ais-new-chat-btn');
    if (followBar) followBar.hidden = !hasThread;
    if (followIn) followIn.disabled = _isGenerating;
    if (followBtn) followBtn.disabled = _isGenerating;
    if (newChatBtn) {
      newChatBtn.hidden = !hasThread;
      newChatBtn.style.display = hasThread ? 'inline-flex' : 'none';
      newChatBtn.disabled = _isGenerating;
    }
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
    var enableThinking = Boolean(_studioConfig.enableThinking);
    var maxTokens = isLong ? (enableThinking ? 768 : 420) : (enableThinking ? 384 : 140);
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
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _lastSysPrompt = sysPrompt;
    _lastUserPrompt = userPrompt;
    _chatMessages = [
      { role: 'user', content: userPrompt },
      { role: 'assistant', content: '' }
    ];
    var activeBubble = _renderChatThread();
    _startTimer();
    var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));

    var rafPending = false;
    function flushAnswer() {
      rafPending = false;
      if (!activeBubble) return;
      activeBubble.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
      if (answerEl) answerEl.scrollTop = answerEl.scrollHeight;
    }

    var sampling = _getSamplingParams(isLong);
    try {
      var res = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        temperature: sampling.temperature,
        doSample: sampling.doSample,
        topK: sampling.topK,
        repetitionPenalty: 1.15,
        enableThinking: enableThinking,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true,
        onToken: function (_delta, fullSoFar) {
          _lastAnswerText = String(fullSoFar || '').trimStart();
          if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushAnswer);
          }
        }
      });
      if (res && res.aborted) {
        flushAnswer();
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || _lastAnswerText || '').trim();
      if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
      flushAnswer();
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
    var answerEl = document.getElementById('ais-answer-content');
    var bubbles = answerEl ? answerEl.querySelectorAll('.ais-msg-assistant') : [];
    var activeBubble = bubbles.length ? bubbles[bubbles.length - 1] : null;
    var rafPending = false;
    function flushCont() {
      rafPending = false;
      if (activeBubble) {
        activeBubble.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
      } else if (answerEl) {
        answerEl.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
      }
      if (answerEl) answerEl.scrollTop = answerEl.scrollHeight;
    }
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
        enableThinking: Boolean(_studioConfig.enableThinking),
        maxNewTokens: isLong ? (_studioConfig.enableThinking ? 768 : 420) : (_studioConfig.enableThinking ? 384 : 140),
        onToken: function (_delta, fullSoFar) {
          var chunk = String(fullSoFar || '').trimStart();
          var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
          _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
          if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushCont);
          }
        }
      });
      if (res && res.ok && res.text && _lastAnswerText === baseText) {
        var chunk = String(res.text || '').trim();
        var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
        _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
      }
      if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
      flushCont();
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

  async function sendFollowUp() {
    if (_isGenerating || !global.SlmService) return;
    var followIn = document.getElementById('ais-followup-input');
    var followText = followIn ? followIn.value.trim() : '';
    if (!followText) {
      if (followIn) followIn.focus();
      return;
    }
    if (followIn) followIn.value = '';

    var isLong = _answerLength === 'long';
    var enableThinking = Boolean(_studioConfig.enableThinking);
    var maxTokens = isLong ? (enableThinking ? 768 : 420) : (enableThinking ? 384 : 140);
    var sampling = _getSamplingParams(isLong);
    var sysPrompt = _lastSysPrompt || global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig);

    _chatMessages.push({ role: 'user', content: followText });
    var historyForModel = _chatMessages.slice();
    _chatMessages.push({ role: 'assistant', content: '' });
    var activeBubble = _renderChatThread();

    var answerEl = document.getElementById('ais-answer-content');
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _startTimer();
    _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));

    var rafPending = false;
    function flushFollow() {
      rafPending = false;
      if (!activeBubble) return;
      activeBubble.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
      if (answerEl) answerEl.scrollTop = answerEl.scrollHeight;
    }

    var messages = (sysPrompt ? [{ role: 'system', content: sysPrompt }] : []).concat(historyForModel);
    try {
      var res = await global.SlmService.generateText({
        messages: messages,
        temperature: sampling.temperature,
        doSample: sampling.doSample,
        topK: sampling.topK,
        repetitionPenalty: 1.15,
        enableThinking: enableThinking,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true,
        onToken: function (_delta, fullSoFar) {
          _lastAnswerText = String(fullSoFar || '').trimStart();
          if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushFollow);
          }
        }
      });
      if (res && res.aborted) {
        flushFollow();
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || _lastAnswerText || '').trim();
      if (_chatMessages.length) _chatMessages[_chatMessages.length - 1].content = _lastAnswerText;
      flushFollow();
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      if (timeEl) timeEl.textContent = elapsed + 's';
      _setGenerating(false, _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed));

      _studioConfig.history = Array.isArray(_studioConfig.history) ? _studioConfig.history : [];
      _studioConfig.history.unshift({
        question: followText,
        context: '',
        answer: _lastAnswerText,
        ts: Date.now()
      });
      if (_studioConfig.history.length > 25) _studioConfig.history.length = 25;
      _renderHistory();
      _saveConfig();
    } catch (err) {
      if (activeBubble) {
        activeBubble.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
      }
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  function clearChat() {
    if (_isGenerating) return;
    _chatMessages = [];
    _lastAnswerText = '';
    _lastUserPrompt = '';
    _renderChatThread();
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';
    _setGenerating(false, '');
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

  function sendToBoardNodes() {
    if (!_lastAnswerText) return;
    var payload = {
      type: 'send-to-board-nodes',
      text: _lastAnswerText,
      html: _formatAnswerHtml(_lastAnswerText),
      ts: Date.now()
    };
    if (_channel) _channel.postMessage(payload);
    try { localStorage.setItem('cmt-ai-pending-board-note', JSON.stringify(payload)); } catch (_) {}
    if (typeof global.showToast === 'function') {
      global.showToast(_t('aisSentToBoardNodesToast', 'Sent to Board as node(s)'));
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
          var rChk = document.getElementById('ais-reasoning-chk');
          if (rChk) rChk.checked = Boolean(_studioConfig.enableThinking);
          _renderPresets();
          _syncSysPromptField();
        }
      });
      global.SlmService.onStatusChange(function (evt) {
        if (!evt) return;
        var st = evt.state || evt.status;
        _updateStatusPill(st, evt.progress, evt);
        if ((st === 'loading' || st === 'ready') && evt.modelId && evt.modelId !== _lastChipModelId) {
          _lastChipModelId = evt.modelId;
          _refreshModelChip();
        }
      });
    }

    var varSel = document.getElementById('ais-variation-select');
    if (varSel && _studioConfig.variationMode) varSel.value = _studioConfig.variationMode;
    var reasoningChk = document.getElementById('ais-reasoning-chk');
    if (reasoningChk) reasoningChk.checked = Boolean(_studioConfig.enableThinking);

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
    sendFollowUp: sendFollowUp,
    clearChat: clearChat,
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
    getLastAnswerText: function () { return _lastAnswerText; },
    sendToBoard: sendToBoard,
    sendToBoardNodes: sendToBoardNodes,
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
      _lastUserPrompt = item.question || '';
      _chatMessages = [
        { role: 'user', content: _lastUserPrompt },
        { role: 'assistant', content: _lastAnswerText }
      ];
      _renderChatThread();
      _setGenerating(false);
    },
    clearHistory: async function () {
      _studioConfig.history = [];
      await _saveConfig();
      _renderHistory();
    }
  };
})(typeof window !== 'undefined' ? window : this);
