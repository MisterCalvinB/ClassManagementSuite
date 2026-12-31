/**
 * js/shared/slm-hf-browser.js
 * Direct Hugging Face Model Browser for the Offline Language Models (SLM) chooser modal.
 * Lazy-loaded by js/shared/slm-model-modal.js when the user opens the "Browse Hugging Face" tab.
 * Adheres to Light Neobrutalist styling, zero-emoji policy, smooth-dom-sync, and electron-best-practices.
 */

(function (global) {
  'use strict';

  var _mountedContainer = null;
  var _callbacks = {};
  var _hasLoadedOnce = false;
  var _isLoading = false;
  var _debounceTimer = null;
  var _searchSeq = 0;
  var _state = {
    query: '',
    format: 'gguf',
    sort: 'downloads',
    params: 'all',
    task: 'all',
    language: 'all',
    minDownloads: 0,
    hideGated: false,
    nextCursor: '',
    models: []
  };
  var HFB_PREFS_KEY = 'cmt-slm-hf-browser-prefs';
  var MIN_VISIBLE_FILTERED = 10;
  var MAX_AUTO_FETCH_PAGES = 5;
  var VALID_PARAM_FILTERS = { all: true, tiny: true, small: true, medium: true, large: true, xlarge: true };
  var VALID_TASK_FILTERS = { all: true, 'text-generation': true, instruct: true, code: true, reasoning: true, vision: true, 'feature-extraction': true };
  var VALID_LANG_FILTERS = { all: true, en: true, fr: true, de: true, it: true, es: true, multilingual: true };

  function _loadHfPrefs() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(HFB_PREFS_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (typeof parsed.format === 'string' && parsed.format) {
        _state.format = parsed.format;
      }
      if (typeof parsed.sort === 'string' && parsed.sort) {
        _state.sort = parsed.sort;
      }
      if (parsed.params && VALID_PARAM_FILTERS[parsed.params]) {
        _state.params = parsed.params;
      }
      if (parsed.task && VALID_TASK_FILTERS[parsed.task]) {
        _state.task = parsed.task;
      }
      if (parsed.language && VALID_LANG_FILTERS[parsed.language]) {
        _state.language = parsed.language;
      }
      if (typeof parsed.minDownloads === 'number' && isFinite(parsed.minDownloads) && parsed.minDownloads >= 0) {
        _state.minDownloads = parsed.minDownloads;
      }
      if (typeof parsed.hideGated === 'boolean') {
        _state.hideGated = parsed.hideGated;
      }
    } catch (_) {}
  }

  function _saveHfPrefs() {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(HFB_PREFS_KEY, JSON.stringify({
        format: _state.format,
        sort: _state.sort,
        params: _state.params,
        task: _state.task,
        language: _state.language,
        minDownloads: _state.minDownloads,
        hideGated: _state.hideGated
      }));
    } catch (_) {}
  }

  function _getEl(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      return global.SidePanelController.getEl(id);
    }
    return document.getElementById(id);
  }

  _loadHfPrefs();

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
      .replace(/"/g, '&quot;');
  }

  function _resolveIconPath(iconFile) {
    try {
      var pathName = global.location && global.location.pathname ? global.location.pathname : '';
      if (pathName.indexOf('/pages/') === -1 && pathName.indexOf('\\pages\\') === -1) {
        return 'assets/icons/' + iconFile;
      }
    } catch (_) {}
    return '../assets/icons/' + iconFile;
  }

  function _formatNumber(num) {
    var n = Number(num) || 0;
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function _formatShortDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (!isFinite(d.getTime())) return '';
      return d.toISOString().slice(0, 10);
    } catch (_) {
      return '';
    }
  }

  function _ensureStyles() {
    if (document.getElementById('slm-hf-browser-styles')) return;
    var styleEl = document.createElement('style');
    styleEl.id = 'slm-hf-browser-styles';
    styleEl.textContent = [
      '.slm-hfb-root {',
      '  display: flex;',
      '  flex-direction: column;',
      '  flex: 1 0 auto;',
      '  min-height: 0;',
      '  overflow: visible;',
      '}',
      '.slm-hfb-toolbar {',
      '  padding: 10px 18px;',
      '  background: #fafaf6;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  flex-shrink: 0;',
      '}',
      '.slm-hfb-search-wrap {',
      '  position: relative;',
      '  flex: 1;',
      '  min-width: 210px;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.slm-hfb-search-icon {',
      '  position: absolute;',
      '  left: 10px;',
      '  width: 14px;',
      '  height: 14px;',
      '  pointer-events: none;',
      '  opacity: 0.7;',
      '}',
      '.slm-hfb-search-input {',
      '  width: 100%;',
      '  padding: 7px 30px 7px 32px;',
      '  font-size: 0.8rem;',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #222222;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-sizing: border-box;',
      '}',
      '.slm-hfb-search-input:focus {',
      '  outline: none;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-hfb-search-clear {',
      '  position: absolute;',
      '  right: 6px;',
      '  background: transparent;',
      '  border: none;',
      '  border-radius: 4px;',
      '  padding: 4px;',
      '  cursor: pointer;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '}',
      '.slm-hfb-search-clear.is-visible {',
      '  display: inline-flex;',
      '}',
      '.slm-hfb-search-clear:hover {',
      '  background: #e5e5dc;',
      '}',
      '.slm-hfb-search-clear img {',
      '  width: 12px;',
      '  height: 12px;',
      '  opacity: 0.7;',
      '}',
      '.slm-hfb-select {',
      '  padding: 7px 10px;',
      '  font-size: 0.8rem;',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #222222;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-sizing: border-box;',
      '  cursor: pointer;',
      '}',
      '.slm-hfb-select:focus {',
      '  outline: none;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-hfb-filterbar {',
      '  padding: 8px 18px;',
      '  background: #f5f5f0;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  flex-shrink: 0;',
      '}',
      '.slm-hfb-filterbar .slm-hfb-select {',
      '  padding: 5px 8px;',
      '  font-size: 0.76rem;',
      '}',
      '.slm-hfb-toggle {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 5px 9px;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  font-size: 0.76rem;',
      '  font-weight: 600;',
      '  color: #222222;',
      '  cursor: pointer;',
      '  user-select: none;',
      '  white-space: nowrap;',
      '}',
      '.slm-hfb-toggle input {',
      '  accent-color: #5b8fcc;',
      '  cursor: pointer;',
      '  margin: 0;',
      '}',
      '.slm-hfb-filter-count {',
      '  font-size: 0.73rem;',
      '  font-weight: 700;',
      '  color: #555555;',
      '  white-space: nowrap;',
      '  display: none;',
      '}',
      '.slm-hfb-filter-count.is-visible {',
      '  display: inline;',
      '}',
      '.slm-hfb-clear-filters-btn {',
      '  display: none;',
      '  padding: 4px 9px;',
      '  font-size: 0.74rem;',
      '}',
      '.slm-hfb-clear-filters-btn.is-visible {',
      '  display: inline-flex;',
      '}',
      '.slm-hfb-body {',
      '  padding: 14px 18px;',
      '  overflow-y: visible;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  flex: 1 0 auto;',
      '}',
      '.slm-hfb-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '}',
      '.slm-hfb-card {',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 10px;',
      '  box-shadow: 3px 3px 0 #555555;',
      '  padding: 12px 14px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  contain: content;',
      '}',
      '.slm-hfb-card-top {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-hfb-repo-title {',
      '  font-size: 0.9rem;',
      '  font-weight: 800;',
      '  color: #111111;',
      '  word-break: break-word;',
      '}',
      '.slm-hfb-repo-author {',
      '  font-weight: 600;',
      '  color: #666666;',
      '}',
      '.slm-hfb-badges {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-hfb-badge-gated {',
      '  background: #fdf3d7;',
      '  color: #6b4700;',
      '  border-color: #8a6200;',
      '}',
      '.slm-hfb-badge-params {',
      '  background: #eef4fa;',
      '  color: #2f5580;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-hfb-card-bottom {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-hfb-stats {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  font-size: 0.74rem;',
      '  font-weight: 700;',
      '  color: #444444;',
      '}',
      '.slm-hfb-stat {',
      '  background: #f5f5f0;',
      '  border: 1.5px solid #333333;',
      '  border-radius: 4px;',
      '  padding: 2px 7px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  box-shadow: 2px 2px 0 #888888;',
      '}',
      '.slm-hfb-stat img {',
      '  width: 12px;',
      '  height: 12px;',
      '  opacity: 0.8;',
      '}',
      '.slm-hfb-card-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.slm-hfb-state-box {',
      '  display: none;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 10px;',
      '  padding: 26px 18px;',
      '  text-align: center;',
      '  background: #ffffff;',
      '  border: 2px dashed #888888;',
      '  border-radius: 10px;',
      '  color: #555555;',
      '  font-size: 0.84rem;',
      '  font-weight: 600;',
      '}',
      '.slm-hfb-state-box.is-visible {',
      '  display: flex;',
      '}',
      '.slm-hfb-state-box.is-error {',
      '  border-color: #c96b6b;',
      '  color: #8f2d2d;',
      '  background: #fdf6f6;',
      '}',
      '.slm-hfb-state-box img {',
      '  width: 20px;',
      '  height: 20px;',
      '}',
      '.slm-hfb-load-more-wrap {',
      '  display: none;',
      '  justify-content: center;',
      '  padding: 4px 0 8px;',
      '}',
      '.slm-hfb-load-more-wrap.is-visible {',
      '  display: flex;',
      '}'
    ].join('\n');
    document.head.appendChild(styleEl);
  }

  function _parseParamsBillions(model) {
    if (model && typeof model.paramsB === 'number' && isFinite(model.paramsB) && model.paramsB > 0) {
      return model.paramsB;
    }
    var hint = String((model && model.paramsHint) || '').trim().toUpperCase();
    if (!hint) return null;
    var num = parseFloat(hint);
    if (!isFinite(num) || num <= 0) return null;
    return hint.slice(-1) === 'M' ? (num / 1000) : num;
  }

  function _hasActiveSecondaryFilters() {
    return (
      _state.params !== 'all' ||
      _state.task !== 'all' ||
      _state.language !== 'all' ||
      _state.minDownloads > 0 ||
      Boolean(_state.hideGated)
    );
  }

  function _matchesFilters(model) {
    if (!model) return false;
    if (_state.hideGated && model.gated) return false;
    if (_state.minDownloads > 0 && (Number(model.downloads) || 0) < _state.minDownloads) return false;

    if (_state.params !== 'all') {
      var pB = _parseParamsBillions(model);
      if (pB === null) return false;
      if (_state.params === 'tiny' && !(pB <= 1)) return false;
      if (_state.params === 'small' && !(pB > 1 && pB <= 4)) return false;
      if (_state.params === 'medium' && !(pB > 4 && pB <= 9)) return false;
      if (_state.params === 'large' && !(pB > 9 && pB <= 32)) return false;
      if (_state.params === 'xlarge' && !(pB > 32)) return false;
    }

    var idLower = String(model.id || '').toLowerCase();
    var tagsLower = Array.isArray(model.tags) ? model.tags.map(function (t) { return String(t).toLowerCase(); }) : [];
    var hasTag = function (t) { return tagsLower.indexOf(t) !== -1; };

    if (_state.task !== 'all') {
      if (_state.task === 'text-generation') {
        if (!hasTag('text-generation') && idLower.indexOf('embed') !== -1) return false;
      } else if (_state.task === 'instruct') {
        if (!/instruct|chat|[-_]it(?:[-_/.]|$)/.test(idLower) && !hasTag('conversational')) return false;
      } else if (_state.task === 'code') {
        if (!/code|coder|coding|starcoder|codellama|deepseek-coder|qwen.*coder/.test(idLower) && !hasTag('code')) return false;
      } else if (_state.task === 'reasoning') {
        if (!/reason|think|-r1\b|r1-|qwq|o1-|deepseek-r1|mythos/.test(idLower) && !hasTag('reasoning')) return false;
      } else if (_state.task === 'vision') {
        if (!/vision|[-_]vl(?:[-_/.]|$)|llava|pixtral|multimodal|gemma-3/.test(idLower) && !hasTag('image-text-to-text') && !hasTag('vision')) return false;
      } else if (_state.task === 'feature-extraction') {
        if (!hasTag('feature-extraction') && !/embed|bge-|e5-|minilm/.test(idLower)) return false;
      }
    }

    if (_state.language !== 'all') {
      if (_state.language === 'multilingual') {
        if (!hasTag('multilingual') && !/multi|qwen|gemma|aya|eurollm|mistral|llama-3/.test(idLower)) return false;
      } else if (tagsLower.length > 0 && !hasTag(_state.language) && !hasTag('multilingual')) {
        return false;
      }
    }

    return true;
  }

  function _countVisibleMatches() {
    var shown = 0;
    for (var i = 0; i < _state.models.length; i++) {
      if (_matchesFilters(_state.models[i])) shown++;
    }
    return shown;
  }

  function _applyFiltersInPlace() {
    var listEl = _getEl('slm-hfb-list');
    if (!listEl) return;
    var cards = listEl.querySelectorAll('.slm-hfb-card');
    var modelMap = {};
    for (var i = 0; i < _state.models.length; i++) {
      modelMap[_state.models[i].id] = _state.models[i];
    }
    var shown = 0;
    for (var j = 0; j < cards.length; j++) {
      var card = cards[j];
      var repo = card.getAttribute('data-hf-repo') || '';
      var model = modelMap[repo];
      var visible = model ? _matchesFilters(model) : true;
      card.style.display = visible ? '' : 'none';
      if (visible) shown++;
    }

    var activeFilters = _hasActiveSecondaryFilters();
    var countEl = _getEl('slm-hfb-filter-count');
    if (countEl) {
      if (activeFilters && _state.models.length > 0) {
        countEl.textContent = _t('slmHfFilterMatchCount', '{shown} / {total} shown')
          .replace('{shown}', String(shown))
          .replace('{total}', String(_state.models.length));
        countEl.classList.add('is-visible');
      } else {
        countEl.textContent = '';
        countEl.classList.remove('is-visible');
      }
    }

    var clearBtn = _getEl('slm-hfb-clear-filters-btn');
    if (clearBtn) {
      clearBtn.classList.toggle('is-visible', activeFilters);
    }

    if (!_isLoading && _hasLoadedOnce) {
      if (shown === 0) {
        _setStateBox('empty');
      } else {
        _setStateBox('none');
      }
    }
  }

  function _setStateBox(mode, message) {
    var loadingBox = _getEl('slm-hfb-loading');
    var emptyBox = _getEl('slm-hfb-empty');
    var errorBox = _getEl('slm-hfb-error');
    var errorMsg = _getEl('slm-hfb-error-msg');
    if (loadingBox) loadingBox.classList.toggle('is-visible', mode === 'loading');
    if (emptyBox) emptyBox.classList.toggle('is-visible', mode === 'empty');
    if (errorBox) errorBox.classList.toggle('is-visible', mode === 'error');
    if (errorMsg && message) errorMsg.textContent = message;
  }

  function _updateLoadMoreVisibility() {
    var wrap = _getEl('slm-hfb-load-more-wrap');
    var btn = _getEl('slm-hfb-load-more-btn');
    if (!wrap) return;
    wrap.classList.toggle('is-visible', Boolean(_state.nextCursor));
    if (btn) btn.disabled = _isLoading;
  }

  function _createCardElement(model) {
    var card = document.createElement('div');
    card.className = 'slm-hfb-card';
    card.setAttribute('data-hf-repo', model.id);

    var badgesHtml = '';
    var formats = Array.isArray(model.formats) ? model.formats : [];
    if (formats.indexOf('gguf') !== -1) {
      badgesHtml += '<span class="slm-badge badge-gguf">GGUF</span>';
    }
    if (formats.indexOf('onnx') !== -1) {
      badgesHtml += '<span class="slm-badge badge-onnx">ONNX</span>';
    }
    if (model.paramsHint) {
      badgesHtml += '<span class="slm-badge slm-hfb-badge-params">' + _escapeHtml(model.paramsHint) + '</span>';
    }
    if (model.gated) {
      badgesHtml += '<span class="slm-badge slm-hfb-badge-gated">' + _escapeHtml(_t('slmHfGatedBadge', 'Gated')) + '</span>';
    }

    var dlText = _t('slmHfDownloadsCount', '{count} downloads').replace('{count}', _formatNumber(model.downloads));
    var likesText = _t('slmHfLikesCount', '{count} likes').replace('{count}', _formatNumber(model.likes));
    var shortDate = _formatShortDate(model.lastModified);
    var dateHtml = shortDate
      ? '<span class="slm-hfb-stat"><img src="' + _resolveIconPath('clock.svg') + '" alt="" /><span>' + _escapeHtml(_t('slmHfUpdatedLabel', 'Updated {date}').replace('{date}', shortDate)) + '</span></span>'
      : '';

    card.innerHTML = [
      '<div class="slm-hfb-card-top">',
      '  <div class="slm-hfb-repo-title"><span class="slm-hfb-repo-author">' + _escapeHtml(model.author) + '/</span>' + _escapeHtml(model.name) + '</div>',
      '  <div class="slm-hfb-badges">' + badgesHtml + '</div>',
      '</div>',
      '<div class="slm-hfb-card-bottom">',
      '  <div class="slm-hfb-stats">',
      '    <span class="slm-hfb-stat"><img src="' + _resolveIconPath('download.svg') + '" alt="" /><span>' + _escapeHtml(dlText) + '</span></span>',
      '    <span class="slm-hfb-stat"><img src="' + _resolveIconPath('star.svg') + '" alt="" /><span>' + _escapeHtml(likesText) + '</span></span>',
      dateHtml,
      '  </div>',
      '  <div class="slm-hfb-card-actions">',
      '    <button type="button" class="slm-btn" data-hfb-action="open-page" data-hf-repo="' + _escapeHtml(model.id) + '" title="' + _escapeHtml(_t('slmHfOpenPageTitle', 'Open on Hugging Face')) + '" aria-label="' + _escapeHtml(_t('slmHfOpenPageTitle', 'Open on Hugging Face')) + '">',
      '      <img src="' + _resolveIconPath('external-link.svg') + '" alt="" />',
      '    </button>',
      '    <button type="button" class="slm-btn slm-btn-primary" data-hfb-action="inspect-repo" data-hf-repo="' + _escapeHtml(model.id) + '">',
      '      <img src="' + _resolveIconPath('import.svg') + '" alt="" />',
      '      <span>' + _escapeHtml(_t('slmHfInspectImportBtn', 'Inspect & Import')) + '</span>',
      '    </button>',
      '  </div>',
      '</div>'
    ].join('\n');
    return card;
  }

  function _appendModels(listEl, models) {
    if (!listEl || !Array.isArray(models) || models.length === 0) return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < models.length; i++) {
      frag.appendChild(_createCardElement(models[i]));
    }
    listEl.appendChild(frag);
  }

  async function _runSearch(options) {
    options = options || {};
    var append = Boolean(options.append);
    var autoPage = Number(options._autoPage) || 0;
    var isElec = Boolean(global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.slmSearchHfModels === 'function');
    if (!isElec) {
      _setStateBox('error', _t('slmHfBrowseWebNote', 'Browsing and downloading Hugging Face models requires the desktop app.'));
      _updateLoadMoreVisibility();
      return;
    }

    var seq = options._seq || ++_searchSeq;
    _isLoading = true;
    var listEl = _getEl('slm-hfb-list');
    if (!append) {
      _state.nextCursor = '';
      _state.models = [];
      if (listEl) listEl.textContent = '';
      _setStateBox('loading');
    }
    _updateLoadMoreVisibility();

    try {
      var requestLimit = _hasActiveSecondaryFilters() ? 40 : 20;
      var serverTask = (_state.task === 'text-generation' || _state.task === 'feature-extraction') ? _state.task : '';
      var serverLang = _state.language !== 'all' ? _state.language : '';
      var res = await global.Desktop.slmSearchHfModels({
        query: _state.query,
        format: _state.format,
        sort: _state.sort,
        task: serverTask,
        language: serverLang,
        limit: requestLimit,
        cursor: append ? _state.nextCursor : ''
      });
      if (seq !== _searchSeq) return;

      if (!res || !res.ok) {
        if (!append) {
          _setStateBox('error', (res && res.error) || _t('slmHfSearchError', 'Could not reach Hugging Face. Check your internet connection.'));
        } else if (typeof global.showToast === 'function') {
          global.showToast((res && res.error) || _t('slmHfSearchError', 'Could not reach Hugging Face. Check your internet connection.'), true);
        }
        return;
      }

      _hasLoadedOnce = true;
      var newModels = Array.isArray(res.models) ? res.models : [];
      _state.nextCursor = String(res.nextCursor || '');
      if (append) {
        _state.models = _state.models.concat(newModels);
      } else {
        _state.models = newModels.slice();
      }

      _appendModels(listEl, newModels);
      _applyFiltersInPlace();

      if (
        _hasActiveSecondaryFilters() &&
        _state.nextCursor &&
        newModels.length > 0 &&
        autoPage < MAX_AUTO_FETCH_PAGES &&
        _countVisibleMatches() < MIN_VISIBLE_FILTERED
      ) {
        return _runSearch({ append: true, _autoPage: autoPage + 1, _seq: seq });
      }
    } catch (err) {
      if (seq !== _searchSeq) return;
      if (!append) {
        _setStateBox('error', (err && err.message) || _t('slmHfSearchError', 'Could not reach Hugging Face. Check your internet connection.'));
      }
    } finally {
      if (seq === _searchSeq) {
        _isLoading = false;
        _updateLoadMoreVisibility();
        _applyFiltersInPlace();
      }
    }
  }

  function _maybeAutoFillFiltered() {
    if (_isLoading || !_hasActiveSecondaryFilters() || !_state.nextCursor) return;
    if (_countVisibleMatches() < MIN_VISIBLE_FILTERED) {
      _runSearch({ append: true, _autoPage: 1 });
    }
  }

  function _openRepoExternal(repoId) {
    if (!repoId || repoId.indexOf('/') === -1) return;
    var url = 'https://huggingface.co/' + repoId;
    if (global.Desktop && typeof global.Desktop.openExternal === 'function') {
      global.Desktop.openExternal(url);
    } else {
      global.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function _updateSearchClearButton() {
    var clearBtn = _getEl('slm-hfb-search-clear');
    if (clearBtn) {
      clearBtn.classList.toggle('is-visible', Boolean(_state.query && _state.query.length > 0));
    }
  }

  function mount(containerEl, callbacks) {
    if (!containerEl) return;
    _callbacks = callbacks || {};
    if (_mountedContainer === containerEl) return;
    _mountedContainer = containerEl;
    _ensureStyles();

    containerEl.innerHTML = [
      '<div class="slm-hfb-root">',
      '  <div class="slm-hfb-toolbar">',
      '    <div class="slm-hfb-search-wrap">',
      '      <img src="' + _resolveIconPath('search.svg') + '" class="slm-hfb-search-icon" alt="" />',
      '      <input type="text" class="slm-hfb-search-input" id="slm-hfb-search-input" placeholder="' + _escapeHtml(_t('slmHfSearchPlaceholder', 'Search Hugging Face models (e.g. qwen, mistral, gemma)...')) + '" aria-label="' + _escapeHtml(_t('slmHfSearchPlaceholder', 'Search Hugging Face models')) + '" />',
      '      <button type="button" class="slm-hfb-search-clear" id="slm-hfb-search-clear" data-hfb-action="clear-search" aria-label="' + _escapeHtml(_t('slmClearSearch', 'Clear search')) + '" title="' + _escapeHtml(_t('slmClearSearch', 'Clear search')) + '">',
      '        <img src="' + _resolveIconPath('close.svg') + '" alt="" />',
      '      </button>',
      '    </div>',
      '    <select class="slm-hfb-select" id="slm-hfb-format-select" aria-label="Format">',
      '      <option value="gguf" selected>' + _escapeHtml(_t('slmHfFormatGguf', 'GGUF')) + '</option>',
      '      <option value="onnx">' + _escapeHtml(_t('slmHfFormatOnnx', 'ONNX')) + '</option>',
      '      <option value="all">' + _escapeHtml(_t('slmHfFormatAll', 'All formats')) + '</option>',
      '    </select>',
      '    <select class="slm-hfb-select" id="slm-hfb-sort-select" aria-label="Sort">',
      '      <option value="downloads" selected>' + _escapeHtml(_t('slmHfSortDownloads', 'Most Downloads')) + '</option>',
      '      <option value="likes">' + _escapeHtml(_t('slmHfSortLikes', 'Most Likes')) + '</option>',
      '      <option value="lastModified">' + _escapeHtml(_t('slmHfSortRecent', 'Recently Updated')) + '</option>',
      '    </select>',
      '    <button type="button" class="slm-btn" data-hfb-action="manual-import">',
      '      <img src="' + _resolveIconPath('import.svg') + '" alt="" />',
      '      <span>' + _escapeHtml(_t('slmHfManualToggleBtn', 'Paste repo URL / ID')) + '</span>',
      '    </button>',
      '  </div>',
      '  <div class="slm-hfb-filterbar" id="slm-hfb-filterbar">',
      '    <select class="slm-hfb-select" id="slm-hfb-params-select" aria-label="' + _escapeHtml(_t('slmHfFilterParamsLabel', 'Parameters')) + '" title="' + _escapeHtml(_t('slmHfFilterParamsLabel', 'Parameters')) + '">',
      '      <option value="all">' + _escapeHtml(_t('slmHfParamsAll', 'All sizes')) + '</option>',
      '      <option value="tiny">' + _escapeHtml(_t('slmHfParamsTiny', 'Tiny (<= 1B)')) + '</option>',
      '      <option value="small">' + _escapeHtml(_t('slmHfParamsSmall', 'Small (1B - 4B)')) + '</option>',
      '      <option value="medium">' + _escapeHtml(_t('slmHfParamsMedium', 'Medium (4B - 9B)')) + '</option>',
      '      <option value="large">' + _escapeHtml(_t('slmHfParamsLarge', 'Large (9B - 32B)')) + '</option>',
      '      <option value="xlarge">' + _escapeHtml(_t('slmHfParamsXLarge', 'XL (> 32B)')) + '</option>',
      '    </select>',
      '    <select class="slm-hfb-select" id="slm-hfb-task-select" aria-label="' + _escapeHtml(_t('slmHfFilterTaskLabel', 'Task')) + '" title="' + _escapeHtml(_t('slmHfFilterTaskLabel', 'Task')) + '">',
      '      <option value="all">' + _escapeHtml(_t('slmHfTaskAll', 'All tasks')) + '</option>',
      '      <option value="text-generation">' + _escapeHtml(_t('slmHfTaskTextGen', 'Text generation')) + '</option>',
      '      <option value="instruct">' + _escapeHtml(_t('slmHfTaskInstruct', 'Instruct / Chat')) + '</option>',
      '      <option value="code">' + _escapeHtml(_t('slmHfTaskCode', 'Coding')) + '</option>',
      '      <option value="reasoning">' + _escapeHtml(_t('slmHfTaskReasoning', 'Reasoning')) + '</option>',
      '      <option value="vision">' + _escapeHtml(_t('slmHfTaskVision', 'Vision / Multimodal')) + '</option>',
      '      <option value="feature-extraction">' + _escapeHtml(_t('slmHfTaskEmbedding', 'Embeddings')) + '</option>',
      '    </select>',
      '    <select class="slm-hfb-select" id="slm-hfb-lang-select" aria-label="' + _escapeHtml(_t('slmHfFilterLangLabel', 'Language')) + '" title="' + _escapeHtml(_t('slmHfFilterLangLabel', 'Language')) + '">',
      '      <option value="all">' + _escapeHtml(_t('slmHfLangAll', 'All languages')) + '</option>',
      '      <option value="en">' + _escapeHtml(_t('slmHfLangEn', 'English')) + '</option>',
      '      <option value="fr">' + _escapeHtml(_t('slmHfLangFr', 'French')) + '</option>',
      '      <option value="de">' + _escapeHtml(_t('slmHfLangDe', 'German')) + '</option>',
      '      <option value="it">' + _escapeHtml(_t('slmHfLangIt', 'Italian')) + '</option>',
      '      <option value="es">' + _escapeHtml(_t('slmHfLangEs', 'Spanish')) + '</option>',
      '      <option value="multilingual">' + _escapeHtml(_t('slmHfLangMulti', 'Multilingual')) + '</option>',
      '    </select>',
      '    <select class="slm-hfb-select" id="slm-hfb-downloads-select" aria-label="' + _escapeHtml(_t('slmHfFilterDownloadsLabel', 'Min downloads')) + '" title="' + _escapeHtml(_t('slmHfFilterDownloadsLabel', 'Min downloads')) + '">',
      '      <option value="0">' + _escapeHtml(_t('slmHfDownloadsAny', 'Any downloads')) + '</option>',
      '      <option value="1000">1k+ downloads</option>',
      '      <option value="10000">10k+ downloads</option>',
      '      <option value="100000">100k+ downloads</option>',
      '    </select>',
      '    <label class="slm-hfb-toggle">',
      '      <input type="checkbox" id="slm-hfb-hide-gated" />',
      '      <span>' + _escapeHtml(_t('slmHfHideGated', 'Hide gated')) + '</span>',
      '    </label>',
      '    <span class="slm-hfb-filter-count" id="slm-hfb-filter-count"></span>',
      '    <button type="button" class="slm-btn slm-hfb-clear-filters-btn" id="slm-hfb-clear-filters-btn" data-hfb-action="clear-filters">',
      '      <span>' + _escapeHtml(_t('slmHfClearFiltersBtn', 'Clear filters')) + '</span>',
      '    </button>',
      '  </div>',
      '  <div class="slm-hfb-body">',
      '    <div class="slm-hfb-state-box" id="slm-hfb-loading">',
      '      <img src="' + _resolveIconPath('refresh.svg') + '" alt="" />',
      '      <span>' + _escapeHtml(_t('slmHfLoadingModels', 'Searching Hugging Face...')) + '</span>',
      '    </div>',
      '    <div class="slm-hfb-state-box is-error" id="slm-hfb-error">',
      '      <img src="' + _resolveIconPath('warning.svg') + '" alt="" />',
      '      <span id="slm-hfb-error-msg">' + _escapeHtml(_t('slmHfSearchError', 'Could not reach Hugging Face. Check your internet connection.')) + '</span>',
      '      <button type="button" class="slm-btn" data-hfb-action="retry">',
      '        <img src="' + _resolveIconPath('refresh.svg') + '" alt="" />',
      '        <span>' + _escapeHtml(_t('slmHfRetryBtn', 'Retry')) + '</span>',
      '      </button>',
      '    </div>',
      '    <div class="slm-hfb-state-box" id="slm-hfb-empty">',
      '      <span>' + _escapeHtml(_t('slmHfNoResults', 'No matching models found on Hugging Face.')) + '</span>',
      '      <button type="button" class="slm-btn" data-hfb-action="clear-filters">',
      '        <span>' + _escapeHtml(_t('slmHfClearFiltersBtn', 'Clear filters')) + '</span>',
      '      </button>',
      '    </div>',
      '    <div class="slm-hfb-list" id="slm-hfb-list"></div>',
      '    <div class="slm-hfb-load-more-wrap" id="slm-hfb-load-more-wrap">',
      '      <button type="button" class="slm-btn" id="slm-hfb-load-more-btn" data-hfb-action="load-more">',
      '        <span>' + _escapeHtml(_t('slmHfLoadMoreBtn', 'Load more models')) + '</span>',
      '      </button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    containerEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-hfb-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-hfb-action');
      var repo = btn.getAttribute('data-hf-repo') || '';
      if (action === 'clear-search') {
        _state.query = '';
        var inp = _getEl('slm-hfb-search-input');
        if (inp) {
          inp.value = '';
          inp.focus();
        }
        _updateSearchClearButton();
        _runSearch({ append: false });
      } else if (action === 'clear-filters') {
        var needRefetch = (_state.task === 'text-generation' || _state.task === 'feature-extraction' || _state.language !== 'all');
        _state.params = 'all';
        _state.task = 'all';
        _state.language = 'all';
        _state.minDownloads = 0;
        _state.hideGated = false;
        var pSel = _getEl('slm-hfb-params-select');
        var tSel = _getEl('slm-hfb-task-select');
        var lSel = _getEl('slm-hfb-lang-select');
        var dSel = _getEl('slm-hfb-downloads-select');
        var gChk = _getEl('slm-hfb-hide-gated');
        if (pSel) pSel.value = 'all';
        if (tSel) tSel.value = 'all';
        if (lSel) lSel.value = 'all';
        if (dSel) dSel.value = '0';
        if (gChk) gChk.checked = false;
        _saveHfPrefs();
        if (needRefetch) {
          _runSearch({ append: false });
        } else {
          _applyFiltersInPlace();
        }
      } else if (action === 'retry') {
        _runSearch({ append: false });
      } else if (action === 'load-more') {
        if (!_isLoading && _state.nextCursor) {
          _runSearch({ append: true });
        }
      } else if (action === 'manual-import') {
        if (typeof _callbacks.onManualImport === 'function') {
          _callbacks.onManualImport();
        }
      } else if (action === 'open-page' && repo) {
        _openRepoExternal(repo);
      } else if (action === 'inspect-repo' && repo) {
        if (typeof _callbacks.onInspectRepo === 'function') {
          _callbacks.onInspectRepo(repo);
        }
      }
    });

    var searchInput = _getEl('slm-hfb-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        _state.query = String(searchInput.value || '').trim();
        _updateSearchClearButton();
        if (_debounceTimer) clearTimeout(_debounceTimer);
        _debounceTimer = setTimeout(function () {
          _debounceTimer = null;
          _runSearch({ append: false });
        }, 350);
      });
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (_debounceTimer) {
            clearTimeout(_debounceTimer);
            _debounceTimer = null;
          }
          _state.query = String(searchInput.value || '').trim();
          _updateSearchClearButton();
          _runSearch({ append: false });
        }
      });
    }

    var formatSelect = _getEl('slm-hfb-format-select');
    if (formatSelect) {
      if (Array.prototype.some.call(formatSelect.options, function (o) { return o.value === _state.format; })) {
        formatSelect.value = _state.format;
      } else {
        _state.format = formatSelect.value || 'gguf';
      }
      formatSelect.addEventListener('change', function () {
        _state.format = formatSelect.value || 'gguf';
        _saveHfPrefs();
        _runSearch({ append: false });
      });
    }

    var sortSelect = _getEl('slm-hfb-sort-select');
    if (sortSelect) {
      if (Array.prototype.some.call(sortSelect.options, function (o) { return o.value === _state.sort; })) {
        sortSelect.value = _state.sort;
      } else {
        _state.sort = sortSelect.value || 'downloads';
      }
      sortSelect.addEventListener('change', function () {
        _state.sort = sortSelect.value || 'downloads';
        _saveHfPrefs();
        _runSearch({ append: false });
      });
    }

    var paramsSelect = _getEl('slm-hfb-params-select');
    if (paramsSelect) {
      paramsSelect.value = _state.params;
      paramsSelect.addEventListener('change', function () {
        _state.params = paramsSelect.value || 'all';
        _saveHfPrefs();
        _applyFiltersInPlace();
        _maybeAutoFillFiltered();
      });
    }

    var taskSelect = _getEl('slm-hfb-task-select');
    if (taskSelect) {
      taskSelect.value = _state.task;
      taskSelect.addEventListener('change', function () {
        var prevServer = (_state.task === 'text-generation' || _state.task === 'feature-extraction') ? _state.task : '';
        _state.task = taskSelect.value || 'all';
        var nextServer = (_state.task === 'text-generation' || _state.task === 'feature-extraction') ? _state.task : '';
        _saveHfPrefs();
        if (prevServer !== nextServer) {
          _runSearch({ append: false });
        } else {
          _applyFiltersInPlace();
          _maybeAutoFillFiltered();
        }
      });
    }

    var langSelect = _getEl('slm-hfb-lang-select');
    if (langSelect) {
      langSelect.value = _state.language;
      langSelect.addEventListener('change', function () {
        _state.language = langSelect.value || 'all';
        _saveHfPrefs();
        _runSearch({ append: false });
      });
    }

    var downloadsSelect = _getEl('slm-hfb-downloads-select');
    if (downloadsSelect) {
      downloadsSelect.value = String(_state.minDownloads || 0);
      downloadsSelect.addEventListener('change', function () {
        _state.minDownloads = Number(downloadsSelect.value) || 0;
        _saveHfPrefs();
        _applyFiltersInPlace();
        _maybeAutoFillFiltered();
      });
    }

    var hideGatedChk = _getEl('slm-hfb-hide-gated');
    if (hideGatedChk) {
      hideGatedChk.checked = Boolean(_state.hideGated);
      hideGatedChk.addEventListener('change', function () {
        _state.hideGated = Boolean(hideGatedChk.checked);
        _saveHfPrefs();
        _applyFiltersInPlace();
        _maybeAutoFillFiltered();
      });
    }
  }

  function onShow() {
    if (!_hasLoadedOnce && !_isLoading) {
      _runSearch({ append: false });
    }
  }

  global.SlmHfBrowser = {
    mount: mount,
    onShow: onShow
  };
})(typeof window !== 'undefined' ? window : this);
