/**
 * js/shared/save-to-database.js
 * Shared "Save in database" context menu, submenu, and Quick Save modal
 * for Document Editor, Viewer, and AI Studio.
 */
(function (global) {
  'use strict';

  var NEW_FILE_SENTINEL = '__NEW_FILE__';
  var LAST_FILE_STORAGE_PREFIX = 'cmt_s2db_last_file_';

  var RECORD_ID_PREFIXES = {
    wordbanks: 'wb_',
    dictations: 'dic_',
    storybanks: 'story_',
    testbanks: 'test_'
  };

  var DATABASE_TYPES = [
    {
      key: 'wordbanks',
      target: 'customWordbanks',
      varName: 'customVocabBank',
      icon: 'book.svg',
      labelKey: 's2dbTypeWordBank',
      labelFallback: 'Word Bank',
      defaultFileName: 'saved-words.js',
      fields: [
        { key: 'word', labelKey: 's2dbFieldWord', fallback: 'Word / Phrase', kind: 'text', primary: true, required: true },
        { key: 'partOfSpeech', labelKey: 's2dbFieldPos', fallback: 'Part of speech', kind: 'text', half: true, placeholder: 'noun, verb, adj.' },
        { key: 'level', labelKey: 's2dbFieldLevel', fallback: 'Level', kind: 'text', half: true, placeholder: 'A1, B2, C1' },
        { key: 'definition', labelKey: 's2dbFieldDefinition', fallback: 'Definition', kind: 'array-lines' },
        { key: 'exampleSentence', labelKey: 's2dbFieldExample', fallback: 'Example sentence', kind: 'array-lines' },
        { key: 'french', labelKey: 's2dbFieldFrench', fallback: 'French', kind: 'text', half: true },
        { key: 'english', labelKey: 's2dbFieldEnglish', fallback: 'English', kind: 'text', half: true },
        { key: 'theme', labelKey: 's2dbFieldTheme', fallback: 'Theme', kind: 'text' }
      ]
    },
    {
      key: 'sentencebanks',
      target: 'customSentences',
      varName: 'customSentenceBank',
      icon: 'sentence.svg',
      labelKey: 's2dbTypeSentenceBank',
      labelFallback: 'Sentence Bank',
      defaultFileName: 'saved-sentences.js',
      fields: [
        { key: 'title', labelKey: 's2dbFieldTitle', fallback: 'Title / Label', kind: 'text' },
        { key: 'part1', labelKey: 's2dbFieldSentencePart1', fallback: 'Sentence / Part 1', kind: 'textarea', primary: true, required: true },
        { key: 'part2', labelKey: 's2dbFieldSentencePart2', fallback: 'Part 2 (optional)', kind: 'text', half: true },
        { key: 'part3', labelKey: 's2dbFieldSentencePart3', fallback: 'Part 3 (optional)', kind: 'text', half: true }
      ]
    },
    {
      key: 'quotebanks',
      target: 'customQuotes',
      varName: 'customQuoteBank',
      icon: 'quote.svg',
      labelKey: 's2dbTypeQuoteBank',
      labelFallback: 'Quote Bank',
      defaultFileName: 'saved-quotes.js',
      fields: [
        { key: 'quote', labelKey: 's2dbFieldQuote', fallback: 'Quote', kind: 'textarea', primary: true, required: true },
        { key: 'author', labelKey: 's2dbFieldAuthor', fallback: 'Author', kind: 'text', half: true },
        { key: 'theme', labelKey: 's2dbFieldTheme', fallback: 'Theme', kind: 'text', half: true },
        { key: 'explanation', labelKey: 's2dbFieldExplanation', fallback: 'Explanation / Note', kind: 'textarea' },
        { key: 'keywords', labelKey: 's2dbFieldKeywords', fallback: 'Keywords (comma-separated)', kind: 'array-comma' }
      ]
    },
    {
      key: 'dictations',
      target: 'customDictations',
      varName: 'customDictationBank',
      icon: 'mic.svg',
      labelKey: 's2dbTypeDictationBank',
      labelFallback: 'Dictation Bank',
      defaultFileName: 'saved-dictations.js',
      fields: [
        { key: 'title', labelKey: 's2dbFieldTitle', fallback: 'Title', kind: 'text' },
        { key: 'text', labelKey: 's2dbFieldText', fallback: 'Dictation text', kind: 'textarea', primary: true, required: true },
        { key: 'level', labelKey: 's2dbFieldLevel', fallback: 'Level', kind: 'text', half: true, placeholder: 'A1, B2, C1' },
        { key: 'theme', labelKey: 's2dbFieldTheme', fallback: 'Theme', kind: 'text', half: true }
      ]
    },
    {
      key: 'gapfillbanks',
      target: 'customGapfillbanks',
      varName: 'customGapFillBank',
      icon: 'gapfill.svg',
      labelKey: 's2dbTypeGapFillBank',
      labelFallback: 'Gap-Fill Bank',
      defaultFileName: 'saved-gapfills.js',
      fields: [
        { key: 'sentence', labelKey: 's2dbFieldSentence', fallback: 'Sentence', kind: 'textarea', primary: true, required: true },
        { key: 'removedWord', labelKey: 's2dbFieldRemovedWord', fallback: 'Removed word', kind: 'text', half: true },
        { key: 'infinitive', labelKey: 's2dbFieldInfinitive', fallback: 'Infinitive / Base form', kind: 'text', half: true },
        { key: 'grammarType', labelKey: 's2dbFieldGrammarType', fallback: 'Grammar type', kind: 'text', half: true },
        { key: 'level', labelKey: 's2dbFieldLevel', fallback: 'Level', kind: 'text', half: true, placeholder: 'A1, B2, C1' }
      ]
    },
    {
      key: 'errorbanks',
      target: 'customErrorbanks',
      varName: 'customErrorBank',
      icon: 'error.svg',
      labelKey: 's2dbTypeErrorBank',
      labelFallback: 'Error Bank',
      defaultFileName: 'saved-errors.js',
      fields: [
        { key: 'erroneous', labelKey: 's2dbFieldErroneous', fallback: 'Erroneous text', kind: 'textarea', primary: true, required: true },
        { key: 'correct', labelKey: 's2dbFieldCorrect', fallback: 'Corrected text', kind: 'textarea' },
        { key: 'explanation', labelKey: 's2dbFieldExplanation', fallback: 'Explanation', kind: 'textarea' },
        { key: 'category', labelKey: 's2dbFieldCategory', fallback: 'Category', kind: 'text' }
      ]
    },
    {
      key: 'storybanks',
      target: 'customStorybanks',
      varName: 'customStoryBank',
      icon: 'book.svg',
      labelKey: 's2dbTypeStoryBank',
      labelFallback: 'Story Bank',
      defaultFileName: 'saved-stories.js',
      fields: [
        { key: 'title', labelKey: 's2dbFieldTitle', fallback: 'Title', kind: 'text', required: true },
        { key: 'synopsis', labelKey: 's2dbFieldSynopsis', fallback: 'Synopsis / Excerpt', kind: 'textarea', primary: true },
        { key: 'level', labelKey: 's2dbFieldLevel', fallback: 'Level', kind: 'text', half: true, placeholder: 'A1, B2, C1' },
        { key: 'theme', labelKey: 's2dbFieldTheme', fallback: 'Theme', kind: 'text', half: true }
      ]
    },
    {
      key: 'testbanks',
      target: 'customExercises',
      varName: 'customExerciseBank',
      icon: 'award.svg',
      labelKey: 's2dbTypeTestBank',
      labelFallback: 'Test / Exercise Bank',
      defaultFileName: 'saved-exercises.js',
      fields: [
        { key: 'title', labelKey: 's2dbFieldTitle', fallback: 'Title', kind: 'text', required: true },
        { key: 'type', labelKey: 's2dbFieldType', fallback: 'Exercise type', kind: 'text', half: true, placeholder: 'short-answer, essay' },
        { key: 'subject', labelKey: 's2dbFieldSubject', fallback: 'Subject', kind: 'text', half: true },
        { key: 'instructions', labelKey: 's2dbFieldInstructions', fallback: 'Instructions / Content', kind: 'textarea', primary: true },
        { key: 'points', labelKey: 's2dbFieldPoints', fallback: 'Points', kind: 'number', half: true }
      ]
    },
    {
      key: 'quizzes',
      target: 'customQuizzes',
      varName: 'customQuizBank',
      icon: 'quiz.svg',
      labelKey: 's2dbTypeQuizBank',
      labelFallback: 'Quiz Bank',
      defaultFileName: 'saved-quizzes.js',
      fields: [
        { key: 'question', labelKey: 's2dbFieldQuestion', fallback: 'Question', kind: 'textarea', primary: true, required: true },
        { key: 'answer 1', labelKey: 's2dbFieldAnswer1', fallback: 'Answer 1', kind: 'text', half: true },
        { key: 'answer 2', labelKey: 's2dbFieldAnswer2', fallback: 'Answer 2', kind: 'text', half: true },
        { key: 'answer 3', labelKey: 's2dbFieldAnswer3', fallback: 'Answer 3', kind: 'text', half: true },
        { key: 'answer 4', labelKey: 's2dbFieldAnswer4', fallback: 'Answer 4', kind: 'text', half: true },
        { key: 'correctAnswer', labelKey: 's2dbFieldCorrectAnswer', fallback: 'Correct answer', kind: 'text', half: true },
        { key: 'theme', labelKey: 's2dbFieldTheme', fallback: 'Theme', kind: 'text', half: true }
      ]
    }
  ];

  var _ctxMenuEl = null;
  var _submenuEl = null;
  var _submenuHideTimer = null;
  var _ctxSelectedText = '';
  var _ctxOptions = {};
  var _modalBackdrop = null;
  var _activeTypeDef = null;
  var _modalSaving = false;
  var _globalBound = false;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _truncate(str, max) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    return s.length > max ? (s.slice(0, max - 1) + '…') : s;
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _getIconPath(iconName) {
    return '../assets/icons/' + iconName;
  }

  function _getTypeDef(typeKey) {
    for (var i = 0; i < DATABASE_TYPES.length; i++) {
      if (DATABASE_TYPES[i].key === typeKey) return DATABASE_TYPES[i];
    }
    return null;
  }

  function _generateId(typeKey) {
    var prefix = RECORD_ID_PREFIXES[typeKey];
    if (!prefix) return '';
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return prefix + global.crypto.randomUUID();
    }
    return prefix + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function _sanitizeFileName(rawName, fallbackName) {
    var name = String(rawName || '').trim();
    if (!name) name = fallbackName || 'saved-entries.js';
    name = name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-');
    if (!/\.js$/i.test(name)) name += '.js';
    return name;
  }

  function _detectVarName(text, fallbackVar) {
    var src = String(text || '');
    var mArr = src.match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[\r\n\s]*\[/m);
    if (mArr) return mArr[1];
    var m = src.match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
    return m ? m[1] : (fallbackVar || 'customData');
  }

  function _parseRecords(text) {
    var raw = String(text || '').trim();
    if (!raw) return [];
    // Try pure JSON first
    try {
      var parsedJson = JSON.parse(raw);
      if (Array.isArray(parsedJson)) return parsedJson;
    } catch (_) {}

    // Try stripping JS assignment wrapper and evaluating safely for array literal
    var varName = _detectVarName(raw, '');
    if (varName) {
      try {
        var fn = new Function(raw + '\nreturn (typeof ' + varName + ' !== "undefined" ? ' + varName + ' : []);');
        var res = fn();
        if (Array.isArray(res)) return res;
      } catch (_) {}
    }

    // Fallback: slice from first '[' to last ']'
    var firstBracket = raw.indexOf('[');
    var lastBracket = raw.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      var slice = raw.slice(firstBracket, lastBracket + 1);
      try {
        var arr = JSON.parse(slice);
        if (Array.isArray(arr)) return arr;
      } catch (_) {}
      try {
        var arrFn = new Function('return (' + slice + ');');
        var evaluated = arrFn();
        if (Array.isArray(evaluated)) return evaluated;
      } catch (_) {}
    }
    return [];
  }

  function _serializeJs(varName, records, typeKey) {
    var outData = records;
    if (typeKey === 'wordbanks' && global.WordbankSchema && typeof global.WordbankSchema.compactWordbankArray === 'function' && Array.isArray(records)) {
      outData = global.WordbankSchema.compactWordbankArray(records);
    }
    var iso = new Date().toISOString();
    var json = JSON.stringify(outData, function (key, value) {
      if (key === '_fi' || key === '_ri' || key === '_src' || key === '_fKey' || key === '_fSearch') {
        return undefined;
      }
      return value;
    }, 2);
    return '// ' + varName + '\n// lastModified: ' + iso + '\nconst ' + varName + ' = ' + json + ';\n';
  }

  function _isElectronDesktop() {
    return Boolean(global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron());
  }

  function _webStoreKey(target, filename) {
    return 'cmt_s2db_web_' + target + '_' + filename;
  }

  function _webListKey(target) {
    return 'cmt_s2db_web_list_' + target;
  }

  async function _listFiles(def) {
    if (_isElectronDesktop() && typeof global.Desktop.listFiles === 'function') {
      try {
        var res = await global.Desktop.listFiles(def.target, { extensions: ['.js'] });
        if (res && res.ok && Array.isArray(res.files)) {
          return res.files.map(function (f) {
            return typeof f === 'string' ? f : (f && (f.filename || f.name)) || '';
          }).filter(Boolean).sort();
        }
      } catch (err) {
        console.warn('SaveToDatabase: listFiles failed for', def.target, err);
      }
    }
    try {
      var raw = global.localStorage.getItem(_webListKey(def.target));
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.sort() : [];
    } catch (_) {
      return [];
    }
  }

  async function _readFile(def, filename) {
    if (_isElectronDesktop() && typeof global.Desktop.readText === 'function') {
      try {
        var res = await global.Desktop.readText(def.target, filename);
        if (res && res.ok && typeof res.content === 'string') {
          return {
            exists: true,
            varName: _detectVarName(res.content, def.varName),
            records: _parseRecords(res.content)
          };
        }
      } catch (err) {
        console.warn('SaveToDatabase: readText failed for', def.target, filename, err);
      }
      return { exists: false, varName: def.varName, records: [] };
    }
    try {
      var stored = global.localStorage.getItem(_webStoreKey(def.target, filename));
      if (stored) {
        return {
          exists: true,
          varName: _detectVarName(stored, def.varName),
          records: _parseRecords(stored)
        };
      }
    } catch (_) {}
    return { exists: false, varName: def.varName, records: [] };
  }

  async function _writeFile(def, filename, varName, records) {
    var content = _serializeJs(varName, records, def.key);
    if (_isElectronDesktop() && typeof global.Desktop.saveText === 'function') {
      var res = await global.Desktop.saveText(def.target, filename, content);
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Failed to save database file.');
      }
      try {
        if (typeof BroadcastChannel === 'function') {
          var ch = new BroadcastChannel('cmt-data-changed');
          ch.postMessage({ type: 'database-updated', target: def.target, filename: filename, typeKey: def.key });
          ch.close();
        }
      } catch (_) {}
      return true;
    }
    // Web fallback via localStorage
    global.localStorage.setItem(_webStoreKey(def.target, filename), content);
    var files = await _listFiles(def);
    if (files.indexOf(filename) === -1) {
      files.push(filename);
      global.localStorage.setItem(_webListKey(def.target), JSON.stringify(files));
    }
    return true;
  }

  function _getLastFile(typeKey) {
    try { return global.localStorage.getItem(LAST_FILE_STORAGE_PREFIX + typeKey) || ''; } catch (_) { return ''; }
  }

  function _setLastFile(typeKey, filename) {
    try { global.localStorage.setItem(LAST_FILE_STORAGE_PREFIX + typeKey, filename); } catch (_) {}
  }

  function _ensureGlobalListeners() {
    if (_globalBound) return;
    _globalBound = true;

    document.addEventListener('pointerdown', function (e) {
      var inCtx = _ctxMenuEl && !_ctxMenuEl.hidden && _ctxMenuEl.contains(e.target);
      var inSub = _submenuEl && !_submenuEl.hidden && _submenuEl.contains(e.target);
      if (!inCtx && !inSub) {
        closeContextMenu();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (_modalBackdrop && !_modalBackdrop.hidden) {
          closeModal();
          return;
        }
        closeContextMenu();
      }
    });

    global.addEventListener('resize', closeContextMenu);
    global.addEventListener('blur', closeContextMenu);
  }

  function _ensureSubmenu() {
    if (_submenuEl) return _submenuEl;
    var el = document.createElement('div');
    el.id = 's2db-submenu-panel';
    el.className = 's2db-submenu-panel';
    el.setAttribute('role', 'menu');
    el.hidden = true;

    var itemsHtml = DATABASE_TYPES.map(function (def) {
      return '<button type="button" class="s2db-ctx-item" role="menuitem" data-s2db-type="' + _esc(def.key) + '">'
        + '<img src="' + _esc(_getIconPath(def.icon)) + '" alt="" />'
        + '<span>' + _esc(_t(def.labelKey, def.labelFallback)) + '</span>'
        + '</button>';
    }).join('');
    el.innerHTML = itemsHtml;

    el.addEventListener('mouseenter', function () {
      if (_submenuHideTimer) {
        clearTimeout(_submenuHideTimer);
        _submenuHideTimer = null;
      }
    });

    el.addEventListener('mouseleave', function () {
      _scheduleHideSubmenu();
    });

    el.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-s2db-type]');
      if (!btn) return;
      var typeKey = btn.getAttribute('data-s2db-type');
      var text = _ctxSelectedText;
      var opts = _ctxOptions || {};
      var onBeforeOpen = opts.onSelectType;
      closeContextMenu();
      if (typeof onBeforeOpen === 'function') {
        try { onBeforeOpen(typeKey, text); } catch (_) {}
      }
      openModal(typeKey, text, opts);
    });

    document.body.appendChild(el);
    _submenuEl = el;
    return el;
  }

  function _scheduleHideSubmenu() {
    if (_submenuHideTimer) clearTimeout(_submenuHideTimer);
    _submenuHideTimer = setTimeout(function () {
      _submenuHideTimer = null;
      if (_submenuEl) _submenuEl.hidden = true;
    }, 180);
  }

  function showSubmenuForTrigger(triggerEl, selectedText, options) {
    if (!triggerEl) return;
    _ensureGlobalListeners();
    if (_submenuHideTimer) {
      clearTimeout(_submenuHideTimer);
      _submenuHideTimer = null;
    }
    _ctxSelectedText = String(selectedText || '').trim();
    _ctxOptions = options || {};

    var sub = _ensureSubmenu();
    sub.hidden = false;

    var tRect = triggerEl.getBoundingClientRect();
    var sRect = sub.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = global.innerHeight || document.documentElement.clientHeight || 768;

    var left = tRect.right + 4;
    if (left + sRect.width > vw - 8) {
      left = Math.max(8, tRect.left - sRect.width - 4);
    }
    var top = tRect.top - 4;
    if (top + sRect.height > vh - 8) {
      top = Math.max(8, vh - sRect.height - 8);
    }
    sub.style.left = left + 'px';
    sub.style.top = top + 'px';
  }

  function hideSubmenuSoon() {
    _scheduleHideSubmenu();
  }

  function hideSubmenuNow() {
    if (_submenuHideTimer) {
      clearTimeout(_submenuHideTimer);
      _submenuHideTimer = null;
    }
    if (_submenuEl) _submenuEl.hidden = true;
  }

  function isInsideSubmenu(target) {
    return Boolean(target && _submenuEl && !_submenuEl.hidden && _submenuEl.contains(target));
  }

  function buildTriggerButtonHtml(buttonClass) {
    var cls = buttonClass || 's2db-ctx-item';
    return '<button type="button" class="' + _esc(cls) + '" data-s2db-trigger="1" aria-haspopup="menu">'
      + '<img src="' + _esc(_getIconPath('add-db.svg')) + '" alt="" />'
      + '<span>' + _esc(_t('s2dbMenuTitle', 'Save in database…')) + '</span>'
      + '<img src="' + _esc(_getIconPath('triangle-right.svg')) + '" class="s2db-submenu-arrow" alt="" />'
      + '</button>';
  }

  function wireTriggerButton(containerEl, getTextFn, options) {
    if (!containerEl) return;
    var btn = containerEl.querySelector('[data-s2db-trigger]');
    if (!btn) return;
    btn.addEventListener('mouseenter', function () {
      var text = typeof getTextFn === 'function' ? getTextFn() : '';
      showSubmenuForTrigger(btn, text, options);
    });
    btn.addEventListener('mouseleave', function () {
      hideSubmenuSoon();
    });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var text = typeof getTextFn === 'function' ? getTextFn() : '';
      showSubmenuForTrigger(btn, text, options);
    });
  }

  function _ensureContextMenu() {
    if (_ctxMenuEl) return _ctxMenuEl;
    var menu = document.createElement('div');
    menu.id = 's2db-ctx-menu';
    menu.className = 's2db-ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    document.body.appendChild(menu);
    _ctxMenuEl = menu;
    return menu;
  }

  function closeContextMenu() {
    hideSubmenuNow();
    if (_ctxMenuEl) _ctxMenuEl.hidden = true;
  }

  function openContextMenu(text, clientX, clientY, options) {
    var clean = String(text || '').trim();
    if (!clean) return;
    _ensureGlobalListeners();
    hideSubmenuNow();

    var opts = options || {};
    _ctxSelectedText = clean;
    _ctxOptions = opts;

    var menu = _ensureContextMenu();
    var preview = _truncate(clean, 30);
    var parts = [
      '<div class="s2db-ctx-sublabel" title="' + _esc(clean) + '">"' + _esc(preview) + '"</div>'
    ];

    if (Array.isArray(opts.extraActions) && opts.extraActions.length) {
      opts.extraActions.forEach(function (act, idx) {
        if (act === 'sep') {
          parts.push('<div class="s2db-ctx-sep"></div>');
          return;
        }
        parts.push(
          '<button type="button" class="s2db-ctx-item" role="menuitem" data-s2db-extra="' + idx + '">'
          + (act.icon ? '<img src="' + _esc(_getIconPath(act.icon)) + '" alt="" />' : '')
          + '<span>' + _esc(act.label) + '</span>'
          + '</button>'
        );
      });
      parts.push('<div class="s2db-ctx-sep"></div>');
    }

    parts.push(buildTriggerButtonHtml('s2db-ctx-item'));

    if (opts.showCopy !== false) {
      parts.push('<div class="s2db-ctx-sep"></div>');
      parts.push(
        '<button type="button" class="s2db-ctx-item" role="menuitem" data-s2db-copy="1">'
        + '<img src="' + _esc(_getIconPath('copy.svg')) + '" alt="" />'
        + '<span>' + _esc(_t('boardAiCopyAnswer', 'Copy')) + '</span>'
        + '</button>'
      );
    }

    menu.innerHTML = parts.join('');
    menu.hidden = false;

    menu.querySelectorAll('[data-s2db-extra]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-s2db-extra'), 10);
        var action = opts.extraActions && opts.extraActions[idx];
        closeContextMenu();
        if (action && typeof action.onClick === 'function') action.onClick(clean);
      });
    });

    var copyBtn = menu.querySelector('[data-s2db-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        closeContextMenu();
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(clean).then(function () {
            _toast(_t('s2dbCopied', 'Copied to clipboard.'));
          }).catch(function () {});
        }
      });
    }

    wireTriggerButton(menu, function () { return _ctxSelectedText; }, opts);

    var rect = menu.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = global.innerHeight || document.documentElement.clientHeight || 768;
    var left = Math.max(8, Math.min(clientX, vw - rect.width - 8));
    var top = Math.max(8, Math.min(clientY, vh - rect.height - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function _getSelectionInDoc(doc, container) {
    if (!doc || typeof doc.getSelection !== 'function') return '';
    var sel = doc.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    var text = String(sel.toString() || '').trim();
    if (!text) return '';
    if (!container) return text;
    var anchor = sel.anchorNode;
    var focus = sel.focusNode;
    return ((anchor && container.contains(anchor)) || (focus && container.contains(focus))) ? text : '';
  }

  function attachContextMenu(container, options) {
    if (!container || container.__s2dbBound) return;
    container.__s2dbBound = true;
    var opts = options || {};

    container.addEventListener('contextmenu', function (e) {
      var selected = _getSelectionInDoc(document, container);
      if (!selected) return;
      e.preventDefault();
      e.stopPropagation();
      openContextMenu(selected, e.clientX, e.clientY, opts);
    });

    container.addEventListener('scroll', closeContextMenu, { passive: true });
  }

  function attachToIframe(iframe, options) {
    if (!iframe || iframe.__s2dbFrameBound) return;
    iframe.__s2dbFrameBound = true;
    var opts = options || {};

    function bindInner() {
      try {
        var doc = iframe.contentDocument;
        if (!doc || doc.__s2dbDocBound) return;
        doc.__s2dbDocBound = true;
        doc.addEventListener('contextmenu', function (e) {
          var selected = _getSelectionInDoc(doc, doc.body);
          if (!selected) return;
          e.preventDefault();
          e.stopPropagation();
          var rect = iframe.getBoundingClientRect();
          openContextMenu(selected, rect.left + e.clientX, rect.top + e.clientY, opts);
        });
        doc.addEventListener('pointerdown', function () {
          closeContextMenu();
        });
      } catch (_) {}
    }

    iframe.addEventListener('load', bindInner);
    bindInner();
  }

  function _ensureModal() {
    if (_modalBackdrop) return _modalBackdrop;
    var backdrop = document.createElement('div');
    backdrop.id = 's2db-modal-backdrop';
    backdrop.className = 's2db-modal-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = [
      '<div class="s2db-modal" role="dialog" aria-modal="true" aria-labelledby="s2db-modal-title">',
      '  <div class="s2db-modal-header">',
      '    <div class="s2db-modal-title-wrap">',
      '      <img id="s2db-modal-icon" src="../assets/icons/add-db.svg" alt="" />',
      '      <h3 class="s2db-modal-title" id="s2db-modal-title"></h3>',
      '    </div>',
      '    <button type="button" class="s2db-modal-close" id="s2db-modal-close" aria-label="Close">',
      '      <img src="../assets/icons/close.svg" alt="" />',
      '    </button>',
      '  </div>',
      '  <form class="s2db-modal-body" id="s2db-modal-form">',
      '    <div class="s2db-field">',
      '      <label class="s2db-label" for="s2db-file-select" id="s2db-file-label"></label>',
      '      <div class="s2db-file-row">',
      '        <select class="s2db-select" id="s2db-file-select"></select>',
      '      </div>',
      '      <div class="s2db-newfile-wrap" id="s2db-newfile-wrap" hidden>',
      '        <label class="s2db-label" for="s2db-newfile-input" id="s2db-newfile-label"></label>',
      '        <input type="text" class="s2db-input" id="s2db-newfile-input" />',
      '      </div>',
      '    </div>',
      '    <div class="s2db-divider"></div>',
      '    <div id="s2db-af-review" class="s2db-af-review" hidden></div>',
      '    <div id="s2db-fields-container"></div>',
      '  </form>',
      '  <div class="s2db-modal-footer">',
      '    <button type="button" class="s2db-btn s2db-btn-ai" id="s2db-autofill-btn">',
      '      <img src="../assets/icons/sparkles.svg" alt="" />',
      '      <span id="s2db-autofill-label"></span>',
      '    </button>',
      '    <div class="s2db-footer-right">',
      '      <button type="button" class="s2db-btn s2db-btn-secondary" id="s2db-cancel-btn"></button>',
      '      <button type="button" class="s2db-btn s2db-btn-primary" id="s2db-save-btn">',
      '        <img src="../assets/icons/save.svg" alt="" />',
      '        <span id="s2db-save-label"></span>',
      '      </button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');

    document.body.appendChild(backdrop);
    _modalBackdrop = backdrop;

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
    backdrop.querySelector('#s2db-modal-close').addEventListener('click', closeModal);
    backdrop.querySelector('#s2db-cancel-btn').addEventListener('click', closeModal);
    backdrop.querySelector('#s2db-save-btn').addEventListener('click', _submitModal);
    backdrop.querySelector('#s2db-autofill-btn').addEventListener('click', _autofillWithAi);
    backdrop.querySelector('#s2db-modal-form').addEventListener('submit', function (e) {
      e.preventDefault();
      _submitModal();
    });
    backdrop.querySelector('#s2db-file-select').addEventListener('change', function () {
      var wrap = backdrop.querySelector('#s2db-newfile-wrap');
      var input = backdrop.querySelector('#s2db-newfile-input');
      var isNew = this.value === NEW_FILE_SENTINEL;
      wrap.hidden = !isNew;
      if (isNew && _activeTypeDef) {
        if (!input.value.trim()) input.value = _activeTypeDef.defaultFileName;
        input.focus();
      }
    });

    return backdrop;
  }

  function _renderFields(container, def, prefillText) {
    var html = [];
    var fields = def.fields;
    var i = 0;

    function fieldMarkup(f) {
      var id = 's2db-f-' + f.key.replace(/[^a-zA-Z0-9_-]/g, '_');
      var val = f.primary ? prefillText : '';
      var label = _esc(_t(f.labelKey, f.fallback));
      var reqMark = f.required ? ' *' : '';
      var ph = f.placeholder ? ' placeholder="' + _esc(f.placeholder) + '"' : '';
      var inputHtml = '';
      if (f.kind === 'textarea' || f.kind === 'array-lines') {
        inputHtml = '<textarea class="s2db-textarea" id="' + id + '" data-s2db-field="' + _esc(f.key) + '" data-s2db-kind="' + _esc(f.kind) + '"' + ph + '>' + _esc(val) + '</textarea>';
      } else if (f.kind === 'number') {
        inputHtml = '<input type="number" step="any" class="s2db-input" id="' + id + '" data-s2db-field="' + _esc(f.key) + '" data-s2db-kind="number" value="' + _esc(val) + '"' + ph + ' />';
      } else {
        inputHtml = '<input type="text" class="s2db-input" id="' + id + '" data-s2db-field="' + _esc(f.key) + '" data-s2db-kind="' + _esc(f.kind) + '" value="' + _esc(val) + '"' + ph + ' />';
      }
      return '<div class="s2db-field">'
        + '<label class="s2db-label" for="' + id + '">' + label + reqMark + '</label>'
        + inputHtml
        + '</div>';
    }

    while (i < fields.length) {
      var f = fields[i];
      if (f.half && i + 1 < fields.length && fields[i + 1].half) {
        html.push('<div class="s2db-field-row">' + fieldMarkup(f) + fieldMarkup(fields[i + 1]) + '</div>');
        i += 2;
      } else {
        html.push(fieldMarkup(f));
        i += 1;
      }
    }
    container.innerHTML = html.join('');
  }

  async function openModal(typeKey, text, options) {
    var def = _getTypeDef(typeKey);
    if (!def) return;
    _ensureGlobalListeners();

    var backdrop = _ensureModal();
    _activeTypeDef = def;
    var cleanText = String(text || '').trim();

    backdrop.querySelector('#s2db-modal-icon').setAttribute('src', _getIconPath(def.icon));
    backdrop.querySelector('#s2db-modal-title').textContent = _t('s2dbSaveToPrefix', 'Save to') + ' ' + _t(def.labelKey, def.labelFallback);
    backdrop.querySelector('#s2db-file-label').textContent = _t('s2dbTargetFile', 'Target file');
    backdrop.querySelector('#s2db-newfile-label').textContent = _t('s2dbNewFileName', 'New file name (.js)');
    backdrop.querySelector('#s2db-cancel-btn').textContent = _t('s2dbCancel', 'Cancel');
    backdrop.querySelector('#s2db-save-label').textContent = _t('s2dbSaveBtn', 'Save');
    var aiBtn = backdrop.querySelector('#s2db-autofill-btn');
    var aiLabel = backdrop.querySelector('#s2db-autofill-label');
    if (aiLabel) aiLabel.textContent = _t('s2dbAutofillAi', 'Autofill with AI');
    if (aiBtn) {
      var hasSlm = Boolean(global.SlmService && typeof global.SlmService.generateJson === 'function');
      aiBtn.hidden = !hasSlm;
      aiBtn.disabled = false;
    }

    var fieldsWrap = backdrop.querySelector('#s2db-fields-container');
    _clearAfReview();
    _renderFields(fieldsWrap, def, cleanText);

    var selectEl = backdrop.querySelector('#s2db-file-select');
    var newWrap = backdrop.querySelector('#s2db-newfile-wrap');
    var newInput = backdrop.querySelector('#s2db-newfile-input');
    selectEl.innerHTML = '<option value="">' + _esc(_t('s2dbLoadingFiles', 'Loading files…')) + '</option>';
    newWrap.hidden = true;
    newInput.value = def.defaultFileName;
    backdrop.hidden = false;

    var files = await _listFiles(def);
    var lastFile = _getLastFile(def.key);
    var optHtml = files.map(function (fn) {
      return '<option value="' + _esc(fn) + '">' + _esc(fn) + '</option>';
    });
    optHtml.push('<option value="' + NEW_FILE_SENTINEL + '">+ ' + _esc(_t('s2dbCreateNewFile', 'Create new file…')) + '</option>');
    selectEl.innerHTML = optHtml.join('');

    if (files.length && lastFile && files.indexOf(lastFile) !== -1) {
      selectEl.value = lastFile;
    } else if (files.length) {
      selectEl.value = files[0];
    } else {
      selectEl.value = NEW_FILE_SENTINEL;
      newWrap.hidden = false;
      newInput.value = def.defaultFileName;
    }

    var primaryInput = fieldsWrap.querySelector('[data-s2db-field]');
    if (primaryInput) {
      try { primaryInput.focus(); } catch (_) {}
    }
  }

  function closeModal() {
    _clearAfReview();
    if (_modalBackdrop) _modalBackdrop.hidden = true;
    _activeTypeDef = null;
    _modalSaving = false;
  }

  function _clearAfReview() {
    if (!_modalBackdrop) return;
    var rev = _modalBackdrop.querySelector('#s2db-af-review');
    if (rev) {
      rev.hidden = true;
      rev.innerHTML = '';
    }
    var modal = _modalBackdrop.querySelector('.s2db-modal');
    if (modal) modal.classList.remove('has-af-review');
  }

  function _syncAfReviewHeaderCheck(rev) {
    var headCb = rev.querySelector('#s2db-af-check-all');
    if (!headCb) return;
    var rowCbs = Array.prototype.slice.call(rev.querySelectorAll('.s2db-af-cb'));
    var checked = rowCbs.filter(function (cb) { return cb.checked; }).length;
    headCb.checked = rowCbs.length > 0 && checked === rowCbs.length;
    headCb.indeterminate = checked > 0 && checked < rowCbs.length;
  }

  function _renderAfReviewTable(rows) {
    if (!_modalBackdrop) return;
    var rev = _modalBackdrop.querySelector('#s2db-af-review');
    var modal = _modalBackdrop.querySelector('.s2db-modal');
    if (!rev) return;

    var headHtml = [
      '<div class="s2db-af-head">',
      '  <div class="s2db-af-title">' + _esc(_t('s2dbAutofillReviewTitle', 'AI Autofill Suggestions')) + ' (' + rows.length + ')</div>',
      '  <div class="s2db-af-head-actions">',
      '    <button type="button" class="s2db-btn s2db-btn-secondary s2db-btn-xs" data-s2db-af-sel="empty">' + _esc(_t('mdbAiPickEmpty', 'Empty only')) + '</button>',
      '    <button type="button" class="s2db-btn s2db-btn-secondary s2db-btn-xs" data-s2db-af-sel="all">' + _esc(_t('mdbBtnAll', 'All')) + '</button>',
      '    <button type="button" class="s2db-btn s2db-btn-secondary s2db-btn-xs" data-s2db-af-sel="none">' + _esc(_t('mdbAiDiffSelectNone', 'Clear Selection')) + '</button>',
      '  </div>',
      '</div>',
      '<div class="s2db-af-table-wrap">',
      '  <table class="s2db-af-table">',
      '    <thead><tr>',
      '      <th class="s2db-af-col-chk"><input type="checkbox" id="s2db-af-check-all" aria-label="' + _esc(_t('mdbBtnAll', 'All')) + '" /></th>',
      '      <th class="s2db-af-col-field">' + _esc(_t('mdbAutofillColField', 'Field')) + '</th>',
      '      <th class="s2db-af-col-status">' + _esc(_t('mdbAutofillColStatus', 'Status')) + '</th>',
      '      <th class="s2db-af-col-cur">' + _esc(_t('mdbAiDiffCurrent', 'Current')) + '</th>',
      '      <th class="s2db-af-col-sug">' + _esc(_t('mdbAiDiffSuggested', 'Suggested (editable)')) + '</th>',
      '      <th class="s2db-af-col-src">' + _esc(_t('mdbAutofillColSource', 'Source')) + '</th>',
      '    </tr></thead>',
      '    <tbody>'
    ];

    rows.forEach(function (r) {
      var statusCls = r.isEmpty ? 's2db-af-pill-empty' : 's2db-af-pill-existing';
      var statusLbl = r.isEmpty ? _t('mdbAutofillStatusEmpty', 'Empty') : _t('mdbAutofillStatusExisting', 'Existing');
      var sugRows = r.suggested.indexOf('\n') !== -1 || r.suggested.length > 60 ? 3 : 2;
      var inputHtml = (r.kind === 'textarea' || r.kind === 'array-lines' || r.suggested.indexOf('\n') !== -1)
        ? '<textarea class="s2db-af-sug-input" rows="' + sugRows + '" data-s2db-af-edit="' + _esc(r.key) + '">' + _esc(r.suggested) + '</textarea>'
        : '<input type="text" class="s2db-af-sug-input" data-s2db-af-edit="' + _esc(r.key) + '" value="' + _esc(r.suggested) + '" />';
      headHtml.push(
        '<tr>',
        '  <td class="s2db-af-col-chk"><input type="checkbox" class="s2db-af-cb" data-s2db-af-key="' + _esc(r.key) + '" data-empty="' + (r.isEmpty ? '1' : '0') + '"' + (r.selected ? ' checked' : '') + ' /></td>',
        '  <td class="s2db-af-col-field"><strong>' + _esc(r.label) + '</strong><div class="s2db-af-key">' + _esc(r.key) + '</div></td>',
        '  <td class="s2db-af-col-status"><span class="s2db-af-pill ' + statusCls + '">' + _esc(statusLbl) + '</span></td>',
        '  <td class="s2db-af-col-cur">' + (r.isEmpty ? '<em class="s2db-af-muted">' + _esc(_t('mdbAiDiffBlank', '(empty)')) + '</em>' : '<div class="s2db-af-cur-val">' + _esc(r.current) + '</div>') + '</td>',
        '  <td class="s2db-af-col-sug">' + inputHtml + '</td>',
        '  <td class="s2db-af-col-src"><span class="s2db-af-src-ai"><img src="../assets/icons/sparkles.svg" alt="" />AI</span></td>',
        '</tr>'
      );
    });

    headHtml.push(
      '    </tbody>',
      '  </table>',
      '</div>',
      '<div class="s2db-af-foot">',
      '  <button type="button" class="s2db-btn s2db-btn-secondary s2db-btn-xs" id="s2db-af-dismiss">' + _esc(_t('s2dbCancel', 'Cancel')) + '</button>',
      '  <button type="button" class="s2db-btn s2db-btn-primary s2db-btn-xs" id="s2db-af-apply">' + _esc(_t('mdbAiDiffApplySelected', 'Apply Selected')) + '</button>',
      '</div>'
    );

    rev.innerHTML = headHtml.join('\n');
    rev.hidden = false;
    if (modal) modal.classList.add('has-af-review');
    _syncAfReviewHeaderCheck(rev);

    if (!rev.__s2dbAfBound) {
      rev.__s2dbAfBound = true;
      rev.addEventListener('click', function (e) {
        var selBtn = e.target.closest('[data-s2db-af-sel]');
        if (selBtn) {
          var mode = selBtn.getAttribute('data-s2db-af-sel');
          rev.querySelectorAll('.s2db-af-cb').forEach(function (cb) {
            if (mode === 'all') cb.checked = true;
            else if (mode === 'none') cb.checked = false;
            else if (mode === 'empty') cb.checked = cb.getAttribute('data-empty') === '1';
          });
          _syncAfReviewHeaderCheck(rev);
          return;
        }
        if (e.target.closest('#s2db-af-dismiss')) {
          _clearAfReview();
          return;
        }
        if (e.target.closest('#s2db-af-apply')) {
          var applied = 0;
          rev.querySelectorAll('.s2db-af-cb:checked').forEach(function (cb) {
            var k = cb.getAttribute('data-s2db-af-key');
            var editEl = rev.querySelector('[data-s2db-af-edit="' + k + '"]');
            var targetInput = _modalBackdrop && _modalBackdrop.querySelector('[data-s2db-field="' + k + '"]');
            if (!targetInput || !editEl) return;
            targetInput.value = editEl.value;
            applied++;
          });
          _clearAfReview();
          if (applied > 0) {
            _toast(_t('s2dbAutofillDone', 'Fields autofilled with AI.'));
          }
        }
      });
      rev.addEventListener('change', function (e) {
        if (e.target && e.target.id === 's2db-af-check-all') {
          var ch = e.target.checked;
          rev.querySelectorAll('.s2db-af-cb').forEach(function (cb) { cb.checked = ch; });
          return;
        }
        if (e.target && e.target.classList.contains('s2db-af-cb')) {
          _syncAfReviewHeaderCheck(rev);
        }
      });
      rev.addEventListener('input', function (e) {
        var inp = e.target.closest('[data-s2db-af-edit]');
        if (!inp) return;
        var k = inp.getAttribute('data-s2db-af-edit');
        var cb = rev.querySelector('.s2db-af-cb[data-s2db-af-key="' + k + '"]');
        if (cb && inp.value.trim()) {
          cb.checked = true;
          _syncAfReviewHeaderCheck(rev);
        }
      });
    }
  }

  async function _autofillWithAi() {
    if (!_modalBackdrop || !_activeTypeDef || _modalSaving) return;
    if (!global.SlmService || typeof global.SlmService.generateJson !== 'function') {
      _toast(_t('s2dbAutofillError', 'AI autofill failed.'), true);
      return;
    }

    var def = _activeTypeDef;
    var aiBtn = _modalBackdrop.querySelector('#s2db-autofill-btn');
    var aiLabel = _modalBackdrop.querySelector('#s2db-autofill-label');
    var saveBtn = _modalBackdrop.querySelector('#s2db-save-btn');
    var inputs = _modalBackdrop.querySelectorAll('[data-s2db-field]');

    var existing = {};
    var hasContent = false;
    for (var i = 0; i < inputs.length; i++) {
      var k = inputs[i].getAttribute('data-s2db-field');
      var v = String(inputs[i].value || '').trim();
      if (v) {
        existing[k] = v;
        hasContent = true;
      }
    }
    if (!hasContent) {
      _toast(_t('s2dbAutofillNeedText', 'Enter some text first before using AI autofill.'), true);
      return;
    }

    var fieldSpec = def.fields.map(function (f) {
      var hint = f.kind === 'array-lines'
        ? 'array of strings'
        : (f.kind === 'array-comma' ? 'array of short keyword strings' : (f.kind === 'number' ? 'number' : 'string'));
      return '- "' + f.key + '" (' + hint + '): ' + f.fallback;
    }).join('\n');

    var userPrompt = [
      'Complete a single "' + def.labelFallback + '" database record as a JSON object.',
      'Keep the user-provided text intact in its field (do not alter or delete it unless fixing an obvious error field), and fill in the remaining helpful fields concisely.',
      '',
      'Existing field values:',
      JSON.stringify(existing, null, 2),
      '',
      'Expected JSON keys:',
      fieldSpec,
      '',
      'Return ONLY a single JSON object with those keys.'
    ].join('\n');

    _modalSaving = true;
    if (aiBtn) aiBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;
    if (aiLabel) aiLabel.textContent = _t('s2dbAutofilling', 'Autofilling…');

    try {
      var res = await global.SlmService.generateJson({
        expectObject: true,
        systemPrompt: 'You are an expert educational content assistant. Produce accurate, concise JSON matching the requested schema.',
        userPrompt: userPrompt,
        maxNewTokens: 512,
        temperature: 0.2,
        promptDownloadIfMissing: true
      });

      if (!res || !res.ok || !res.data || typeof res.data !== 'object') {
        if (res && res.aborted) return;
        _toast((res && res.error) || _t('s2dbAutofillError', 'AI autofill failed.'), true);
        return;
      }

      var data = Array.isArray(res.data) ? (res.data[0] || {}) : res.data;
      var reviewRows = [];
      for (var j = 0; j < inputs.length; j++) {
        var el = inputs[j];
        var key = el.getAttribute('data-s2db-field');
        var kind = el.getAttribute('data-s2db-kind');
        if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
        var val = data[key];
        if (val == null || val === '') continue;

        var formatted = '';
        if (Array.isArray(val)) {
          var cleaned = val.map(function (item) { return String(item || '').trim(); }).filter(Boolean);
          if (!cleaned.length) continue;
          formatted = kind === 'array-comma' ? cleaned.join(', ') : cleaned.join('\n');
        } else {
          formatted = String(val).trim();
        }
        if (!formatted) continue;

        var fieldDef = def.fields.find(function (f) { return f.key === key; });
        var curVal = String(el.value || '').trim();
        if (curVal && curVal === formatted) continue;
        var isEmpty = !curVal;
        var isPrimary = Boolean(fieldDef && fieldDef.primary);
        reviewRows.push({
          key: key,
          label: fieldDef ? _t(fieldDef.labelKey, fieldDef.fallback) : key,
          kind: kind,
          current: curVal,
          suggested: formatted,
          isEmpty: isEmpty,
          isPrimary: isPrimary,
          selected: isEmpty && !isPrimary
        });
      }

      if (reviewRows.length > 0) {
        _renderAfReviewTable(reviewRows);
      } else {
        _toast(_t('s2dbAutofillError', 'AI autofill failed.'), true);
      }
    } catch (err) {
      console.error('SaveToDatabase AI autofill error:', err);
      _toast(_t('s2dbAutofillError', 'AI autofill failed.'), true);
    } finally {
      _modalSaving = false;
      if (aiBtn) aiBtn.disabled = false;
      if (saveBtn) saveBtn.disabled = false;
      if (aiLabel) aiLabel.textContent = _t('s2dbAutofillAi', 'Autofill with AI');
    }
  }

  async function _submitModal() {
    if (!_modalBackdrop || !_activeTypeDef || _modalSaving) return;
    var def = _activeTypeDef;
    var selectEl = _modalBackdrop.querySelector('#s2db-file-select');
    var newInput = _modalBackdrop.querySelector('#s2db-newfile-input');
    var saveBtn = _modalBackdrop.querySelector('#s2db-save-btn');

    var filename = selectEl.value === NEW_FILE_SENTINEL
      ? _sanitizeFileName(newInput.value, def.defaultFileName)
      : selectEl.value;
    if (!filename) {
      _toast(_t('s2dbErrNoFile', 'Please select or name a target file.'), true);
      return;
    }

    var record = {};
    var recId = _generateId(def.key);
    if (recId) record.id = recId;

    var inputs = _modalBackdrop.querySelectorAll('[data-s2db-field]');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      var fieldKey = el.getAttribute('data-s2db-field');
      var kind = el.getAttribute('data-s2db-kind');
      var rawVal = String(el.value || '').trim();
      var fieldDef = def.fields.find(function (f) { return f.key === fieldKey; });

      if (fieldDef && fieldDef.required && !rawVal) {
        _toast(_t('s2dbErrRequired', 'Please fill in:') + ' ' + _t(fieldDef.labelKey, fieldDef.fallback), true);
        el.focus();
        return;
      }

      if (!rawVal) continue;
      if (kind === 'array-lines') {
        record[fieldKey] = rawVal.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      } else if (kind === 'array-comma') {
        record[fieldKey] = rawVal.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      } else if (kind === 'number') {
        var num = Number(rawVal);
        if (Number.isFinite(num)) record[fieldKey] = num;
      } else {
        record[fieldKey] = rawVal;
      }
    }

    _modalSaving = true;
    saveBtn.disabled = true;
    try {
      var fileData = await _readFile(def, filename);
      var records = Array.isArray(fileData.records) ? fileData.records.slice() : [];
      records.push(record);
      await _writeFile(def, filename, fileData.varName || def.varName, records);
      _setLastFile(def.key, filename);
      var typeLabel = _t(def.labelKey, def.labelFallback);
      _toast(_t('s2dbSavedToast', 'Saved to {type} ({file}).')
        .replace('{type}', typeLabel)
        .replace('{file}', filename));
      closeModal();
    } catch (err) {
      console.error('SaveToDatabase save error:', err);
      _toast(_t('s2dbErrSave', 'Failed to save entry to database.'), true);
    } finally {
      _modalSaving = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  global.SaveToDatabase = {
    DATABASE_TYPES: DATABASE_TYPES,
    getTypes: function () { return DATABASE_TYPES.slice(); },
    buildTriggerButtonHtml: buildTriggerButtonHtml,
    wireTriggerButton: wireTriggerButton,
    showSubmenuForTrigger: showSubmenuForTrigger,
    hideSubmenuSoon: hideSubmenuSoon,
    hideSubmenuNow: hideSubmenuNow,
    isInsideSubmenu: isInsideSubmenu,
    openContextMenu: openContextMenu,
    closeContextMenu: closeContextMenu,
    attachContextMenu: attachContextMenu,
    attachToIframe: attachToIframe,
    openModal: openModal,
    closeModal: closeModal
  };
})(typeof window !== 'undefined' ? window : this);
