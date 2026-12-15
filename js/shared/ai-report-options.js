/**
 * js/shared/ai-report-options.js
 * Shared Focus Pills & File-Persisted Custom Questions bar for AI Reports
 * (Board Vocab Search, Board Distant Reading, Participation Tracker, Grade Sheet).
 * Persists custom questions per tool in user/ai-report-questions.json (with localStorage fallback).
 */
(function (global) {
  'use strict';

  var FILE_TARGET = 'user';
  var FILE_NAME = 'ai-report-questions.json';
  var STORAGE_KEY = 'cmt_ai_report_questions_v1';
  var CHANNEL_NAME = 'cmt_ai_report_questions';

  var _cache = null;
  var _loadPromise = null;
  var _selectedFocusByTool = {};
  var _mountsByContainer = new WeakMap();
  var _channel = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel(CHANNEL_NAME) : null;

  function _t(key, fallback) {
    if (typeof global.t === 'function') {
      var v = global.t(key);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v2 = global.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback || key;
  }

  function _getDesktop() {
    return global.Desktop || null;
  }

  function _sanitizeMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      var arr = raw[k];
      if (!Array.isArray(arr)) return;
      var seen = {};
      var cleaned = [];
      arr.forEach(function (q) {
        var s = String(q == null ? '' : q).replace(/\s+/g, ' ').trim();
        if (!s || s.length > 260) return;
        var norm = s.toLowerCase();
        if (seen[norm]) return;
        seen[norm] = true;
        cleaned.push(s);
      });
      if (cleaned.length) out[k] = cleaned.slice(0, 30);
    });
    return out;
  }

  async function loadAllQuestions(forceReload) {
    if (_cache && !forceReload) return _cache;
    if (_loadPromise && !forceReload) return _loadPromise;

    _loadPromise = (async function () {
      var parsed = null;
      var dt = _getDesktop();
      if (dt && typeof dt.readText === 'function') {
        try {
          var res = await dt.readText(FILE_TARGET, FILE_NAME);
          var txt = typeof res === 'string' ? res : (res && typeof res.content === 'string' ? res.content : '');
          if (txt && txt.trim()) {
            parsed = JSON.parse(txt);
          }
        } catch (_) {}
      }
      if (!parsed && typeof localStorage !== 'undefined') {
        try {
          var ls = localStorage.getItem(STORAGE_KEY);
          if (ls) parsed = JSON.parse(ls);
        } catch (_) {}
      }
      _cache = _sanitizeMap(parsed);
      _loadPromise = null;
      return _cache;
    })();

    return _loadPromise;
  }

  async function _persistAllQuestions(map) {
    _cache = _sanitizeMap(map);
    var dt = _getDesktop();
    if (dt && typeof dt.saveJson === 'function') {
      try {
        await dt.saveJson(FILE_TARGET, FILE_NAME, _cache);
      } catch (e) {
        console.warn('[AiReportOptions] Failed to save user/ai-report-questions.json:', e);
      }
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(_cache));
      } catch (_) {}
    }
    if (_channel) {
      try {
        _channel.postMessage({ type: 'questions-updated', timestamp: Date.now() });
      } catch (_) {}
    }
    return _cache;
  }

  async function getQuestions(toolKey) {
    var all = await loadAllQuestions(false);
    return Array.isArray(all[toolKey]) ? all[toolKey].slice() : [];
  }

  async function addQuestion(toolKey, questionText) {
    var clean = String(questionText == null ? '' : questionText).replace(/\s+/g, ' ').trim();
    if (!clean || !toolKey) return await getQuestions(toolKey);
    if (clean.length > 260) clean = clean.slice(0, 260);
    var all = await loadAllQuestions(false);
    var list = Array.isArray(all[toolKey]) ? all[toolKey].slice() : [];
    var norm = clean.toLowerCase();
    list = list.filter(function (item) { return item.toLowerCase() !== norm; });
    list.unshift(clean);
    if (list.length > 30) list = list.slice(0, 30);
    all[toolKey] = list;
    await _persistAllQuestions(all);
    return list;
  }

  async function removeQuestion(toolKey, questionText) {
    if (!toolKey || !questionText) return await getQuestions(toolKey);
    var all = await loadAllQuestions(false);
    var list = Array.isArray(all[toolKey]) ? all[toolKey].slice() : [];
    var norm = String(questionText).trim().toLowerCase();
    all[toolKey] = list.filter(function (item) { return item.toLowerCase() !== norm; });
    await _persistAllQuestions(all);
    return all[toolKey];
  }

  function getSelectedFocusIds(toolKey, focusOptions) {
    var sel = _selectedFocusByTool[toolKey];
    if (Array.isArray(sel) && sel.length) return sel.slice();
    if (Array.isArray(focusOptions) && focusOptions.length) {
      return focusOptions.map(function (o) { return o.id; });
    }
    return [];
  }

  function _renderSavedQuestions(wrapEl, toolKey, questions, state) {
    if (!wrapEl) return;
    wrapEl.innerHTML = '';
    if (!questions || !questions.length) {
      wrapEl.classList.add('hidden');
      return;
    }
    wrapEl.classList.remove('hidden');

    var lbl = document.createElement('span');
    lbl.className = 'ai-opt-label';
    lbl.textContent = _t('aiOptSavedQuestions', 'Saved:');
    wrapEl.appendChild(lbl);

    var listEl = document.createElement('div');
    listEl.className = 'ai-opt-pills';

    questions.forEach(function (qText) {
      var chip = document.createElement('div');
      chip.className = 'ai-opt-question-chip';
      if (state.activeQuestion && state.activeQuestion.toLowerCase() === qText.toLowerCase()) {
        chip.classList.add('is-active');
      }

      var askBtn = document.createElement('button');
      askBtn.type = 'button';
      askBtn.className = 'ai-opt-question-btn';
      askBtn.textContent = qText;
      askBtn.title = qText;
      askBtn.addEventListener('click', function () {
        if (state.isBusy) return;
        state.activeQuestion = qText;
        if (state.inputEl) state.inputEl.value = qText;
        _renderSavedQuestions(wrapEl, toolKey, state.questions, state);
        if (typeof state.onAskQuestion === 'function') {
          state.onAskQuestion(qText, getSelectedFocusIds(toolKey, state.focusOptions));
        }
      });

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ai-opt-pill-del';
      delBtn.setAttribute('aria-label', _t('aiOptRemoveQuestion', 'Remove saved question'));
      delBtn.title = _t('aiOptRemoveQuestion', 'Remove saved question');
      var delImg = document.createElement('img');
      delImg.src = state.iconBase + 'close.svg';
      delImg.className = 'btn-icon-xs';
      delImg.alt = '';
      delBtn.appendChild(delImg);
      delBtn.addEventListener('click', async function (e) {
        e.stopPropagation();
        if (state.isBusy) return;
        state.questions = await removeQuestion(toolKey, qText);
        if (state.activeQuestion && state.activeQuestion.toLowerCase() === qText.toLowerCase()) {
          state.activeQuestion = '';
        }
        _renderSavedQuestions(wrapEl, toolKey, state.questions, state);
      });

      chip.appendChild(askBtn);
      chip.appendChild(delBtn);
      listEl.appendChild(chip);
    });

    wrapEl.appendChild(listEl);
  }

  /**
   * Mounts the Focus Pills + Custom Question bar into containerEl.
   * config: {
   *   toolKey: string,
   *   focusOptions: [{ id: string, label: string, labelKey?: string }],
   *   onGenerate: function(focusIds),
   *   onAskQuestion: function(questionText, focusIds),
   *   showGenerateButton?: boolean (default true),
   *   iconBase?: string (default '../assets/icons/')
   * }
   */
  async function mount(containerEl, config) {
    if (!containerEl || !config || !config.toolKey) return;
    var toolKey = config.toolKey;
    var focusOptions = Array.isArray(config.focusOptions) ? config.focusOptions : [];
    var iconBase = config.iconBase || '../assets/icons/';
    var showGenBtn = config.showGenerateButton !== false;

    if (!Array.isArray(_selectedFocusByTool[toolKey]) || !_selectedFocusByTool[toolKey].length) {
      _selectedFocusByTool[toolKey] = focusOptions.map(function (o) { return o.id; });
    }

    var state = {
      toolKey: toolKey,
      focusOptions: focusOptions,
      onGenerate: config.onGenerate,
      onAskQuestion: config.onAskQuestion,
      iconBase: iconBase,
      isBusy: false,
      activeQuestion: '',
      questions: [],
      inputEl: null,
      genBtn: null,
      askBtn: null,
      savedWrapEl: null
    };

    containerEl.innerHTML = '';
    containerEl.classList.add('ai-opt-bar');

    if (global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      var warnWrap = document.createElement('div');
      warnWrap.className = 'ai-opt-warn-wrap';
      containerEl.appendChild(warnWrap);
      global.AiWarningBanner.mount(warnWrap, { taskId: 'ai-report', compact: true });
    }

    // Row 1: Focus Pills + Generate Button
    if (focusOptions.length) {
      var focusRow = document.createElement('div');
      focusRow.className = 'ai-opt-row';

      var focusLbl = document.createElement('span');
      focusLbl.className = 'ai-opt-label';
      focusLbl.textContent = _t('aiOptFocusLabel', 'Focus:');
      focusRow.appendChild(focusLbl);

      var pillsWrap = document.createElement('div');
      pillsWrap.className = 'ai-opt-pills';

      focusOptions.forEach(function (opt) {
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'ai-opt-pill';
        pill.dataset.focusId = opt.id;
        var isActive = _selectedFocusByTool[toolKey].indexOf(opt.id) !== -1;
        pill.classList.toggle('is-active', isActive);
        pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        pill.textContent = opt.labelKey ? _t(opt.labelKey, opt.label) : opt.label;
        pill.addEventListener('click', function () {
          if (state.isBusy) return;
          var current = _selectedFocusByTool[toolKey] || [];
          var idx = current.indexOf(opt.id);
          if (idx !== -1) {
            if (current.length <= 1) return; // keep at least 1 focus pill active
            current.splice(idx, 1);
          } else {
            current.push(opt.id);
          }
          _selectedFocusByTool[toolKey] = current;
          var nowActive = current.indexOf(opt.id) !== -1;
          pill.classList.toggle('is-active', nowActive);
          pill.setAttribute('aria-pressed', nowActive ? 'true' : 'false');
        });
        pillsWrap.appendChild(pill);
      });
      focusRow.appendChild(pillsWrap);

      if (showGenBtn) {
        var genBtn = document.createElement('button');
        genBtn.type = 'button';
        genBtn.className = 'ai-opt-gen-btn';
        var genImg = document.createElement('img');
        genImg.src = iconBase + 'sparkles.svg';
        genImg.className = 'btn-icon-sm';
        genImg.alt = '';
        var genSpan = document.createElement('span');
        genSpan.textContent = _t('aiOptGenerateBtn', 'Generate');
        genBtn.appendChild(genImg);
        genBtn.appendChild(genSpan);
        genBtn.addEventListener('click', function () {
          if (state.isBusy) return;
          state.activeQuestion = '';
          _renderSavedQuestions(state.savedWrapEl, toolKey, state.questions, state);
          if (typeof state.onGenerate === 'function') {
            state.onGenerate(getSelectedFocusIds(toolKey, focusOptions));
          }
        });
        state.genBtn = genBtn;
        focusRow.appendChild(genBtn);
      }

      containerEl.appendChild(focusRow);
    }

    // Row 2: Custom Question Input + Ask Button
    var qRow = document.createElement('div');
    qRow.className = 'ai-opt-row ai-opt-question-input-row';

    var inputWrap = document.createElement('div');
    inputWrap.className = 'ai-opt-input-wrap';

    var inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.className = 'ai-opt-input';
    inputEl.maxLength = 260;
    inputEl.placeholder = _t('aiOptAskPlaceholder', 'Ask a custom question about this data...');
    inputEl.setAttribute('aria-label', _t('aiOptAskPlaceholder', 'Ask a custom question about this data...'));
    state.inputEl = inputEl;

    var askBtn = document.createElement('button');
    askBtn.type = 'button';
    askBtn.className = 'ai-opt-ask-btn';
    var askImg = document.createElement('img');
    askImg.src = iconBase + 'sparkles.svg';
    askImg.className = 'btn-icon-sm';
    askImg.alt = '';
    var askSpan = document.createElement('span');
    askSpan.textContent = _t('aiOptAskBtn', 'Ask');
    askBtn.appendChild(askImg);
    askBtn.appendChild(askSpan);
    state.askBtn = askBtn;

    async function _submitQuestion() {
      if (state.isBusy) return;
      var q = String(inputEl.value || '').replace(/\s+/g, ' ').trim();
      if (!q) {
        inputEl.focus();
        return;
      }
      state.activeQuestion = q;
      state.questions = await addQuestion(toolKey, q);
      _renderSavedQuestions(state.savedWrapEl, toolKey, state.questions, state);
      if (typeof state.onAskQuestion === 'function') {
        state.onAskQuestion(q, getSelectedFocusIds(toolKey, focusOptions));
      }
    }

    askBtn.addEventListener('click', _submitQuestion);
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        _submitQuestion();
      }
    });

    inputWrap.appendChild(inputEl);
    inputWrap.appendChild(askBtn);
    qRow.appendChild(inputWrap);
    containerEl.appendChild(qRow);

    // Row 3: Saved Question Pills
    var savedWrap = document.createElement('div');
    savedWrap.className = 'ai-opt-row ai-opt-saved-row hidden';
    state.savedWrapEl = savedWrap;
    containerEl.appendChild(savedWrap);

    _mountsByContainer.set(containerEl, state);

    state.questions = await getQuestions(toolKey);
    _renderSavedQuestions(savedWrap, toolKey, state.questions, state);
  }

  function setBusy(containerEl, busy) {
    var state = _mountsByContainer.get(containerEl);
    if (!state) return;
    state.isBusy = Boolean(busy);
    if (state.genBtn) state.genBtn.disabled = state.isBusy;
    if (state.askBtn) state.askBtn.disabled = state.isBusy;
    if (state.inputEl) state.inputEl.disabled = state.isBusy;
    containerEl.classList.toggle('is-busy', state.isBusy);
  }

  if (_channel) {
    _channel.addEventListener('message', async function (evt) {
      if (evt && evt.data && evt.data.type === 'questions-updated') {
        await loadAllQuestions(true);
      }
    });
  }

  global.AiReportOptions = {
    loadAllQuestions: loadAllQuestions,
    getQuestions: getQuestions,
    addQuestion: addQuestion,
    removeQuestion: removeQuestion,
    getSelectedFocusIds: getSelectedFocusIds,
    mount: mount,
    setBusy: setBusy
  };
})(typeof window !== 'undefined' ? window : globalThis);
