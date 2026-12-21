/**
 * js/learning-tools/lt-ai-studio.js
 * Learning Tools AI Studio modal, prompt builders, and streaming SLM controller.
 * Powered by window.SlmService and window.SlmModelModal.
 */
(function (global) {
  'use strict';

  var _activeTab = 'scramble';
  var _isGenerating = false;
  var _abortController = null;
  var _generatedItems = [];
  var _selectedIndices = new Set();
  var _timerId = null;
  var _startTime = 0;
  var _tokenCount = 0;
  var _rafPending = false;
  var _contextOptions = {};

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof global.t === 'function') {
      var val2 = global.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _el(id) {
    return document.getElementById(id);
  }

  function _getTargetLangName() {
    var lang = 'en';
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      lang = global.i18n.getLang() || 'en';
    }
    var map = { en: 'French', fr: 'French', de: 'German', it: 'Italian' };
    return map[lang] || 'French';
  }

  function _getActiveFilteredWords(limit) {
    var bank = typeof global.getFilteredBank === 'function'
      ? global.getFilteredBank()
      : (Array.isArray(global.vocabBank) ? global.vocabBank : []);
    if (!Array.isArray(bank)) return [];
    return bank.slice(0, limit || 12);
  }

  function _parseTopicOrWords(rawInput) {
    var raw = String(rawInput || '').trim();
    if (!raw) return { mode: 'active', words: [], topic: '' };
    if (raw.indexOf(',') !== -1) {
      var parts = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      return { mode: 'words', words: parts, topic: '' };
    }
    var spaceWords = raw.split(/\s+/);
    if (spaceWords.length <= 2 && raw.length <= 28) {
      return { mode: 'topic', words: [], topic: raw };
    }
    return { mode: 'topic', words: [], topic: raw };
  }

  function _getSelectedMissingFields() {
    var checks = document.querySelectorAll('#lt-ai-missing-checks input[type="checkbox"]:checked');
    var fields = [];
    for (var i = 0; i < checks.length; i++) {
      fields.push(checks[i].value);
    }
    return fields.length ? fields : ['definition', 'example'];
  }

  function _updateMissingScanSummary() {
    var summaryEl = _el('lt-ai-missing-summary');
    if (!summaryEl) return;
    if (!global.LtAiGames || typeof global.LtAiGames.scanMissingElements !== 'function') {
      summaryEl.textContent = '';
      return;
    }
    var fields = _getSelectedMissingFields();
    var scan = global.LtAiGames.scanMissingElements(fields);
    summaryEl.textContent = _t('ltAiMissingScanSummary', '{missing} of {total} active words are missing selected fields.')
      .replace('{missing}', String(scan.incompleteRecords.length))
      .replace('{total}', String(scan.total));
  }

  function _specOf(game) {
    var S = global.LtAiGameSpecs;
    return (S && S.SPECS[game]) || { kind: 'words', opts: [], label: game };
  }

  function _buildTabs() {
    var wrap = _el('lt-ai-tabs');
    var S = global.LtAiGameSpecs;
    if (!wrap || !S || wrap.getAttribute('data-built') === '1') return;
    S.ORDER.forEach(function (key) {
      var spec = S.SPECS[key];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lt-ai-tab';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-ai-tab', key);
      b.setAttribute('data-i18n', spec.labelKey);
      b.textContent = _t(spec.labelKey, spec.label);
      wrap.appendChild(b);
    });
    wrap.setAttribute('data-built', '1');
  }

  function _setShown(id, shown) {
    var el = _el(id);
    if (el) el.style.display = shown ? '' : 'none';
  }

  function _syncTabUi() {
    _buildTabs();
    var spec = _specOf(_activeTab);
    var opts = spec.opts || [];
    var tabs = document.querySelectorAll('#lt-ai-tabs .lt-ai-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-ai-tab') === _activeTab;
      tabs[i].classList.toggle('active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    _setShown('lt-ai-match-mode-wrap', opts.indexOf('matchMode') !== -1);
    _setShown('lt-ai-length-wrap', opts.indexOf('length') !== -1);
    _setShown('lt-ai-grammar-wrap', opts.indexOf('grammar') !== -1);
    _setShown('lt-ai-sentences-wrap', opts.indexOf('sentCount') !== -1 || opts.indexOf('dictLen') !== -1);
    _setShown('lt-ai-missing-scan-bar', spec.kind === 'missing');
    _setShown('lt-ai-topic-wrap', spec.kind !== 'missing');
    var title = _el('lt-ai-modal-title');
    if (title) title.textContent = _t('ltAiStudioTitle', 'AI Studio') + ' - ' + _t(spec.labelKey, spec.label);
    _updateFilenameDefault();
    if (spec.kind === 'missing') _updateMissingScanSummary();
  }

  function _updateFilenameDefault() {
    var input = _el('lt-ai-save-name');
    if (!input || input.getAttribute('data-touched') === '1') return;
    var topic = _el('lt-ai-topic-input') ? _el('lt-ai-topic-input').value.trim() : '';
    var S = global.LtAiGameSpecs;
    var base = 'ai-' + _activeTab + (topic && topic.indexOf(',') === -1 ? '-' + topic : '');
    input.value = S ? S.sanitizeFilename(base).replace(/\.js$/, '') : base;
  }

  function _refreshModelChip() {
    var labelEl = _el('lt-ai-model-label');
    if (!labelEl) return;
    if (!global.SlmService) {
      labelEl.textContent = _t('ltAiModelChip', 'AI Model');
      return;
    }
    var activeId = typeof global.SlmService.getActiveModel === 'function' ? global.SlmService.getActiveModel() : '';
    if (!activeId) {
      labelEl.textContent = _t('slmNoModelShort', 'Select Model');
      return;
    }
    var shortNames = {
      'slm-ultra': 'SmolLM2 360M',
      'slm-fast': 'Qwen 0.5B',
      'slm-balanced': 'Qwen 1.5B',
      'slm-deep': 'Qwen 1.8B'
    };
    labelEl.textContent = shortNames[activeId] || activeId;
  }

  function _setGenerating(active, statusMsg) {
    _isGenerating = active;
    var genBtn = _el('lt-ai-generate-btn');
    var stopBtn = _el('lt-ai-stop-btn');
    var statusEl = _el('lt-ai-status-text');
    if (genBtn) genBtn.disabled = active;
    if (stopBtn) stopBtn.style.display = active ? '' : 'none';
    if (statusEl && statusMsg) statusEl.textContent = statusMsg;
  }

  function _startTimer() {
    _stopTimer();
    _startTime = Date.now();
    _tokenCount = 0;
    var timerEl = _el('lt-ai-timer-text');
    if (timerEl) timerEl.textContent = '0.0s';
    _timerId = setInterval(function () {
      var el = _el('lt-ai-timer-text');
      if (!el) return;
      var sec = ((Date.now() - _startTime) / 1000).toFixed(1);
      el.textContent = sec + 's' + (_tokenCount ? ' (' + _tokenCount + ' tok)' : '');
    }, 150);
  }

  function _stopTimer() {
    if (_timerId) {
      clearInterval(_timerId);
      _timerId = null;
    }
  }

  function _numVal(id) {
    var el = _el(id);
    var n = el ? parseInt(el.value, 10) : NaN;
    return isNaN(n) || n <= 0 ? 0 : n;
  }

  function _buildPromptSpec() {
    var S = global.LtAiGameSpecs;
    var spec = _specOf(_activeTab);
    var levelVal = (_el('lt-ai-level-select') && _el('lt-ai-level-select').value) || 'A2';
    var level = levelVal === 'any' ? 'A2' : levelVal;
    var count = parseInt((_el('lt-ai-count-select') && _el('lt-ai-count-select').value) || '5', 10);
    var topicRaw = _el('lt-ai-topic-input') ? _el('lt-ai-topic-input').value : '';
    var parsed = _parseTopicOrWords(topicRaw);
    var uiLang = _getTargetLangName();

    if (spec.kind === 'missing') {
      var fields = _getSelectedMissingFields();
      var scan = global.LtAiGames && typeof global.LtAiGames.scanMissingElements === 'function'
        ? global.LtAiGames.scanMissingElements(fields)
        : { incompleteRecords: [] };
      var targets = scan.incompleteRecords.slice(0, count);
      var compactTargets = targets.map(function (entry) {
        return { word: entry.record.word, missing: entry.missing };
      });
      return {
        system: 'You are a dictionary/language assistant. Output ONLY a valid JSON array.',
        user: 'Fill ONLY the missing fields for each word below (CEFR ' + level + ', translation language: ' + uiLang + ').\n'
          + 'Words: ' + JSON.stringify(compactTargets) + '\n'
          + 'Field formats: definition (string), example (1 simple sentence), translation (string), synonyms (comma-separated string), antonyms (comma-separated string), ipa (e.g. /wɜːd/), clues (array of 3 short progressive hints).\n'
          + 'Return JSON array of objects with "word" and only the requested missing fields.',
        maxTokens: Math.min(1100, 150 * Math.max(1, targets.length)),
        emptyWarning: targets.length === 0 ? _t('ltAiNoMissingFound', 'All active words already have the selected fields!') : ''
      };
    }

    var words = parsed.words;
    if (!words.length && !parsed.topic && (_activeTab === 'sentence' || _activeTab === 'match')) {
      words = _getActiveFilteredWords(count).map(function (w) { return w.word; }).filter(Boolean);
    }
    return S.buildPrompt(_activeTab, {
      count: count,
      level: levelVal,
      topic: parsed.topic,
      words: words.slice(0, count),
      langName: uiLang,
      matchMode: (_el('lt-ai-match-mode-select') && _el('lt-ai-match-mode-select').value) || 'def',
      minLen: _numVal('lt-ai-minlen'),
      maxLen: _numVal('lt-ai-maxlen'),
      grammar: _el('lt-ai-grammar-input') ? _el('lt-ai-grammar-input').value.trim() : '',
      sentCount: _numVal('lt-ai-sentences-select') || 4,
      dictLen: _numVal('lt-ai-sentences-select') || 3
    });
  }

  function _normalizeParsedItems(parsed) {
    var raw = [];
    if (Array.isArray(parsed)) raw = parsed;
    else if (parsed && typeof parsed === 'object') {
      raw = Array.isArray(parsed.items) ? parsed.items
        : (Array.isArray(parsed.words) ? parsed.words
          : (Array.isArray(parsed.records) ? parsed.records : [parsed]));
    }
    var S = global.LtAiGameSpecs;
    var levelVal = (_el('lt-ai-level-select') && _el('lt-ai-level-select').value) || '';
    var out = [];
    raw.forEach(function (r) {
      var n = S ? S.normalizeItem(_activeTab, r, levelVal) : r;
      if (n) out.push(n);
    });
    return out;
  }

  function _renderPreview() {
    var wrap = _el('lt-ai-preview-wrap');
    var list = _el('lt-ai-preview-list');
    var countEl = _el('lt-ai-preview-count');
    var playBtn = _el('lt-ai-play-btn');
    var saveBtn = _el('lt-ai-save-db-btn');

    if (!wrap || !list) return;
    if (!_generatedItems.length) {
      wrap.style.display = 'none';
      if (playBtn) playBtn.disabled = true;
      if (saveBtn) saveBtn.disabled = true;
      return;
    }

    wrap.style.display = '';
    list.innerHTML = '';
    for (var i = 0; i < _generatedItems.length; i++) {
      var item = _generatedItems[i];
      var card = document.createElement('label');
      card.className = 'lt-ai-preview-card';

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = _selectedIndices.has(i);
      cb.setAttribute('data-ai-idx', String(i));

      var body = document.createElement('div');
      body.className = 'lt-ai-card-body';

      var title = '';
      var sub = '';
      var kind = _specOf(_activeTab).kind;
      if (kind === 'words') {
        title = _esc(item.word || '') + (item.partOfSpeech ? ' <span class="lt-ai-badge">' + _esc(item.partOfSpeech) + '</span>' : '');
        var wParts = [];
        ['definition', 'example', 'translation', 'synonyms', 'antonyms', 'ipa', 'clues'].forEach(function (k) {
          if (item[k]) {
            var v = Array.isArray(item[k]) ? item[k].join(' / ') : String(item[k]);
            wParts.push('<small><strong>' + _esc(k) + ':</strong> ' + _esc(v) + '</small>');
          }
        });
        sub = wParts.join('<br>');
      } else if (kind === 'missing') {
        title = _esc(item.word || '');
        var parts = [];
        ['definition', 'example', 'translation', 'synonyms', 'antonyms', 'ipa', 'clues'].forEach(function (k) {
          if (item[k]) {
            var v2 = Array.isArray(item[k]) ? item[k].join(' / ') : String(item[k]);
            parts.push('<strong>' + _esc(k) + ':</strong> ' + _esc(v2));
          }
        });
        sub = parts.join('<br>');
      } else if (kind === 'gaps') {
        title = _esc(item.removedWord || 'Gap') + (item.grammarType ? ' <span class="lt-ai-badge">' + _esc(item.grammarType) + '</span>' : '');
        sub = _esc(item.sentence || '');
      } else if (kind === 'errors') {
        title = _esc(item.correct || '');
        sub = '<em>' + _esc(item.erroneous || '') + '</em>' + (item.explanation ? '<br>' + _esc(item.explanation) : '');
      } else if (kind === 'order') {
        title = _esc(item.title || 'Story');
        var segs = [];
        for (var p = 1; p <= 8; p++) if (item['part' + p]) segs.push(_esc(item['part' + p]));
        sub = segs.join('<br>');
      } else {
        title = _esc(item.title || 'Dictation');
        sub = _esc(item.text || '');
      }

      body.innerHTML = '<div class="lt-ai-card-title">' + title + '</div><div class="lt-ai-card-sub">' + sub + '</div>';
      card.appendChild(cb);
      card.appendChild(body);
      list.appendChild(card);
    }

    _updateSelectionButtons();
    if (countEl) {
      countEl.textContent = _selectedIndices.size + ' / ' + _generatedItems.length + ' ' + _t('ltAiSelectedLabel', 'selected');
    }
  }

  function _updateSelectionButtons() {
    var playBtn = _el('lt-ai-play-btn');
    var saveBtn = _el('lt-ai-save-db-btn');
    var countEl = _el('lt-ai-preview-count');
    var hasSel = _selectedIndices.size > 0;
    if (playBtn) playBtn.disabled = !hasSel;
    if (saveBtn) saveBtn.disabled = !hasSel;
    if (countEl) {
      countEl.textContent = _selectedIndices.size + ' / ' + _generatedItems.length + ' ' + _t('ltAiSelectedLabel', 'selected');
    }
  }

  async function generate() {
    if (_isGenerating) return;
    if (!global.SlmService || typeof global.SlmService.generateText !== 'function') {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('ltAiSlmUnavailable', 'Local AI service is not available.'), true);
      }
      return;
    }

    var spec = _buildPromptSpec();
    if (spec.emptyWarning) {
      _setGenerating(false, spec.emptyWarning);
      return;
    }

    _generatedItems = [];
    _selectedIndices.clear();
    _renderPreview();

    _abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    _startTimer();
    _setGenerating(true, _t('slmStatusGenerating', 'Generating...'));

    try {
      var res = await global.SlmService.generateText({
        messages: [
          { role: 'system', content: spec.system },
          { role: 'user', content: spec.user }
        ],
        temperature: 0.2,
        enableThinking: false,
        maxNewTokens: spec.maxTokens || 512,
        stopOnJsonComplete: true,
        signal: _abortController ? _abortController.signal : undefined,
        onToken: function () {
          _tokenCount++;
          if (!_rafPending) {
            _rafPending = true;
            requestAnimationFrame(function () {
              _rafPending = false;
              var statusEl = _el('lt-ai-status-text');
              if (statusEl && _isGenerating) {
                statusEl.textContent = _t('slmStatusGenerating', 'Generating...') + ' (' + _tokenCount + ' tok)';
              }
            });
          }
        }
      });

      if (!res || !res.ok) {
        var msg = (res && res.aborted)
          ? _t('ltAiStatusStopped', 'Generation stopped.')
          : ((res && res.error) || _t('ltAiStatusFailed', 'Generation failed — check AI model.'));
        _setGenerating(false, msg);
        return;
      }

      var extracted = typeof global.SlmService.extractJsonFromText === 'function'
        ? global.SlmService.extractJsonFromText(res.text)
        : null;
      var items = _normalizeParsedItems(extracted);

      if (!items.length) {
        _setGenerating(false, _t('ltAiParseFailed', 'Could not parse AI output. Try again or use a larger model.'));
        return;
      }

      _generatedItems = items;
      for (var i = 0; i < items.length; i++) _selectedIndices.add(i);
      _renderPreview();
      var elapsed = ((Date.now() - _startTime) / 1000).toFixed(1);
      _setGenerating(false, _t('ltAiDoneStatus', 'Generated {count} items in {time}s')
        .replace('{count}', String(items.length))
        .replace('{time}', elapsed));
    } catch (err) {
      _setGenerating(false, (err && err.message) || _t('ltAiStatusFailed', 'Generation failed.'));
    } finally {
      _stopTimer();
      _abortController = null;
      _refreshModelChip();
    }
  }

  function stop() {
    if (_abortController) {
      try { _abortController.abort(); } catch (_) {}
    }
    _setGenerating(false, _t('ltAiStatusStopped', 'Generation stopped.'));
    _stopTimer();
  }

  function getSelectedItems() {
    var out = [];
    for (var i = 0; i < _generatedItems.length; i++) {
      if (_selectedIndices.has(i)) out.push(_generatedItems[i]);
    }
    return out;
  }

  function open(options) {
    options = options || {};
    _contextOptions = options;
    var nextGame = global.LtAiGameSpecs ? global.LtAiGameSpecs.resolveGame(options) : _activeTab;
    if (nextGame !== _activeTab) {
      _generatedItems = [];
      _selectedIndices.clear();
      _renderPreview();
      var saveName = _el('lt-ai-save-name');
      if (saveName) saveName.removeAttribute('data-touched');
    }
    _activeTab = nextGame;
    if (options.level && _el('lt-ai-level-select')) _el('lt-ai-level-select').value = options.level;
    if (options.count && _el('lt-ai-count-select')) _el('lt-ai-count-select').value = String(options.count);
    if (options.matchMode) {
      var mmSel = _el('lt-ai-match-mode-select');
      if (mmSel) mmSel.value = options.matchMode;
    }
    if (options.topic !== undefined && _el('lt-ai-topic-input')) {
      _el('lt-ai-topic-input').value = options.topic;
    }
    _syncTabUi();
    _refreshModelChip();
    var warnHost = _el('lt-ai-warn-banner-host');
    if (warnHost && global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      global.AiWarningBanner.mount(warnHost, { taskId: 'lt-ai-studio', compact: true });
    }

    var overlay = _el('lt-ai-studio-overlay');
    if (overlay) overlay.classList.add('open');
  }

  function close() {
    if (_isGenerating) stop();
    var overlay = _el('lt-ai-studio-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  function setTab(tabName) {
    _activeTab = (global.LtAiGameSpecs && global.LtAiGameSpecs.SPECS[tabName]) ? tabName : 'scramble';
    var saveName = _el('lt-ai-save-name');
    if (saveName) saveName.removeAttribute('data-touched');
    _generatedItems = [];
    _selectedIndices.clear();
    _renderPreview();
    _syncTabUi();
    _setGenerating(false, _t('ltAiStatusReady', 'Ready to generate'));
  }

  function toggleItemSelection(idx, checked) {
    if (checked) _selectedIndices.add(idx);
    else _selectedIndices.delete(idx);
    _updateSelectionButtons();
  }

  function selectAll(flag) {
    _selectedIndices.clear();
    if (flag) {
      for (var i = 0; i < _generatedItems.length; i++) _selectedIndices.add(i);
    }
    var cbs = document.querySelectorAll('#lt-ai-preview-list input[type="checkbox"]');
    for (var j = 0; j < cbs.length; j++) cbs[j].checked = Boolean(flag);
    _updateSelectionButtons();
  }

  function getActiveContext() {
    var spec = _specOf(_activeTab);
    var nameEl = _el('lt-ai-save-name');
    return {
      game: _activeTab,
      kind: spec.kind,
      section: spec.section || null,
      matchMode: (_el('lt-ai-match-mode-select') && _el('lt-ai-match-mode-select').value) || 'def',
      level: (_el('lt-ai-level-select') && _el('lt-ai-level-select').value) || 'A2',
      filename: nameEl ? nameEl.value.trim() : '',
      gameContext: _contextOptions
    };
  }

  global.LtAiStudio = {
    open: open,
    close: close,
    setTab: setTab,
    generate: generate,
    stop: stop,
    getSelectedItems: getSelectedItems,
    toggleItemSelection: toggleItemSelection,
    selectAll: selectAll,
    getActiveContext: getActiveContext,
    updateMissingScanSummary: _updateMissingScanSummary,
    refreshModelChip: _refreshModelChip,
    refreshFilename: _updateFilenameDefault
  };
})(typeof window !== 'undefined' ? window : this);
