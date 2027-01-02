/**
 * js/pages/ai-studio-mentions.js
 * "@filename" autocomplete popover & inline atomic file chips INSIDE AI Studio chat boxes.
 * Works across both Compose Prompt (#ais-question-input) and Follow-up (#ais-followup-input).
 */
(function (global) {
  'use strict';

  var MAX_VISIBLE_RESULTS = 50;
  var _attachments = {
    compose: [],
    followup: []
  };

  var _popoverEl = null;
  var _listEl = null;
  var _headIconEl = null;
  var _headTitleEl = null;
  var _rawToggleWrap = null;
  var _refreshBtnEl = null;
  var _schemaExToggleWrap = null;
  var _schemaExChk = null;
  var _schemaSearchWrap = null;
  var _schemaSearchInput = null;
  var _open = false;
  var _mode = 'files'; // 'files' | 'schemas'
  var _pickerAnchorEl = null;
  var _includeSchemaExample = true;
  var _activeTarget = null; // { el, scope }
  var _triggerRange = null; // { node, start, end, query, mode } (or { start, end, query, mode } for textarea fallback)
  var _matches = [];
  var _activeIndex = 0;
  var _allFiles = [];
  var _isLoading = false;
  var _filterRafPending = false;
  var _initialized = false;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _isElectronDesktop() {
    return Boolean(global.Desktop && typeof global.Desktop.listByPath === 'function');
  }

  function _countWords(text) {
    var s = String(text || '').trim();
    return s ? s.split(/\s+/).length : 0;
  }

  function _formatChars(n) {
    var num = Number(n) || 0;
    if (num >= 1000) return (num / 1000).toFixed(num >= 10000 ? 0 : 1) + 'k';
    return String(num);
  }

  function _getScopeForEl(el) {
    if (!el) return 'compose';
    return el.id === 'ais-followup-input' ? 'followup' : 'compose';
  }

  function _serializeRichInput(el) {
    if (!el) return '';
    var parts = [];
    function walk(node, isTopChild) {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || '');
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.classList && node.classList.contains('ais-inline-chip')) {
        parts.push(node.getAttribute('data-name') || '');
        return;
      }
      var tag = node.tagName;
      if (tag === 'BR') {
        parts.push('\n');
        return;
      }
      var isBlock = tag === 'DIV' || tag === 'P';
      if (isBlock && isTopChild && parts.length > 0 && !/\n$/.test(parts[parts.length - 1])) {
        parts.push('\n');
      }
      for (var i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i], false);
      }
    }
    for (var c = 0; c < el.childNodes.length; c++) {
      walk(el.childNodes[c], true);
    }
    return parts.join('').replace(/\u00a0/g, ' ');
  }

  function _setRichInputText(el, text) {
    if (!el) return;
    var val = String(text == null ? '' : text);
    el.textContent = '';
    if (!val) {
      _syncAttachmentsWithDom(_getScopeForEl(el), el);
      return;
    }
    var lines = val.replace(/\r\n/g, '\n').split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (i > 0) el.appendChild(document.createElement('br'));
      if (lines[i]) el.appendChild(document.createTextNode(lines[i]));
    }
    _syncAttachmentsWithDom(_getScopeForEl(el), el);
  }

  function _moveCaretToEnd(el) {
    if (!el || !global.getSelection) return;
    try {
      var sel = global.getSelection();
      if (!sel) return;
      var range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {}
  }

  function _installRichShim(el) {
    if (!el || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return;
    if (el.getAttribute('data-rich-shim') === '1') return;
    el.setAttribute('data-rich-shim', '1');

    // Sync localized placeholder if i18n ran before shim installation
    var i18nKey = el.getAttribute('data-i18n-placeholder');
    if (i18nKey && global.i18n && typeof global.i18n.t === 'function') {
      var translated = global.i18n.t(i18nKey);
      if (translated && translated !== i18nKey) {
        el.setAttribute('data-placeholder', translated);
      }
    }

    Object.defineProperty(el, 'value', {
      configurable: true,
      get: function () {
        return _serializeRichInput(el);
      },
      set: function (next) {
        _setRichInputText(el, next);
      }
    });

    Object.defineProperty(el, 'disabled', {
      configurable: true,
      get: function () {
        return el.getAttribute('contenteditable') === 'false';
      },
      set: function (flag) {
        var isDis = Boolean(flag);
        el.setAttribute('contenteditable', isDis ? 'false' : 'true');
        el.classList.toggle('is-disabled', isDis);
      }
    });

    Object.defineProperty(el, 'placeholder', {
      configurable: true,
      get: function () {
        return el.getAttribute('data-placeholder') || '';
      },
      set: function (val) {
        el.setAttribute('data-placeholder', String(val == null ? '' : val));
      }
    });

    el.setSelectionRange = function () {
      _moveCaretToEnd(el);
    };

    // Handle clipboard image/audio pastes via AiStudioMedia before plain-text paste
    el.addEventListener('paste', function (e) {
      if (e.clipboardData && e.clipboardData.items && global.AiStudioMedia) {
        var items = e.clipboardData.items;
        for (var pi = 0; pi < items.length; pi++) {
          var it = items[pi];
          if (it && it.kind === 'file' && it.type && (it.type.indexOf('image/') === 0 || it.type.indexOf('audio/') === 0)) {
            var blob = typeof it.getAsFile === 'function' ? it.getAsFile() : null;
            if (blob) {
              e.preventDefault();
              global.AiStudioMedia.attachFile(blob);
              return;
            }
          }
        }
      }
      e.preventDefault();
      var text = '';
      if (e.clipboardData && typeof e.clipboardData.getData === 'function') {
        text = e.clipboardData.getData('text/plain') || '';
      }
      if (!text) return;
      try {
        if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
          document.execCommand('insertText', false, text);
          return;
        }
      } catch (_) {}
      var sel = global.getSelection ? global.getSelection() : null;
      if (sel && sel.rangeCount) {
        var range = sel.getRangeAt(0);
        range.deleteContents();
        var tn = document.createTextNode(text);
        range.insertNode(tn);
        range.setStartAfter(tn);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        el.appendChild(document.createTextNode(text));
        _moveCaretToEnd(el);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  function _detectTriggerInText(before) {
    var atIdx = before.lastIndexOf('@');
    var hashIdx = before.lastIndexOf('#');
    var idx = -1;
    var mode = 'files';
    if (atIdx >= hashIdx && atIdx !== -1) {
      idx = atIdx;
      mode = 'files';
    } else if (hashIdx !== -1) {
      idx = hashIdx;
      mode = 'schemas';
    }
    if (idx === -1) return null;
    if (idx > 0 && !/[\s\u00a0([{"'`]/.test(before.charAt(idx - 1))) return null;
    var query = before.slice(idx + 1);
    if (/[\s\u00a0\r\n]/.test(query)) return null;
    return { start: idx, query: query, mode: mode };
  }

  function _findTrigger(el) {
    if (!el) return null;
    if (el.isContentEditable) {
      var sel = global.getSelection ? global.getSelection() : null;
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
      var range = sel.getRangeAt(0);
      var node = range.startContainer;
      if (!node || !el.contains(node)) return null;
      if (node.nodeType !== 3) return null;
      var offset = range.startOffset;
      var textBefore = (node.nodeValue || '').slice(0, offset);
      var hit = _detectTriggerInText(textBefore);
      if (!hit) return null;
      return { node: node, start: hit.start, end: offset, query: hit.query, mode: hit.mode };
    }
    var val = el.value || '';
    var caret = typeof el.selectionStart === 'number' ? el.selectionStart : val.length;
    if (caret !== el.selectionEnd) return null;
    var before = val.slice(0, caret);
    var tHit = _detectTriggerInText(before);
    if (!tHit) return null;
    return { node: null, start: tHit.start, end: caret, query: tHit.query, mode: tHit.mode };
  }

  function _getAllSchemas() {
    if (!global.SchemaContext || typeof global.SchemaContext.listSchemas !== 'function') return [];
    return global.SchemaContext.listSchemas();
  }

  function _rankSchemas(schemas, rawQuery) {
    var q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return schemas.slice(0, MAX_VISIBLE_RESULTS);
    var scored = [];
    for (var i = 0; i < schemas.length; i++) {
      var s = schemas[i];
      var idL = String(s.id || '').toLowerCase();
      var lblL = String(s.label || '').toLowerCase();
      var hay = s.searchText || (idL + ' ' + lblL);
      var score = -1;
      if (idL.indexOf(q) === 0) score = 0;
      else if (lblL.indexOf(q) === 0) score = 1;
      else if (idL.indexOf(q) !== -1 || lblL.indexOf(q) !== -1) score = 2;
      else if (hay.indexOf(q) !== -1) score = 3;
      if (score !== -1) scored.push({ schema: s, score: score });
    }
    scored.sort(function (a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return String(a.schema.label || a.schema.id).localeCompare(String(b.schema.label || b.schema.id));
    });
    return scored.slice(0, MAX_VISIBLE_RESULTS).map(function (x) { return x.schema; });
  }

  function _rankFiles(files, rawQuery) {
    var q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return files.slice(0, MAX_VISIBLE_RESULTS);
    var scored = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var nameL = f.name.toLowerCase();
      var relL = f.relPath.toLowerCase();
      var score = -1;
      if (nameL.indexOf(q) === 0) score = 0;
      else if (nameL.indexOf(q) !== -1) score = 1;
      else if (relL.indexOf(q) !== -1) score = 2;
      if (score !== -1) scored.push({ file: f, score: score });
    }
    scored.sort(function (a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return a.file.relPath.localeCompare(b.file.relPath);
    });
    return scored.slice(0, MAX_VISIBLE_RESULTS).map(function (s) { return s.file; });
  }

  function _ensurePopover() {
    if (_popoverEl) return _popoverEl;
    var pop = document.createElement('div');
    pop.id = 'ais-mention-popover';
    pop.className = 'ais-mention-popover';
    pop.setAttribute('role', 'listbox');
    pop.hidden = true;

    var head = document.createElement('div');
    head.className = 'ais-mention-head';

    var titleWrap = document.createElement('span');
    titleWrap.className = 'ais-mention-head-title';
    var fIcon = document.createElement('img');
    fIcon.src = '../assets/icons/folder.svg';
    fIcon.width = 13;
    fIcon.height = 13;
    fIcon.alt = '';
    var titleSpan = document.createElement('span');
    titleSpan.textContent = _t('aisMentionHeader', 'User folder files');
    titleWrap.appendChild(fIcon);
    titleWrap.appendChild(titleSpan);

    var headActions = document.createElement('span');
    headActions.className = 'ais-mention-head-actions';

    var rawLabel = document.createElement('label');
    rawLabel.className = 'ais-raw-html-toggle ais-mention-raw-toggle';
    rawLabel.title = _t('aisRawHtmlHelp', 'Include raw HTML tags, scripts, and styles when loading .html files');
    var rawChk = document.createElement('input');
    rawChk.type = 'checkbox';
    rawChk.id = 'ais-mention-raw-html-chk';
    var mainRawChk = document.getElementById('ais-raw-html-chk');
    rawChk.checked = Boolean(mainRawChk && mainRawChk.checked);
    rawChk.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    rawChk.addEventListener('change', function () {
      var targetChk = document.getElementById('ais-raw-html-chk');
      if (targetChk) targetChk.checked = rawChk.checked;
      var app = global.AiStudioApp;
      if (app && typeof app.getConfig === 'function' && typeof app.saveConfig === 'function') {
        app.getConfig().readRawHtml = Boolean(rawChk.checked);
        app.saveConfig();
      }
      refreshHtmlAttachments();
    });
    var rawSpan = document.createElement('span');
    rawSpan.textContent = _t('aisRawHtmlLabel', 'Raw HTML');
    rawLabel.appendChild(rawChk);
    rawLabel.appendChild(rawSpan);

    var refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'ais-mini-btn';
    refreshBtn.title = _t('aisMentionRefreshTitle', 'Refresh file list');
    refreshBtn.setAttribute('aria-label', refreshBtn.title);
    var rIcon = document.createElement('img');
    rIcon.src = '../assets/icons/refresh.svg';
    rIcon.width = 11;
    rIcon.height = 11;
    rIcon.alt = '';
    refreshBtn.appendChild(rIcon);
    refreshBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    refreshBtn.addEventListener('click', function () { _loadFiles(true); });

    headActions.appendChild(rawLabel);
    headActions.appendChild(refreshBtn);

    var schemaExLabel = document.createElement('label');
    schemaExLabel.className = 'ais-raw-html-toggle ais-mention-raw-toggle';
    schemaExLabel.title = _t('aisSchemaExampleHelp', 'Include a minimal valid JSON example after the schema specification');
    var schemaExChk = document.createElement('input');
    schemaExChk.type = 'checkbox';
    schemaExChk.id = 'ais-mention-schema-example-chk';
    schemaExChk.checked = _includeSchemaExample;
    schemaExChk.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    schemaExChk.addEventListener('change', function () {
      _includeSchemaExample = Boolean(schemaExChk.checked);
      refreshSchemaAttachments();
    });
    var schemaExSpan = document.createElement('span');
    schemaExSpan.textContent = _t('aisSchemaExampleLabel', 'JSON example');
    schemaExLabel.appendChild(schemaExChk);
    schemaExLabel.appendChild(schemaExSpan);
    schemaExLabel.hidden = true;
    headActions.appendChild(schemaExLabel);

    head.appendChild(titleWrap);
    head.appendChild(headActions);

    var searchWrap = document.createElement('div');
    searchWrap.className = 'ais-mention-schema-search';
    searchWrap.hidden = true;
    var searchIn = document.createElement('input');
    searchIn.type = 'text';
    searchIn.className = 'ais-input';
    searchIn.placeholder = _t('aisSchemaFilterPlaceholder', 'Filter schemas…');
    searchIn.setAttribute('autocomplete', 'off');
    searchIn.addEventListener('input', function () {
      if (!_open || _mode !== 'schemas') return;
      if (_triggerRange) _triggerRange.query = searchIn.value;
      _scheduleRender();
    });
    searchIn.addEventListener('keydown', function (e) {
      if (!_open || _mode !== 'schemas') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        _updateActiveRowInPlace(_activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        _updateActiveRowInPlace(_activeIndex - 1);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (_matches.length && _matches[_activeIndex]) {
          e.preventDefault();
          e.stopPropagation();
          _selectSchema(_matches[_activeIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
    searchWrap.appendChild(searchIn);

    var list = document.createElement('div');
    list.className = 'ais-mention-list';
    list.addEventListener('mousedown', function (e) { e.preventDefault(); });
    list.addEventListener('click', function (e) {
      var item = e.target.closest('.ais-mention-item[data-mention-idx]');
      if (!item) return;
      var idx = parseInt(item.getAttribute('data-mention-idx'), 10);
      if (!isNaN(idx) && _matches[idx]) {
        if (_mode === 'schemas') _selectSchema(_matches[idx]);
        else _selectFile(_matches[idx]);
      }
    });

    pop.appendChild(head);
    pop.appendChild(searchWrap);
    pop.appendChild(list);
    document.body.appendChild(pop);

    _popoverEl = pop;
    _listEl = list;
    _headIconEl = fIcon;
    _headTitleEl = titleSpan;
    _rawToggleWrap = rawLabel;
    _refreshBtnEl = refreshBtn;
    _schemaExToggleWrap = schemaExLabel;
    _schemaExChk = schemaExChk;
    _schemaSearchWrap = searchWrap;
    _schemaSearchInput = searchIn;
    return pop;
  }

  function _positionPopover(el) {
    if (!_popoverEl || !el) return;
    var rect = el.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = global.innerHeight || document.documentElement.clientHeight || 768;
    var popWidth = Math.min(460, Math.max(260, Math.min(rect.width, vw - 16)));
    _popoverEl.style.width = popWidth + 'px';

    var left = Math.max(8, Math.min(rect.left, vw - popWidth - 8));
    var spaceBelow = vh - rect.bottom - 12;
    var spaceAbove = rect.top - 12;
    var estHeight = Math.min(310, Math.max(140, _popoverEl.offsetHeight || 220));
    var top = (spaceBelow < estHeight && spaceAbove > spaceBelow)
      ? Math.max(8, rect.top - estHeight - 6)
      : Math.min(vh - estHeight - 8, rect.bottom + 6);

    _popoverEl.style.left = Math.round(left) + 'px';
    _popoverEl.style.top = Math.round(top) + 'px';
  }

  function _updateActiveRowInPlace(nextIdx) {
    if (!_listEl || !_matches.length) return;
    var wrapped = (nextIdx + _matches.length) % _matches.length;
    if (wrapped === _activeIndex) return;
    var prevEl = _listEl.querySelector('.ais-mention-item.is-active');
    if (prevEl) {
      prevEl.classList.remove('is-active');
      prevEl.setAttribute('aria-selected', 'false');
    }
    _activeIndex = wrapped;
    var nextEl = _listEl.querySelector('.ais-mention-item[data-mention-idx="' + _activeIndex + '"]');
    if (nextEl) {
      nextEl.classList.add('is-active');
      nextEl.setAttribute('aria-selected', 'true');
      nextEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function _applyPopoverMode(mode, showSearch) {
    _mode = mode === 'schemas' ? 'schemas' : 'files';
    if (!_popoverEl) return;
    _popoverEl.setAttribute('data-mode', _mode);
    if (_mode === 'schemas') {
      if (_headIconEl) _headIconEl.src = '../assets/icons/manage-database.svg';
      if (_headTitleEl) _headTitleEl.textContent = _t('aisSchemaHeader', 'Database schemas');
      if (_rawToggleWrap) _rawToggleWrap.hidden = true;
      if (_refreshBtnEl) _refreshBtnEl.hidden = true;
      if (_schemaExToggleWrap) _schemaExToggleWrap.hidden = false;
      if (_schemaExChk) _schemaExChk.checked = _includeSchemaExample;
      if (_schemaSearchWrap) _schemaSearchWrap.hidden = !showSearch;
    } else {
      if (_headIconEl) _headIconEl.src = '../assets/icons/folder.svg';
      if (_headTitleEl) _headTitleEl.textContent = _t('aisMentionHeader', 'User folder files');
      if (_rawToggleWrap) _rawToggleWrap.hidden = false;
      if (_refreshBtnEl) _refreshBtnEl.hidden = false;
      if (_schemaExToggleWrap) _schemaExToggleWrap.hidden = true;
      if (_schemaSearchWrap) _schemaSearchWrap.hidden = true;
    }
  }

  function _renderSchemaList() {
    var query = _triggerRange ? _triggerRange.query : '';
    var all = _getAllSchemas();
    _matches = _rankSchemas(all, query);
    _activeIndex = 0;

    if (!_matches.length) {
      var emptyMsg = document.createElement('div');
      emptyMsg.className = 'ais-mention-empty';
      emptyMsg.textContent = _t('aisSchemaEmpty', 'No matching database schemas.');
      _listEl.appendChild(emptyMsg);
      return;
    }

    var frag = document.createDocumentFragment();
    for (var i = 0; i < _matches.length; i++) {
      var s = _matches[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ais-mention-item' + (i === _activeIndex ? ' is-active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', i === _activeIndex ? 'true' : 'false');
      btn.setAttribute('data-mention-idx', String(i));

      var icon = document.createElement('img');
      icon.src = '../assets/icons/manage-database.svg';
      icon.width = 13;
      icon.height = 13;
      icon.alt = '';
      icon.className = 'ais-mention-item-icon';

      var main = document.createElement('span');
      main.className = 'ais-mention-item-main';

      var nameEl = document.createElement('span');
      nameEl.className = 'ais-mention-item-name';
      nameEl.textContent = '#' + s.id + ' — ' + s.label;
      main.appendChild(nameEl);

      if (s.apps && s.apps.length) {
        var subEl = document.createElement('span');
        subEl.className = 'ais-mention-item-folder';
        subEl.textContent = s.apps.join(', ');
        main.appendChild(subEl);
      }

      var extEl = document.createElement('span');
      extEl.className = 'ais-mention-ext';
      extEl.textContent = _t('aisSchemaFieldsMeta', '{count} fields').replace('{count}', String(s.fieldCount));

      btn.appendChild(icon);
      btn.appendChild(main);
      btn.appendChild(extEl);
      frag.appendChild(btn);
    }
    _listEl.appendChild(frag);
  }

  function _renderList() {
    if (!_listEl) return;
    _listEl.textContent = '';

    if (_mode === 'schemas') {
      _renderSchemaList();
      return;
    }

    if (!_isElectronDesktop()) {
      var webMsg = document.createElement('div');
      webMsg.className = 'ais-mention-empty';
      webMsg.textContent = _t('aisMentionWebFallback', 'User folder browsing requires the desktop app.');
      _listEl.appendChild(webMsg);
      return;
    }

    if (_isLoading && !_allFiles.length) {
      var loadMsg = document.createElement('div');
      loadMsg.className = 'ais-mention-empty';
      loadMsg.textContent = _t('aisMentionLoading', 'Scanning user folder…');
      _listEl.appendChild(loadMsg);
      return;
    }

    var query = _triggerRange ? _triggerRange.query : '';
    _matches = _rankFiles(_allFiles, query);
    _activeIndex = 0;

    if (!_matches.length) {
      var emptyMsg = document.createElement('div');
      emptyMsg.className = 'ais-mention-empty';
      emptyMsg.textContent = _t('aisMentionEmpty', 'No matching files in user folder.');
      _listEl.appendChild(emptyMsg);
      return;
    }

    var frag = document.createDocumentFragment();
    for (var i = 0; i < _matches.length; i++) {
      var f = _matches[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ais-mention-item' + (i === _activeIndex ? ' is-active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', i === _activeIndex ? 'true' : 'false');
      btn.setAttribute('data-mention-idx', String(i));

      var icon = document.createElement('img');
      icon.src = '../assets/icons/file-text.svg';
      icon.width = 13;
      icon.height = 13;
      icon.alt = '';
      icon.className = 'ais-mention-item-icon';

      var main = document.createElement('span');
      main.className = 'ais-mention-item-main';

      var nameEl = document.createElement('span');
      nameEl.className = 'ais-mention-item-name';
      nameEl.textContent = f.name;
      main.appendChild(nameEl);

      if (f.folder) {
        var folderEl = document.createElement('span');
        folderEl.className = 'ais-mention-item-folder';
        folderEl.textContent = f.folder;
        main.appendChild(folderEl);
      }

      var extEl = document.createElement('span');
      extEl.className = 'ais-mention-ext';
      extEl.textContent = String(f.ext || 'txt').toUpperCase();

      btn.appendChild(icon);
      btn.appendChild(main);
      btn.appendChild(extEl);
      frag.appendChild(btn);
    }
    _listEl.appendChild(frag);
  }

  function _scheduleRender() {
    if (_filterRafPending) return;
    _filterRafPending = true;
    requestAnimationFrame(function () {
      _filterRafPending = false;
      if (!_open) return;
      _renderList();
      if (_activeTarget) _positionPopover(_activeTarget.el);
    });
  }

  async function _loadFiles(forceRefresh) {
    if (!_isElectronDesktop() || !global.AiStudioContext || typeof global.AiStudioContext.listUserFiles !== 'function') {
      _allFiles = [];
      if (_open) _scheduleRender();
      return;
    }
    _isLoading = true;
    if (_open && !_allFiles.length) _renderList();
    try {
      var files = await global.AiStudioContext.listUserFiles({ forceRefresh: Boolean(forceRefresh) });
      _allFiles = Array.isArray(files) ? files : [];
    } catch (_) {
      _allFiles = [];
    } finally {
      _isLoading = false;
      if (_open) _scheduleRender();
    }
  }

  function _openFor(target, range, options) {
    _ensurePopover();
    var opts = options || {};
    var nextMode = (range && range.mode === 'schemas') ? 'schemas' : 'files';
    var showSearch = Boolean(opts.showSearch);
    _pickerAnchorEl = opts.anchorEl || null;
    _applyPopoverMode(nextMode, showSearch);
    var popRawChk = document.getElementById('ais-mention-raw-html-chk');
    var mainRawChk = document.getElementById('ais-raw-html-chk');
    if (popRawChk && mainRawChk) popRawChk.checked = Boolean(mainRawChk.checked);
    _activeTarget = target;
    _triggerRange = range;
    var wasOpen = _open;
    var prevMode = _popoverEl.getAttribute('data-mode');
    _open = true;
    _popoverEl.hidden = false;
    _renderList();
    _positionPopover(_pickerAnchorEl || target.el);
    if (nextMode === 'files' && (!wasOpen || prevMode !== 'files')) {
      _loadFiles(false);
    }
    if (nextMode === 'schemas' && showSearch && _schemaSearchInput) {
      _schemaSearchInput.value = '';
      setTimeout(function () { try { _schemaSearchInput.focus(); } catch (_) {} }, 0);
    }
  }

  function openSchemaPicker(anchorEl) {
    var composeEl = document.getElementById('ais-question-input');
    if (!composeEl) return;
    if (_open && _mode === 'schemas' && _pickerAnchorEl === anchorEl) {
      close();
      return;
    }
    _openFor(
      { el: composeEl, scope: 'compose' },
      { node: null, start: -1, end: -1, query: '', mode: 'schemas', fromButton: true },
      { anchorEl: anchorEl || composeEl, showSearch: true }
    );
  }

  function close() {
    _open = false;
    _triggerRange = null;
    _activeTarget = null;
    _pickerAnchorEl = null;
    _matches = [];
    _activeIndex = 0;
    if (_popoverEl) _popoverEl.hidden = true;
  }

  function _notifyWordCount() {
    if (global.AiStudioApp && typeof global.AiStudioApp.updateInputWordCount === 'function') {
      global.AiStudioApp.updateInputWordCount();
    }
  }

  function _syncAttachmentsWithDom(scope, el) {
    if (!el || !el.isContentEditable) return;
    var chips = el.querySelectorAll('.ais-inline-chip[data-relpath]');
    var present = {};
    for (var i = 0; i < chips.length; i++) {
      present[chips[i].getAttribute('data-relpath')] = true;
    }
    _attachments[scope] = (_attachments[scope] || []).filter(function (a) {
      return Boolean(present[a.relPath]);
    });
  }

  function _createInlineChip(fileEntry, existing) {
    var removeTitle = _t('aisMentionRemoveTitle', 'Remove attached file');
    var chip = document.createElement('span');
    chip.className = 'ais-inline-chip' + (existing ? '' : ' is-loading');
    chip.setAttribute('contenteditable', 'false');
    chip.setAttribute('data-relpath', fileEntry.relPath);
    chip.setAttribute('data-name', fileEntry.name);
    chip.title = fileEntry.relPath + (existing && existing.truncated ? ' (truncated)' : '');

    var icon = document.createElement('img');
    icon.src = '../assets/icons/file-text.svg';
    icon.width = 12;
    icon.height = 12;
    icon.alt = '';

    var nameEl = document.createElement('span');
    nameEl.className = 'ais-inline-chip-name';
    nameEl.textContent = fileEntry.name;

    var metaEl = document.createElement('span');
    metaEl.className = 'ais-inline-chip-meta';
    metaEl.textContent = existing ? _formatChars(existing.text.length) : '…';

    var rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'ais-inline-chip-remove';
    rmBtn.setAttribute('aria-label', removeTitle);
    rmBtn.title = removeTitle;
    var rmImg = document.createElement('img');
    rmImg.src = '../assets/icons/close.svg';
    rmImg.width = 9;
    rmImg.height = 9;
    rmImg.alt = '';
    rmBtn.appendChild(rmImg);

    chip.appendChild(icon);
    chip.appendChild(nameEl);
    chip.appendChild(metaEl);
    chip.appendChild(rmBtn);
    return chip;
  }

  function _insertChipAtRange(el, range, chip) {
    var textNode = range.node;
    var parent = textNode && textNode.parentNode;
    if (!parent) {
      el.appendChild(chip);
      var tail = document.createTextNode(' ');
      el.appendChild(tail);
      _moveCaretToEnd(el);
      return;
    }

    var full = textNode.nodeValue || '';
    var before = full.slice(0, range.start);
    var after = full.slice(range.end);

    var r = document.createRange();
    r.setStart(textNode, range.start);
    r.setEnd(textNode, range.end);
    r.deleteContents();

    var afterNeedsSpace = !after || !/^[\s\u00a0]/.test(after);
    var spaceNode = document.createTextNode(afterNeedsSpace ? ' ' : '');

    if (before.length === 0) {
      parent.insertBefore(chip, textNode);
      parent.insertBefore(spaceNode, textNode);
    } else {
      var refNode = textNode.nextSibling;
      parent.insertBefore(chip, refNode);
      parent.insertBefore(spaceNode, refNode);
    }

    var sel = global.getSelection ? global.getSelection() : null;
    if (sel) {
      var caretRange = document.createRange();
      if (afterNeedsSpace) {
        caretRange.setStart(spaceNode, 1);
      } else {
        caretRange.setStartAfter(chip);
      }
      caretRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caretRange);
    }
    el.focus();
  }

  async function _selectFile(fileEntry) {
    if (!_activeTarget || !_triggerRange || !fileEntry) return;
    var el = _activeTarget.el;
    var scope = _activeTarget.scope;
    var range = _triggerRange;

    close();

    if (global.AiStudioMedia && (global.AiStudioMedia.isImageFile(fileEntry.name) || global.AiStudioMedia.isAudioFile(fileEntry.name))) {
      // Remove the @query trigger text before attaching to the media strip
      if (el.isContentEditable && range.node && range.node.parentNode) {
        var rmRange = document.createRange();
        rmRange.setStart(range.node, range.start);
        rmRange.setEnd(range.node, range.end);
        rmRange.deleteContents();
      }
      if (global.Desktop && typeof global.Desktop.readByPath === 'function') {
        try {
          var binRes = await global.Desktop.readByPath('user', fileEntry.relPath, { encoding: 'base64' });
          if (binRes && binRes.ok && binRes.content) {
            var binStr = atob(binRes.content);
            var bytes = new Uint8Array(binStr.length);
            for (var bi = 0; bi < binStr.length; bi++) bytes[bi] = binStr.charCodeAt(bi);
            var extLow = String(fileEntry.ext || '').toLowerCase();
            var mimeGuess = global.AiStudioMedia.isImageFile(fileEntry.name)
              ? ('image/' + (extLow === 'jpg' ? 'jpeg' : (extLow || 'png')))
              : ('audio/' + (extLow === 'mp3' ? 'mpeg' : (extLow === 'm4a' ? 'mp4' : (extLow || 'wav'))));
            var mediaFile = new File([bytes], fileEntry.name, { type: mimeGuess });
            await global.AiStudioMedia.attachFile(mediaFile);
            return;
          }
        } catch (mErr) {
          if (typeof global.showToast === 'function') {
            global.showToast((mErr && mErr.message) || _t('aisCtxReadError', 'Could not read text from this file.'), true);
          }
        }
      }
      return;
    }

    var existing = (_attachments[scope] || []).find(function (a) {
      return a.relPath === fileEntry.relPath;
    });

    var chip = _createInlineChip(fileEntry, existing);
    if (el.isContentEditable) {
      _insertChipAtRange(el, range, chip);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      var val = el.value || '';
      el.value = val.slice(0, range.start) + fileEntry.name + ' ' + val.slice(range.end);
      el.focus();
    }

    if (existing) {
      _notifyWordCount();
      return;
    }

    if (!global.AiStudioContext || typeof global.AiStudioContext.readUserFile !== 'function') return;
    var res = await global.AiStudioContext.readUserFile(fileEntry, { rawHtml: _isRawHtmlEnabled() });
    if (!res || !res.ok) {
      if (chip && chip.parentNode) chip.remove();
      _syncAttachmentsWithDom(scope, el);
      _notifyWordCount();
      if (typeof global.showToast === 'function') {
        global.showToast((res && res.error) || _t('aisCtxReadError', 'Could not read text from this file.'), true);
      }
      return;
    }

    // Update chip in-place (if user didn't already delete it while loading)
    if (chip && chip.isConnected) {
      chip.classList.remove('is-loading');
      chip.title = (res.relPath || fileEntry.relPath) + (res.truncated ? ' (truncated)' : '');
      var metaEl = chip.querySelector('.ais-inline-chip-meta');
      if (metaEl) metaEl.textContent = _formatChars(res.text.length);

      _attachments[scope].push({
        name: res.name || fileEntry.name,
        relPath: res.relPath || fileEntry.relPath,
        text: res.text,
        truncated: Boolean(res.truncated),
        maxChars: res.maxChars || 60000
      });
      _notifyWordCount();

      if (typeof global.showToast === 'function') {
        var msg = res.truncated
          ? _t('aisCtxTruncatedToast', 'Loaded {name} (truncated to {max} chars)').replace('{name}', res.name).replace('{max}', String(res.maxChars || 60000))
          : _t('aisCtxLoadedToast', 'Loaded context: {name}').replace('{name}', res.name);
        global.showToast(msg);
      }
    }
  }

  function _createSchemaChip(schemaEntry, formattedText) {
    var removeTitle = _t('aisSchemaRemoveTitle', 'Remove attached schema');
    var chip = document.createElement('span');
    chip.className = 'ais-inline-chip ais-inline-chip-schema';
    chip.setAttribute('contenteditable', 'false');
    chip.setAttribute('data-relpath', 'schema:' + schemaEntry.id);
    chip.setAttribute('data-schema-id', schemaEntry.id);
    chip.setAttribute('data-name', '#' + schemaEntry.id);
    chip.title = schemaEntry.label + ' (#' + schemaEntry.id + ')';

    var icon = document.createElement('img');
    icon.src = '../assets/icons/manage-database.svg';
    icon.width = 12;
    icon.height = 12;
    icon.alt = '';

    var nameEl = document.createElement('span');
    nameEl.className = 'ais-inline-chip-name';
    nameEl.textContent = '#' + schemaEntry.id;

    var metaEl = document.createElement('span');
    metaEl.className = 'ais-inline-chip-meta';
    metaEl.textContent = _formatChars(String(formattedText || '').length);

    var rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'ais-inline-chip-remove';
    rmBtn.setAttribute('aria-label', removeTitle);
    rmBtn.title = removeTitle;
    var rmImg = document.createElement('img');
    rmImg.src = '../assets/icons/close.svg';
    rmImg.width = 9;
    rmImg.height = 9;
    rmImg.alt = '';
    rmBtn.appendChild(rmImg);

    chip.appendChild(icon);
    chip.appendChild(nameEl);
    chip.appendChild(metaEl);
    chip.appendChild(rmBtn);
    return chip;
  }

  function _selectSchema(schemaEntry) {
    if (!_activeTarget || !_triggerRange || !schemaEntry) return;
    if (!global.SchemaContext || typeof global.SchemaContext.formatSchemaSpec !== 'function') return;
    var el = _activeTarget.el;
    var scope = _activeTarget.scope;
    var range = _triggerRange;

    close();

    var relKey = 'schema:' + schemaEntry.id;
    var text = global.SchemaContext.formatSchemaSpec(schemaEntry.id, { includeExample: _includeSchemaExample });
    if (!text) return;

    var existing = (_attachments[scope] || []).find(function (a) {
      return a.relPath === relKey;
    });

    var chip = _createSchemaChip(schemaEntry, existing ? existing.text : text);
    if (el.isContentEditable) {
      if (range.fromButton || !range.node) {
        var current = _serializeRichInput(el);
        if (current.length > 0 && !/\s$/.test(current)) {
          el.appendChild(document.createTextNode(' '));
        }
        el.appendChild(chip);
        el.appendChild(document.createTextNode(' '));
        _moveCaretToEnd(el);
        el.focus();
      } else {
        _insertChipAtRange(el, range, chip);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      var val = el.value || '';
      if (range.fromButton) {
        el.value = (val ? val.trimEnd() + ' ' : '') + '#' + schemaEntry.id + ' ';
      } else {
        el.value = val.slice(0, range.start) + '#' + schemaEntry.id + ' ' + val.slice(range.end);
      }
      el.focus();
    }

    if (!existing) {
      _attachments[scope].push({
        kind: 'schema',
        schemaId: schemaEntry.id,
        name: '#' + schemaEntry.id,
        relPath: relKey,
        text: text,
        truncated: false,
        maxChars: text.length
      });
      if (typeof global.showToast === 'function') {
        global.showToast(_t('aisSchemaLoadedToast', 'Attached schema: {name}').replace('{name}', schemaEntry.label));
      }
    }
    _notifyWordCount();
  }

  function refreshSchemaAttachments() {
    if (!global.SchemaContext || typeof global.SchemaContext.formatSchemaSpec !== 'function') return;
    var scopes = ['compose', 'followup'];
    for (var s = 0; s < scopes.length; s++) {
      var scope = scopes[s];
      var list = _attachments[scope] || [];
      var container = document.getElementById(scope === 'followup' ? 'ais-followup-input' : 'ais-question-input');
      for (var i = 0; i < list.length; i++) {
        var att = list[i];
        if (!att || att.kind !== 'schema') continue;
        var nextText = global.SchemaContext.formatSchemaSpec(att.schemaId, { includeExample: _includeSchemaExample });
        if (!nextText) continue;
        att.text = nextText;
        att.maxChars = nextText.length;
        if (container) {
          var chips = container.querySelectorAll('.ais-inline-chip[data-schema-id]');
          for (var c = 0; c < chips.length; c++) {
            if (chips[c].getAttribute('data-schema-id') === att.schemaId) {
              var metaEl = chips[c].querySelector('.ais-inline-chip-meta');
              if (metaEl) metaEl.textContent = _formatChars(nextText.length);
            }
          }
        }
      }
    }
    _notifyWordCount();
  }

  function _bindInput(el, scope) {
    if (!el || el.getAttribute('data-mentions-bound') === '1') return;
    el.setAttribute('data-mentions-bound', '1');
    _installRichShim(el);
    var target = { el: el, scope: scope };

    function evaluate() {
      if (el.isContentEditable) {
        _syncAttachmentsWithDom(scope, el);
      }
      var range = _findTrigger(el);
      if (range) {
        if (_open && _activeTarget && _activeTarget.el === el && _mode === range.mode) {
          _triggerRange = range;
          _scheduleRender();
        } else {
          _openFor(target, range);
        }
      } else if (_open && _activeTarget && _activeTarget.el === el && !(_triggerRange && _triggerRange.fromButton)) {
        close();
      }
      _notifyWordCount();
    }

    el.addEventListener('input', evaluate);
    el.addEventListener('click', function (e) {
      var rmBtn = e.target.closest('.ais-inline-chip-remove');
      if (rmBtn) {
        e.preventDefault();
        e.stopPropagation();
        var chip = rmBtn.closest('.ais-inline-chip');
        if (chip) chip.remove();
        _syncAttachmentsWithDom(scope, el);
        _notifyWordCount();
        el.focus();
        return;
      }
      evaluate();
    });
    el.addEventListener('keyup', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        evaluate();
      }
    });
    el.addEventListener('keydown', function (e) {
      if (!_open || !_activeTarget || _activeTarget.el !== el) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        _updateActiveRowInPlace(_activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        _updateActiveRowInPlace(_activeIndex - 1);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (_matches.length && _matches[_activeIndex]) {
          e.preventDefault();
          e.stopPropagation();
          if (_mode === 'schemas') _selectSchema(_matches[_activeIndex]);
          else _selectFile(_matches[_activeIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
  }

  function appendText(el, text) {
    if (!el || !text) return;
    if (!el.isContentEditable) {
      var prev = el.value.trim();
      el.value = prev ? (prev + ' ' + text) : text;
      return;
    }
    var current = _serializeRichInput(el);
    var needsSpace = current.length > 0 && !/\s$/.test(current);
    el.appendChild(document.createTextNode((needsSpace ? ' ' : '') + text));
    _moveCaretToEnd(el);
  }

  function init() {
    if (_initialized) return;
    _initialized = true;
    var composeEl = document.getElementById('ais-question-input');
    var followEl = document.getElementById('ais-followup-input');
    if (composeEl) _bindInput(composeEl, 'compose');
    if (followEl) _bindInput(followEl, 'followup');

    document.addEventListener('pointerdown', function (e) {
      if (!_open) return;
      if (_popoverEl && _popoverEl.contains(e.target)) return;
      if (_activeTarget && _activeTarget.el === e.target) return;
      if (_pickerAnchorEl && _pickerAnchorEl.contains(e.target)) return;
      close();
    });

    global.addEventListener('resize', function () {
      if (_open && (_pickerAnchorEl || _activeTarget)) _positionPopover(_pickerAnchorEl || _activeTarget.el);
    }, { passive: true });
  }

  function needsContextModeChoice(scope, options) {
    var list = _attachments[scope || 'compose'] || [];
    var fileList = list.filter(function (a) { return !a || a.kind !== 'schema'; });
    if (!fileList.length) {
      return { needed: false, totalChars: 0, threshold: 0, fileCount: 0 };
    }
    if (global.AiStudioRetrieval && typeof global.AiStudioRetrieval.exceedsThreshold === 'function') {
      var info = global.AiStudioRetrieval.exceedsThreshold(fileList, options);
      return {
        needed: Boolean(info && info.exceeds),
        totalChars: (info && info.totalChars) || 0,
        threshold: (info && info.threshold) || 0,
        fileCount: (info && info.fileCount) || fileList.length
      };
    }
    return { needed: false, totalChars: 0, threshold: 0, fileCount: fileList.length };
  }

  function buildContextForQuery(scope, query, options) {
    var list = _attachments[scope || 'compose'] || [];
    if (!list.length) {
      return {
        contextText: '',
        usedRetrieval: false,
        totalChars: 0,
        selectedChars: 0,
        selectedChunks: 0,
        totalChunks: 0
      };
    }
    var schemaList = list.filter(function (a) { return a && a.kind === 'schema'; });
    var fileList = list.filter(function (a) { return !a || a.kind !== 'schema'; });

    var schemaText = schemaList.map(function (a) {
      return '--- Database Schema: ' + a.name + ' ---\n' + a.text;
    }).join('\n\n');

    var fileRes = {
      contextText: '',
      usedRetrieval: false,
      totalChars: 0,
      selectedChars: 0,
      selectedChunks: 0,
      totalChunks: 0
    };
    if (fileList.length) {
      if (global.AiStudioRetrieval && typeof global.AiStudioRetrieval.buildContext === 'function') {
        fileRes = global.AiStudioRetrieval.buildContext(fileList, query || '', options);
      } else {
        var raw = fileList.map(function (a) {
          return '--- File: ' + a.relPath + ' ---\n' + a.text;
        }).join('\n\n');
        fileRes = {
          contextText: raw,
          usedRetrieval: false,
          totalChars: raw.length,
          selectedChars: raw.length,
          selectedChunks: fileList.length,
          totalChunks: fileList.length
        };
      }
    }

    var combined = [schemaText, fileRes.contextText].filter(Boolean).join('\n\n');
    return {
      contextText: combined,
      usedRetrieval: Boolean(fileRes.usedRetrieval),
      totalChars: schemaText.length + (fileRes.totalChars || 0),
      selectedChars: combined.length,
      selectedChunks: schemaList.length + (fileRes.selectedChunks || 0),
      totalChunks: schemaList.length + (fileRes.totalChunks || 0)
    };
  }

  function getCombinedContext(scope, query) {
    return buildContextForQuery(scope, query).contextText;
  }

  function getAttachmentsSummary(scope) {
    var list = _attachments[scope || 'compose'] || [];
    if (!list.length) return null;
    var label = list.length === 1
      ? list[0].name
      : list.map(function (a) { return a.name; }).join(', ');
    var combined = getCombinedContext(scope || 'compose');
    return {
      count: list.length,
      label: label,
      preview: combined.length > 160 ? combined.slice(0, 160) + '…' : combined
    };
  }

  function getAttachmentsWordCount(scope) {
    var list = _attachments[scope || 'compose'] || [];
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      total += _countWords(list[i].text);
    }
    return total;
  }

  function _clearChipsFromEl(el) {
    if (!el || !el.isContentEditable) return;
    var chips = el.querySelectorAll('.ais-inline-chip');
    for (var i = 0; i < chips.length; i++) chips[i].remove();
  }

  function clearAttachments(scope) {
    var composeEl = document.getElementById('ais-question-input');
    var followEl = document.getElementById('ais-followup-input');
    if (!scope || scope === 'compose') {
      _attachments.compose = [];
      _clearChipsFromEl(composeEl);
    }
    if (!scope || scope === 'followup') {
      _attachments.followup = [];
      _clearChipsFromEl(followEl);
    }
    _notifyWordCount();
  }

  function _isRawHtmlEnabled() {
    var mainChk = document.getElementById('ais-raw-html-chk');
    if (mainChk) return Boolean(mainChk.checked);
    var popChk = document.getElementById('ais-mention-raw-html-chk');
    if (popChk) return Boolean(popChk.checked);
    var app = global.AiStudioApp;
    var cfg = (app && typeof app.getConfig === 'function') ? app.getConfig() : null;
    return Boolean(cfg && cfg.readRawHtml);
  }

  async function refreshHtmlAttachments() {
    if (!global.AiStudioContext || typeof global.AiStudioContext.readUserFile !== 'function') return;
    var rawFlag = _isRawHtmlEnabled();
    var scopes = ['compose', 'followup'];
    for (var s = 0; s < scopes.length; s++) {
      var scope = scopes[s];
      var list = _attachments[scope] || [];
      var container = document.getElementById(scope === 'followup' ? 'ais-followup-input' : 'ais-question-input');
      for (var i = 0; i < list.length; i++) {
        var att = list[i];
        if (!att || !/\.html?$/i.test(att.relPath || att.name || '')) continue;
        var res = await global.AiStudioContext.readUserFile({
          name: att.name,
          relPath: att.relPath
        }, { rawHtml: rawFlag });
        if (res && res.ok) {
          att.text = res.text;
          att.truncated = Boolean(res.truncated);
          if (container) {
            var chips = container.querySelectorAll('.ais-inline-chip');
            for (var c = 0; c < chips.length; c++) {
              if (chips[c].getAttribute('data-relpath') === att.relPath) {
                var metaEl = chips[c].querySelector('.ais-inline-chip-meta');
                if (metaEl) metaEl.textContent = _formatChars(res.text.length);
                chips[c].title = att.relPath + (res.truncated ? ' (truncated)' : '');
              }
            }
          }
        }
      }
    }
    _notifyWordCount();
  }

  global.AiStudioMentions = {
    init: init,
    isOpen: function () { return _open; },
    close: close,
    appendText: appendText,
    openSchemaPicker: openSchemaPicker,
    refreshSchemaAttachments: refreshSchemaAttachments,
    refreshHtmlAttachments: refreshHtmlAttachments,
    needsContextModeChoice: needsContextModeChoice,
    buildContextForQuery: buildContextForQuery,
    getCombinedContext: getCombinedContext,
    getAttachmentsSummary: getAttachmentsSummary,
    getAttachmentsWordCount: getAttachmentsWordCount,
    clearAttachments: clearAttachments
  };
})(typeof window !== 'undefined' ? window : this);
