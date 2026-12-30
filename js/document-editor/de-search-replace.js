/**
 * DeSearchReplace — Custom Light Neobrutalist Search & Replace controller
 * for Document Editor (replaces default Monaco Ctrl+F / Ctrl+H).
 *
 * Targets mdEditor, cssEditor, and scriptEditor with scope selection,
 * customizable regex options, live Monaco decorations, grouped results list,
 * atomic Replace All, and interactive Regex Helper integration.
 */
(function (global) {
  'use strict';

  const HISTORY_KEY = 'cmt-de-sr-history';
  const MAX_HISTORY = 15;
  const MAX_MATCHES = 5000;
  const SEARCH_DEBOUNCE_MS = 120;

  const state = {
    isOpen: false,
    activeTab: 'search', // 'search' | 'results' | 'helper'
    scope: 'active',     // 'active' | 'md' | 'css' | 'script' | 'all'
    focusedEditor: 'md', // 'md' | 'css' | 'script'
    query: '',
    replaceText: '',
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    multiline: true,
    dotAll: false,
    inSelection: false,
    wrapAround: true,
    preserveCase: false,
    matches: [],         // [{ editorKey, startOffset, endOffset, range, text, line, col, snippetBefore, snippetAfter }]
    activeIndex: -1,
    truncated: false,
    regexError: '',
    selectionRanges: {}, // { md: Range, css: Range, script: Range }
    historyFind: [],
    historyReplace: []
  };

  let _decorations = { md: [], css: [], script: [] };
  let _searchTimer = null;
  let _rafId = null;
  let _bound = false;
  let _modelListeners = new WeakSet();

  function _tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof global.t === 'function') {
        const v = global.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.find)) state.historyFind = parsed.find.slice(0, MAX_HISTORY);
      if (Array.isArray(parsed.replace)) state.historyReplace = parsed.replace.slice(0, MAX_HISTORY);
    } catch (_) {}
  }

  function _saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify({
        find: state.historyFind.slice(0, MAX_HISTORY),
        replace: state.historyReplace.slice(0, MAX_HISTORY)
      }));
    } catch (_) {}
  }

  function _pushHistory(list, value) {
    if (!value) return;
    const idx = list.indexOf(value);
    if (idx !== -1) list.splice(idx, 1);
    list.unshift(value);
    if (list.length > MAX_HISTORY) list.length = MAX_HISTORY;
    _saveHistory();
    _syncHistoryDatalists();
  }

  function _getModalEl() {
    return document.getElementById('de-search-replace-modal');
  }

  function _q(selector) {
    const ov = _getModalEl();
    if (ov) {
      const el = ov.querySelector(selector);
      if (el) return el;
    }
    return document.querySelector(selector);
  }

  function _getEditorByKey(key) {
    if (key === 'md') return global.mdEditor || (typeof mdEditor !== 'undefined' ? mdEditor : null);
    if (key === 'css') return global.cssEditor || (typeof cssEditor !== 'undefined' ? cssEditor : null);
    if (key === 'script') return global.scriptEditor || (typeof scriptEditor !== 'undefined' ? scriptEditor : null);
    return null;
  }

  function _ensureEditorIfRequested(key) {
    if (key === 'css' && !_getEditorByKey('css') && typeof global.deEnsureCssEditor === 'function') {
      global.deEnsureCssEditor();
    } else if (key === 'script' && !_getEditorByKey('script') && typeof global.deEnsureScriptEditor === 'function') {
      global.deEnsureScriptEditor();
    }
  }

  function _editorLabel(key) {
    if (key === 'css') return _tr('deSrScopeCss', 'CSS');
    if (key === 'script') return _tr('deSrScopeScript', 'Script');
    return _tr('deSrScopeDoc', 'Document');
  }

  function _getTargetKeys() {
    if (state.scope === 'all') {
      return ['md', 'css', 'script'].filter(k => !!_getEditorByKey(k));
    }
    if (state.scope === 'md' || state.scope === 'css' || state.scope === 'script') {
      _ensureEditorIfRequested(state.scope);
      return _getEditorByKey(state.scope) ? [state.scope] : [];
    }
    const fk = _getEditorByKey(state.focusedEditor) ? state.focusedEditor : 'md';
    return _getEditorByKey(fk) ? [fk] : [];
  }

  function _bindModelChangeListener(ed) {
    if (!ed || typeof ed.onDidChangeModelContent !== 'function') return;
    if (_modelListeners.has(ed)) return;
    _modelListeners.add(ed);
    ed.onDidChangeModelContent(() => {
      if (state.isOpen && state.query) {
        _scheduleSearch();
      }
    });
  }

  function _escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function _buildRegExp() {
    if (!state.query) return { regex: null, error: '' };
    let source = state.regex ? state.query : _escapeRegex(state.query);
    if (state.wholeWord) {
      source = '\\b(?:' + source + ')\\b';
    }
    let flags = 'g';
    if (!state.caseSensitive) flags += 'i';
    if (state.regex && state.multiline) flags += 'm';
    if (state.regex && state.dotAll) flags += 's';
    try {
      return { regex: new RegExp(source, flags), error: '' };
    } catch (err) {
      return { regex: null, error: err && err.message ? err.message : String(err) };
    }
  }

  function _decodeReplaceEscapes(str) {
    if (!state.regex) return str;
    return String(str)
      .replace(/\\\\/g, '\u0000BS\u0000')
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\u0000BS\u0000/g, '\\');
  }

  function _applyPreserveCase(original, replacement) {
    if (!state.preserveCase || !original) return replacement;
    if (original === original.toUpperCase() && original !== original.toLowerCase()) {
      return replacement.toUpperCase();
    }
    if (original === original.toLowerCase()) {
      return replacement.toLowerCase();
    }
    const first = original.charAt(0);
    if (first === first.toUpperCase() && original.slice(1) === original.slice(1).toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1).toLowerCase();
    }
    return replacement;
  }

  function _computeReplacement(matchText, re) {
    const template = _decodeReplaceEscapes(state.replaceText);
    let out = template;
    if (state.regex && re) {
      try {
        const singleFlags = re.flags.replace('g', '');
        const singleRe = new RegExp(re.source, singleFlags);
        out = matchText.replace(singleRe, template);
      } catch (_) {
        out = template;
      }
    }
    return _applyPreserveCase(matchText, out);
  }

  function _clearAllDecorations() {
    ['md', 'css', 'script'].forEach(k => {
      const ed = _getEditorByKey(k);
      if (ed && _decorations[k].length) {
        try { _decorations[k] = ed.deltaDecorations(_decorations[k], []); } catch (_) {}
      } else {
        _decorations[k] = [];
      }
    });
  }

  function _applyDecorations() {
    if (_rafId) cancelAnimationFrame(_rafId);
    _rafId = requestAnimationFrame(() => {
      _rafId = null;
      const byEditor = { md: [], css: [], script: [] };
      const activeMatch = state.activeIndex >= 0 ? state.matches[state.activeIndex] : null;

      for (let i = 0; i < state.matches.length; i++) {
        const m = state.matches[i];
        const isActive = activeMatch && m === activeMatch;
        byEditor[m.editorKey].push({
          range: m.range,
          options: {
            inlineClassName: isActive ? 'de-sr-match-active' : 'de-sr-match-hl',
            stickiness: 1
          }
        });
      }

      ['md', 'css', 'script'].forEach(k => {
        const ed = _getEditorByKey(k);
        if (!ed) return;
        try {
          _decorations[k] = ed.deltaDecorations(_decorations[k], byEditor[k]);
        } catch (_) {}
      });
    });
  }

  function _scheduleSearch() {
    if (_searchTimer) clearTimeout(_searchTimer);
    _searchTimer = setTimeout(() => {
      _searchTimer = null;
      runSearch({ preserveActive: true });
    }, SEARCH_DEBOUNCE_MS);
  }

  function _makeSnippet(text, startOff, endOff) {
    const lineStart = text.lastIndexOf('\n', startOff - 1) + 1;
    let lineEnd = text.indexOf('\n', endOff);
    if (lineEnd === -1) lineEnd = text.length;
    const before = text.slice(Math.max(lineStart, startOff - 28), startOff);
    const after = text.slice(endOff, Math.min(lineEnd, endOff + 40));
    return {
      before: (startOff - 28 > lineStart ? '...' : '') + before,
      after: after + (endOff + 40 < lineEnd ? '...' : '')
    };
  }

  function runSearch(opts) {
    const options = opts || {};
    const { regex, error } = _buildRegExp();
    state.regexError = error;
    state.matches = [];
    state.truncated = false;

    if (!regex || !state.query) {
      state.activeIndex = -1;
      _clearAllDecorations();
      _syncUI();
      return;
    }

    const prevMatch = options.preserveActive && state.activeIndex >= 0 ? state.matches[state.activeIndex] : null;
    const targetKeys = _getTargetKeys();
    const results = [];

    for (let t = 0; t < targetKeys.length; t++) {
      const key = targetKeys[t];
      const ed = _getEditorByKey(key);
      if (!ed) continue;
      _bindModelChangeListener(ed);
      const model = ed.getModel();
      if (!model) continue;

      const text = model.getValue();
      let minOff = 0;
      let maxOff = text.length;
      if (state.inSelection && state.selectionRanges[key]) {
        const sr = state.selectionRanges[key];
        minOff = model.getOffsetAt({ lineNumber: sr.startLineNumber, column: sr.startColumn });
        maxOff = model.getOffsetAt({ lineNumber: sr.endLineNumber, column: sr.endColumn });
      }

      const slice = text.slice(minOff, maxOff);
      regex.lastIndex = 0;
      let m;
      while ((m = regex.exec(slice)) !== null) {
        if (results.length >= MAX_MATCHES) {
          state.truncated = true;
          break;
        }
        const sOff = minOff + m.index;
        const eOff = sOff + m[0].length;
        const sPos = model.getPositionAt(sOff);
        const ePos = model.getPositionAt(eOff);
        const snip = _makeSnippet(text, sOff, eOff);
        results.push({
          editorKey: key,
          startOffset: sOff,
          endOffset: eOff,
          range: new global.monaco.Range(sPos.lineNumber, sPos.column, ePos.lineNumber, ePos.column),
          text: m[0],
          line: sPos.lineNumber,
          col: sPos.column,
          snippetBefore: snip.before,
          snippetAfter: snip.after
        });
        if (m[0].length === 0) regex.lastIndex++;
      }
      if (state.truncated) break;
    }

    state.matches = results;
    if (results.length === 0) {
      state.activeIndex = -1;
    } else if (prevMatch) {
      const idx = results.findIndex(r => r.editorKey === prevMatch.editorKey && r.startOffset === prevMatch.startOffset);
      state.activeIndex = idx >= 0 ? idx : 0;
    } else {
      state.activeIndex = 0;
    }

    _applyDecorations();
    _syncUI();
    if (global.DeSearchRegexHelper && typeof global.DeSearchRegexHelper.syncPattern === 'function' && state.regex) {
      global.DeSearchRegexHelper.syncPattern(state.query);
    }
  }

  function _revealMatch(index) {
    if (index < 0 || index >= state.matches.length) return;
    state.activeIndex = index;
    const m = state.matches[index];
    const ed = _getEditorByKey(m.editorKey);
    if (ed) {
      try {
        ed.setSelection(m.range);
        ed.revealRangeInCenter(m.range);
      } catch (_) {}
    }
    _applyDecorations();
    _syncCountAndActiveResult();
  }

  function step(delta) {
    if (!state.isOpen && state.query) {
      open({ mode: 'find' });
      return;
    }
    if (!state.matches.length) {
      runSearch();
      if (!state.matches.length) return;
    }
    const len = state.matches.length;
    let next = state.activeIndex + delta;
    if (next >= len) next = state.wrapAround ? 0 : len - 1;
    if (next < 0) next = state.wrapAround ? len - 1 : 0;
    _pushHistory(state.historyFind, state.query);
    _revealMatch(next);
  }

  function replaceCurrent() {
    if (!state.matches.length) {
      runSearch();
      if (!state.matches.length) return;
    }
    if (state.activeIndex < 0) state.activeIndex = 0;
    const m = state.matches[state.activeIndex];
    const ed = _getEditorByKey(m.editorKey);
    if (!ed) return;
    const { regex } = _buildRegExp();
    const replacement = _computeReplacement(m.text, regex);

    _pushHistory(state.historyFind, state.query);
    _pushHistory(state.historyReplace, state.replaceText);

    ed.executeEdits('de-search-replace', [{ range: m.range, text: replacement }]);
    const keepIdx = state.activeIndex;
    runSearch();
    if (state.matches.length > 0) {
      _revealMatch(Math.min(keepIdx, state.matches.length - 1));
    }
  }

  function replaceAll() {
    if (!state.query) return;
    runSearch();
    if (!state.matches.length) {
      _toast(_tr('deSrNoMatchesToast', 'No matches to replace.'));
      return;
    }

    const { regex } = _buildRegExp();
    const byEditor = {};
    for (let i = 0; i < state.matches.length; i++) {
      const m = state.matches[i];
      if (!byEditor[m.editorKey]) byEditor[m.editorKey] = [];
      byEditor[m.editorKey].push({
        range: m.range,
        text: _computeReplacement(m.text, regex)
      });
    }

    let total = 0;
    Object.keys(byEditor).forEach(key => {
      const ed = _getEditorByKey(key);
      if (!ed) return;
      const edits = byEditor[key];
      ed.pushUndoStop();
      ed.executeEdits('de-search-replace-all', edits);
      ed.pushUndoStop();
      total += edits.length;
    });

    _pushHistory(state.historyFind, state.query);
    _pushHistory(state.historyReplace, state.replaceText);
    runSearch();
    _toast(_tr('deSrReplacedAllToast', 'Replaced {count} match(es).').replace('{count}', String(total)));
  }

  function selectAllMatches() {
    if (!state.matches.length) return;
    const targetKey = _getTargetKeys()[0] || state.focusedEditor || 'md';
    const ed = _getEditorByKey(targetKey);
    if (!ed) return;
    const selections = state.matches
      .filter(m => m.editorKey === targetKey)
      .map(m => ({
        selectionStartLineNumber: m.range.startLineNumber,
        selectionStartColumn: m.range.startColumn,
        positionLineNumber: m.range.endLineNumber,
        positionColumn: m.range.endColumn
      }));
    if (!selections.length) return;
    try {
      ed.setSelections(selections);
      ed.focus();
      _toast(_tr('deSrSelectedCountToast', 'Selected {count} match(es).').replace('{count}', String(selections.length)));
    } catch (_) {}
  }

  function copyAllMatches() {
    if (!state.matches.length) return;
    const out = state.matches.map(m => m.text).join('\n');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(out)
        .then(() => _toast(_tr('deSrCopiedToast', 'Copied {count} match(es).').replace('{count}', String(state.matches.length))))
        .catch(() => _toast(_tr('deSrCopyFailedToast', 'Could not copy matches.'), true));
    }
  }

  function _syncHistoryDatalists() {
    const fList = _q('#de-sr-history-find');
    if (fList) {
      fList.innerHTML = state.historyFind.map(v => '<option value="' + _esc(v) + '"></option>').join('');
    }
    const rList = _q('#de-sr-history-replace');
    if (rList) {
      rList.innerHTML = state.historyReplace.map(v => '<option value="' + _esc(v) + '"></option>').join('');
    }
  }

  function _syncCountAndActiveResult() {
    const countEl = _q('#de-sr-count');
    const badgeEl = _q('#de-sr-tab-results-badge');
    const total = state.matches.length;
    if (badgeEl) badgeEl.textContent = state.truncated ? total + '+' : String(total);
    if (countEl) {
      countEl.classList.remove('has-matches', 'no-matches');
      if (!state.query) {
        countEl.textContent = _tr('deSrCountIdle', '0 matches');
      } else if (state.regexError) {
        countEl.textContent = _tr('deSrCountError', 'Error');
        countEl.classList.add('no-matches');
      } else if (total === 0) {
        countEl.textContent = _tr('deSrCountNone', 'No results');
        countEl.classList.add('no-matches');
      } else {
        const cur = state.activeIndex >= 0 ? state.activeIndex + 1 : 0;
        countEl.textContent = cur + ' / ' + total + (state.truncated ? '+' : '');
        countEl.classList.add('has-matches');
      }
    }

    const listEl = _q('#de-sr-results-list');
    if (listEl) {
      listEl.querySelectorAll('.de-sr-result-item').forEach(btn => {
        const idx = parseInt(btn.getAttribute('data-sr-idx'), 10);
        btn.classList.toggle('is-active', idx === state.activeIndex);
      });
    }
  }

  function _renderResultsList() {
    const listEl = _q('#de-sr-results-list');
    if (!listEl) return;
    if (!state.matches.length) {
      listEl.innerHTML = '<div class="de-sr-empty">' +
        _esc(state.query ? _tr('deSrNoResults', 'No matching text found.') : _tr('deSrTypeToSearch', 'Type a search query to list matches.')) +
        '</div>';
      return;
    }

    const multiScope = state.scope === 'all';
    let html = '';
    let lastKey = null;
    const cap = Math.min(state.matches.length, 400);

    for (let i = 0; i < cap; i++) {
      const m = state.matches[i];
      if (multiScope && m.editorKey !== lastKey) {
        lastKey = m.editorKey;
        html += '<div class="de-sr-results-group">' + _esc(_editorLabel(lastKey)) + '</div>';
      }
      html +=
        '<button type="button" class="de-sr-result-item' + (i === state.activeIndex ? ' is-active' : '') + '" data-sr-idx="' + i + '">' +
          '<span class="de-sr-result-pos">L' + m.line + ':' + m.col + '</span>' +
          '<span class="de-sr-result-snippet">' +
            _esc(m.snippetBefore) +
            '<mark class="de-sr-result-match">' + _esc(m.text) + '</mark>' +
            _esc(m.snippetAfter) +
          '</span>' +
        '</button>';
    }

    if (state.matches.length > cap) {
      html += '<div class="de-sr-empty">' +
        _esc(_tr('deSrResultsCapped', 'Showing first {shown} of {total} matches.').replace('{shown}', String(cap)).replace('{total}', String(state.matches.length))) +
        '</div>';
    }
    listEl.innerHTML = html;
  }

  function _syncSubPreview() {
    const el = _q('#de-sr-sub-preview');
    if (!el) return;
    if (!state.regex || state.regexError || !state.matches.length || !state.replaceText) {
      el.hidden = true;
      return;
    }
    const sample = state.matches[state.activeIndex >= 0 ? state.activeIndex : 0];
    const { regex } = _buildRegExp();
    const out = _computeReplacement(sample.text, regex);
    el.hidden = false;
    el.innerHTML = '<strong>' + _esc(_tr('deSrPreviewLabel', 'Preview:')) + '</strong> ' +
      '<code>' + _esc(sample.text) + '</code> -&gt; <code>' + _esc(out) + '</code>';
  }

  function _syncUI() {
    _syncCountAndActiveResult();

    const findInput = _q('#de-sr-find-input');
    if (findInput) {
      findInput.classList.toggle('is-invalid', !!state.regexError);
      if (findInput.value !== state.query) findInput.value = state.query;
    }
    const repInput = _q('#de-sr-replace-input');
    if (repInput && repInput.value !== state.replaceText) {
      repInput.value = state.replaceText;
    }

    const alertEl = _q('#de-sr-alert');
    const alertMsg = _q('#de-sr-alert-msg');
    if (alertEl && alertMsg) {
      if (state.regexError) {
        alertEl.hidden = false;
        alertEl.classList.remove('is-warning');
        alertMsg.textContent = _tr('deSrInvalidRegex', 'Invalid regex: ') + state.regexError;
      } else if (state.truncated) {
        alertEl.hidden = false;
        alertEl.classList.add('is-warning');
        alertMsg.textContent = _tr('deSrTruncatedWarn', 'Showing first {cap} matches. Refine your search for more accurate results.').replace('{cap}', String(MAX_MATCHES));
      } else {
        alertEl.hidden = true;
      }
    }

    const flagMap = {
      caseSensitive: '[data-sr-flag="caseSensitive"]',
      wholeWord: '[data-sr-flag="wholeWord"]',
      regex: '[data-sr-flag="regex"]',
      multiline: '[data-sr-flag="multiline"]',
      dotAll: '[data-sr-flag="dotAll"]',
      inSelection: '[data-sr-flag="inSelection"]',
      wrapAround: '[data-sr-flag="wrapAround"]',
      preserveCase: '[data-sr-flag="preserveCase"]'
    };
    Object.keys(flagMap).forEach(k => {
      const btn = _q(flagMap[k]);
      if (!btn) return;
      btn.classList.toggle('is-active', !!state[k]);
      if (k === 'multiline' || k === 'dotAll') {
        btn.hidden = !state.regex;
      }
    });

    const ov = _getModalEl();
    if (ov) {
      ov.querySelectorAll('[data-sr-scope]').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-sr-scope') === state.scope);
      });
      ov.querySelectorAll('[data-sr-tab]').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-sr-tab') === state.activeTab);
      });
      ov.querySelectorAll('[data-sr-pane]').forEach(pane => {
        pane.hidden = pane.getAttribute('data-sr-pane') !== state.activeTab;
      });
    }

    const hasMatches = state.matches.length > 0 && !state.regexError;
    ['#de-sr-prev-btn', '#de-sr-next-btn', '#de-sr-replace-btn', '#de-sr-replace-all-btn', '#de-sr-select-all-btn', '#de-sr-copy-all-btn'].forEach(sel => {
      const b = _q(sel);
      if (b) b.disabled = !hasMatches;
    });

    _syncSubPreview();
    if (state.activeTab === 'results') {
      _renderResultsList();
    }
  }

  function _bindDOMOnce() {
    if (_bound) return;
    const ov = _getModalEl();
    if (!ov) return;
    _bound = true;

    _loadHistory();
    _syncHistoryDatalists();

    // Populate quick presets
    const presetWrap = _q('#de-sr-presets-list');
    if (presetWrap && global.DeSearchRegexHelper) {
      const presets = global.DeSearchRegexHelper.getQuickPresets();
      presetWrap.innerHTML = presets.map((p, i) =>
        '<button type="button" class="de-sr-preset-chip" data-sr-preset="' + i + '">' +
          _esc(_tr(p.labelKey, p.fallback)) +
        '</button>'
      ).join('');
    }

    // Mount regex helper
    const rhHost = _q('#de-sr-regex-helper-host');
    if (rhHost && global.DeSearchRegexHelper) {
      global.DeSearchRegexHelper.mount(rhHost, {
        onInsert: function (payload) {
          state.query = payload.find || '';
          if (payload.replace !== null && payload.replace !== undefined) {
            state.replaceText = payload.replace;
          }
          if (payload.flags) {
            if (payload.flags.regex !== undefined) state.regex = !!payload.flags.regex;
            if (payload.flags.m !== undefined) state.multiline = !!payload.flags.m;
            if (payload.flags.s !== undefined) state.dotAll = !!payload.flags.s;
          }
          state.activeTab = 'search';
          runSearch();
          const fi = _q('#de-sr-find-input');
          if (fi) { fi.focus(); fi.select(); }
        }
      });
    }

    ov.addEventListener('click', (e) => {
      if (e.target === ov && ov.getAttribute('data-sp-mode') === 'modal') {
        close();
        return;
      }
      if (e.target.closest('#de-sr-close-btn')) { close(); return; }

      const tabBtn = e.target.closest('[data-sr-tab]');
      if (tabBtn) {
        state.activeTab = tabBtn.getAttribute('data-sr-tab') || 'search';
        _syncUI();
        if (state.activeTab === 'results') _renderResultsList();
        return;
      }

      const scopeBtn = e.target.closest('[data-sr-scope]');
      if (scopeBtn) {
        state.scope = scopeBtn.getAttribute('data-sr-scope') || 'active';
        runSearch();
        return;
      }

      const flagBtn = e.target.closest('[data-sr-flag]');
      if (flagBtn) {
        const key = flagBtn.getAttribute('data-sr-flag');
        if (key && key in state) {
          state[key] = !state[key];
          runSearch();
        }
        return;
      }

      const presetBtn = e.target.closest('[data-sr-preset]');
      if (presetBtn && global.DeSearchRegexHelper) {
        const idx = parseInt(presetBtn.getAttribute('data-sr-preset'), 10);
        const p = global.DeSearchRegexHelper.getQuickPresets()[idx];
        if (p) {
          state.query = p.find;
          if (p.replace !== null && p.replace !== undefined) state.replaceText = p.replace;
          if (p.flags) {
            state.regex = !!p.flags.regex;
            if (p.flags.m !== undefined) state.multiline = !!p.flags.m;
          }
          runSearch();
        }
        return;
      }

      const resBtn = e.target.closest('[data-sr-idx]');
      if (resBtn) {
        const idx = parseInt(resBtn.getAttribute('data-sr-idx'), 10);
        _revealMatch(idx);
        return;
      }

      if (e.target.closest('#de-sr-prev-btn')) { step(-1); return; }
      if (e.target.closest('#de-sr-next-btn')) { step(1); return; }
      if (e.target.closest('#de-sr-replace-btn')) { replaceCurrent(); return; }
      if (e.target.closest('#de-sr-replace-all-btn')) { replaceAll(); return; }
      if (e.target.closest('#de-sr-select-all-btn')) { selectAllMatches(); return; }
      if (e.target.closest('#de-sr-copy-all-btn')) { copyAllMatches(); return; }
      if (e.target.closest('#de-sr-clear-history-btn')) {
        state.historyFind = [];
        state.historyReplace = [];
        _saveHistory();
        _syncHistoryDatalists();
        _toast(_tr('deSrHistoryCleared', 'Search history cleared.'));
      }
    });

    ov.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'de-sr-find-input') {
        state.query = e.target.value;
        _scheduleSearch();
      } else if (e.target && e.target.id === 'de-sr-replace-input') {
        state.replaceText = e.target.value;
        _syncSubPreview();
      }
    });

    ov.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if (e.key === 'Enter' && e.target && e.target.id === 'de-sr-find-input') {
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Enter' && e.target && e.target.id === 'de-sr-replace-input') {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) replaceAll();
        else replaceCurrent();
      } else if (e.key === 'F3') {
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
      }
    });
  }

  function setFocusedEditor(key) {
    if (key === 'md' || key === 'css' || key === 'script') {
      state.focusedEditor = key;
    }
  }

  function open(opts) {
    const options = opts || {};
    _bindDOMOnce();
    const ov = _getModalEl();
    if (!ov) return;

    if (options.editor === 'md' || options.editor === 'css' || options.editor === 'script') {
      state.focusedEditor = options.editor;
    }

    const activeEd = _getEditorByKey(state.focusedEditor) || _getEditorByKey('md');
    if (activeEd) {
      _bindModelChangeListener(activeEd);
      const sel = activeEd.getSelection();
      if (sel && !sel.isEmpty()) {
        const model = activeEd.getModel();
        if (model) {
          const selText = model.getValueInRange(sel);
          if (selText.indexOf('\n') !== -1) {
            state.inSelection = true;
            state.selectionRanges[state.focusedEditor] = sel;
          } else if (selText && options.prefillSelection !== false) {
            state.query = selText;
            state.inSelection = false;
          }
        }
      } else {
        state.inSelection = false;
      }
    }

    state.isOpen = true;
    state.activeTab = options.tab || 'search';
    ov.hidden = false;
    _syncUI();
    runSearch();

    setTimeout(() => {
      const targetSel = options.mode === 'replace' ? '#de-sr-replace-input' : '#de-sr-find-input';
      const input = _q(targetSel);
      if (input) {
        input.focus();
        input.select();
      }
    }, 30);
  }

  function close() {
    state.isOpen = false;
    const ov = _getModalEl();
    if (ov) ov.hidden = true;
    _clearAllDecorations();
  }

  // Fallback capture listener so Ctrl+F / Ctrl+H / F3 always route cleanly
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) {
      const inDocEditor = e.target && (
        e.target.closest('#md-editor-container') ||
        e.target.closest('#css-editor-container') ||
        e.target.closest('#script-editor-container') ||
        e.target.closest('#de-search-replace-modal')
      );
      if (inDocEditor) {
        e.preventDefault();
        e.stopPropagation();
        open({ mode: 'find' });
      }
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
      const inDocEditor = e.target && (
        e.target.closest('#md-editor-container') ||
        e.target.closest('#css-editor-container') ||
        e.target.closest('#script-editor-container') ||
        e.target.closest('#de-search-replace-modal')
      );
      if (inDocEditor) {
        e.preventDefault();
        e.stopPropagation();
        open({ mode: 'replace' });
      }
    }
  }, true);

  global.DeSearchReplace = {
    open: open,
    close: close,
    step: step,
    runSearch: runSearch,
    replaceCurrent: replaceCurrent,
    replaceAll: replaceAll,
    selectAllMatches: selectAllMatches,
    copyAllMatches: copyAllMatches,
    setFocusedEditor: setFocusedEditor,
    getState: function () { return Object.assign({}, state); }
  };
})(window);
