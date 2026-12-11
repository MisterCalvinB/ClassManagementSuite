/**
 * js/learning-tools/lt-ai-studio.js
 * Learning Tools AI Studio modal, prompt builders, and streaming SLM controller.
 * Powered by window.SlmService and window.SlmModelModal.
 */
(function (global) {
  'use strict';

  var _activeTab = 'sentences';
  var _isGenerating = false;
  var _abortController = null;
  var _generatedItems = [];
  var _selectedIndices = new Set();
  var _timerId = null;
  var _startTime = 0;
  var _tokenCount = 0;
  var _rafPending = false;
  var _activeBankSubType = 'gaps';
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
    var map = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
    return map[lang] || 'English';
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

  function _syncTabUi() {
    var tabs = document.querySelectorAll('#lt-ai-tabs .lt-ai-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-ai-tab') === _activeTab);
    }
    var matchWrap = _el('lt-ai-match-mode-wrap');
    var bankWrap = _el('lt-ai-bank-type-wrap');
    var scanBar = _el('lt-ai-missing-scan-bar');
    var topicWrap = _el('lt-ai-topic-wrap');

    if (matchWrap) matchWrap.style.display = _activeTab === 'match' ? '' : 'none';
    if (bankWrap) bankWrap.style.display = _activeTab === 'banks' ? '' : 'none';
    if (scanBar) scanBar.style.display = _activeTab === 'missing' ? '' : 'none';
    if (topicWrap) topicWrap.style.display = _activeTab === 'missing' ? 'none' : '';

    if (_activeTab === 'missing') {
      _updateMissingScanSummary();
    }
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

  function _buildPromptSpec() {
    var level = (_el('lt-ai-level-select') && _el('lt-ai-level-select').value) || 'A2';
    var count = parseInt((_el('lt-ai-count-select') && _el('lt-ai-count-select').value) || '5', 10);
    var topicRaw = _el('lt-ai-topic-input') ? _el('lt-ai-topic-input').value : '';
    var parsed = _parseTopicOrWords(topicRaw);
    var uiLang = _getTargetLangName();

    if (_activeTab === 'sentences') {
      var targetWords = parsed.words.length
        ? parsed.words
        : _getActiveFilteredWords(count).map(function (w) { return w.word; }).filter(Boolean);
      var wordListStr = targetWords.slice(0, count).join(', ');
      var promptCtx = parsed.topic
        ? 'Topic: "' + parsed.topic + '". Choose ' + count + ' useful vocabulary words for this topic.'
        : (wordListStr ? 'Target words: ' + wordListStr + '.' : 'Choose ' + count + ' everyday vocabulary words.');
      return {
        system: 'You are an ESL/language teacher assistant. Output ONLY valid JSON array, no markdown or extra text.',
        user: 'Generate ' + count + ' simple, natural ' + level + '-level example sentences for Sentence Builder.\n'
          + promptCtx + '\n'
          + 'Each sentence must be 5 to 11 words long, clear, and classroom-friendly.\n'
          + 'Return JSON array of objects: [{"word":"...","partOfSpeech":"noun|verb|adj|adv","definition":"short definition","example":"Simple sentence using the word."}]',
        maxTokens: Math.min(900, 120 * count)
      };
    }

    if (_activeTab === 'match') {
      var matchMode = (_el('lt-ai-match-mode-select') && _el('lt-ai-match-mode-select').value) || 'def';
      var matchWords = parsed.words.length
        ? parsed.words
        : _getActiveFilteredWords(count).map(function (w) { return w.word; }).filter(Boolean);
      var matchCtx = parsed.topic
        ? 'Topic: "' + parsed.topic + '". Generate ' + count + ' distinct vocabulary pairs.'
        : (matchWords.length ? 'Use these words: ' + matchWords.slice(0, count).join(', ') + '.' : 'Generate ' + count + ' vocabulary pairs.');
      var modeHint = matchMode === 'trans'
        ? 'Include accurate "translation" in ' + uiLang + ' and a concise "definition".'
        : (matchMode === 'syn'
          ? 'Include 1-2 clear "synonyms" (comma-separated) and "ipa" pronunciation.'
          : 'Include a concise, student-friendly "definition" (under 12 words).');
      return {
        system: 'You are a vocabulary teacher assistant. Output ONLY a valid JSON array, no markdown or commentary.',
        user: 'Generate ' + count + ' Definition Match pairs at CEFR ' + level + '.\n'
          + matchCtx + '\n' + modeHint + '\n'
          + 'Return JSON array: [{"word":"...","partOfSpeech":"...","definition":"...","translation":"...","synonyms":"...","ipa":"..."}]',
        maxTokens: Math.min(950, 130 * count)
      };
    }

    if (_activeTab === 'missing') {
      var fields = _getSelectedMissingFields();
      var scan = global.LtAiGames && typeof global.LtAiGames.scanMissingElements === 'function'
        ? global.LtAiGames.scanMissingElements(fields)
        : { incompleteRecords: [] };
      var targets = scan.incompleteRecords.slice(0, count);
      var compactTargets = targets.map(function (entry) {
        return {
          word: entry.record.word,
          missing: entry.missing
        };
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

    // banks tab
    var bankType = (_el('lt-ai-bank-type-select') && _el('lt-ai-bank-type-select').value) || _activeBankSubType || 'gaps';
    var topicStr = parsed.topic || (parsed.words.length ? parsed.words.join(', ') : 'daily life and school');
    if (bankType === 'gaps') {
      return {
        system: 'You are an ESL grammar teacher. Output ONLY a valid JSON array.',
        user: 'Create ' + count + ' Gap Fill Challenge sentences at CEFR ' + level + ' about "' + topicStr + '".\n'
          + 'Use "___" for the single missing word in "sentence".\n'
          + 'Return JSON array: [{"sentence":"She ___ to school every day.","answer":"goes","level":"' + level + '","grammar":"Present Simple","clue":"3rd person singular"}]',
        maxTokens: Math.min(900, 120 * count)
      };
    }
    if (bankType === 'errors') {
      return {
        system: 'You are an ESL grammar teacher. Output ONLY a valid JSON array.',
        user: 'Create ' + count + ' Find the Error items at CEFR ' + level + ' about "' + topicStr + '".\n'
          + 'Return JSON array: [{"correct":"He does not like coffee.","incorrect":"He do not like coffee.","explanation":"Use does not with he/she/it.","level":"' + level + '"}]',
        maxTokens: Math.min(950, 140 * count)
      };
    }
    if (bankType === 'sentences') {
      return {
        system: 'You are a language teacher. Output ONLY a valid JSON array.',
        user: 'Create 1 short coherent story of 4 to 6 ordered sentences at CEFR ' + level + ' about "' + topicStr + '" for Order Sentences.\n'
          + 'Return JSON array: [{"title":"Short Story Title","sentences":["First sentence.","Second sentence.","Third sentence.","Fourth sentence."]}]',
        maxTokens: 600
      };
    }
    return {
      system: 'You are a language teacher. Output ONLY a valid JSON array.',
      user: 'Create ' + Math.min(count, 3) + ' short dictation passages (2-4 sentences each) at CEFR ' + level + ' about "' + topicStr + '".\n'
        + 'Return JSON array: [{"title":"Passage Title","text":"Short clear sentences for student dictation.","level":"' + level + '","theme":"' + topicStr + '"}]',
      maxTokens: 750
    };
  }

  function _normalizeParsedItems(parsed) {
    if (Array.isArray(parsed)) return parsed.filter(function (x) { return x && typeof x === 'object'; });
    if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.items)) return parsed.items;
      if (Array.isArray(parsed.words)) return parsed.words;
      if (Array.isArray(parsed.records)) return parsed.records;
      return [parsed];
    }
    return [];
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
      if (_activeTab === 'sentences') {
        title = _esc(item.word || 'Sentence') + (item.partOfSpeech ? ' <span class="lt-ai-badge">' + _esc(item.partOfSpeech) + '</span>' : '');
        sub = _esc(item.example || item.sentence || '') + (item.definition ? '<br><small>' + _esc(item.definition) + '</small>' : '');
      } else if (_activeTab === 'match') {
        title = _esc(item.word || '');
        var pairVal = item.definition || item.translation || item.synonyms || item.ipa || '';
        sub = _esc(pairVal);
      } else if (_activeTab === 'missing') {
        title = _esc(item.word || '');
        var parts = [];
        ['definition', 'example', 'translation', 'synonyms', 'antonyms', 'ipa', 'clues'].forEach(function (k) {
          if (item[k]) {
            var v = Array.isArray(item[k]) ? item[k].join(' / ') : String(item[k]);
            parts.push('<strong>' + _esc(k) + ':</strong> ' + _esc(v));
          }
        });
        sub = parts.join('<br>');
      } else {
        var bType = (_el('lt-ai-bank-type-select') && _el('lt-ai-bank-type-select').value) || _activeBankSubType;
        if (bType === 'gaps') {
          title = _esc(item.answer || 'Gap') + (item.grammar ? ' <span class="lt-ai-badge">' + _esc(item.grammar) + '</span>' : '');
          sub = _esc(item.sentence || '');
        } else if (bType === 'errors') {
          title = _esc(item.correct || '');
          sub = '<em>' + _esc(item.incorrect || '') + '</em>' + (item.explanation ? '<br>' + _esc(item.explanation) : '');
        } else if (bType === 'sentences') {
          title = _esc(item.title || 'Story');
          sub = Array.isArray(item.sentences) ? item.sentences.map(_esc).join('<br>') : '';
        } else {
          title = _esc(item.title || 'Dictation');
          sub = _esc(item.text || '');
        }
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
        temperature: 0.35,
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
    if (options.tab) _activeTab = options.tab;
    if (options.bankType) {
      _activeBankSubType = options.bankType;
      var bankSel = _el('lt-ai-bank-type-select');
      if (bankSel) bankSel.value = options.bankType;
    }
    if (options.matchMode) {
      var mmSel = _el('lt-ai-match-mode-select');
      if (mmSel) mmSel.value = options.matchMode;
    }
    if (options.topic !== undefined && _el('lt-ai-topic-input')) {
      _el('lt-ai-topic-input').value = options.topic;
    }
    _syncTabUi();
    _refreshModelChip();

    var overlay = _el('lt-ai-studio-overlay');
    if (overlay) overlay.classList.add('open');
  }

  function close() {
    if (_isGenerating) stop();
    var overlay = _el('lt-ai-studio-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  function setTab(tabName) {
    _activeTab = tabName || 'sentences';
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
    return {
      tab: _activeTab,
      bankType: (_el('lt-ai-bank-type-select') && _el('lt-ai-bank-type-select').value) || _activeBankSubType,
      matchMode: (_el('lt-ai-match-mode-select') && _el('lt-ai-match-mode-select').value) || 'def',
      level: (_el('lt-ai-level-select') && _el('lt-ai-level-select').value) || 'A2',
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
    refreshModelChip: _refreshModelChip
  };
})(typeof window !== 'undefined' ? window : this);
