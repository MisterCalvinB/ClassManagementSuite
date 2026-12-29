/**
 * js/manage-database/ai-word-sort-modal.js
 * Docked-by-default SidePanelController modal for AI Word Sorting in Manage Database.
 * Uses event delegation and targeted in-place updates (no full DOM teardown on minor edits).
 */
(function (global) {
  'use strict';

  var STATE = {
    entries: [],
    entriesByKey: new Map(),
    result: null,
    isRunning: false,
    abortCtrl: null,
    highlightedLabel: '',
    ungroupedExpanded: false,
    bound: false,
    dragKey: '',
    dragFromGroupId: '',
    panelMode: 'themes', // 'themes' | 'keywords' | 'both' | 'frequent'
    freqResult: null,
    freqAiRatings: new Map(),
    progTimerId: null,
    progStartMs: 0,
    progLastBatchMs: 0,
    progTotalBatches: 1,
    progCompletedBatches: 0,
    progDetailsOpen: false,
    progLog: []
  };

  function $(id) {
    return document.getElementById(id);
  }

  function _bridge() {
    return global.MdbAiSortBridge || null;
  }

  function _engine() {
    return global.MdbAiWordSortEngine || null;
  }

  function _prefs() {
    return global.MdbAiPrefs || null;
  }

  function _tr(key, fallback) {
    var b = _bridge();
    if (b && typeof b.t === 'function') {
      var v = b.t(key, fallback);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v2 = global.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function _trFmt(key, vars, fallback) {
    var out = _tr(key, fallback || key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function _esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function _isFeatureEnabled() {
    if (!global.DevFeatures || typeof global.DevFeatures.isEnabled !== 'function') return true;
    return global.DevFeatures.isEnabled('aiWordSorting');
  }

  function _getOpts() {
    var p = _prefs();
    if (p && typeof p.getAiSortOptions === 'function') return p.getAiSortOptions();
    return {
      mode: 'themes',
      scope: 'display',
      engine: 'ai',
      maxGroups: 8,
      allowMultiGroup: false,
      targetField: 'auto',
      applyMode: 'merge',
      modelId: ''
    };
  }

  function _saveOpts(patch) {
    var p = _prefs();
    if (p && typeof p.saveAiSortOptions === 'function') return p.saveAiSortOptions(patch);
    return _getOpts();
  }

  function _getScopeRecords(scope) {
    var b = _bridge();
    if (!b) return [];
    if (scope === 'selected' && typeof b.getSelectedRecords === 'function') {
      return b.getSelectedRecords() || [];
    }
    if (scope === 'all' && typeof b.getAllRecords === 'function') {
      return b.getAllRecords() || [];
    }
    if (typeof b.getDisplayRecords === 'function') {
      return b.getDisplayRecords() || [];
    }
    return [];
  }

  function _updateScopeCounts() {
    var b = _bridge();
    var sel = $('ai-sort-scope');
    if (!sel || !b) return;
    var selCount = (b.S && b.S.selected) ? b.S.selected.size : 0;
    var dispCount = typeof b.getDisplayRecords === 'function' ? (b.getDisplayRecords() || []).length : 0;
    var allCount = typeof b.getAllRecords === 'function' ? (b.getAllRecords() || []).length : 0;

    var optSel = sel.querySelector('option[value="selected"]');
    var optDisp = sel.querySelector('option[value="display"]');
    var optAll = sel.querySelector('option[value="all"]');
    if (optSel) {
      optSel.textContent = _trFmt('mdbAiSortScopeSelected', { count: selCount }, 'Selected rows (' + selCount + ')');
      optSel.disabled = selCount === 0;
    }
    if (optDisp) {
      optDisp.textContent = _trFmt('mdbAiSortScopeDisplay', { count: dispCount }, 'Filtered / Displayed (' + dispCount + ')');
    }
    if (optAll) {
      optAll.textContent = _trFmt('mdbAiSortScopeAll', { count: allCount }, 'All loaded words (' + allCount + ')');
    }
  }

  function _syncControlsFromPrefs() {
    var opts = _getOpts();
    var b = _bridge();
    var hasSel = b && b.S && b.S.selected && b.S.selected.size > 0;
    var scopeVal = (hasSel && opts.scope !== 'all') ? 'selected' : (opts.scope === 'selected' && !hasSel ? 'display' : opts.scope);
    var scopeEl = $('ai-sort-scope');
    if (scopeEl) scopeEl.value = scopeVal;

    document.querySelectorAll('#ai-sort-mode-seg .ai-sort-seg-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sort-mode') === STATE.panelMode);
    });
    _toggleFrequentView(STATE.panelMode === 'frequent');
    document.querySelectorAll('#ai-sort-engine-seg .ai-sort-seg-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-sort-engine') === opts.engine);
    });
    var modelWrap = $('ai-sort-model-wrap');
    if (modelWrap) modelWrap.classList.toggle('hidden', opts.engine !== 'ai');

    var maxEl = $('ai-sort-max-groups');
    if (maxEl) maxEl.value = String(opts.maxGroups || 8);

    var multiEl = $('ai-sort-multi-cb');
    if (multiEl) multiEl.checked = Boolean(opts.allowMultiGroup);

    var targetEl = $('ai-sort-target-field');
    if (targetEl) targetEl.value = opts.targetField || 'auto';

    var applyModeEl = $('ai-sort-apply-mode');
    if (applyModeEl) applyModeEl.value = opts.applyMode || 'merge';
  }

  function _populateModels() {
    var sel = $('ai-sort-model-select');
    var p = _prefs();
    if (!sel || !p || typeof p.populateModelSelect !== 'function') return;
    p.populateModelSelect(sel, 'autofill');
  }

  function _phaseLabel(phase) {
    if (phase === 'discover') return _tr('mdbAiProgPhaseDiscover', 'Discovering');
    if (phase === 'assign') return _tr('mdbAiProgPhaseAssign', 'Assigning');
    if (phase === 'rating') return _tr('mdbAiProgPhaseRating', 'Rating');
    if (phase === 'finalize') return _tr('mdbAiProgPhaseFinalize', 'Finalizing');
    if (phase === 'done') return _tr('mdbAiProgPhaseDone', 'Done');
    if (phase === 'stopped') return _tr('mdbAiProgPhaseStopped', 'Stopped');
    if (phase === 'fallback') return _tr('mdbAiProgPhaseFallback', 'Heuristic');
    return _tr('mdbAiProgPhaseWorking', 'Working');
  }

  function _formatElapsed(ms) {
    var sec = Math.max(0, ms) / 1000;
    if (sec >= 60) {
      var m = Math.floor(sec / 60);
      var s = Math.floor(sec % 60);
      return m + 'm ' + (s < 10 ? '0' : '') + s + 's';
    }
    return sec.toFixed(1) + 's';
  }

  function _stopProgTimer() {
    if (STATE.progTimerId) {
      clearInterval(STATE.progTimerId);
      STATE.progTimerId = null;
    }
  }

  function _updateTimerDisplay() {
    var timerEl = $('ai-sort-status-timer');
    if (!timerEl || !STATE.progStartMs) return;
    var elapsedMs = Date.now() - STATE.progStartMs;
    var parts = [_formatElapsed(elapsedMs)];
    if (STATE.isRunning && STATE.progCompletedBatches > 0 && STATE.progTotalBatches > STATE.progCompletedBatches) {
      var avgMs = elapsedMs / STATE.progCompletedBatches;
      var remBatches = STATE.progTotalBatches - STATE.progCompletedBatches;
      parts.push(_trFmt('mdbAiProgEta', { time: _formatElapsed(avgMs * remBatches) }, 'ETA ' + _formatElapsed(avgMs * remBatches)));
    }
    timerEl.textContent = parts.join(' · ');
  }

  function _startProgTimer(totalBatches) {
    _stopProgTimer();
    STATE.progStartMs = Date.now();
    STATE.progTotalBatches = Math.max(1, totalBatches || 1);
    STATE.progCompletedBatches = 0;
    STATE.progLog = [];
    STATE.progTimerId = setInterval(_updateTimerDisplay, 150);
    _updateTimerDisplay();
  }

  function _setStatus(msg, opts) {
    opts = opts || {};
    var box = $('ai-sort-status');
    var badgeEl = $('ai-sort-phase-badge');
    var textEl = $('ai-sort-status-text');
    var metaEl = $('ai-sort-status-meta');
    var countsEl = $('ai-sort-status-counts');
    var dismissBtn = $('ai-sort-status-dismiss');
    var track = $('ai-sort-progress-track');
    var bar = $('ai-sort-progress-bar');
    var previewEl = $('ai-sort-status-preview');
    var detToggle = $('ai-sort-details-toggle');
    var detBody = $('ai-sort-details-body');
    if (!box || !textEl) return;

    if (!msg) {
      _stopProgTimer();
      box.classList.add('hidden');
      box.classList.remove('is-fallback', 'is-done', 'is-stopped');
      return;
    }

    box.classList.remove('hidden');
    box.classList.toggle('is-fallback', Boolean(opts.isFallback));
    box.classList.toggle('is-done', opts.phase === 'done' && !opts.isFallback);
    box.classList.toggle('is-stopped', opts.phase === 'stopped');

    if (badgeEl) {
      badgeEl.textContent = _phaseLabel(opts.isFallback ? 'fallback' : (opts.phase || ''));
    }
    textEl.textContent = msg;

    if (dismissBtn) {
      dismissBtn.classList.toggle('hidden', STATE.isRunning);
    }

    if (metaEl && countsEl) {
      var hasMeta = Boolean(opts.countsText || STATE.progStartMs);
      metaEl.classList.toggle('hidden', !hasMeta);
      countsEl.textContent = opts.countsText || '';
      _updateTimerDisplay();
    }

    if (track && bar) {
      var showProg = typeof opts.percent === 'number';
      track.classList.toggle('hidden', !showProg);
      if (showProg) {
        bar.style.width = Math.max(0, Math.min(100, Math.round(opts.percent))) + '%';
      }
    }

    if (previewEl) {
      var chips = Array.isArray(opts.previewChips) ? opts.previewChips.slice(0, 10) : [];
      if (chips.length) {
        previewEl.classList.remove('hidden');
        previewEl.innerHTML = chips.map(function (c) {
          return '<span class="ai-sort-status-chip">' + _esc(c) + '</span>';
        }).join('');
      } else {
        previewEl.classList.add('hidden');
        previewEl.textContent = '';
      }
    }

    if (Array.isArray(opts.batchWords) && opts.batchWords.length) {
      var line = _trFmt('mdbAiProgBatchWords', {
        batch: (opts.batchIndex || 0) + 1,
        words: opts.batchWords.join(', ')
      }, 'Batch ' + ((opts.batchIndex || 0) + 1) + ': ' + opts.batchWords.join(', '));
      if (STATE.progLog[STATE.progLog.length - 1] !== line) {
        STATE.progLog.push(line);
        if (STATE.progLog.length > 12) STATE.progLog.shift();
      }
    }

    if (detToggle && detBody) {
      var hasLog = STATE.progLog.length > 0;
      detToggle.classList.toggle('hidden', !hasLog);
      detToggle.textContent = STATE.progDetailsOpen
        ? _tr('mdbAiProgDetailsHide', 'Hide details')
        : _tr('mdbAiProgDetailsShow', 'Details');
      detBody.classList.toggle('hidden', !hasLog || !STATE.progDetailsOpen);
      if (hasLog) {
        detBody.innerHTML = STATE.progLog.map(function (l) {
          return '<div>' + _esc(l) + '</div>';
        }).join('');
      }
    }
  }

  function _setRunningUi(running) {
    STATE.isRunning = Boolean(running);
    var runBtn = $('ai-sort-run-btn');
    var stopBtn = $('ai-sort-stop-btn');
    if (runBtn) runBtn.disabled = STATE.isRunning;
    if (stopBtn) stopBtn.classList.toggle('hidden', !STATE.isRunning);
  }

  function _effectiveTargetField(opts) {
    if (opts.targetField && opts.targetField !== 'auto') return opts.targetField;
    if (opts.mode === 'keywords') return 'keywords';
    if (opts.mode === 'both') return 'both';
    return 'theme';
  }

  function _updateApplySummary() {
    var applyBtn = $('ai-sort-apply-btn');
    var applyLbl = $('ai-sort-apply-btn-lbl');
    var sumEl = $('ai-sort-summary');
    var res = STATE.result;
    if (!res) {
      if (applyBtn) applyBtn.disabled = true;
      if (applyLbl) applyLbl.textContent = _tr('mdbAiSortBtnApply', 'Apply Selected Groups');
      if (sumEl) sumEl.textContent = '';
      return;
    }

    var enabledGroups = res.groups.filter(function (g) { return g.enabled !== false && g.keys.length > 0; });
    var uniqueWords = new Set();
    enabledGroups.forEach(function (g) {
      g.keys.forEach(function (k) { uniqueWords.add(k); });
    });

    if (sumEl) {
      sumEl.textContent = _trFmt(
        'mdbAiSortSummary',
        { groups: res.groups.length, words: uniqueWords.size, ungrouped: res.ungroupedKeys.length },
        res.groups.length + ' groups | ' + uniqueWords.size + ' selected words | ' + res.ungroupedKeys.length + ' ungrouped'
      );
    }
    if (applyBtn) applyBtn.disabled = uniqueWords.size === 0;
    if (applyLbl) {
      applyLbl.textContent = _trFmt(
        'mdbAiSortBtnApplyCount',
        { count: uniqueWords.size },
        'Apply (' + uniqueWords.size + ')'
      );
    }
  }

  function _buildMoveOptionsHtml(excludeGroupId) {
    var res = STATE.result;
    if (!res) return '';
    var opts = ['<option value="">' + _esc(_tr('mdbAiSortMoveTo', 'Move…')) + '</option>'];
    res.groups.forEach(function (g) {
      if (g.id === excludeGroupId) return;
      opts.push('<option value="' + _esc(g.id) + '">' + _esc(g.name) + '</option>');
    });
    if (excludeGroupId !== '__ungrouped__') {
      opts.push('<option value="__ungrouped__">' + _esc(_tr('mdbAiSortUngrouped', 'Ungrouped')) + '</option>');
    }
    return opts.join('');
  }

  function _buildWordChipHtml(key, groupId) {
    var entry = STATE.entriesByKey.get(key);
    var label = entry ? entry.word : key;
    var titleParts = [];
    if (entry) {
      if (entry.partOfSpeech) titleParts.push('[' + entry.partOfSpeech + ']');
      if (entry.definition) titleParts.push(entry.definition);
    }
    var tip = titleParts.join(' ');
    var removeBtn = groupId !== '__ungrouped__'
      ? '<button type="button" class="ai-sort-word-x" data-sort-act="remove-word" data-key="' + _esc(key) + '" data-group-id="' + _esc(groupId) + '" title="' + _esc(_tr('mdbAiSortRemoveWord', 'Remove from group')) + '"><img src="../assets/icons/close.svg" alt="" /></button>'
      : '';
    return '<span class="ai-sort-word-chip" draggable="true" data-key="' + _esc(key) + '" data-group-id="' + _esc(groupId) + '" title="' + _esc(tip) + '">' +
      '<span class="ai-sort-word-label" data-sort-act="locate-word" data-key="' + _esc(key) + '">' + _esc(label) + '</span>' +
      '<select class="ai-sort-word-move" data-sort-act="move-word" data-key="' + _esc(key) + '" data-from-group="' + _esc(groupId) + '" aria-label="Move word">' +
      _buildMoveOptionsHtml(groupId) +
      '</select>' +
      removeBtn +
      '</span>';
  }

  function _renderSuggestions() {
    var box = $('ai-sort-suggestions');
    var res = STATE.result;
    if (!box) return;
    if (!res || (!res.suggestedThemes.length && !res.suggestedKeywords.length)) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    box.classList.remove('hidden');
    var html = '';
    if (res.suggestedThemes.length) {
      html += '<div class="ai-sort-sugg-row"><span class="ai-sort-sugg-lbl">' + _esc(_tr('mdbAiSortThemesLabel', 'Themes')) + '</span>';
      res.suggestedThemes.forEach(function (t) {
        var active = STATE.highlightedLabel && STATE.highlightedLabel.toLowerCase() === t.toLowerCase();
        html += '<button type="button" class="ai-sort-sugg-chip is-theme' + (active ? ' is-active' : '') + '" data-sort-act="sugg-chip" data-label="' + _esc(t) + '">' + _esc(t) + '</button>';
      });
      html += '</div>';
    }
    if (res.suggestedKeywords.length) {
      html += '<div class="ai-sort-sugg-row"><span class="ai-sort-sugg-lbl">' + _esc(_tr('mdbAiSortKeywordsLabel', 'Keywords')) + '</span>';
      res.suggestedKeywords.slice(0, 24).forEach(function (kw) {
        var active = STATE.highlightedLabel && STATE.highlightedLabel.toLowerCase() === kw.toLowerCase();
        html += '<button type="button" class="ai-sort-sugg-chip is-keyword' + (active ? ' is-active' : '') + '" data-sort-act="sugg-chip" data-label="' + _esc(kw) + '">' + _esc(kw) + '</button>';
      });
      html += '</div>';
    }
    box.innerHTML = html;
  }

  function _renderGroups() {
    var wrap = $('ai-sort-results');
    var listEl = $('ai-sort-groups-list');
    var ungrpEl = $('ai-sort-ungrouped');
    var emptyEl = $('ai-sort-empty');
    var res = STATE.result;

    if (!wrap || !listEl || !ungrpEl || !emptyEl) return;
    if (!res) {
      wrap.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      _renderSuggestions();
      _updateApplySummary();
      return;
    }

    emptyEl.classList.add('hidden');
    wrap.classList.remove('hidden');
    _renderSuggestions();

    var cardsHtml = res.groups.map(function (g) {
      var disabled = g.enabled === false;
      var highlighted = STATE.highlightedLabel &&
        (g.name.toLowerCase() === STATE.highlightedLabel.toLowerCase() ||
          g.keywords.some(function (kw) { return kw.toLowerCase() === STATE.highlightedLabel.toLowerCase(); }));
      var kindLbl = g.kind === 'keyword'
        ? _tr('mdbAiSortKindKeyword', 'Keyword')
        : _tr('mdbAiSortKindTheme', 'Theme');

      var mergeOpts = ['<option value="">' + _esc(_tr('mdbAiSortMergeInto', 'Merge into…')) + '</option>'];
      res.groups.forEach(function (other) {
        if (other.id === g.id) return;
        mergeOpts.push('<option value="' + _esc(other.id) + '">' + _esc(other.name) + '</option>');
      });

      var wordsHtml = g.keys.length
        ? g.keys.map(function (k) { return _buildWordChipHtml(k, g.id); }).join('')
        : '<span style="font-size:0.74rem;color:#777;">' + _esc(_tr('mdbAiSortEmptyGroup', 'No words yet — drag words here.')) + '</span>';

      return '<div class="ai-sort-group-card' + (disabled ? ' is-disabled' : '') + (highlighted ? ' is-highlighted' : '') + '" data-group-id="' + _esc(g.id) + '">' +
        '<div class="ai-sort-group-hd">' +
        '<input type="checkbox" class="ai-sort-group-chk" data-sort-act="toggle-group" data-group-id="' + _esc(g.id) + '"' + (disabled ? '' : ' checked') + ' />' +
        '<input type="text" class="ai-sort-group-name-input" data-sort-act="rename-group" data-group-id="' + _esc(g.id) + '" value="' + _esc(g.name) + '" />' +
        '<span class="ai-sort-kind-badge' + (g.kind === 'keyword' ? ' is-keyword' : '') + '">' + _esc(kindLbl) + '</span>' +
        '<span class="ai-sort-count-pill">' + g.keys.length + '</span>' +
        '</div>' +
        '<div class="ai-sort-group-actions">' +
        '<button type="button" class="ai-sort-icon-btn" data-sort-act="select-group" data-group-id="' + _esc(g.id) + '" title="' + _esc(_tr('mdbAiSortSelectRows', 'Select rows in table')) + '"><img src="../assets/icons/check.svg" alt="" /> ' + _esc(_tr('mdbAiSortSelectShort', 'Select')) + '</button>' +
        '<button type="button" class="ai-sort-icon-btn" data-sort-act="filter-group" data-group-id="' + _esc(g.id) + '" title="' + _esc(_tr('mdbAiSortFilterTable', 'Filter table by group name')) + '"><img src="../assets/icons/filter.svg" alt="" /> ' + _esc(_tr('mdbAiSortFilterShort', 'Filter')) + '</button>' +
        (res.groups.length > 1
          ? '<select class="ai-sort-merge-select" data-sort-act="merge-group" data-source-id="' + _esc(g.id) + '" aria-label="Merge group">' + mergeOpts.join('') + '</select>'
          : '') +
        '<button type="button" class="ai-sort-icon-btn is-danger" data-sort-act="delete-group" data-group-id="' + _esc(g.id) + '" title="' + _esc(_tr('mdbAiSortDeleteGroup', 'Delete group')) + '"><img src="../assets/icons/trash.svg" alt="" /></button>' +
        '</div>' +
        '<div class="ai-sort-words-wrap">' + wordsHtml + '</div>' +
        '</div>';
    }).join('');
    listEl.innerHTML = cardsHtml;

    if (res.ungroupedKeys.length) {
      ungrpEl.classList.remove('hidden');
      var uTitle = _trFmt(
        'mdbAiSortUngroupedCount',
        { count: res.ungroupedKeys.length },
        'Ungrouped (' + res.ungroupedKeys.length + ')'
      );
      var uBody = STATE.ungroupedExpanded
        ? '<div class="ai-sort-words-wrap">' + res.ungroupedKeys.map(function (k) { return _buildWordChipHtml(k, '__ungrouped__'); }).join('') + '</div>'
        : '';
      ungrpEl.innerHTML = '<div class="ai-sort-ungrouped-hd" data-sort-act="toggle-ungrouped" data-group-id="__ungrouped__">' +
        '<span>' + _esc(uTitle) + '</span>' +
        '<span style="font-size:0.72rem;font-weight:600;">' + _esc(STATE.ungroupedExpanded ? _tr('mdbAiSortHide', 'Hide') : _tr('mdbAiSortShow', 'Show')) + '</span>' +
        '</div>' + uBody;
    } else {
      ungrpEl.classList.add('hidden');
      ungrpEl.textContent = '';
    }

    _updateApplySummary();
  }

  async function _runAnalysis() {
    var b = _bridge();
    var eng = _engine();
    if (!b || !eng || STATE.isRunning) return;

    var scopeEl = $('ai-sort-scope');
    var scope = scopeEl ? scopeEl.value : 'display';
    var maxEl = $('ai-sort-max-groups');
    var maxGroups = maxEl ? parseInt(maxEl.value, 10) || 8 : 8;
    var multiEl = $('ai-sort-multi-cb');
    var allowMultiGroup = Boolean(multiEl && multiEl.checked);
    var guidanceEl = $('ai-sort-guidance');
    var customGuidance = guidanceEl ? String(guidanceEl.value || '').trim() : '';
    var modelEl = $('ai-sort-model-select');
    var modelId = modelEl && modelEl.value && modelEl.value !== '__none__' ? modelEl.value : '';

    var opts = _getOpts();
    _saveOpts({
      scope: scope,
      maxGroups: maxGroups,
      allowMultiGroup: allowMultiGroup,
      modelId: modelId
    });

    var records = _getScopeRecords(scope);
    var entries = eng.collectWordEntries(records);
    if (!entries.length) {
      if (b.showToast) b.showToast(_tr('mdbAiSortNoWords', 'No words available in the selected scope.'), true);
      return;
    }

    STATE.entries = entries;
    STATE.entriesByKey = new Map();
    entries.forEach(function (e) { STATE.entriesByKey.set(e.key, e); });
    STATE.highlightedLabel = '';
    STATE.abortCtrl = new AbortController();
    _setRunningUi(true);

    try {
      var result;
      if (opts.engine === 'heuristic') {
        _startProgTimer(1);
        _setStatus(_tr('mdbAiSortRunningHeuristic', 'Grouping words locally…'), {
          phase: 'discover',
          percent: 60,
          countsText: entries.length + ' words'
        });
        result = eng.runHeuristicSort(entries, {
          mode: opts.mode,
          maxGroups: maxGroups,
          allowMultiGroup: allowMultiGroup
        });
      } else {
        var estBatches = Math.max(1, Math.ceil(entries.length / (eng.DEFAULT_BATCH_SIZE || 40)));
        _startProgTimer(estBatches);
        _setStatus(_tr('mdbAiSortRunningAi', 'Analyzing words with local AI…'), {
          phase: 'discover',
          percent: 5,
          countsText: _trFmt('mdbAiProgCounts', { batch: 1, totalBatches: estBatches, done: 0, total: entries.length, pct: 0 }, 'Batch 1/' + estBatches + ' · 0/' + entries.length + ' words · 0%')
        });
        result = await eng.runAiSort(entries, {
          mode: opts.mode,
          maxGroups: maxGroups,
          allowMultiGroup: allowMultiGroup,
          modelId: modelId || undefined,
          customGuidance: customGuidance,
          language: (global.i18n && global.i18n.getLang) ? global.i18n.getLang() : 'en',
          signal: STATE.abortCtrl.signal,
          onPartial: function (partialResult) {
            STATE.result = partialResult;
            _renderGroups();
          },
          onProgress: function (p) {
            if (p.batchCompleted) STATE.progCompletedBatches++;
            var pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 10;
            STATE.progTotalBatches = Math.max(1, p.totalBatches || 1);
            var batchDisplay = Math.min(STATE.progTotalBatches, (p.batchIndex || 0) + 1);
            _setStatus(
              _trFmt('mdbAiSortProgress', { batch: batchDisplay, totalBatches: STATE.progTotalBatches }, 'Analyzing batch ' + batchDisplay + '/' + STATE.progTotalBatches + '…'),
              {
                phase: p.phase || 'discover',
                percent: Math.max(6, pct),
                countsText: _trFmt('mdbAiProgCounts', {
                  batch: batchDisplay,
                  totalBatches: STATE.progTotalBatches,
                  done: p.done || 0,
                  total: p.total || entries.length,
                  pct: pct
                }, 'Batch ' + batchDisplay + '/' + STATE.progTotalBatches + ' · ' + (p.done || 0) + '/' + (p.total || entries.length) + ' words · ' + pct + '%'),
                previewChips: p.discoveredNames || [],
                batchWords: p.batchWords || [],
                batchIndex: p.batchIndex || 0
              }
            );
          }
        });
      }

      _stopProgTimer();
      STATE.result = result;
      _setRunningUi(false);
      var allDiscovered = (result.suggestedThemes || []).concat(result.suggestedKeywords || []).slice(0, 10);
      if (result.stopped) {
        _setStatus(
          _trFmt('mdbAiProgStoppedPartial', { groups: result.groups.length, batches: result.completedBatches || 0, totalBatches: result.totalBatches || 1 }, 'Stopped — kept ' + result.groups.length + ' groups from ' + (result.completedBatches || 0) + '/' + (result.totalBatches || 1) + ' batches.'),
          { phase: 'stopped', previewChips: allDiscovered, countsText: result.groups.length + ' groups · ' + entries.length + ' words' }
        );
      } else if (result.fallbackReason) {
        _setStatus(
          _tr('mdbAiSortFallbackNote', 'Local AI was unavailable or returned invalid JSON — showed fast local heuristic groupings instead.'),
          { isFallback: true, previewChips: allDiscovered, countsText: result.groups.length + ' groups · ' + entries.length + ' words' }
        );
      } else {
        _setStatus(
          _trFmt('mdbAiSortDoneStatus', { groups: result.groups.length, total: entries.length }, 'Found ' + result.groups.length + ' groupings across ' + entries.length + ' words.'),
          { phase: 'done', previewChips: allDiscovered, countsText: result.groups.length + ' groups · ' + entries.length + ' words' }
        );
      }
      _renderGroups();
    } catch (err) {
      _stopProgTimer();
      _setRunningUi(false);
      if (err && err.name === 'AbortError') {
        _setStatus(_tr('mdbAiSortCancelled', 'Analysis cancelled.'), { phase: 'stopped' });
      } else {
        _setStatus((err && err.message) || _tr('mdbAiSortError', 'Sorting failed.'), { isFallback: true });
      }
    } finally {
      _stopProgTimer();
      STATE.abortCtrl = null;
      _setRunningUi(false);
    }
  }

  async function _applySelectedGroups() {
    var b = _bridge();
    var res = STATE.result;
    if (!b || !res) return;

    var opts = _getOpts();
    var targetField = _effectiveTargetField(opts);
    var applyMode = opts.applyMode || 'merge';
    var enabledGroups = res.groups.filter(function (g) { return g.enabled !== false && g.keys.length > 0; });
    if (!enabledGroups.length) return;

    // Aggregate per record key
    var perKey = new Map();
    enabledGroups.forEach(function (g) {
      g.keys.forEach(function (key) {
        if (!perKey.has(key)) perKey.set(key, { key: key, themes: [], keywords: [] });
        var rec = perKey.get(key);
        if (g.kind === 'keyword') {
          if (rec.keywords.indexOf(g.name) === -1) rec.keywords.push(g.name);
          if (targetField === 'theme' && rec.themes.indexOf(g.name) === -1) rec.themes.push(g.name);
        } else {
          if (rec.themes.indexOf(g.name) === -1) rec.themes.push(g.name);
          if (targetField === 'keywords' && rec.keywords.indexOf(g.name) === -1) rec.keywords.push(g.name);
        }
        g.keywords.forEach(function (kw) {
          if (rec.keywords.indexOf(kw) === -1) rec.keywords.push(kw);
        });
      });
    });

    var updates = Array.from(perKey.values()).map(function (item) {
      return {
        key: item.key,
        themes: item.themes,
        keywords: item.keywords,
        targetField: targetField,
        applyMode: applyMode
      };
    });

    var confirmMsg = _trFmt(
      'mdbAiSortConfirmApply',
      { count: updates.length, mode: applyMode, field: targetField },
      'Apply groupings to ' + updates.length + ' word(s) (' + fieldLabel(targetField) + ', ' + applyMode + ')?'
    );
    if (b.showConfirm) {
      var ok = await b.showConfirm(confirmMsg);
      if (!ok) return;
    }

    var out = await b.applyGroupingUpdates(updates);
    if (b.showToast) {
      b.showToast(_trFmt(
        'mdbAiSortAppliedToast',
        { count: out.updatedCount, files: out.filesSaved },
        'Updated ' + out.updatedCount + ' word(s) across ' + out.filesSaved + ' file(s).'
      ));
    }
    _updateScopeCounts();
  }

  function fieldLabel(f) {
    if (f === 'keywords') return _tr('mdbAiSortKeywordsLabel', 'Keywords');
    if (f === 'both') return _tr('mdbAiSortModeBoth', 'Both');
    return _tr('mdbAiSortThemesLabel', 'Themes');
  }

  function _tierLabel(tier) {
    if (tier === 'core') return _tr('mdbFreqTierCoreShort', 'Core');
    if (tier === 'everyday') return _tr('mdbFreqTierEverydayShort', 'Everyday');
    if (tier === 'useful') return _tr('mdbFreqTierUsefulShort', 'Useful');
    return _tr('mdbFreqTierSpecializedShort', 'Specialized');
  }

  function _toggleFrequentView(isFreq) {
    var freqPanel = $('ai-sort-freq-panel');
    var resultsWrap = $('ai-sort-results');
    var suggBox = $('ai-sort-suggestions');
    var emptyEl = $('ai-sort-empty');
    if (freqPanel) freqPanel.classList.toggle('hidden', !isFreq);
    if (isFreq) {
      if (resultsWrap) resultsWrap.classList.add('hidden');
      if (suggBox) suggBox.classList.add('hidden');
      if (emptyEl) emptyEl.classList.add('hidden');
      _renderFrequentList();
    } else if (STATE.result) {
      if (resultsWrap) resultsWrap.classList.remove('hidden');
      _renderSuggestions();
    } else if (emptyEl) {
      emptyEl.classList.remove('hidden');
    }
  }

  function _renderFrequentList() {
    var freqApi = global.MdbWordFrequency;
    var listEl = $('ai-sort-freq-list');
    if (!freqApi || !listEl) return;

    var scopeEl = $('ai-sort-scope');
    var scope = scopeEl ? scopeEl.value : 'display';
    var modeEl = $('ai-sort-freq-mode');
    var topNEl = $('ai-sort-freq-topn');
    var hbEl = $('ai-sort-freq-hide-basic');
    var fkEl = $('ai-sort-freq-focus');
    var foEl = $('ai-sort-freq-focus-only');

    var records = _getScopeRecords(scope);
    var res = freqApi.scoreGeneralFrequency(records, {
      mode: modeEl ? modeEl.value : 'smart',
      topN: topNEl ? parseInt(topNEl.value, 10) : 25,
      hideBasicGrammar: hbEl ? Boolean(hbEl.checked) : true,
      focusKeyword: fkEl ? String(fkEl.value || '') : '',
      focusOnly: foEl ? Boolean(foEl.checked) : false,
      aiRatings: STATE.freqAiRatings
    });
    STATE.freqResult = res;

    if (!res.items.length) {
      listEl.innerHTML = '<div class="ai-sort-empty">' + _esc(_tr('mdbAiSortNoWords', 'No words available in the selected scope.')) + '</div>';
      return;
    }

    listEl.innerHTML = res.items.map(function (it, idx) {
      var reasonTxt = it.reason || '';
      if (reasonTxt.indexOf('ai:') === 0) reasonTxt = 'AI ' + reasonTxt.slice(3) + '/5';
      else if (reasonTxt.indexOf('cefr:') === 0) reasonTxt = reasonTxt.slice(5);
      else if (reasonTxt.indexOf('occ:') === 0) reasonTxt = 'Occ ' + reasonTxt.slice(4);
      return '<div class="ai-sort-freq-row" data-sort-act="locate-word" data-key="' + _esc(it.key) + '">' +
        '<span class="ai-sort-freq-rank">#' + (idx + 1) + '</span>' +
        '<span class="ai-sort-freq-word">' + _esc(it.word) + '</span>' +
        '<span class="ai-sort-freq-reason">' + _esc(reasonTxt) + '</span>' +
        '<span class="ai-sort-tier-badge is-' + _esc(it.tier) + '">' + _esc(_tierLabel(it.tier)) + '</span>' +
        '<span class="ai-sort-freq-score">' + it.score + '</span>' +
        '</div>';
    }).join('');
  }

  async function _runFrequentAiRefine() {
    var freqApi = global.MdbWordFrequency;
    var b = _bridge();
    if (!freqApi || STATE.isRunning) return;
    var scopeEl = $('ai-sort-scope');
    var scope = scopeEl ? scopeEl.value : 'display';
    var records = _getScopeRecords(scope);
    if (!records.length) return;

    var modelEl = $('ai-sort-model-select');
    var modelId = modelEl && modelEl.value && modelEl.value !== '__none__' ? modelEl.value : '';
    var fkEl = $('ai-sort-freq-focus');
    var focusKeyword = fkEl ? String(fkEl.value || '').trim() : '';
    var estBatches = Math.max(1, Math.ceil(records.length / 35));
    STATE.abortCtrl = new AbortController();
    _setRunningUi(true);
    _startProgTimer(estBatches);
    _setStatus(_tr('mdbFreqRefiningAi', 'Rating general everyday frequency with local AI…'), {
      phase: 'rating',
      percent: 6,
      countsText: _trFmt('mdbAiProgCounts', { batch: 1, totalBatches: estBatches, done: 0, total: records.length, pct: 0 }, 'Batch 1/' + estBatches + ' · 0/' + records.length + ' words · 0%')
    });

    try {
      var out = await freqApi.rateWithLocalAi(records, {
        modelId: modelId || undefined,
        focusKeyword: focusKeyword,
        signal: STATE.abortCtrl.signal,
        onPartial: function (partialRatings) {
          partialRatings.forEach(function (v, k) { STATE.freqAiRatings.set(k, v); });
          global._mdbFreqAiRatings = STATE.freqAiRatings;
          _renderFrequentList();
        },
        onProgress: function (p) {
          if (p.batchCompleted) STATE.progCompletedBatches++;
          var pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 10;
          STATE.progTotalBatches = Math.max(1, p.totalBatches || 1);
          var batchDisplay = Math.min(STATE.progTotalBatches, (p.batchIndex || 0) + 1);
          _setStatus(
            _trFmt('mdbAiSortProgress', { batch: batchDisplay, totalBatches: STATE.progTotalBatches }, 'Analyzing batch ' + batchDisplay + '/' + STATE.progTotalBatches + '…'),
            {
              phase: p.phase || 'rating',
              percent: Math.max(8, pct),
              countsText: _trFmt('mdbAiProgCounts', {
                batch: batchDisplay,
                totalBatches: STATE.progTotalBatches,
                done: p.done || 0,
                total: p.total || records.length,
                pct: pct
              }, 'Batch ' + batchDisplay + '/' + STATE.progTotalBatches + ' · ' + (p.done || 0) + '/' + (p.total || records.length) + ' words · ' + pct + '%'),
              previewChips: p.discoveredNames || [],
              batchWords: p.batchWords || [],
              batchIndex: p.batchIndex || 0
            }
          );
        }
      });
      _stopProgTimer();
      _setRunningUi(false);
      if (out && out.ok && out.ratings) {
        out.ratings.forEach(function (v, k) { STATE.freqAiRatings.set(k, v); });
        global._mdbFreqAiRatings = STATE.freqAiRatings;
        if (out.stopped) {
          _setStatus(
            _trFmt('mdbAiProgStoppedRatings', { count: out.ratings.size, batches: out.completedBatches || 0, totalBatches: out.totalBatches || 1 }, 'Stopped — kept ratings for ' + out.ratings.size + ' words (' + (out.completedBatches || 0) + '/' + (out.totalBatches || 1) + ' batches).'),
            { phase: 'stopped', countsText: out.ratings.size + ' / ' + records.length + ' rated' }
          );
        } else {
          _setStatus(
            _trFmt('mdbFreqRefinedToast', { count: out.ratings.size }, 'Updated AI frequency ratings for ' + out.ratings.size + ' words.'),
            { phase: 'done', countsText: out.ratings.size + ' / ' + records.length + ' rated' }
          );
        }
      } else {
        _setStatus(_tr('mdbAiSortFallbackNote', 'Local AI was unavailable or returned invalid JSON — showed fast local heuristic groupings instead.'), { isFallback: true });
      }
      _renderFrequentList();
    } catch (err) {
      _stopProgTimer();
      _setRunningUi(false);
      if (err && err.name === 'AbortError') {
        _setStatus(_tr('mdbAiSortCancelled', 'Analysis cancelled.'), { phase: 'stopped' });
      } else if (b && b.showToast) {
        b.showToast((err && err.message) || _tr('mdbAiSortError', 'Sorting failed.'), true);
      }
    } finally {
      _stopProgTimer();
      STATE.abortCtrl = null;
      _setRunningUi(false);
    }
  }

  function _bindEvents() {
    if (STATE.bound) return;
    var root = $('ai-sort-bg');
    if (!root) return;
    STATE.bound = true;

    root.addEventListener('click', function (ev) {
      if (ev.target === root) {
        close();
        return;
      }
      var segMode = ev.target.closest('[data-sort-mode]');
      if (segMode) {
        var mode = segMode.getAttribute('data-sort-mode');
        STATE.panelMode = mode;
        if (mode !== 'frequent') _saveOpts({ mode: mode });
        document.querySelectorAll('#ai-sort-mode-seg .ai-sort-seg-btn').forEach(function (b) {
          b.classList.toggle('active', b === segMode);
        });
        _toggleFrequentView(mode === 'frequent');
        return;
      }
      var segEng = ev.target.closest('[data-sort-engine]');
      if (segEng) {
        var engine = segEng.getAttribute('data-sort-engine');
        _saveOpts({ engine: engine });
        document.querySelectorAll('#ai-sort-engine-seg .ai-sort-seg-btn').forEach(function (b) {
          b.classList.toggle('active', b === segEng);
        });
        var modelWrap = $('ai-sort-model-wrap');
        if (modelWrap) modelWrap.classList.toggle('hidden', engine !== 'ai');
        return;
      }

      var actEl = ev.target.closest('[data-sort-act]');
      if (!actEl) return;
      var act = actEl.getAttribute('data-sort-act');
      var eng = _engine();
      var b = _bridge();

      if (act === 'close') {
        close();
      } else if (act === 'run') {
        if (STATE.panelMode === 'frequent') _renderFrequentList();
        else _runAnalysis();
      } else if (act === 'freq-ai-rate') {
        _runFrequentAiRefine();
      } else if (act === 'freq-select-top' && STATE.freqResult && b) {
        b.selectRecordKeys(STATE.freqResult.matchedKeys);
        if (b.showToast) b.showToast(_trFmt('mdbAiSortSelectedToast', { count: STATE.freqResult.matchedKeys.length }, 'Selected ' + STATE.freqResult.matchedKeys.length + ' row(s).'));
      } else if (act === 'freq-apply-table' && b && typeof b.applyFrequencyFilter === 'function') {
        var fmEl = $('ai-sort-freq-mode');
        var ftnEl = $('ai-sort-freq-topn');
        var fhbEl = $('ai-sort-freq-hide-basic');
        var ffkEl = $('ai-sort-freq-focus');
        var ffoEl = $('ai-sort-freq-focus-only');
        b.applyFrequencyFilter({
          mode: fmEl ? fmEl.value : 'smart',
          topN: ftnEl ? parseInt(ftnEl.value, 10) : 25,
          hideBasicGrammar: fhbEl ? Boolean(fhbEl.checked) : true,
          focusKeyword: ffkEl ? String(ffkEl.value || '') : '',
          focusOnly: ffoEl ? Boolean(ffoEl.checked) : false
        });
      } else if (act === 'freq-group-top' && STATE.freqResult && b) {
        b.selectRecordKeys(STATE.freqResult.matchedKeys);
        _updateScopeCounts();
        var sEl = $('ai-sort-scope');
        if (sEl) sEl.value = 'selected';
        STATE.panelMode = 'themes';
        _saveOpts({ mode: 'themes', scope: 'selected' });
        document.querySelectorAll('#ai-sort-mode-seg .ai-sort-seg-btn').forEach(function (btn) {
          btn.classList.toggle('active', btn.getAttribute('data-sort-mode') === 'themes');
        });
        _toggleFrequentView(false);
        _runAnalysis();
      } else if (act === 'stop') {
        if (STATE.abortCtrl) STATE.abortCtrl.abort();
      } else if (act === 'dismiss-status') {
        _setStatus('');
      } else if (act === 'toggle-prog-details') {
        STATE.progDetailsOpen = !STATE.progDetailsOpen;
        var detToggle = $('ai-sort-details-toggle');
        var detBody = $('ai-sort-details-body');
        if (detToggle) detToggle.textContent = STATE.progDetailsOpen ? _tr('mdbAiProgDetailsHide', 'Hide details') : _tr('mdbAiProgDetailsShow', 'Details');
        if (detBody) detBody.classList.toggle('hidden', !STATE.progDetailsOpen);
      } else if (act === 'apply') {
        _applySelectedGroups();
      } else if (act === 'add-group' && STATE.result && eng) {
        var inputEl = $('ai-sort-new-group-input');
        var name = inputEl ? String(inputEl.value || '').trim() : '';
        if (!name) return;
        var kind = _getOpts().mode === 'keywords' ? 'keyword' : 'theme';
        STATE.result = eng.addCustomGroup(STATE.result, name, kind);
        if (inputEl) inputEl.value = '';
        _renderGroups();
      } else if (act === 'toggle-ungrouped') {
        STATE.ungroupedExpanded = !STATE.ungroupedExpanded;
        _renderGroups();
      } else if (act === 'sugg-chip') {
        var lbl = actEl.getAttribute('data-label') || '';
        STATE.highlightedLabel = (STATE.highlightedLabel.toLowerCase() === lbl.toLowerCase()) ? '' : lbl;
        _renderGroups();
      } else if (act === 'select-group' && STATE.result && b) {
        var gid = actEl.getAttribute('data-group-id');
        var grp = STATE.result.groups.find(function (g) { return g.id === gid; });
        if (grp && typeof b.selectRecordKeys === 'function') {
          b.selectRecordKeys(grp.keys);
          if (b.showToast) b.showToast(_trFmt('mdbAiSortSelectedToast', { count: grp.keys.length }, 'Selected ' + grp.keys.length + ' row(s).'));
        }
      } else if (act === 'filter-group' && STATE.result && b) {
        var fgid = actEl.getAttribute('data-group-id');
        var fgrp = STATE.result.groups.find(function (g) { return g.id === fgid; });
        if (fgrp && typeof b.filterBySearch === 'function') {
          b.filterBySearch(fgrp.name);
        }
      } else if (act === 'delete-group' && STATE.result && eng) {
        STATE.result = eng.deleteGroup(STATE.result, actEl.getAttribute('data-group-id'));
        _renderGroups();
      } else if (act === 'remove-word' && STATE.result && eng) {
        STATE.result = eng.removeWordFromGroup(
          STATE.result,
          actEl.getAttribute('data-key'),
          actEl.getAttribute('data-group-id')
        );
        _renderGroups();
      } else if (act === 'locate-word' && b) {
        var wk = actEl.getAttribute('data-key');
        if (wk && typeof b.selectRecordKeys === 'function') {
          b.selectRecordKeys([wk]);
        }
      }
    });

    root.addEventListener('change', function (ev) {
      var el = ev.target;
      var eng = _engine();

      if (el.id === 'ai-sort-model-select') {
        var val = (el.value && el.value !== '__none__') ? el.value : '';
        _saveOpts({ modelId: val });
        if (_prefs() && typeof _prefs().setModel === 'function') {
          _prefs().setModel('autofill', val);
        }
        return;
      }
      if (el.id === 'ai-sort-scope') {
        _saveOpts({ scope: el.value });
        if (STATE.panelMode === 'frequent') _renderFrequentList();
        return;
      }
      if (el.id === 'ai-sort-freq-mode' || el.id === 'ai-sort-freq-topn' || el.id === 'ai-sort-freq-hide-basic' || el.id === 'ai-sort-freq-focus' || el.id === 'ai-sort-freq-focus-only') {
        if (STATE.panelMode === 'frequent') _renderFrequentList();
        return;
      }
      if (el.id === 'ai-sort-max-groups') {
        _saveOpts({ maxGroups: el.value });
        return;
      }
      if (el.id === 'ai-sort-multi-cb') {
        _saveOpts({ allowMultiGroup: Boolean(el.checked) });
        return;
      }
      if (el.id === 'ai-sort-target-field') {
        _saveOpts({ targetField: el.value });
        return;
      }
      if (el.id === 'ai-sort-apply-mode') {
        _saveOpts({ applyMode: el.value });
        return;
      }

      var act = el.getAttribute('data-sort-act');
      if (!act || !STATE.result || !eng) return;

      if (act === 'toggle-group') {
        var gid = el.getAttribute('data-group-id');
        STATE.result = eng.toggleGroupEnabled(STATE.result, gid, el.checked);
        var card = el.closest('.ai-sort-group-card');
        if (card) card.classList.toggle('is-disabled', !el.checked);
        _updateApplySummary();
      } else if (act === 'rename-group') {
        STATE.result = eng.renameGroup(STATE.result, el.getAttribute('data-group-id'), el.value);
        _renderSuggestions();
      } else if (act === 'merge-group' && el.value) {
        STATE.result = eng.mergeGroups(STATE.result, el.getAttribute('data-source-id'), el.value);
        _renderGroups();
      } else if (act === 'move-word' && el.value) {
        STATE.result = eng.moveWord(
          STATE.result,
          el.getAttribute('data-key'),
          el.getAttribute('data-from-group'),
          el.value
        );
        _renderGroups();
      }
    });

    root.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target && ev.target.id === 'ai-sort-new-group-input') {
        ev.preventDefault();
        var btn = root.querySelector('[data-sort-act="add-group"]');
        if (btn) btn.click();
      } else if (ev.key === 'Enter' && ev.target && ev.target.id === 'ai-sort-freq-focus') {
        ev.preventDefault();
        if (STATE.panelMode === 'frequent') _renderFrequentList();
      }
    });

    // Drag-and-drop word chips across group cards
    root.addEventListener('dragstart', function (ev) {
      var chip = ev.target.closest('.ai-sort-word-chip');
      if (!chip) return;
      STATE.dragKey = chip.getAttribute('data-key') || '';
      STATE.dragFromGroupId = chip.getAttribute('data-group-id') || '';
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', STATE.dragKey);
      }
    });

    root.addEventListener('dragover', function (ev) {
      var card = ev.target.closest('[data-group-id].ai-sort-group-card, #ai-sort-ungrouped');
      if (!card || !STATE.dragKey) return;
      ev.preventDefault();
      card.classList.add('is-drop-target');
    });

    root.addEventListener('dragleave', function (ev) {
      var card = ev.target.closest('[data-group-id].ai-sort-group-card, #ai-sort-ungrouped');
      if (card && !card.contains(ev.relatedTarget)) card.classList.remove('is-drop-target');
    });

    root.addEventListener('drop', function (ev) {
      var card = ev.target.closest('[data-group-id].ai-sort-group-card, #ai-sort-ungrouped');
      if (!card || !STATE.dragKey || !STATE.result) return;
      ev.preventDefault();
      card.classList.remove('is-drop-target');
      var targetId = card.id === 'ai-sort-ungrouped' ? '__ungrouped__' : card.getAttribute('data-group-id');
      if (targetId && targetId !== STATE.dragFromGroupId) {
        STATE.result = _engine().moveWord(STATE.result, STATE.dragKey, STATE.dragFromGroupId, targetId);
        _renderGroups();
      }
      STATE.dragKey = '';
      STATE.dragFromGroupId = '';
    });
  }

  function open() {
    if (!_isFeatureEnabled()) return;
    var b = _bridge();
    if (!b || !b.S || b.S.typeKey !== 'wordbanks') return;
    var ov = $('ai-sort-bg');
    if (!ov) return;

    _bindEvents();
    _updateScopeCounts();
    _syncControlsFromPrefs();
    _populateModels();

    ov.classList.remove('hidden');
    ov.hidden = false;
    _updateApplySummary();
  }

  function close() {
    var ov = $('ai-sort-bg');
    if (!ov) return;
    ov.classList.add('hidden');
    if (STATE.abortCtrl) STATE.abortCtrl.abort();
  }

  if (global.DevFeatures && typeof global.DevFeatures.onChange === 'function') {
    global.DevFeatures.onChange(function (st) {
      var enabled = Boolean(st && st.showDevFeatures && st.features && st.features.aiWordSorting !== false);
      var btn = $('ai-word-sort-btn');
      var b = _bridge();
      if (btn) {
        var loaded = b && b.S && Array.isArray(b.S.files) && b.S.files.some(function (f) { return f && f.status === 'loaded'; });
        btn.style.display = (enabled && b && b.S && b.S.typeKey === 'wordbanks' && loaded) ? '' : 'none';
      }
      if (!enabled) close();
    });
  }

  global.MdbAiWordSortModal = {
    open: open,
    close: close
  };
})(typeof window !== 'undefined' ? window : globalThis);
