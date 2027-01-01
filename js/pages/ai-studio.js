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
    presetGroups: [],
    toolOverrides: {},
    history: []
  };
  var _configLoaded = false;
  var _isGenerating = false;
  var _lastAnswerText = '';
  var _lastTokenCount = 0;
  var _lastPromptTokens = 0;
  var _lastPromptProcessed = 0;
  var _lastPromptCached = 0;
  var _lastTokensPerSec = 0;
  var _lastDurationMs = 0;
  var _lastSysPrompt = '';
  var _lastUserPrompt = '';
  var _ctxSourceName = '';
  var _chatMessages = [];
  var _stickToBottom = true;
  var _lastAnswerScrollTop = 0;

  function _scrollAnswerToBottom(answerEl, force) {
    if (!answerEl) return;
    if (!force && !_stickToBottom) return;
    if (force) _stickToBottom = true;
    answerEl.scrollTop = answerEl.scrollHeight;
    _lastAnswerScrollTop = answerEl.scrollTop;
  }
  var _activePresetId = null;
  var _editingPresetId = null;
  var _editingGroupId = null;
  var _genStartTime = 0;
  var _timerInterval = null;
  var _channel = null;
  var _warnBanner = null;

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

  function _countWords(text, stripThinking) {
    var s = String(text == null ? '' : text);
    if (stripThinking) {
      s = s.replace(/<think>[\s\S]*?<\/think>/gi, ' ').replace(/<think>[\s\S]*$/gi, ' ');
    }
    s = s.trim();
    if (!s) return 0;
    return s.split(/\s+/).length;
  }

  function _formatWordCount(count) {
    var key = count === 1 ? 'aisWordCountOne' : 'aisWordCountMany';
    var fb = count === 1 ? '{count} word' : '{count} words';
    return _t(key, fb).replace('{count}', String(count));
  }

  function _formatTokenCount(count) {
    var n = Math.max(0, Math.round(Number(count) || 0));
    var key = n === 1 ? 'aisTokenCountOne' : 'aisTokenCountMany';
    var fb = n === 1 ? '{count} token' : '{count} tokens';
    return _t(key, fb).replace('{count}', String(n));
  }

  function _formatTokenSpeed(speed) {
    var s = Number(speed) || 0;
    return _t('aisTokenSpeed', '{speed} tok/s').replace('{speed}', s.toFixed(1));
  }

  function _formatMsgStats(msg) {
    if (!msg) return '';
    var tok = Math.max(0, Math.round(Number(msg.tokenCount) || 0));
    var inTok = Math.max(0, Math.round(Number(msg.promptTokens) || 0));
    var spd = Number(msg.tokensPerSec) || 0;
    var dur = Number(msg.durationMs) || 0;
    if (tok <= 0 && inTok <= 0 && spd <= 0) return '';
    var parts = [];
    if (inTok > 0) {
      parts.push(_t('aisTokensIn', '{count} in').replace('{count}', String(inTok)));
      if (tok > 0) parts.push(_t('aisTokensOut', '{count} out').replace('{count}', String(tok)));
    } else if (tok > 0) {
      parts.push(_formatTokenCount(tok));
    }
    if (spd > 0) parts.push(_formatTokenSpeed(spd));
    if (dur > 0) parts.push((dur / 1000).toFixed(1) + 's');
    return parts.join(' \u00b7 ');
  }

  function _formatReadingProgressText(processed, total) {
    var p = Math.max(0, Math.round(Number(processed) || 0));
    var tot = Math.max(0, Math.round(Number(total) || 0));
    if (tot > 0) {
      var pct = Math.min(100, Math.round((p / tot) * 100));
      return _t('aisStatusReadingProgress', 'Reading context… {processed} / {total} tokens ({pct}%)')
        .replace('{processed}', String(p))
        .replace('{total}', String(tot))
        .replace('{pct}', String(pct));
    }
    return _t('aisStatusReadingContext', 'Reading context…');
  }

  function _handleGenProgress(prog, activeBubble) {
    if (!prog) return;
    if (prog.promptTokens > 0) _lastPromptTokens = Math.round(prog.promptTokens);
    if (prog.promptProcessed >= 0) _lastPromptProcessed = Math.round(prog.promptProcessed);
    if (prog.promptCached > 0) _lastPromptCached = Math.round(prog.promptCached);
    var statusText = _formatReadingProgressText(_lastPromptProcessed, _lastPromptTokens);
    var statusEl = document.getElementById('ais-gen-status');
    if (statusEl && statusEl.textContent !== statusText) statusEl.textContent = statusText;
    _updateOutputWordCount();
    if (activeBubble && !_lastAnswerText) {
      var curEl = activeBubble.querySelector('.ais-msg-text');
      if (curEl) {
        if (curEl.textContent !== statusText) curEl.textContent = statusText;
      } else {
        _setBubbleHtml(activeBubble, _escapeHtml(statusText));
      }
    }
  }

  function _updateBubbleMeta(bubble, msg) {
    if (!bubble) return;
    var metaEl = bubble.querySelector('.ais-msg-meta');
    if (!metaEl) return;
    var nextTxt = _formatMsgStats(msg);
    if (metaEl.textContent !== nextTxt) metaEl.textContent = nextTxt;
  }

  function _updateInputWordCount() {
    var el = document.getElementById('ais-input-word-count');
    if (!el) return;
    var qIn = document.getElementById('ais-question-input');
    var ctxIn = document.getElementById('ais-context-input');
    var promptWords = _countWords(qIn ? qIn.value : '', false);
    var ctxWords = _countWords(ctxIn ? ctxIn.value : '', false);
    if (global.AiStudioMentions && typeof global.AiStudioMentions.getAttachmentsWordCount === 'function') {
      ctxWords += global.AiStudioMentions.getAttachmentsWordCount('compose');
    }
    var text = _formatWordCount(promptWords);
    if (ctxWords > 0) {
      text += ' ' + _t('aisWordCountCtxSuffix', '(+{count} context)').replace('{count}', String(ctxWords));
    }
    if (el.textContent !== text) el.textContent = text;
  }

  function _updateOutputWordCount() {
    var el = document.getElementById('ais-output-word-count');
    if (!el) return;
    var outWords = _countWords(_lastAnswerText, true);
    var parts = [_formatWordCount(outWords)];
    if (_lastPromptTokens > 0) {
      if (_isGenerating && !_lastAnswerText && _lastPromptProcessed < _lastPromptTokens) {
        parts.push(_t('aisTokensInProgress', '{processed}/{total} in')
          .replace('{processed}', String(_lastPromptProcessed))
          .replace('{total}', String(_lastPromptTokens)));
      } else {
        parts.push(_t('aisTokensIn', '{count} in').replace('{count}', String(_lastPromptTokens)));
      }
      if (_lastTokenCount > 0) {
        parts.push(_t('aisTokensOut', '{count} out').replace('{count}', String(_lastTokenCount)));
      }
    } else if (_lastTokenCount > 0) {
      parts.push(_formatTokenCount(_lastTokenCount));
    }
    if (_lastTokensPerSec > 0) parts.push(_formatTokenSpeed(_lastTokensPerSec));
    var text = parts.join(' \u00b7 ');
    if (el.textContent !== text) el.textContent = text;
  }

  function _formatAnswerHtml(rawText) {
    if (global.AiStudioMarkdown && typeof global.AiStudioMarkdown.formatAnswerHtml === 'function') {
      return global.AiStudioMarkdown.formatAnswerHtml(rawText);
    }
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

  var _modelList = [];

  function _fillModelSelect(sel, models, keepValue, defaultLabel) {
    if (!sel) return;
    var prev = keepValue !== undefined ? keepValue : sel.value;
    sel.textContent = '';
    if (defaultLabel) {
      var d = document.createElement('option');
      d.value = '';
      d.textContent = defaultLabel;
      sel.appendChild(d);
    }
    models.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.name || m.id;
      sel.appendChild(o);
    });
    if (prev && !models.some(function (m) { return m.id === prev; })) {
      var miss = document.createElement('option');
      miss.value = prev;
      miss.textContent = prev + ' (' + _t('aisModelUnavailable', 'not installed') + ')';
      sel.appendChild(miss);
    }
    sel.value = prev || '';
  }

  function _populateModelSelects(models, activeId) {
    _modelList = (models || []).filter(function (m) { return m.isInstalled || m.installed; });
    var mainSel = document.getElementById('ais-model-select');
    _fillModelSelect(mainSel, _modelList, activeId || '');
    if (mainSel && !mainSel.getAttribute('data-bound')) {
      mainSel.setAttribute('data-bound', '1');
      mainSel.addEventListener('change', function () { _switchModel(mainSel.value); });
    }
    var presetSel = document.getElementById('ais-preset-model-select');
    _fillModelSelect(presetSel, _modelList, undefined, _t('aisPresetModelDefault', 'Model: Default (current)'));
  }

  var _modelSwitchPromise = null;

  async function _switchModel(modelId) {
    if (!modelId || !global.SlmService || typeof global.SlmService.setActiveModel !== 'function') return false;
    if (modelId === _lastChipModelId) return true;
    var p = (async function () {
      try {
        _updateStatusPill('loading');
        await global.SlmService.setActiveModel(modelId);
        _refreshModelChip();
        return true;
      } catch (err) {
        if (typeof global.showToast === 'function') {
          global.showToast((err && err.message) || _t('aisModelSwitchFailed', 'Could not switch model.'), true);
        }
        _refreshModelChip();
        return false;
      }
    })();
    _modelSwitchPromise = p;
    p.then(function () { if (_modelSwitchPromise === p) _modelSwitchPromise = null; });
    return p;
  }

  // Generation must never start while a model switch is still loading (mixed/garbled output otherwise).
  async function _waitForModelSwitch() {
    if (_modelSwitchPromise) { try { await _modelSwitchPromise; } catch (_) { /* reported in _switchModel */ } }
  }

  // Ensure the active model is fully warmed up before starting generation, without throwing.
  async function _ensureModelWarmedUp() {
    await _waitForModelSwitch();
    if (!global.SlmService) return { ok: false, error: 'SlmService unavailable' };
    if (typeof global.SlmService.isReady === 'function' && global.SlmService.isReady()) {
      return { ok: true };
    }
    if (typeof global.SlmService.warmUp === 'function') {
      try {
        var wu = await global.SlmService.warmUp();
        if (wu && wu.ok) return { ok: true };
        return { ok: false, error: (wu && wu.error) || _t('slmStatusError', 'Local AI unavailable.') };
      } catch (err) {
        return { ok: false, error: (err && err.message) ? err.message : String(err || 'Warmup failed') };
      }
    }
    return { ok: true };
  }

  // Preset preferences are applied on top of the user's own settings and undone on the next preset,
  // so an earlier preset's word limit / reasoning / warmth can no longer leak into later answers.
  var _presetBaseline = null;

  function _syncWordLimitControlState(limitChk, limitNum, unlimChk, labelEl) {
    var isUnlimited = Boolean(unlimChk && unlimChk.checked);
    if (limitNum) limitNum.disabled = isUnlimited;
    if (labelEl) labelEl.classList.toggle('is-disabled', isUnlimited);
  }

  function _syncMainWordLimitState() {
    _syncWordLimitControlState(
      document.getElementById('ais-word-limit-chk'),
      document.getElementById('ais-word-limit-num'),
      document.getElementById('ais-unlimited-words-chk'),
      document.getElementById('ais-word-limit-label')
    );
  }

  function _syncPresetWordLimitState() {
    _syncWordLimitControlState(
      document.getElementById('ais-preset-word-limit-chk'),
      document.getElementById('ais-preset-word-limit-num'),
      document.getElementById('ais-preset-unlimited-words-chk'),
      document.getElementById('ais-preset-word-limit-label')
    );
  }

  function _captureBaseline() {
    if (_presetBaseline) return;
    var chk = document.getElementById('ais-word-limit-chk');
    var num = document.getElementById('ais-word-limit-num');
    var unlimChk = document.getElementById('ais-unlimited-words-chk');
    var varSel = document.getElementById('ais-variation-select');
    _presetBaseline = {
      warmth: varSel ? varSel.value : 'balanced',
      wordChk: chk ? chk.checked : false,
      wordNum: num ? num.value : '60',
      unlimitedWords: unlimChk ? unlimChk.checked : false,
      thinking: Boolean(_studioConfig.enableThinking)
    };
  }

  function _restoreBaseline() {
    var b = _presetBaseline;
    if (!b) return;
    var varSel = document.getElementById('ais-variation-select');
    if (varSel) varSel.value = b.warmth;
    var chk = document.getElementById('ais-word-limit-chk');
    var num = document.getElementById('ais-word-limit-num');
    var unlimChk = document.getElementById('ais-unlimited-words-chk');
    if (chk) chk.checked = b.wordChk;
    if (num) num.value = b.wordNum;
    if (unlimChk) unlimChk.checked = Boolean(b.unlimitedWords);
    _syncMainWordLimitState();
    _studioConfig.enableThinking = b.thinking;
    var rChk = document.getElementById('ais-reasoning-chk');
    if (rChk) rChk.checked = b.thinking;
  }

  document.addEventListener('change', function (e) {
    if (e.isTrusted && e.target && /^ais-(variation-select|word-limit-chk|word-limit-num|unlimited-words-chk|reasoning-chk)$/.test(e.target.id || '')) _presetBaseline = null;
  });

  async function _refreshModelChip() {
    var chipLabel = document.getElementById('ais-model-chip-label');
    if (!chipLabel || !global.SlmService) return;
    try {
      var st = await global.SlmService.getStatus();
      var activeId = st.activeModelId || st.activeModel;
      _lastChipModelId = activeId || '';
      var activeSpec = (st.models || []).find(function (m) { return m.id === activeId; });
      _populateModelSelects(st.models || [], activeId);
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

  var _presetFilter = '';

  function _syncPresetGroupSelect(selectedId) {
    var sel = document.getElementById('ais-preset-group-select');
    if (!sel) return;
    var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var currentVal = selectedId !== undefined ? String(selectedId || '') : sel.value;
    var html = ['<option value="">' + _escapeHtml(_t('aisGroupUngrouped', 'Ungrouped')) + '</option>'];
    groups.forEach(function (g) {
      html.push('<option value="' + _escapeHtml(g.id) + '">' + _escapeHtml(g.name) + '</option>');
    });
    sel.innerHTML = html.join('');
    sel.value = groups.some(function (g) { return g.id === currentVal; }) ? currentVal : '';
  }

  function _renderPresetItemHtml(p) {
    var scopeBadge = (p.scope && p.scope !== 'all') ? p.scope : _t('aisCustomBadge', 'Custom');
    return '<div class="ais-preset-item' + (_activePresetId === p.id ? ' active' : '') + '" data-preset-id="' + _escapeHtml(p.id) + '" data-preset-custom="1" draggable="true">' +
      '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(p.label) + '</span>' +
      '<span class="ais-preset-meta">' + _escapeHtml(scopeBadge) + '</span>' +
      '<span class="ais-preset-actions">' +
        '<button type="button" class="ais-mini-btn" data-edit-preset="' + _escapeHtml(p.id) + '" title="' + _escapeHtml(_t('aisEditBtn', 'Edit')) + '"><img src="../assets/icons/edit.svg" style="width:11px;height:11px;" alt="" /></button>' +
        '<button type="button" class="ais-mini-btn danger" data-del-preset="' + _escapeHtml(p.id) + '" title="' + _escapeHtml(_t('aisDeleteBtn', 'Delete')) + '"><img src="../assets/icons/close.svg" style="width:11px;height:11px;" alt="" /></button>' +
      '</span>' +
    '</div>';
  }

  function _renderPresets() {
    var listEl = document.getElementById('ais-presets-list');
    _syncPresetGroupSelect();
    if (!listEl) return;
    var custom = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var q = String(_presetFilter || '').trim().toLowerCase();
    var filtered = q
      ? custom.filter(function (p) {
          return String(p.label || '').toLowerCase().indexOf(q) !== -1 ||
            String(p.prompt || '').toLowerCase().indexOf(q) !== -1;
        })
      : custom;

    if (custom.length === 0 && groups.length === 0) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#777;padding:4px 2px;">' +
        _escapeHtml(_t('aisNoPresets', 'No saved prompt presets yet. Click New to create one.')) +
        '</div>';
      return;
    }

    if (filtered.length === 0 && q) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#777;padding:4px 2px;">' +
        _escapeHtml(_t('aisNoMatchingPresets', 'No presets match your filter.')) +
        '</div>';
      return;
    }

    if (groups.length === 0) {
      listEl.innerHTML = filtered.map(_renderPresetItemHtml).join('');
      return;
    }

    var groupMap = {};
    var validGroupIds = {};
    groups.forEach(function (g) {
      groupMap[g.id] = [];
      validGroupIds[g.id] = true;
    });
    var ungrouped = [];
    filtered.forEach(function (p) {
      if (p.groupId && validGroupIds[p.groupId]) {
        groupMap[p.groupId].push(p);
      } else {
        ungrouped.push(p);
      }
    });

    var html = [];
    var renameLbl = _escapeHtml(_t('aisRenameBtn', 'Rename'));
    var delLbl = _escapeHtml(_t('aisDeleteBtn', 'Delete'));
    groups.forEach(function (g) {
      var items = groupMap[g.id] || [];
      if (q && items.length === 0) return;
      var isCollapsed = !q && Boolean(g.collapsed);
      html.push(
        '<div class="ais-preset-group' + (isCollapsed ? ' is-collapsed' : '') + '" data-group-id="' + _escapeHtml(g.id) + '">' +
          '<div class="ais-preset-group-head" data-toggle-group="' + _escapeHtml(g.id) + '">' +
            '<span class="ais-preset-group-title">' +
              '<img src="../assets/icons/chevron-down.svg" class="ais-preset-group-chevron" alt="" />' +
              '<img src="../assets/icons/folder.svg" style="width:12px;height:12px;flex-shrink:0;" alt="" />' +
              '<span class="ais-preset-group-name">' + _escapeHtml(g.name) + '</span>' +
            '</span>' +
            (g.commonPrompt ? '<span class="ais-preset-group-prompt-badge" title="' + _escapeHtml(g.commonPrompt) + '">' + _escapeHtml(_t('aisGroupHasCommonPrompt', '+Prompt')) + '</span>' : '') +
            '<span class="ais-preset-group-count">' + items.length + '</span>' +
            '<span class="ais-preset-actions">' +
              '<button type="button" class="ais-mini-btn" data-rename-group="' + _escapeHtml(g.id) + '" title="' + renameLbl + '"><img src="../assets/icons/edit.svg" style="width:11px;height:11px;" alt="" /></button>' +
              '<button type="button" class="ais-mini-btn danger" data-del-group="' + _escapeHtml(g.id) + '" title="' + delLbl + '"><img src="../assets/icons/close.svg" style="width:11px;height:11px;" alt="" /></button>' +
            '</span>' +
          '</div>' +
          '<div class="ais-preset-group-body">' +
            (items.length
              ? items.map(_renderPresetItemHtml).join('')
              : '<div style="font-size:0.72rem;color:#777;padding:2px 4px;">' + _escapeHtml(_t('aisEmptyGroupHint', 'No presets in this group yet.')) + '</div>') +
          '</div>' +
        '</div>'
      );
    });

    if (ungrouped.length > 0) {
      html.push(
        '<div class="ais-preset-group" data-group-id="__ungrouped__">' +
          '<div class="ais-preset-group-head is-ungrouped" data-toggle-group="__ungrouped__">' +
            '<span class="ais-preset-group-title">' +
              '<img src="../assets/icons/chevron-down.svg" class="ais-preset-group-chevron" alt="" />' +
              '<span class="ais-preset-group-name">' + _escapeHtml(_t('aisGroupUngrouped', 'Ungrouped')) + '</span>' +
            '</span>' +
            '<span class="ais-preset-group-count">' + ungrouped.length + '</span>' +
          '</div>' +
          '<div class="ais-preset-group-body">' +
            ungrouped.map(_renderPresetItemHtml).join('') +
          '</div>' +
        '</div>'
      );
    }

    listEl.innerHTML = html.join('');
  }

  var _historyFilter = '';

  function _formatShortTime(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (_) { return ''; }
  }

  function _renderHistory() {
    var listEl = document.getElementById('ais-history-list');
    if (!listEl) return;
    var hist = Array.isArray(_studioConfig.history) ? _studioConfig.history : [];
    var q = String(_historyFilter || '').trim().toLowerCase();
    var filtered = [];
    for (var i = 0; i < hist.length; i++) {
      var it = hist[i];
      if (!q || String(it.question || '').toLowerCase().indexOf(q) !== -1 || String(it.answer || '').toLowerCase().indexOf(q) !== -1) {
        filtered.push({ item: it, idx: i });
      }
    }
    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#777;padding:4px 2px;">' + _escapeHtml(_t('aisNoHistory', 'No recent prompts yet.')) + '</div>';
      return;
    }
    var delLbl = _escapeHtml(_t('aisDeleteBtn', 'Delete'));
    listEl.innerHTML = filtered.map(function (entry) {
      var item = entry.item;
      var idx = entry.idx;
      var title = String(item.question || '').slice(0, 56);
      var meta = _formatShortTime(item.ts);
      return '<div class="ais-preset-item" data-history-idx="' + idx + '">' +
        '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(title) + '</span>' +
        (meta ? ('<span class="ais-history-item-meta">' + _escapeHtml(meta) + '</span>') : '') +
        '<button type="button" class="ais-mini-btn danger" data-del-history="' + idx + '" title="' + delLbl + '"><img src="../assets/icons/close.svg" style="width:11px;height:11px;" alt="" /></button>' +
      '</div>';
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
    if (!_configLoaded) return;
    if (global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
      _studioConfig = await global.SlmService.saveStudioConfig(_studioConfig);
    }
  }

  function _openPresetForm(presetId) {
    var form = document.getElementById('ais-preset-form');
    var nameIn = document.getElementById('ais-preset-name-input');
    var promptIn = document.getElementById('ais-preset-prompt-input');
    var scopeSel = document.getElementById('ais-preset-scope-select');
    var groupSel = document.getElementById('ais-preset-group-select');
    var reasoningSel = document.getElementById('ais-preset-reasoning-select');
    var wordChk = document.getElementById('ais-preset-word-limit-chk');
    var wordNum = document.getElementById('ais-preset-word-limit-num');
    var unlimChk = document.getElementById('ais-preset-unlimited-words-chk');
    if (!form) return;
    _closeGroupForm();
    _editingPresetId = presetId || null;
    if (presetId) {
      var found = (_studioConfig.customPresets || []).find(function (p) { return p.id === presetId; });
      if (found) {
        if (nameIn) nameIn.value = found.label || '';
        if (promptIn) promptIn.value = found.prompt || '';
        if (scopeSel) scopeSel.value = found.scope || 'all';
        _syncPresetGroupSelect(found.groupId || '');
        if (reasoningSel) {
          reasoningSel.value = typeof found.enableThinking === 'boolean'
            ? (found.enableThinking ? 'on' : 'off')
            : '';
        }
        var isUnlim = Boolean(found.unlimitedWords);
        if (unlimChk) unlimChk.checked = isUnlim;
        if (wordChk) wordChk.checked = isUnlim ? false : Boolean(found.wordLimitEnabled);
        var warmthSel = document.getElementById('ais-preset-warmth-select');
        if (warmthSel) warmthSel.value = found.warmth || '';
        var modelSelEdit = document.getElementById('ais-preset-model-select');
        if (modelSelEdit) _fillModelSelect(modelSelEdit, _modelList, found.modelId || '', _t('aisPresetModelDefault', 'Model: Default (current)'));
        if (wordNum) wordNum.value = found.wordLimit ? String(found.wordLimit) : '60';
      }
    } else {
      if (nameIn) nameIn.value = '';
      if (promptIn) promptIn.value = '';
      if (scopeSel) scopeSel.value = 'all';
      _syncPresetGroupSelect('');
      if (reasoningSel) reasoningSel.value = '';
      if (unlimChk) unlimChk.checked = false;
      if (wordChk) wordChk.checked = false;
      var warmthSel0 = document.getElementById('ais-preset-warmth-select');
      if (warmthSel0) warmthSel0.value = '';
      var modelSelNew = document.getElementById('ais-preset-model-select');
      if (modelSelNew) modelSelNew.value = '';
      if (wordNum) wordNum.value = '60';
    }
    _syncPresetWordLimitState();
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
    var groupSel = document.getElementById('ais-preset-group-select');
    var reasoningSel = document.getElementById('ais-preset-reasoning-select');
    var wordChk = document.getElementById('ais-preset-word-limit-chk');
    var wordNum = document.getElementById('ais-preset-word-limit-num');
    var unlimChk = document.getElementById('ais-preset-unlimited-words-chk');
    var label = nameIn ? nameIn.value.trim() : '';
    var prompt = promptIn ? promptIn.value.trim() : '';
    var scope = scopeSel ? scopeSel.value : 'all';
    var groupId = groupSel ? groupSel.value : '';
    var reasoningVal = reasoningSel ? reasoningSel.value : '';
    var enableThinking = reasoningVal === 'on' ? true : (reasoningVal === 'off' ? false : null);
    var unlimitedWords = unlimChk ? unlimChk.checked : false;
    var wordLimitEnabled = unlimitedWords ? false : (wordChk ? wordChk.checked : false);
    var warmthEl = document.getElementById('ais-preset-warmth-select');
    var warmth = warmthEl ? warmthEl.value : '';
    var modelEl = document.getElementById('ais-preset-model-select');
    var modelId = modelEl ? modelEl.value : '';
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
      groupId: groupId,
      enableThinking: enableThinking,
      wordLimitEnabled: wordLimitEnabled,
      unlimitedWords: unlimitedWords,
      warmth: warmth,
      modelId: modelId,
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

  function _openGroupForm(groupId) {
    var form = document.getElementById('ais-group-form');
    var nameIn = document.getElementById('ais-group-name-input');
    var commonIn = document.getElementById('ais-group-common-prompt-input');
    if (!form) return;
    _closePresetForm();
    _editingGroupId = groupId || null;
    if (groupId) {
      var found = (_studioConfig.presetGroups || []).find(function (g) { return g.id === groupId; });
      if (found) {
        if (nameIn) nameIn.value = found.name || '';
        if (commonIn) commonIn.value = found.commonPrompt || '';
      }
    } else {
      if (nameIn) nameIn.value = '';
      if (commonIn) commonIn.value = '';
    }
    form.classList.add('visible');
    if (nameIn) nameIn.focus();
  }

  function _closeGroupForm() {
    var form = document.getElementById('ais-group-form');
    if (form) form.classList.remove('visible');
    _editingGroupId = null;
  }

  async function _saveGroupFromForm() {
    var nameIn = document.getElementById('ais-group-name-input');
    var commonIn = document.getElementById('ais-group-common-prompt-input');
    var name = nameIn ? nameIn.value.trim() : '';
    var commonPrompt = commonIn ? commonIn.value.trim() : '';
    if (!name) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisGroupNameValidation', 'Please enter a group name.'), true);
      }
      return;
    }
    _studioConfig.presetGroups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var targetId = _editingGroupId;
    if (_editingGroupId) {
      var existing = _studioConfig.presetGroups.find(function (g) { return g.id === _editingGroupId; });
      if (existing) {
        existing.name = name;
        existing.commonPrompt = commonPrompt;
      }
    } else {
      targetId = 'grp-' + Date.now().toString(36);
      _studioConfig.presetGroups.push({
        id: targetId,
        name: name,
        commonPrompt: commonPrompt,
        collapsed: false
      });
    }
    await _saveConfig();
    _closeGroupForm();
    _renderPresets();
    var presetForm = document.getElementById('ais-preset-form');
    if (presetForm && presetForm.classList.contains('visible') && targetId) {
      _syncPresetGroupSelect(targetId);
    }
  }

  async function _deletePresetGroup(groupId) {
    var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var found = groups.find(function (g) { return g.id === groupId; });
    if (!found) return;
    if (typeof global.showConfirm === 'function') {
      var msg = _t('aisDeleteGroupConfirm', 'Delete group "{name}"? Presets inside it will move to Ungrouped.').replace('{name}', found.name);
      var ok = await global.showConfirm(msg);
      if (!ok) return;
    }
    _studioConfig.presetGroups = groups.filter(function (g) { return g.id !== groupId; });
    (_studioConfig.customPresets || []).forEach(function (p) {
      if (p && p.groupId === groupId) p.groupId = '';
    });
    await _saveConfig();
    _renderPresets();
  }

  async function _togglePresetGroupCollapse(groupId) {
    if (groupId === '__ungrouped__') {
      var el = document.querySelector('.ais-preset-group[data-group-id="__ungrouped__"]');
      if (el) el.classList.toggle('is-collapsed');
      return;
    }
    var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var found = groups.find(function (g) { return g.id === groupId; });
    if (!found) return;
    found.collapsed = !found.collapsed;
    await _saveConfig();
    _renderPresets();
  }

  async function _duplicatePreset(presetId) {
    var presets = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    var idx = presets.findIndex(function (p) { return p && p.id === presetId; });
    if (idx === -1) return;
    var src = presets[idx];
    var copy = Object.assign({}, src, {
      id: 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      label: String(src.label || '') + _t('aisCopySuffix', ' (Copy)')
    });
    presets.splice(idx + 1, 0, copy);
    await _saveConfig();
    _renderPresets();
  }

  var _ctxMenuEl = null;
  var _ctxMenuPresetId = null;

  function _closePresetContextMenu() {
    if (_ctxMenuEl) _ctxMenuEl.hidden = true;
    _ctxMenuPresetId = null;
  }

  function _ensurePresetContextMenu() {
    if (_ctxMenuEl) return _ctxMenuEl;
    var menu = document.createElement('div');
    menu.id = 'ais-preset-ctx-menu';
    menu.className = 'ais-ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    menu.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ctx-action]');
      if (!btn || !_ctxMenuPresetId) return;
      var pid = _ctxMenuPresetId;
      var action = btn.getAttribute('data-ctx-action');
      if (action === 'edit') {
        _closePresetContextMenu();
        _openPresetForm(pid);
      } else if (action === 'duplicate') {
        _closePresetContextMenu();
        _duplicatePreset(pid);
      } else if (action === 'move') {
        var gid = btn.getAttribute('data-ctx-group-id') || '';
        _closePresetContextMenu();
        _movePresetToGroup(pid, gid);
      }
    });
    document.body.appendChild(menu);
    _ctxMenuEl = menu;
    return menu;
  }

  function _openPresetContextMenu(presetId, clientX, clientY) {
    var presets = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    var preset = presets.find(function (p) { return p && p.id === presetId; });
    if (!preset) return;
    var menu = _ensurePresetContextMenu();
    _ctxMenuPresetId = presetId;
    var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
    var currentGroupId = (preset.groupId && groups.some(function (g) { return g && g.id === preset.groupId; })) ? preset.groupId : '';

    var html = [
      '<button type="button" class="ais-ctx-item" data-ctx-action="edit"><img src="../assets/icons/edit.svg" alt="" /><span>' + _escapeHtml(_t('aisEditBtn', 'Edit')) + '</span></button>',
      '<button type="button" class="ais-ctx-item" data-ctx-action="duplicate"><img src="../assets/icons/copy.svg" alt="" /><span>' + _escapeHtml(_t('aisDuplicateBtn', 'Duplicate')) + '</span></button>',
      '<div class="ais-ctx-sep"></div>',
      '<div class="ais-ctx-sublabel"><img src="../assets/icons/folder.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('aisMoveToGroupBtn', 'Move to group')) + '</span></div>',
      '<div class="ais-ctx-sublist">'
    ];
    groups.forEach(function (g) {
      if (!g) return;
      var isCur = currentGroupId === g.id;
      html.push(
        '<button type="button" class="ais-ctx-item' + (isCur ? ' is-current' : '') + '" data-ctx-action="move" data-ctx-group-id="' + _escapeHtml(g.id) + '">' +
          '<img src="../assets/icons/folder.svg" alt="" />' +
          '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(g.name) + '</span>' +
        '</button>'
      );
    });
    html.push(
      '<button type="button" class="ais-ctx-item' + (currentGroupId === '' ? ' is-current' : '') + '" data-ctx-action="move" data-ctx-group-id="__ungrouped__">' +
        '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _escapeHtml(_t('aisGroupUngrouped', 'Ungrouped')) + '</span>' +
      '</button>'
    );
    html.push('</div>');
    menu.innerHTML = html.join('');
    menu.hidden = false;

    var rect = menu.getBoundingClientRect();
    var vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = window.innerHeight || document.documentElement.clientHeight || 768;
    var left = Math.max(8, Math.min(clientX, vw - rect.width - 8));
    var top = Math.max(8, Math.min(clientY, vh - rect.height - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  async function _movePresetToGroup(presetId, groupId) {
    var presets = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
    var preset = presets.find(function (p) { return p && p.id === presetId; });
    if (!preset) return;
    var nextGroupId = (groupId && groupId !== '__ungrouped__') ? String(groupId) : '';
    if ((preset.groupId || '') === nextGroupId) return;
    preset.groupId = nextGroupId;
    if (nextGroupId) {
      var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
      var targetGrp = groups.find(function (g) { return g && g.id === nextGroupId; });
      if (targetGrp && targetGrp.collapsed) targetGrp.collapsed = false;
    }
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
    var promptText = (global.SlmService && typeof global.SlmService.composePresetPrompt === 'function')
      ? global.SlmService.composePresetPrompt(found, _studioConfig.presetGroups)
      : (found.prompt || '');
    if (promptText.indexOf('{word}') !== -1 && ctxIn && ctxIn.value.trim()) {
      promptText = promptText.replace(/\{word\}/g, '"' + ctxIn.value.trim() + '"');
    }
    if (qIn) {
      qIn.value = promptText;
      qIn.focus();
    }
    _updateInputWordCount();
    _captureBaseline();
    _restoreBaseline();
    if (typeof found.enableThinking === 'boolean') {
      _studioConfig.enableThinking = found.enableThinking;
      var reasoningChk = document.getElementById('ais-reasoning-chk');
      if (reasoningChk) reasoningChk.checked = found.enableThinking;
    }
    if (typeof found.unlimitedWords === 'boolean' || typeof found.wordLimitEnabled === 'boolean') {
      var wordChk = document.getElementById('ais-word-limit-chk');
      var wordNum = document.getElementById('ais-word-limit-num');
      var unlimChkApply = document.getElementById('ais-unlimited-words-chk');
      if (found.unlimitedWords === true) {
        if (unlimChkApply) unlimChkApply.checked = true;
        if (wordChk) wordChk.checked = false;
      } else {
        if (typeof found.unlimitedWords === 'boolean' && unlimChkApply) {
          unlimChkApply.checked = false;
        }
        if (typeof found.wordLimitEnabled === 'boolean' && wordChk) {
          wordChk.checked = found.wordLimitEnabled;
          if (found.wordLimitEnabled && unlimChkApply) unlimChkApply.checked = false;
        }
      }
      if (wordNum && found.wordLimit) wordNum.value = String(found.wordLimit);
      _syncMainWordLimitState();
    }
    if (found.warmth === 'focused' || found.warmth === 'balanced' || found.warmth === 'creative') {
      var varSelApply = document.getElementById('ais-variation-select');
      if (varSelApply) varSelApply.value = found.warmth;
    }
    if (found.modelId) {
      var knownModel = _modelList.some(function (m) { return m.id === found.modelId; });
      if (knownModel) {
        _switchModel(found.modelId);
      } else if (typeof global.showToast === 'function') {
        global.showToast(_t('aisPresetModelMissing', 'The model linked to this preset is not installed. Using the current model.'), true);
      }
    }
    _renderPresets();
  }

  var _editingMsgIdx = -1;

  function _replaceUserPromptTask(existingContent, oldDisplay, newText) {
    var content = String(existingContent == null ? '' : existingContent);
    var marker = '\n\nTask: ';
    var markerIdx = content.lastIndexOf(marker);
    if (markerIdx !== -1) {
      return content.slice(0, markerIdx + marker.length) + newText;
    }
    var oldStr = String(oldDisplay == null ? '' : oldDisplay);
    if (oldStr && content.indexOf(oldStr) !== -1 && content !== oldStr) {
      var lastIdx = content.lastIndexOf(oldStr);
      return content.slice(0, lastIdx) + newText + content.slice(lastIdx + oldStr.length);
    }
    return newText;
  }

  function _buildMessageBubble(m, idx) {
    var bubble = document.createElement('div');
    bubble.className = 'ais-msg ' + (m.role === 'user' ? 'ais-msg-user' : 'ais-msg-assistant');
    bubble.setAttribute('data-msg-idx', String(idx));
    if (m.role === 'user') {
      var userActions = document.createElement('div');
      userActions.className = 'ais-msg-user-actions';
      var editLabel = _t('aisEditPromptBtn', 'Edit prompt');
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'ais-msg-copy-btn ais-msg-edit-btn';
      editBtn.setAttribute('data-edit-msg-idx', String(idx));
      editBtn.setAttribute('aria-label', editLabel);
      editBtn.title = editLabel;
      editBtn.disabled = _isGenerating;
      var editImg = document.createElement('img');
      editImg.src = '../assets/icons/edit.svg';
      editImg.width = 13;
      editImg.height = 13;
      editImg.alt = '';
      editBtn.appendChild(editImg);
      userActions.appendChild(editBtn);
      bubble.appendChild(userActions);

      if (m.contextLabel) {
        var ctxChip = document.createElement('div');
        ctxChip.className = 'ais-msg-ctx-chip';
        if (m.contextPreview) ctxChip.title = m.contextPreview;
        var ctxImg = document.createElement('img');
        ctxImg.src = '../assets/icons/file-text.svg';
        ctxImg.width = 12;
        ctxImg.height = 12;
        ctxImg.alt = '';
        var ctxTxt = document.createElement('span');
        ctxTxt.textContent = m.contextLabel;
        ctxChip.appendChild(ctxImg);
        ctxChip.appendChild(ctxTxt);
        bubble.appendChild(ctxChip);
      }
      var uBody = document.createElement('div');
      uBody.className = 'ais-msg-user-text';
      uBody.innerHTML = _escapeHtml(m.displayContent != null ? m.displayContent : (m.content || '')).replace(/\r?\n/g, '<br>');
      bubble.appendChild(uBody);
    } else {
      var bodyEl = document.createElement('div');
      bodyEl.className = 'ais-msg-body';
      bodyEl.innerHTML = _formatAnswerHtml(m.content || '…');
      bubble.appendChild(bodyEl);

      var metaEl = document.createElement('div');
      metaEl.className = 'ais-msg-meta';
      metaEl.textContent = _formatMsgStats(m);
      bubble.appendChild(metaEl);

      var actionsEl = document.createElement('div');
      actionsEl.className = 'ais-msg-actions';

      var speakLabel = _t('ttsReadAloudBtn', 'Read aloud');
      var speakBtn = document.createElement('button');
      speakBtn.type = 'button';
      speakBtn.className = 'ais-msg-copy-btn';
      speakBtn.setAttribute('data-speak-msg-idx', String(idx));
      speakBtn.setAttribute('aria-label', speakLabel);
      speakBtn.title = speakLabel;
      var speakImg = document.createElement('img');
      speakImg.src = '../assets/icons/volume.svg';
      speakImg.width = 13;
      speakImg.height = 13;
      speakImg.alt = '';
      speakBtn.appendChild(speakImg);
      actionsEl.appendChild(speakBtn);

      var copyLabel = _t('boardAiCopyAnswer', 'Copy');
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'ais-msg-copy-btn';
      copyBtn.setAttribute('data-copy-msg-idx', String(idx));
      copyBtn.setAttribute('aria-label', copyLabel);
      copyBtn.title = copyLabel;
      var copyImg = document.createElement('img');
      copyImg.src = '../assets/icons/copy.svg';
      copyImg.width = 13;
      copyImg.height = 13;
      copyImg.alt = '';
      copyBtn.appendChild(copyImg);
      actionsEl.appendChild(copyBtn);

      bubble.appendChild(actionsEl);
    }
    return bubble;
  }

  function _appendChatBubbles(startIdx) {
    var answerEl = document.getElementById('ais-answer-content');
    if (!answerEl) return null;
    var thread = answerEl.querySelector('.ais-chat-thread');
    if (!thread) return _renderChatThread();
    var lastAssistantEl = null;
    for (var i = startIdx; i < _chatMessages.length; i++) {
      var bubble = _buildMessageBubble(_chatMessages[i], i);
      thread.appendChild(bubble);
      if (_chatMessages[i].role !== 'user') lastAssistantEl = bubble;
    }
    _scrollAnswerToBottom(answerEl, true);
    return lastAssistantEl;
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
    _chatMessages.forEach(function (m, idx) {
      var bubble = _buildMessageBubble(m, idx);
      if (m.role !== 'user') lastAssistantEl = bubble;
      thread.appendChild(bubble);
    });
    _scrollAnswerToBottom(answerEl, true);
    return lastAssistantEl;
  }

  function _setBubbleHtml(bubble, html) {
    if (!bubble) return;
    var body = bubble.querySelector('.ais-msg-body');
    var target = body || bubble;
    var openStates = [];
    var prevDetails = target.querySelectorAll('.ais-think-box');
    for (var i = 0; i < prevDetails.length; i++) {
      openStates.push(prevDetails[i].open);
    }
    target.innerHTML = html;
    if (openStates.length) {
      var nextDetails = target.querySelectorAll('.ais-think-box');
      for (var j = 0; j < nextDetails.length && j < openStates.length; j++) {
        if (openStates[j]) nextDetails[j].open = true;
      }
    }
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
    var saveChatBtn = document.getElementById('ais-save-chat-btn');
    if (followBar) followBar.hidden = !hasThread;
    if (followIn) followIn.disabled = _isGenerating;
    if (followBtn) followBtn.disabled = _isGenerating;
    if (saveChatBtn) {
      saveChatBtn.hidden = !hasThread;
      saveChatBtn.style.display = hasThread ? 'inline-flex' : 'none';
      saveChatBtn.disabled = _isGenerating || !hasThread;
    }
    if (newChatBtn) {
      newChatBtn.hidden = !hasThread;
      newChatBtn.style.display = hasThread ? 'inline-flex' : 'none';
      newChatBtn.disabled = _isGenerating;
    }
    var editBtns = document.querySelectorAll('#ais-answer-content .ais-msg-edit-btn');
    for (var ei = 0; ei < editBtns.length; ei++) {
      editBtns[ei].disabled = _isGenerating;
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

  var _activeThreadHistoryIdx = -1;

  function _saveThreadToHistory(question, ctxText, ctxName, answer, updateQuestion) {
    _studioConfig.history = Array.isArray(_studioConfig.history) ? _studioConfig.history : [];
    var snapshot = _chatMessages.map(function (m) {
      var entry = {
        role: m.role,
        content: m.content,
        displayContent: m.displayContent,
        contextLabel: m.contextLabel || '',
        contextPreview: m.contextPreview || ''
      };
      if (m.role !== 'user') {
        if (m.tokenCount > 0) entry.tokenCount = m.tokenCount;
        if (m.promptTokens > 0) entry.promptTokens = m.promptTokens;
        if (m.tokensPerSec > 0) entry.tokensPerSec = m.tokensPerSec;
        if (m.durationMs > 0) entry.durationMs = m.durationMs;
      }
      return entry;
    });
    if (_activeThreadHistoryIdx >= 0 && _studioConfig.history[_activeThreadHistoryIdx]) {
      var existing = _studioConfig.history[_activeThreadHistoryIdx];
      if (updateQuestion && question) existing.question = question;
      existing.answer = answer;
      existing.messages = snapshot;
      existing.ts = Date.now();
    } else {
      _studioConfig.history.unshift({
        question: question,
        context: ctxText || '',
        contextName: ctxName || '',
        answer: answer,
        messages: snapshot,
        modelId: _lastChipModelId || '',
        ts: Date.now()
      });
      if (_studioConfig.history.length > 25) _studioConfig.history.length = 25;
      _activeThreadHistoryIdx = 0;
    }
    _renderHistory();
    _saveConfig();
  }

  function _askContextModeDialog(info) {
    return new Promise(function (resolve) {
      var existing = document.getElementById('ais-ctx-mode-modal');
      if (existing) existing.remove();

      var settled = false;
      function finish(choice) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        if (backdrop.parentNode) backdrop.remove();
        resolve(choice);
      }

      var backdrop = document.createElement('div');
      backdrop.id = 'ais-ctx-mode-modal';
      backdrop.className = 'ais-modal-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');

      var box = document.createElement('div');
      box.className = 'ais-modal-box';

      var head = document.createElement('div');
      head.className = 'ais-modal-head';
      var titleSpan = document.createElement('span');
      titleSpan.textContent = _t('aisCtxModeTitle', 'Large context attached');
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ais-mini-btn';
      closeBtn.setAttribute('aria-label', _t('aisCancelBtn', 'Cancel'));
      var closeImg = document.createElement('img');
      closeImg.src = '../assets/icons/close.svg';
      closeImg.width = 12;
      closeImg.height = 12;
      closeImg.alt = '';
      closeBtn.appendChild(closeImg);
      head.appendChild(titleSpan);
      head.appendChild(closeBtn);

      var body = document.createElement('div');
      body.className = 'ais-modal-body';

      var msg = document.createElement('p');
      msg.className = 'ais-ctx-mode-msg';
      msg.textContent = _t('aisCtxModeMsg', 'The attached context ({chars} characters across {files} file(s)) exceeds the automatic excerpt threshold ({threshold} characters). Do you want to break it into sampled excerpts, or analyze the whole context?')
        .replace('{chars}', String((info && info.totalChars) || 0))
        .replace('{files}', String((info && info.fileCount) || 1))
        .replace('{threshold}', String((info && info.threshold) || 6000));

      var actions = document.createElement('div');
      actions.className = 'ais-ctx-mode-actions';

      var sampleBtn = document.createElement('button');
      sampleBtn.type = 'button';
      sampleBtn.className = 'ais-btn';
      sampleBtn.textContent = _t('aisCtxModeSampleBtn', 'Use sampled excerpts');

      var fullBtn = document.createElement('button');
      fullBtn.type = 'button';
      fullBtn.className = 'ais-btn ais-btn-primary';
      fullBtn.textContent = _t('aisCtxModeFullBtn', 'Analyze whole context');

      actions.appendChild(sampleBtn);
      actions.appendChild(fullBtn);
      body.appendChild(msg);
      body.appendChild(actions);
      box.appendChild(head);
      box.appendChild(body);
      backdrop.appendChild(box);
      document.body.appendChild(backdrop);

      function onKeyDown(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        }
      }
      document.addEventListener('keydown', onKeyDown);
      closeBtn.addEventListener('click', function () { finish(null); });
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish(null);
      });
      sampleBtn.addEventListener('click', function () { finish({ forceFull: false }); });
      fullBtn.addEventListener('click', function () { finish({ forceFull: true }); });
      setTimeout(function () { fullBtn.focus(); }, 20);
    });
  }

  async function _resolveMentionContext(scope, query) {
    if (!global.AiStudioMentions || typeof global.AiStudioMentions.buildContextForQuery !== 'function') {
      return { contextText: '', usedRetrieval: false };
    }
    var opts = { forceFull: false };
    if (typeof global.AiStudioMentions.needsContextModeChoice === 'function') {
      var check = global.AiStudioMentions.needsContextModeChoice(scope);
      if (check && check.needed) {
        var choice = await _askContextModeDialog(check);
        if (!choice) return null;
        opts.forceFull = Boolean(choice.forceFull);
      }
    }
    var res = global.AiStudioMentions.buildContextForQuery(scope, query, opts);
    if (res.usedRetrieval && typeof global.showToast === 'function') {
      global.showToast(
        _t('aisRetrievalNotice', 'Selected {selected} most relevant excerpts of {total} from attached files.')
          .replace('{selected}', String(res.selectedChunks))
          .replace('{total}', String(res.totalChunks))
      );
    } else if (res.forcedFull && typeof global.showToast === 'function') {
      global.showToast(
        _t('aisCtxModeFullNotice', 'Analyzing full context ({chars} characters).')
          .replace('{chars}', String(res.totalChars))
      );
    }
    return res;
  }

  async function runGeneration() {
    if (_isGenerating || !global.SlmService) return;
    if (global.TtsService && typeof global.TtsService.stop === 'function') global.TtsService.stop();
    if (global.AiStudioVoice && typeof global.AiStudioVoice.stopListening === 'function') global.AiStudioVoice.stopListening();
    var qIn = document.getElementById('ais-question-input');
    var ctxIn = document.getElementById('ais-context-input');
    var question = qIn ? qIn.value.trim() : '';
    if (!question) {
      if (qIn) qIn.focus();
      return;
    }

    var mentionRes = await _resolveMentionContext('compose', question);
    if (!mentionRes) return;
    _activeThreadHistoryIdx = -1;

    var manualCtx = ctxIn ? ctxIn.value.trim() : '';
    var mentionCtx = mentionRes.contextText || '';
    var mentionSum = (global.AiStudioMentions && typeof global.AiStudioMentions.getAttachmentsSummary === 'function')
      ? global.AiStudioMentions.getAttachmentsSummary('compose')
      : null;
    var ctxParts = [];
    if (manualCtx) ctxParts.push(manualCtx);
    if (mentionCtx) ctxParts.push(mentionCtx);
    if (global.AiStudioMedia && typeof global.AiStudioMedia.getExtractedContextBlocks === 'function') {
      var mediaBlocks = global.AiStudioMedia.getExtractedContextBlocks();
      if (mediaBlocks && mediaBlocks.length) ctxParts = ctxParts.concat(mediaBlocks);
    }
    var ctxText = ctxParts.join('\n\n');
    var userPrompt = ctxText ? ('Context:\n"""\n' + ctxText + '\n"""\n\nTask: ' + question) : question;
    var hasNativeMedia = Boolean(global.AiStudioMedia && typeof global.AiStudioMedia.hasNativeAttachments === 'function' && global.AiStudioMedia.hasNativeAttachments());
    var userContent = hasNativeMedia ? global.AiStudioMedia.buildMultimodalParts(userPrompt) : null;
    var enableThinking = Boolean(_studioConfig.enableThinking);
    var limitWords = 0;
    var chk = document.getElementById('ais-word-limit-chk');
    var num = document.getElementById('ais-word-limit-num');
    var unlimChk = document.getElementById('ais-unlimited-words-chk');
    var unlimitedWords = Boolean(unlimChk && unlimChk.checked);
    if (!unlimitedWords && chk && chk.checked && num) {
      limitWords = Math.max(5, Math.min(500, parseInt(num.value, 10) || 60));
    }

    var baseSys = global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig);
    var varSel = document.getElementById('ais-variation-select');
    var profile = global.SlmService.resolveGenerationProfile({
      answerLength: 'long',
      enableThinking: enableThinking,
      limitWords: limitWords,
      unlimitedWords: unlimitedWords,
      variationMode: (varSel && varSel.value) || _studioConfig.variationMode || 'balanced',
      baseSystemPrompt: baseSys,
      userPrompt: question
    });
    var sysPrompt = profile.systemPrompt;
    var maxTokens = profile.maxNewTokens;

    var answerEl = document.getElementById('ais-answer-content');
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _lastTokenCount = 0;
    _lastPromptTokens = 0;
    _lastPromptProcessed = 0;
    _lastPromptCached = 0;
    _lastTokensPerSec = 0;
    _lastDurationMs = 0;
    _updateOutputWordCount();
    _lastSysPrompt = sysPrompt;
    _lastUserPrompt = userPrompt;
    var ctxLabelParts = [];
    if (manualCtx) ctxLabelParts.push(_ctxSourceName || _t('aisContextLabel', 'Context'));
    if (mentionSum && mentionSum.label) ctxLabelParts.push(mentionSum.label);
    var ctxLabel = ctxLabelParts.join(', ');
    var ctxPreview = ctxText ? (ctxText.length > 160 ? ctxText.slice(0, 160) + '…' : ctxText) : '';
    _chatMessages = [
      {
        role: 'user',
        content: userPrompt,
        displayContent: question,
        contextLabel: ctxLabel,
        contextPreview: ctxPreview
      },
      { role: 'assistant', content: '' }
    ];
    var activeBubble = _renderChatThread();
    _startTimer();
    var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));
    if (!alreadyReady) {
      var warmRes = await _ensureModelWarmedUp();
      if (!warmRes.ok) {
        _setGenerating(false, warmRes.error || _t('boardAiErrorGen', 'Generation failed — try again'));
        _stopTimer();
        if (typeof global.showToast === 'function') {
          global.showToast(warmRes.error || _t('boardAiErrorGen', 'Generation failed — try again'), true);
        }
        return;
      }
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
    }

    var rafPending = false;
    function flushAnswer() {
      rafPending = false;
      _updateOutputWordCount();
      if (!activeBubble) return;
      _setBubbleHtml(activeBubble, _formatAnswerHtml(_lastAnswerText || '…'));
      if (_chatMessages.length) _updateBubbleMeta(activeBubble, _chatMessages[_chatMessages.length - 1]);
      _scrollAnswerToBottom(answerEl);
    }

    if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationStart === 'function') {
      global.AiStudioVoice.onGenerationStart();
    }
    try {
      var res = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        userContent: userContent,
        temperature: profile.temperature,
        doSample: profile.doSample,
        topK: profile.topK,
        repetitionPenalty: 1.15,
        enableThinking: enableThinking,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true,
        onProgress: function (prog) {
          _handleGenProgress(prog, activeBubble);
        },
        onToken: function (_delta, fullSoFar, meta) {
          if (!_lastAnswerText) {
            var stEl = document.getElementById('ais-gen-status');
            var genLabel = _t('slmStatusGenerating', 'Generating…');
            if (stEl && stEl.textContent !== genLabel) stEl.textContent = genLabel;
          }
          _lastAnswerText = String(fullSoFar || '').trimStart();
          if (meta) {
            if (meta.tokenCount > 0) _lastTokenCount = meta.tokenCount;
            if (meta.tokensPerSec > 0) _lastTokensPerSec = meta.tokensPerSec;
          }
          if (_chatMessages.length) {
            var curMsg = _chatMessages[_chatMessages.length - 1];
            curMsg.content = _lastAnswerText;
            curMsg.tokenCount = _lastTokenCount;
            curMsg.promptTokens = _lastPromptTokens;
            curMsg.tokensPerSec = _lastTokensPerSec;
          }
          if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationToken === 'function') {
            global.AiStudioVoice.onGenerationToken(_lastAnswerText);
          }
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushAnswer);
          }
        }
      });
      if (res && res.aborted) {
        _lastDurationMs = Math.round(performance.now() - _genStartTime);
        if (_chatMessages.length) {
          var abMsg = _chatMessages[_chatMessages.length - 1];
          abMsg.tokenCount = _lastTokenCount;
          abMsg.tokensPerSec = _lastTokensPerSec;
          abMsg.durationMs = _lastDurationMs;
        }
        flushAnswer();
        if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
          global.AiStudioVoice.onGenerationEnd(_lastAnswerText, true);
        }
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || _lastAnswerText || '').trim();
      var trimRes = global.SlmService.trimToCompleteSentence(_lastAnswerText, maxTokens, res.tokenCount || 0);
      _lastAnswerText = trimRes.text;
      if (res.tokenCount > 0) _lastTokenCount = res.tokenCount;
      if (res.promptTokens > 0) _lastPromptTokens = res.promptTokens;
      if (res.tokensPerSec > 0) _lastTokensPerSec = res.tokensPerSec;
      _lastDurationMs = res.durationMs > 0 ? res.durationMs : Math.round(performance.now() - _genStartTime);
      if (_chatMessages.length) {
        var doneMsg = _chatMessages[_chatMessages.length - 1];
        doneMsg.content = _lastAnswerText;
        doneMsg.tokenCount = _lastTokenCount;
        doneMsg.promptTokens = _lastPromptTokens;
        doneMsg.tokensPerSec = _lastTokensPerSec;
        doneMsg.durationMs = _lastDurationMs;
      }
      flushAnswer();
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd(_lastAnswerText, false);
      }
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      if (timeEl) timeEl.textContent = elapsed + 's';
      var doneStatus = _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed);
      if (trimRes.truncated) doneStatus += ' — ' + _t('aisTruncatedHint', 'Truncated (click Go on)');
      _setGenerating(false, doneStatus);

      _saveThreadToHistory(question, ctxText, _ctxSourceName, _lastAnswerText);
    } catch (err) {
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd('', true);
      }
      if (answerEl) answerEl.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  async function continueGeneration() {
    if (_isGenerating || !_lastAnswerText || !global.SlmService) return;
    var baseText = _lastAnswerText;
    var answerEl = document.getElementById('ais-answer-content');
    var bubbles = answerEl ? answerEl.querySelectorAll('.ais-msg-assistant') : [];
    var activeBubble = bubbles.length ? bubbles[bubbles.length - 1] : null;
    var prevTokenCount = (_chatMessages.length && _chatMessages[_chatMessages.length - 1].tokenCount) || 0;
    var prevDurationMs = (_chatMessages.length && _chatMessages[_chatMessages.length - 1].durationMs) || 0;
    var contTokens = 0;
    var contSpeed = 0;
    var rafPending = false;
    function flushCont() {
      rafPending = false;
      _updateOutputWordCount();
      if (activeBubble) {
        _setBubbleHtml(activeBubble, _formatAnswerHtml(_lastAnswerText || '…'));
        if (_chatMessages.length) _updateBubbleMeta(activeBubble, _chatMessages[_chatMessages.length - 1]);
      } else if (answerEl) {
        answerEl.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
      }
      _scrollAnswerToBottom(answerEl);
    }
    _scrollAnswerToBottom(answerEl, true);
    _startTimer();
    var contReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, contReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));
    if (!contReady) {
      var contWarm = await _ensureModelWarmedUp();
      if (!contWarm.ok) {
        _setGenerating(false, contWarm.error || _t('boardAiErrorGen', 'Generation failed — try again'));
        _stopTimer();
        return;
      }
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
    }
    var varSelCont = document.getElementById('ais-variation-select');
    var unlimChkCont = document.getElementById('ais-unlimited-words-chk');
    var contProfile = global.SlmService.resolveGenerationProfile({
      answerLength: 'long',
      enableThinking: Boolean(_studioConfig.enableThinking),
      unlimitedWords: Boolean(unlimChkCont && unlimChkCont.checked),
      variationMode: (varSelCont && varSelCont.value) || _studioConfig.variationMode || 'balanced',
      skipLengthHint: true
    });
    try {
      var res = await global.SlmService.generateText({
        messages: [
          { role: 'system', content: _lastSysPrompt || '' },
          { role: 'user', content: _lastUserPrompt || 'Answer the question.' },
          { role: 'assistant', content: baseText },
          { role: 'user', content: 'Continue directly from where you stopped without repeating previous text.' }
        ],
        temperature: contProfile.temperature,
        doSample: contProfile.doSample,
        topK: contProfile.topK,
        repetitionPenalty: 1.15,
        enableThinking: Boolean(_studioConfig.enableThinking),
        maxNewTokens: contProfile.maxNewTokens,
        onProgress: function (prog) {
          _handleGenProgress(prog, activeBubble);
        },
        onToken: function (_delta, fullSoFar, meta) {
          if (!contTokens) {
            var stContEl = document.getElementById('ais-gen-status');
            var genContLabel = _t('slmStatusGenerating', 'Generating…');
            if (stContEl && stContEl.textContent !== genContLabel) stContEl.textContent = genContLabel;
          }
          var chunk = String(fullSoFar || '').trimStart();
          var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
          _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
          if (meta) {
            if (meta.tokenCount > 0) contTokens = meta.tokenCount;
            if (meta.tokensPerSec > 0) contSpeed = meta.tokensPerSec;
          }
          _lastTokenCount = prevTokenCount + contTokens;
          if (contSpeed > 0) _lastTokensPerSec = contSpeed;
          if (_chatMessages.length) {
            var curContMsg = _chatMessages[_chatMessages.length - 1];
            curContMsg.content = _lastAnswerText;
            curContMsg.tokenCount = _lastTokenCount;
            curContMsg.tokensPerSec = _lastTokensPerSec;
          }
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
      if (res && res.tokenCount > 0) contTokens = res.tokenCount;
      if (res && res.promptTokens > 0) _lastPromptTokens = res.promptTokens;
      if (res && res.tokensPerSec > 0) contSpeed = res.tokensPerSec;
      _lastTokenCount = prevTokenCount + contTokens;
      if (contSpeed > 0) _lastTokensPerSec = contSpeed;
      _lastDurationMs = prevDurationMs + ((res && res.durationMs > 0) ? res.durationMs : Math.round(performance.now() - _genStartTime));
      if (_chatMessages.length) {
        var doneContMsg = _chatMessages[_chatMessages.length - 1];
        doneContMsg.content = _lastAnswerText;
        doneContMsg.tokenCount = _lastTokenCount;
        doneContMsg.promptTokens = _lastPromptTokens;
        doneContMsg.tokensPerSec = _lastTokensPerSec;
        doneContMsg.durationMs = _lastDurationMs;
      }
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

  async function sendFollowUp(overrideText) {
    if (_isGenerating || !global.SlmService) return;
    var followIn = document.getElementById('ais-followup-input');
    var hasOverride = typeof overrideText === 'string' && overrideText.trim().length > 0;
    var followText = hasOverride ? overrideText.trim() : (followIn ? followIn.value.trim() : '');
    if (!followText) {
      if (followIn) followIn.focus();
      return;
    }

    var fuMentionRes = await _resolveMentionContext('followup', followText);
    if (!fuMentionRes) return;
    if (!hasOverride && followIn) followIn.value = '';

    var enableThinking = Boolean(_studioConfig.enableThinking);
    var varSelFu = document.getElementById('ais-variation-select');
    var unlimChkFu = document.getElementById('ais-unlimited-words-chk');
    var fuProfile = global.SlmService.resolveGenerationProfile({
      answerLength: 'long',
      enableThinking: enableThinking,
      unlimitedWords: Boolean(unlimChkFu && unlimChkFu.checked),
      variationMode: (varSelFu && varSelFu.value) || _studioConfig.variationMode || 'balanced',
      baseSystemPrompt: _lastSysPrompt || global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig),
      userPrompt: followText
    });
    var maxTokens = fuProfile.maxNewTokens;
    var sysPrompt = fuProfile.systemPrompt;

    var fuMentionCtx = fuMentionRes.contextText || '';
    var fuMentionSum = (global.AiStudioMentions && typeof global.AiStudioMentions.getAttachmentsSummary === 'function')
      ? global.AiStudioMentions.getAttachmentsSummary('followup')
      : null;
    var fuModelContent = fuMentionCtx
      ? ('Context:\n"""\n' + fuMentionCtx + '\n"""\n\nTask: ' + followText)
      : followText;
    if (fuMentionCtx && global.AiStudioMentions && typeof global.AiStudioMentions.clearAttachments === 'function') {
      global.AiStudioMentions.clearAttachments('followup');
    }

    var appendIdx = _chatMessages.length;
    _chatMessages.push({
      role: 'user',
      content: fuModelContent,
      displayContent: followText,
      contextLabel: fuMentionSum ? fuMentionSum.label : '',
      contextPreview: fuMentionSum ? fuMentionSum.preview : ''
    });
    var historyForModel = _chatMessages.map(function (m) { return { role: m.role, content: m.content }; });
    _chatMessages.push({ role: 'assistant', content: '' });
    var activeBubble = _appendChatBubbles(appendIdx);

    var answerEl = document.getElementById('ais-answer-content');
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _lastTokenCount = 0;
    _lastPromptTokens = 0;
    _lastPromptProcessed = 0;
    _lastPromptCached = 0;
    _lastTokensPerSec = 0;
    _lastDurationMs = 0;
    _updateOutputWordCount();
    _startTimer();
    var fuReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, fuReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));
    if (!fuReady) {
      var fuWarm = await _ensureModelWarmedUp();
      if (!fuWarm.ok) {
        _setGenerating(false, fuWarm.error || _t('boardAiErrorGen', 'Generation failed — try again'));
        _stopTimer();
        return;
      }
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
    }
    var rafPending = false;
    function flushFollow() {
      rafPending = false;
      _updateOutputWordCount();
      if (!activeBubble) return;
      _setBubbleHtml(activeBubble, _formatAnswerHtml(_lastAnswerText || '…'));
      if (_chatMessages.length) _updateBubbleMeta(activeBubble, _chatMessages[_chatMessages.length - 1]);
      _scrollAnswerToBottom(answerEl);
    }

    var messages = (sysPrompt ? [{ role: 'system', content: sysPrompt }] : []).concat(historyForModel);
    if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationStart === 'function') {
      global.AiStudioVoice.onGenerationStart();
    }
    try {
      var res = await global.SlmService.generateText({
        messages: messages,
        temperature: fuProfile.temperature,
        doSample: fuProfile.doSample,
        topK: fuProfile.topK,
        repetitionPenalty: 1.15,
        enableThinking: enableThinking,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true,
        onProgress: function (prog) {
          _handleGenProgress(prog, activeBubble);
        },
        onToken: function (_delta, fullSoFar, meta) {
          if (!_lastAnswerText) {
            var stFuEl = document.getElementById('ais-gen-status');
            var genFuLabel = _t('slmStatusGenerating', 'Generating…');
            if (stFuEl && stFuEl.textContent !== genFuLabel) stFuEl.textContent = genFuLabel;
          }
          _lastAnswerText = String(fullSoFar || '').trimStart();
          if (meta) {
            if (meta.tokenCount > 0) _lastTokenCount = meta.tokenCount;
            if (meta.tokensPerSec > 0) _lastTokensPerSec = meta.tokensPerSec;
          }
          if (_chatMessages.length) {
            var curFuMsg = _chatMessages[_chatMessages.length - 1];
            curFuMsg.content = _lastAnswerText;
            curFuMsg.tokenCount = _lastTokenCount;
            curFuMsg.promptTokens = _lastPromptTokens;
            curFuMsg.tokensPerSec = _lastTokensPerSec;
          }
          if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationToken === 'function') {
            global.AiStudioVoice.onGenerationToken(_lastAnswerText);
          }
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushFollow);
          }
        }
      });
      if (res && res.aborted) {
        _lastDurationMs = Math.round(performance.now() - _genStartTime);
        if (_chatMessages.length) {
          var abFuMsg = _chatMessages[_chatMessages.length - 1];
          abFuMsg.tokenCount = _lastTokenCount;
          abFuMsg.tokensPerSec = _lastTokensPerSec;
          abFuMsg.durationMs = _lastDurationMs;
        }
        flushFollow();
        if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
          global.AiStudioVoice.onGenerationEnd(_lastAnswerText, true);
        }
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || _lastAnswerText || '').trim();
      var fuTrim = global.SlmService.trimToCompleteSentence(_lastAnswerText, maxTokens, res.tokenCount || 0);
      _lastAnswerText = fuTrim.text;
      if (res.tokenCount > 0) _lastTokenCount = res.tokenCount;
      if (res.promptTokens > 0) _lastPromptTokens = res.promptTokens;
      if (res.tokensPerSec > 0) _lastTokensPerSec = res.tokensPerSec;
      _lastDurationMs = res.durationMs > 0 ? res.durationMs : Math.round(performance.now() - _genStartTime);
      if (_chatMessages.length) {
        var doneFuMsg = _chatMessages[_chatMessages.length - 1];
        doneFuMsg.content = _lastAnswerText;
        doneFuMsg.tokenCount = _lastTokenCount;
        doneFuMsg.promptTokens = _lastPromptTokens;
        doneFuMsg.tokensPerSec = _lastTokensPerSec;
        doneFuMsg.durationMs = _lastDurationMs;
      }
      flushFollow();
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd(_lastAnswerText, false);
      }
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      if (timeEl) timeEl.textContent = elapsed + 's';
      var fuDoneStatus = _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed);
      if (fuTrim.truncated) fuDoneStatus += ' — ' + _t('aisTruncatedHint', 'Truncated (click Go on)');
      _setGenerating(false, fuDoneStatus);

      _saveThreadToHistory(followText, '', '', _lastAnswerText);
    } catch (err) {
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd('', true);
      }
      if (activeBubble) {
        var errTarget = activeBubble.querySelector('.ais-msg-body') || activeBubble;
        errTarget.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
      }
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  function cancelMessageEdit(idx) {
    var targetIdx = typeof idx === 'number' && !isNaN(idx) ? idx : _editingMsgIdx;
    if (targetIdx < 0) return;
    var answerEl = document.getElementById('ais-answer-content');
    var bubble = answerEl ? answerEl.querySelector('.ais-msg-user[data-msg-idx="' + targetIdx + '"]') : null;
    if (bubble) {
      var form = bubble.querySelector('.ais-msg-edit-form');
      if (form) form.remove();
      var textEl = bubble.querySelector('.ais-msg-user-text');
      if (textEl) textEl.hidden = false;
      bubble.classList.remove('is-editing');
    }
    if (_editingMsgIdx === targetIdx) _editingMsgIdx = -1;
  }

  function openMessageEditor(idx) {
    if (_isGenerating) return;
    var msg = _chatMessages[idx];
    if (!msg || msg.role !== 'user') return;
    if (_editingMsgIdx === idx) return;
    if (_editingMsgIdx >= 0) cancelMessageEdit(_editingMsgIdx);

    var answerEl = document.getElementById('ais-answer-content');
    var bubble = answerEl ? answerEl.querySelector('.ais-msg-user[data-msg-idx="' + idx + '"]') : null;
    if (!bubble) return;

    _editingMsgIdx = idx;
    bubble.classList.add('is-editing');
    var textEl = bubble.querySelector('.ais-msg-user-text');
    if (textEl) textEl.hidden = true;

    var form = document.createElement('div');
    form.className = 'ais-msg-edit-form';

    var ta = document.createElement('textarea');
    ta.className = 'ais-textarea ais-msg-edit-input';
    ta.setAttribute('data-edit-input-idx', String(idx));
    ta.rows = 2;
    ta.value = msg.displayContent != null ? msg.displayContent : (msg.content || '');
    form.appendChild(ta);

    var actions = document.createElement('div');
    actions.className = 'ais-msg-edit-actions';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ais-btn ais-btn-sm';
    cancelBtn.setAttribute('data-cancel-edit-msg', String(idx));
    cancelBtn.textContent = _t('aisCancelBtn', 'Cancel');
    actions.appendChild(cancelBtn);

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ais-btn ais-btn-sm ais-btn-primary';
    saveBtn.setAttribute('data-save-edit-msg', String(idx));
    saveBtn.textContent = _t('aisSaveRegenerateBtn', 'Save & Regenerate');
    actions.appendChild(saveBtn);

    form.appendChild(actions);
    bubble.appendChild(form);

    ta.style.height = 'auto';
    ta.style.height = Math.min(220, Math.max(54, ta.scrollHeight)) + 'px';
    ta.focus();
    try {
      ta.setSelectionRange(ta.value.length, ta.value.length);
    } catch (_) {}
  }

  function submitMessageEdit(idx) {
    if (_isGenerating) return;
    var answerEl = document.getElementById('ais-answer-content');
    var bubble = answerEl ? answerEl.querySelector('.ais-msg-user[data-msg-idx="' + idx + '"]') : null;
    var ta = bubble ? bubble.querySelector('.ais-msg-edit-input') : null;
    if (!ta) return;
    var newText = ta.value.trim();
    if (!newText) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisEditPromptEmptyError', 'Prompt cannot be empty.'), true);
      }
      ta.focus();
      return;
    }
    regenerateFromMessage(idx, newText);
  }

  async function regenerateFromMessage(idx, newText) {
    if (_isGenerating || !global.SlmService) return;
    var targetMsg = _chatMessages[idx];
    if (!targetMsg || targetMsg.role !== 'user') return;
    var cleanText = String(newText == null ? '' : newText).trim();
    if (!cleanText) return;

    if (global.TtsService && typeof global.TtsService.stop === 'function') global.TtsService.stop();
    if (global.AiStudioVoice && typeof global.AiStudioVoice.stopListening === 'function') global.AiStudioVoice.stopListening();

    var oldDisplay = targetMsg.displayContent != null ? targetMsg.displayContent : targetMsg.content;
    targetMsg.displayContent = cleanText;
    targetMsg.content = _replaceUserPromptTask(targetMsg.content, oldDisplay, cleanText);

    cancelMessageEdit(idx);

    var answerEl = document.getElementById('ais-answer-content');
    var thread = answerEl ? answerEl.querySelector('.ais-chat-thread') : null;
    if (thread) {
      var editedBubble = thread.querySelector('.ais-msg-user[data-msg-idx="' + idx + '"]');
      if (editedBubble) {
        var editedTextEl = editedBubble.querySelector('.ais-msg-user-text');
        if (editedTextEl) {
          editedTextEl.innerHTML = _escapeHtml(cleanText).replace(/\r?\n/g, '<br>');
        }
        while (editedBubble.nextSibling) {
          thread.removeChild(editedBubble.nextSibling);
        }
      }
    }

    _chatMessages = _chatMessages.slice(0, idx + 1);
    var historyForModel = _chatMessages.map(function (m) { return { role: m.role, content: m.content }; });
    _chatMessages.push({ role: 'assistant', content: '' });

    if (idx === 0) {
      _lastUserPrompt = targetMsg.content;
      var qIn = document.getElementById('ais-question-input');
      if (qIn) qIn.value = cleanText;
      _updateInputWordCount();
    }

    var enableThinking = Boolean(_studioConfig.enableThinking);
    var varSel = document.getElementById('ais-variation-select');
    var unlimChk = document.getElementById('ais-unlimited-words-chk');
    var limitWords = 0;
    if (idx === 0) {
      var wlChk = document.getElementById('ais-word-limit-chk');
      var wlNum = document.getElementById('ais-word-limit-num');
      if (!(unlimChk && unlimChk.checked) && wlChk && wlChk.checked && wlNum) {
        limitWords = Math.max(5, Math.min(500, parseInt(wlNum.value, 10) || 60));
      }
    }
    var baseSys = idx === 0
      ? global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig)
      : (_lastSysPrompt || global.SlmService.resolveSystemPrompt('ai-studio', _studioConfig));
    var profile = global.SlmService.resolveGenerationProfile({
      answerLength: 'long',
      enableThinking: enableThinking,
      limitWords: limitWords,
      unlimitedWords: Boolean(unlimChk && unlimChk.checked),
      variationMode: (varSel && varSel.value) || _studioConfig.variationMode || 'balanced',
      baseSystemPrompt: baseSys,
      userPrompt: cleanText
    });
    var sysPrompt = profile.systemPrompt;
    var maxTokens = profile.maxNewTokens;
    if (idx === 0) _lastSysPrompt = sysPrompt;

    var activeBubble = thread ? _appendChatBubbles(idx + 1) : _renderChatThread();
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';

    _lastAnswerText = '';
    _lastTokenCount = 0;
    _lastPromptTokens = 0;
    _lastPromptProcessed = 0;
    _lastPromptCached = 0;
    _lastTokensPerSec = 0;
    _lastDurationMs = 0;
    _updateOutputWordCount();
    _startTimer();

    var ready = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _setGenerating(true, ready ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));
    if (!ready) {
      var warmRes = await _ensureModelWarmedUp();
      if (!warmRes.ok) {
        _setGenerating(false, warmRes.error || _t('boardAiErrorGen', 'Generation failed — try again'));
        _stopTimer();
        return;
      }
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
    }

    var rafPending = false;
    function flushRegen() {
      rafPending = false;
      _updateOutputWordCount();
      if (!activeBubble) return;
      _setBubbleHtml(activeBubble, _formatAnswerHtml(_lastAnswerText || '…'));
      if (_chatMessages.length) _updateBubbleMeta(activeBubble, _chatMessages[_chatMessages.length - 1]);
      _scrollAnswerToBottom(answerEl);
    }

    var messages = (sysPrompt ? [{ role: 'system', content: sysPrompt }] : []).concat(historyForModel);
    if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationStart === 'function') {
      global.AiStudioVoice.onGenerationStart();
    }
    try {
      var res = await global.SlmService.generateText({
        messages: messages,
        temperature: profile.temperature,
        doSample: profile.doSample,
        topK: profile.topK,
        repetitionPenalty: 1.15,
        enableThinking: enableThinking,
        maxNewTokens: maxTokens,
        promptDownloadIfMissing: true,
        onProgress: function (prog) {
          _handleGenProgress(prog, activeBubble);
        },
        onToken: function (_delta, fullSoFar, meta) {
          if (!_lastAnswerText) {
            var stEl = document.getElementById('ais-gen-status');
            var genLabel = _t('slmStatusGenerating', 'Generating…');
            if (stEl && stEl.textContent !== genLabel) stEl.textContent = genLabel;
          }
          _lastAnswerText = String(fullSoFar || '').trimStart();
          if (meta) {
            if (meta.tokenCount > 0) _lastTokenCount = meta.tokenCount;
            if (meta.tokensPerSec > 0) _lastTokensPerSec = meta.tokensPerSec;
          }
          if (_chatMessages.length) {
            var curMsg = _chatMessages[_chatMessages.length - 1];
            curMsg.content = _lastAnswerText;
            curMsg.tokenCount = _lastTokenCount;
            curMsg.promptTokens = _lastPromptTokens;
            curMsg.tokensPerSec = _lastTokensPerSec;
          }
          if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationToken === 'function') {
            global.AiStudioVoice.onGenerationToken(_lastAnswerText);
          }
          if (!rafPending) {
            rafPending = true;
            requestAnimationFrame(flushRegen);
          }
        }
      });
      if (res && res.aborted) {
        _lastDurationMs = Math.round(performance.now() - _genStartTime);
        if (_chatMessages.length) {
          var abMsg = _chatMessages[_chatMessages.length - 1];
          abMsg.tokenCount = _lastTokenCount;
          abMsg.tokensPerSec = _lastTokensPerSec;
          abMsg.durationMs = _lastDurationMs;
        }
        flushRegen();
        if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
          global.AiStudioVoice.onGenerationEnd(_lastAnswerText, true);
        }
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'AI generation failed');
      }
      _lastAnswerText = String(res.text || _lastAnswerText || '').trim();
      var trimRes = global.SlmService.trimToCompleteSentence(_lastAnswerText, maxTokens, res.tokenCount || 0);
      _lastAnswerText = trimRes.text;
      if (res.tokenCount > 0) _lastTokenCount = res.tokenCount;
      if (res.promptTokens > 0) _lastPromptTokens = res.promptTokens;
      if (res.tokensPerSec > 0) _lastTokensPerSec = res.tokensPerSec;
      _lastDurationMs = res.durationMs > 0 ? res.durationMs : Math.round(performance.now() - _genStartTime);
      if (_chatMessages.length) {
        var doneMsg = _chatMessages[_chatMessages.length - 1];
        doneMsg.content = _lastAnswerText;
        doneMsg.tokenCount = _lastTokenCount;
        doneMsg.promptTokens = _lastPromptTokens;
        doneMsg.tokensPerSec = _lastTokensPerSec;
        doneMsg.durationMs = _lastDurationMs;
      }
      flushRegen();
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd(_lastAnswerText, false);
      }
      var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
      if (timeEl) timeEl.textContent = elapsed + 's';
      var doneStatus = _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed);
      if (trimRes.truncated) doneStatus += ' — ' + _t('aisTruncatedHint', 'Truncated (click Go on)');
      _setGenerating(false, doneStatus);

      _saveThreadToHistory(cleanText, '', _ctxSourceName, _lastAnswerText, idx === 0);
    } catch (err) {
      if (global.AiStudioVoice && typeof global.AiStudioVoice.onGenerationEnd === 'function') {
        global.AiStudioVoice.onGenerationEnd('', true);
      }
      if (activeBubble) {
        var errTarget = activeBubble.querySelector('.ais-msg-body') || activeBubble;
        errTarget.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
      }
      _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
    } finally {
      _stopTimer();
    }
  }

  function clearChat() {
    if (_isGenerating) return;
    if (global.TtsService && typeof global.TtsService.stop === 'function') global.TtsService.stop();
    _editingMsgIdx = -1;
    _activeThreadHistoryIdx = -1;
    _chatMessages = [];
    _lastAnswerText = '';
    _lastTokenCount = 0;
    _lastPromptTokens = 0;
    _lastPromptProcessed = 0;
    _lastPromptCached = 0;
    _lastTokensPerSec = 0;
    _lastDurationMs = 0;
    _lastUserPrompt = '';
    if (global.AiStudioMentions && typeof global.AiStudioMentions.clearAttachments === 'function') {
      global.AiStudioMentions.clearAttachments('followup');
    }
    _updateOutputWordCount();
    _renderChatThread();
    var timeEl = document.getElementById('ais-answer-time');
    if (timeEl) timeEl.textContent = '';
    _setGenerating(false, '');
  }

  async function _copyTextToClipboard(text) {
    var str = String(text == null ? '' : text);
    if (!str.trim()) return false;
    var ok = false;
    if (global.Desktop && typeof global.Desktop.clipboardWriteText === 'function') {
      try { await global.Desktop.clipboardWriteText(str); ok = true; } catch (_) {}
    }
    if (!ok && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { await navigator.clipboard.writeText(str); ok = true; } catch (_) {}
    }
    if (!ok) {
      try {
        var tmp = document.createElement('textarea');
        tmp.value = str;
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
    return ok;
  }

  async function copyAnswer() {
    return _copyTextToClipboard(_lastAnswerText);
  }

  async function copyMessage(idx) {
    var msg = _chatMessages[idx];
    if (!msg || !msg.content) return false;
    return _copyTextToClipboard(msg.content);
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
        modalTitle: _t('aisExportBtn', 'Export'),
        allowDocEditor: true,
        docEditorTitle: 'AI Studio Export'
      });
    } else if (global.Desktop && typeof global.Desktop.saveText === 'function') {
      var res = await global.Desktop.saveText('docEditorDocs', filename, mdContent);
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function' && res.path) {
        global.showExportSuccessPopup(res.path, filename);
      }
    }
  }

  function _slugifyForFilename(text) {
    var s = String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (s.length > 40) s = s.slice(0, 40).replace(/-+$/g, '');
    return s;
  }

  function _stripThinkingBlocks(text) {
    return String(text == null ? '' : text)
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .trim();
  }

  function _escapeYamlString(str) {
    return '"' + String(str == null ? '' : str).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ') + '"';
  }

  function _getConversationMessages() {
    if (Array.isArray(_chatMessages) && _chatMessages.length) {
      return _chatMessages.filter(function (m) {
        return m && (m.role === 'user' || m.role === 'assistant') &&
          String(m.displayContent || m.content || '').trim();
      });
    }
    var fallback = [];
    if (_lastUserPrompt && _lastUserPrompt.trim()) {
      fallback.push({ role: 'user', content: _lastUserPrompt.trim() });
    }
    if (_lastAnswerText && _lastAnswerText.trim()) {
      fallback.push({ role: 'assistant', content: _lastAnswerText.trim() });
    }
    return fallback;
  }

  function buildConversationMarkdown() {
    var msgs = _getConversationMessages();
    if (!msgs.length) return { content: '', title: '', filename: '' };

    var firstUser = msgs.find(function (m) { return m.role === 'user'; });
    var rawTitle = firstUser ? String(firstUser.displayContent || firstUser.content || '').replace(/\s+/g, ' ').trim() : '';
    var title = rawTitle ? (rawTitle.length > 80 ? rawTitle.slice(0, 77) + '…' : rawTitle) : 'AI Studio Conversation';

    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var dateIso = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    var dateTime = dateIso + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());

    var modelSel = document.getElementById('ais-model-select');
    var modelLabel = '';
    if (modelSel && modelSel.selectedIndex >= 0 && modelSel.options[modelSel.selectedIndex]) {
      modelLabel = String(modelSel.options[modelSel.selectedIndex].text || '').trim();
    }

    var lines = [
      '---',
      'title: ' + _escapeYamlString(title),
      'date: ' + _escapeYamlString(dateTime),
      'source: "AI Studio"'
    ];
    if (modelLabel) lines.push('model: ' + _escapeYamlString(modelLabel));
    lines.push('---', '', '# ' + title, '');

    var userHeading = _t('aisSaveChatUserRole', 'User');
    var assistantHeading = _t('aisSaveChatAssistantRole', 'Assistant');
    var ctxHeading = _t('aisSaveChatContextLabel', 'Context');

    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      if (m.role === 'user') {
        lines.push('## ' + userHeading, '');
        if (m.contextLabel || m.contextPreview) {
          var ctxHead = m.contextLabel ? (ctxHeading + ': ' + m.contextLabel) : ctxHeading;
          lines.push('> **' + ctxHead + '**');
          if (m.contextPreview) {
            String(m.contextPreview).split(/\r?\n/).forEach(function (cl) {
              lines.push('> ' + cl);
            });
          }
          lines.push('');
        }
        lines.push(String(m.displayContent || m.content || '').trim(), '');
      } else {
        var cleanAns = _stripThinkingBlocks(m.content);
        if (!cleanAns) continue;
        lines.push('## ' + assistantHeading, '');
        lines.push(cleanAns, '');
      }
      if (i < msgs.length - 1) {
        lines.push('---', '');
      }
    }

    var slug = _slugifyForFilename(rawTitle);
    var filename = (slug ? ('ai-chat-' + slug + '-') : 'ai-studio-conversation-') + dateIso + '.md';

    return {
      content: lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n',
      title: title,
      filename: filename
    };
  }

  async function saveConversation() {
    var built = buildConversationMarkdown();
    if (!built.content) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisSaveChatEmpty', 'No conversation to save yet.'), true);
      }
      return;
    }

    if (typeof global.saveExportWithDestination === 'function') {
      await global.saveExportWithDestination({
        filename: built.filename,
        content: built.content,
        format: 'md',
        modalTitle: _t('aisSaveChatTitle', 'Save Conversation'),
        modalPrompt: _t('aisSaveChatPrompt', 'Where do you want to save this conversation (.md)?'),
        allowDocEditor: true,
        docEditorTitle: built.title
      });
    } else if (global.Desktop && typeof global.Desktop.saveText === 'function') {
      var res = await global.Desktop.saveText('docEditorDocs', built.filename, built.content);
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function' && res.path) {
        global.showExportSuccessPopup(res.path, built.filename);
      }
    }
  }

  async function init() {
    if (global.SlmService && typeof global.SlmService.getStudioConfig === 'function') {
      var broadcastSeenDuringLoad = false;
      if (typeof global.SlmService.onStudioConfigChange === 'function') {
        global.SlmService.onStudioConfigChange(function (cfg) {
          if (cfg) {
            broadcastSeenDuringLoad = true;
            _studioConfig = cfg;
            _configLoaded = true;
            var rChk = document.getElementById('ais-reasoning-chk');
            if (rChk) rChk.checked = Boolean(_studioConfig.enableThinking);
            var rawChk = document.getElementById('ais-raw-html-chk');
            if (rawChk) rawChk.checked = Boolean(_studioConfig.readRawHtml);
            var uChk = document.getElementById('ais-unlimited-words-chk');
            if (uChk && typeof _studioConfig.unlimitedWords === 'boolean') {
              uChk.checked = _studioConfig.unlimitedWords;
              var wlChk = document.getElementById('ais-word-limit-chk');
              if (_studioConfig.unlimitedWords && wlChk) wlChk.checked = false;
              _syncMainWordLimitState();
            }
            _renderPresets();
            _syncSysPromptField();
            if (global.AiStudioPills && typeof global.AiStudioPills.render === 'function') {
              global.AiStudioPills.render();
            }
          }
        });
      }
      var loadedCfg = await global.SlmService.getStudioConfig(true);
      if (!broadcastSeenDuringLoad && loadedCfg) {
        _studioConfig = loadedCfg;
      }
      _configLoaded = true;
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
    var rawHtmlChk = document.getElementById('ais-raw-html-chk');
    if (rawHtmlChk) rawHtmlChk.checked = Boolean(_studioConfig.readRawHtml);
    var unlimInitChk = document.getElementById('ais-unlimited-words-chk');
    if (unlimInitChk) {
      unlimInitChk.checked = Boolean(_studioConfig.unlimitedWords);
      if (unlimInitChk.checked) {
        var wlInitChk = document.getElementById('ais-word-limit-chk');
        if (wlInitChk) wlInitChk.checked = false;
      }
    }
    _syncMainWordLimitState();

    _renderPresets();
    _renderHistory();
    _syncSysPromptField();
    var warnHost = document.getElementById('ais-warn-banner-host');
    if (warnHost && global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      _warnBanner = global.AiWarningBanner.mount(warnHost, {
        taskId: 'ai-studio',
        minParamsB: 1.0
      });
    }
    if (global.AiStudioPills && typeof global.AiStudioPills.init === 'function') {
      global.AiStudioPills.init();
    }
    _refreshModelChip().then(function () {
      if (global.SlmService && typeof global.SlmService.warmUp === 'function' && (!global.SlmService.isReady || !global.SlmService.isReady())) {
        global.SlmService.warmUp().catch(function () {});
      }
    }).catch(function () {});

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
    _updateInputWordCount();
    _updateOutputWordCount();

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
          _updateInputWordCount();
        }
      };
    }
  }

  global.AiStudioApp = {
    init: init,
    runGeneration: runGeneration,
    continueGeneration: continueGeneration,
    sendFollowUp: sendFollowUp,
    openMessageEditor: openMessageEditor,
    cancelMessageEdit: cancelMessageEdit,
    submitMessageEdit: submitMessageEdit,
    regenerateFromMessage: regenerateFromMessage,
    clearChat: clearChat,
    useAnswerAsInput: function () {
      if (!_lastAnswerText) return;
      var ctxBox = document.getElementById('ais-context-box');
      var ctxIn = document.getElementById('ais-context-input');
      var qIn = document.getElementById('ais-question-input');
      if (ctxBox) ctxBox.classList.add('visible');
      if (ctxIn) ctxIn.value = _lastAnswerText;
      _ctxSourceName = '';
      var badge = document.getElementById('ais-ctx-source-badge');
      if (badge) { badge.textContent = ''; badge.hidden = true; }
      if (qIn) {
        qIn.value = '';
        qIn.focus();
      }
      _updateInputWordCount();
    },
    setContextFromSource: function (text, name, truncated, maxChars) {
      var ctxBox = document.getElementById('ais-context-box');
      var ctxIn = document.getElementById('ais-context-input');
      var badge = document.getElementById('ais-ctx-source-badge');
      _ctxSourceName = name || '';
      if (ctxBox) ctxBox.classList.add('visible');
      if (ctxIn) ctxIn.value = text || '';
      if (badge) {
        if (name) {
          badge.textContent = name + ' (' + String(text ? text.length : 0) + ')';
          badge.title = name;
          badge.hidden = false;
        } else {
          badge.textContent = '';
          badge.hidden = true;
        }
      }
      _updateInputWordCount();
      if (typeof global.showToast === 'function' && name) {
        var msg = truncated
          ? _t('aisCtxTruncatedToast', 'Loaded {name} (truncated to {max} chars)').replace('{name}', name).replace('{max}', String(maxChars || 60000))
          : _t('aisCtxLoadedToast', 'Loaded context: {name}').replace('{name}', name);
        global.showToast(msg);
      }
    },
    clearContextSource: function () {
      _ctxSourceName = '';
      var badge = document.getElementById('ais-ctx-source-badge');
      if (badge) { badge.textContent = ''; badge.hidden = true; }
      if (global.AiStudioMentions && typeof global.AiStudioMentions.clearAttachments === 'function') {
        global.AiStudioMentions.clearAttachments('compose');
      }
      _updateInputWordCount();
    },
    updateInputWordCount: _updateInputWordCount,
    updateOutputWordCount: _updateOutputWordCount,
    copyAnswer: copyAnswer,
    copyMessage: copyMessage,
    copyRawText: _copyTextToClipboard,
    speakMessage: function (idx) {
      var msg = _chatMessages[idx];
      if (!msg || !msg.content || !global.TtsService) return;
      if (global.TtsService.isSpeaking() && this._speakingMsgIdx === idx) {
        this._speakingMsgIdx = -1;
        global.TtsService.stop();
        return;
      }
      var self = this;
      this._speakingMsgIdx = idx;
      global.TtsService.speak(msg.content).then(function (res) {
        if (self._speakingMsgIdx === idx && !global.TtsService.isSpeaking()) {
          self._speakingMsgIdx = -1;
        }
        if (res && !res.ok && !res.aborted && res.error && typeof global.showToast === 'function') {
          global.showToast(res.error, true);
        }
      });
    },
    onAnswerScroll: function (el) {
      if (!el) return;
      var st = el.scrollTop;
      var distFromBottom = el.scrollHeight - el.clientHeight - st;
      if (st < _lastAnswerScrollTop - 2) {
        _stickToBottom = false;
      } else if (distFromBottom <= 24) {
        _stickToBottom = true;
      }
      _lastAnswerScrollTop = st;
    },
    getLastAnswerText: function () { return _lastAnswerText; },
    sendToBoard: sendToBoard,
    sendToBoardNodes: sendToBoardNodes,
    sendToDocEditor: sendToDocEditor,
    exportAnswer: exportAnswer,
    saveConversation: saveConversation,
    openPresetForm: _openPresetForm,
    closePresetForm: _closePresetForm,
    savePresetFromForm: _savePresetFromForm,
    deletePreset: _deletePreset,
    duplicatePreset: _duplicatePreset,
    openPresetContextMenu: _openPresetContextMenu,
    closePresetContextMenu: _closePresetContextMenu,
    applyPreset: _applyPreset,
    openGroupForm: _openGroupForm,
    closeGroupForm: _closeGroupForm,
    saveGroupFromForm: _saveGroupFromForm,
    createPresetGroup: function () { _openGroupForm(null); },
    renamePresetGroup: function (groupId) { _openGroupForm(groupId); },
    deletePresetGroup: _deletePresetGroup,
    togglePresetGroupCollapse: _togglePresetGroupCollapse,
    movePresetToGroup: _movePresetToGroup,
    filterPresets: function (q) {
      _presetFilter = String(q || '');
      _renderPresets();
    },
    syncSysPromptField: _syncSysPromptField,
    syncMainWordLimitState: _syncMainWordLimitState,
    syncPresetWordLimitState: _syncPresetWordLimitState,
    refreshModelChip: _refreshModelChip,
    getConfig: function () { return _studioConfig; },
    saveConfig: _saveConfig,
    restoreHistory: function (idx) {
      var item = (_studioConfig.history || [])[idx];
      if (!item) return;
      _activeThreadHistoryIdx = idx;
      var qIn = document.getElementById('ais-question-input');
      var ctxIn = document.getElementById('ais-context-input');
      var ctxBox = document.getElementById('ais-context-box');
      if (qIn) qIn.value = item.question || '';
      if (ctxIn) ctxIn.value = item.context || '';
      if (ctxBox) ctxBox.classList.toggle('visible', Boolean(item.context));
      _ctxSourceName = item.contextName || '';
      var badge = document.getElementById('ais-ctx-source-badge');
      if (badge) {
        if (_ctxSourceName) {
          badge.textContent = _ctxSourceName + ' (' + String((item.context || '').length) + ')';
          badge.title = _ctxSourceName;
          badge.hidden = false;
        } else {
          badge.textContent = '';
          badge.hidden = true;
        }
      }
      _lastAnswerText = item.answer || '';
      _lastUserPrompt = item.context
        ? ('Context:\n' + item.context + '\n\nTask: ' + (item.question || ''))
        : (item.question || '');
      if (Array.isArray(item.messages) && item.messages.length) {
        _chatMessages = item.messages.map(function (m) { return Object.assign({}, m); });
        for (var mi = _chatMessages.length - 1; mi >= 0; mi--) {
          if (_chatMessages[mi].role === 'assistant' && _chatMessages[mi].content) {
            _lastAnswerText = _chatMessages[mi].content;
            break;
          }
        }
      } else {
        _chatMessages = [
          {
            role: 'user',
            content: _lastUserPrompt,
            displayContent: item.question || '',
            contextLabel: item.context ? (_ctxSourceName || _t('aisContextLabel', 'Context')) : '',
            contextPreview: item.context ? (item.context.length > 160 ? item.context.slice(0, 160) + '…' : item.context) : ''
          },
          { role: 'assistant', content: _lastAnswerText }
        ];
      }
      _lastTokenCount = 0;
      _lastPromptTokens = 0;
      _lastPromptProcessed = 0;
      _lastPromptCached = 0;
      _lastTokensPerSec = 0;
      _lastDurationMs = 0;
      for (var smi = _chatMessages.length - 1; smi >= 0; smi--) {
        if (_chatMessages[smi].role === 'assistant') {
          _lastTokenCount = Number(_chatMessages[smi].tokenCount) || 0;
          _lastPromptTokens = Number(_chatMessages[smi].promptTokens) || 0;
          _lastTokensPerSec = Number(_chatMessages[smi].tokensPerSec) || 0;
          _lastDurationMs = Number(_chatMessages[smi].durationMs) || 0;
          break;
        }
      }
      _renderChatThread();
      _updateInputWordCount();
      _updateOutputWordCount();
      _setGenerating(false);
    },
    deleteHistoryItem: async function (idx) {
      if (!Array.isArray(_studioConfig.history)) return;
      _studioConfig.history.splice(idx, 1);
      if (_activeThreadHistoryIdx === idx) _activeThreadHistoryIdx = -1;
      else if (_activeThreadHistoryIdx > idx) _activeThreadHistoryIdx -= 1;
      await _saveConfig();
      _renderHistory();
    },
    filterHistory: function (q) {
      _historyFilter = String(q || '');
      _renderHistory();
    },
    clearHistory: async function () {
      _studioConfig.history = [];
      _activeThreadHistoryIdx = -1;
      await _saveConfig();
      _renderHistory();
    }
  };
})(typeof window !== 'undefined' ? window : this);
