// Shared i18n module for Class Management Tools.
// Reads language from cmt-lang-{page} (per-page override) or cmt-general-config.language (default: 'fr').
// Loads per-language dictionaries from js/i18n/{lang}.js on demand (en + active language synchronously at startup).
(function () {
  'use strict';

  var SUPPORTED_LANGS = ['en', 'fr', 'de', 'it'];
  var LOCALE_MAP = {
    fr: 'fr-FR',
    en: 'en-GB',
    de: 'de-DE',
    it: 'it-IT'
  };

  if (typeof document !== 'undefined' && document.head && typeof document.createElement === 'function') {
    (function injectHmLangStyles() {
      var s = document.createElement('style');
      s.textContent = '.hm-lang-row{display:flex;gap:4px;padding:6px 12px}.hm-lang-btn{flex:1;background:none;border:1px solid #444;color:#aaa;padding:3px 2px;border-radius:3px;cursor:pointer;font-size:.76rem;font-weight:700;transition:border-color .12s,background .12s,color .12s;min-width:0}.hm-lang-btn:hover{border-color:#999;color:#eee}.hm-lang-btn.active{background:#3a3a3a;color:#fff;border-color:#888}';
      document.head.appendChild(s);
    })();
  }

  var STRINGS = (typeof window !== 'undefined')
    ? (window.__I18N_STRINGS__ = window.__I18N_STRINGS__ || {})
    : {};

  function _pageKey() {
    try {
      return (location.pathname.split('/').pop() || 'launcher').replace('.html', '') || 'launcher';
    } catch (e) { return 'launcher'; }
  }

  function _getBaseJsDir() {
    try {
      if (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) {
        return document.currentScript.src.replace(/(?:shared[/\\])?[^/\\]+$/, '');
      }
      if (typeof location !== 'undefined' && /\/pages\//.test(location.pathname)) {
        return '../js/';
      }
    } catch (e) {}
    return 'js/';
  }

  var _baseJsDir = _getBaseJsDir();

  var _exportLangOverride = null;

  var _getUiLang = function () {
    try {
      if (typeof localStorage === 'undefined') return 'fr';
      var override = localStorage.getItem('cmt-lang-' + _pageKey());
      if (override) return override;
      var cfg = JSON.parse(localStorage.getItem('cmt-general-config') || '{}');
      return cfg.language || 'fr';
    } catch (e) { return 'fr'; }
  };

  var _getLang = function () {
    if (_exportLangOverride && SUPPORTED_LANGS.indexOf(_exportLangOverride) !== -1) {
      return _exportLangOverride;
    }
    return _getUiLang();
  };

  var ALL_NAMESPACES = [
    'core', 'tutorials', 'audit-console', 'board', 'class-plan', 'css-studio', 'document-editor', 'file-manager',
    'general-config', 'grade-sheet', 'group-editor', 'how-to', 'lesson-creator',
    'manage-database', 'oral-marking', 'participation-tracker', 'planner',
    'reference-builder', 'schedule-maker', 'test-creator'
  ];

  var PAGE_NAMESPACES = {
    'ai-studio': ['board', 'document-editor'],
    'audit-console': ['audit-console'],
    'board': ['board'],
    'class-plan': ['class-plan'],
    'css-studio': ['css-studio', 'document-editor'],
    'document-editor': ['document-editor'],
    'file-manager': ['file-manager'],
    'general-config': ['general-config', 'grade-sheet'],
    'grade-sheet': ['grade-sheet'],
    'group-editor': ['group-editor'],
    'how-to': ['how-to'],
    'launcher': ['planner'],
    'lesson-creator': ['lesson-creator', 'test-creator'],
    'manage-database': ['manage-database'],
    'oral-marking': ['oral-marking'],
    'participation-tracker': ['participation-tracker'],
    'planner': ['planner', 'grade-sheet'],
    'reference-builder': ['reference-builder'],
    'schedule-maker': ['schedule-maker'],
    'test-creator': ['test-creator', 'lesson-creator']
  };

  function _getNamespacesForPage() {
    var pk = _pageKey();
    var extra = PAGE_NAMESPACES[pk] || [];
    var list = ['core', 'tutorials'];
    for (var i = 0; i < extra.length; i++) {
      if (list.indexOf(extra[i]) === -1) list.push(extra[i]);
    }
    return list;
  }

  var _loadedNs = {};
  var _allNsRequested = {};

  // Load dictionaries synchronously in Node, or via synchronous document.write during initial HTML parse.
  // In browser mode, only load the active language's core + page-specific namespaces synchronously.
  var _enFallbackRequested = false;
  if (typeof require === 'function' && typeof module === 'object' && module.exports) {
    SUPPORTED_LANGS.forEach(function (l) {
      try { STRINGS[l] = require('../i18n/' + l + '.js'); } catch (e) {}
    });
  } else if (typeof document !== 'undefined' && document.readyState === 'loading') {
    var _initialLang = _getLang();
    var _targetLang = (_initialLang && SUPPORTED_LANGS.indexOf(_initialLang) !== -1) ? _initialLang : 'en';
    var _nsList = _getNamespacesForPage();
    _loadedNs[_targetLang] = _loadedNs[_targetLang] || {};
    for (var _ni = 0; _ni < _nsList.length; _ni++) {
      var _ns = _nsList[_ni];
      _loadedNs[_targetLang][_ns] = true;
      document.write('<script src="' + _baseJsDir + 'i18n/' + _targetLang + '/' + _ns + '.js"><\/script>');
    }
  }

  var _pendingNsCallbacks = {};

  function _loadNamespaceScripts(lang, nsList, cb) {
    if (!lang || SUPPORTED_LANGS.indexOf(lang) === -1 || typeof document === 'undefined') {
      if (cb) cb();
      return;
    }
    _loadedNs[lang] = _loadedNs[lang] || {};
    var waiting = 0;
    var finished = false;
    function checkDone() {
      if (finished) return;
      if (waiting <= 0) {
        finished = true;
        if (cb) cb();
      }
    }
    var toLoad = [];
    for (var i = 0; i < nsList.length; i++) {
      var ns = nsList[i];
      var key = lang + ':' + ns;
      if (!_loadedNs[lang][ns]) {
        _loadedNs[lang][ns] = true;
        _pendingNsCallbacks[key] = [];
        toLoad.push(ns);
        waiting++;
      } else if (_pendingNsCallbacks[key]) {
        waiting++;
        _pendingNsCallbacks[key].push(function () {
          waiting--;
          checkDone();
        });
      }
    }
    if (waiting === 0) {
      if (cb) cb();
      return;
    }
    for (var j = 0; j < toLoad.length; j++) {
      (function (nsName) {
        var k = lang + ':' + nsName;
        var s = document.createElement('script');
        s.src = _baseJsDir + 'i18n/' + lang + '/' + nsName + '.js';
        function onComplete() {
          var cbs = _pendingNsCallbacks[k] || [];
          delete _pendingNsCallbacks[k];
          waiting--;
          for (var c = 0; c < cbs.length; c++) {
            try { cbs[c](); } catch (e) {}
          }
          checkDone();
        }
        s.onload = onComplete;
        s.onerror = onComplete;
        document.head.appendChild(s);
      })(toLoad[j]);
    }
  }

  function _ensureLangLoaded(lang, cb, allNamespaces) {
    if (!lang || SUPPORTED_LANGS.indexOf(lang) === -1) {
      if (cb) cb();
      return;
    }
    var nsList = (allNamespaces || _allNsRequested[lang]) ? ALL_NAMESPACES : _getNamespacesForPage();
    if (allNamespaces) _allNsRequested[lang] = true;
    _loadNamespaceScripts(lang, nsList, cb);
  }

  function _ensureLangLoadedAsync(lang, allNamespaces) {
    return new Promise(function (resolve) {
      _ensureLangLoaded(lang, resolve, allNamespaces);
    });
  }

  var _getLocale = function () {
    try {
      var l = _getLang();
      return LOCALE_MAP[l] || l || 'fr-FR';
    } catch (e) { return 'fr-FR'; }
  };

  var _updateLangButtons = function () {
    if (typeof document === 'undefined' || typeof localStorage === 'undefined') return;
    var override = localStorage.getItem('cmt-lang-' + _pageKey());
    document.querySelectorAll('.hm-lang-btn').forEach(function (btn) {
      var dl = btn.getAttribute('data-lang');
      btn.classList.toggle('active', dl === 'auto' ? !override : dl === override);
    });
  };

  var _t = function (key, fallback, langOverride) {
    var lang = (langOverride && typeof langOverride === 'string')
      ? langOverride.toLowerCase()
      : _getLang();
    var map = STRINGS[lang] || STRINGS.en;
    if (map && map[key] !== undefined) return map[key];
    if (typeof document !== 'undefined' && SUPPORTED_LANGS.indexOf(lang) !== -1 && !_allNsRequested[lang]) {
      _allNsRequested[lang] = true;
      _loadNamespaceScripts(lang, ALL_NAMESPACES, _applyTranslations);
    }
    if (STRINGS.en && STRINGS.en[key] !== undefined) return STRINGS.en[key];
    if (!STRINGS.en && !_enFallbackRequested && typeof document !== 'undefined') {
      _enFallbackRequested = true;
      _ensureLangLoaded('en', _applyTranslations);
    }
    return fallback !== undefined ? fallback : key;
  };

  // Replace {name} placeholder in a template string.
  var _tFmt = function (key, vars, langOverride) {
    var s = _t(key, undefined, langOverride);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
      });
    }
    return s;
  };

  var _applyTranslations = function () {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var iconPath = el.getAttribute('data-icon');
      var img = el.querySelector('img');
      var existingClass = img ? img.className : (el.getAttribute('data-icon-class') || 'btn-icon');
      var txt = _t(el.getAttribute('data-i18n'));
      if (img || iconPath) {
        if (!iconPath && img) {
          iconPath = img.getAttribute('src');
          if (iconPath) el.setAttribute('data-icon', iconPath);
        }
        if (!img && iconPath) {
          img = document.createElement('img');
          img.src = iconPath;
          img.className = existingClass;
          img.alt = '';
        }
        txt = txt.replace(/^(?:[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]|[\p{Extended_Pictographic}\u200d\ufe0f])+\s*/u, '').trim();
        el.innerHTML = '';
        if (img) el.appendChild(img);
        el.appendChild(document.createTextNode(' ' + txt));
      } else {
        el.textContent = txt;
      }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.placeholder = _t(el.getAttribute('data-i18n-placeholder'));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.title = _t(el.getAttribute('data-i18n-title'));
    });
    document.querySelectorAll('[data-i18n-help]').forEach(function (el) {
      el.setAttribute('data-hover-help', _t(el.getAttribute('data-i18n-help')));
    });
    document.querySelectorAll('[data-i18n-help-title]').forEach(function (el) {
      el.setAttribute('data-hover-help-title', _t(el.getAttribute('data-i18n-help-title')));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', _t(el.getAttribute('data-i18n-aria')));
    });
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = _t(el.getAttribute('data-i18n-html'));
    });
    document.querySelectorAll('[data-i18n-label]').forEach(function (el) {
      el.setAttribute('label', _t(el.getAttribute('data-i18n-label')));
    });
    _updateLangButtons();
    if (typeof document !== 'undefined' && typeof CustomEvent === 'function') {
      try {
        document.dispatchEvent(new CustomEvent('cmt:i18n-applied', { detail: { lang: _getLang() } }));
      } catch (_) {}
    }
  };

  var _setPageLang = function (lang) {
    if (typeof localStorage !== 'undefined') {
      if (lang) {
        localStorage.setItem('cmt-lang-' + _pageKey(), lang);
      } else {
        localStorage.removeItem('cmt-lang-' + _pageKey());
      }
    }
    var target = _getLang();
    _ensureLangLoaded(target, function () {
      _applyTranslations();
    });
  };

  var _setExportLang = function (lang) {
    if (lang && SUPPORTED_LANGS.indexOf(String(lang).toLowerCase()) !== -1) {
      _exportLangOverride = String(lang).toLowerCase();
    } else {
      _exportLangOverride = null;
    }
  };

  var _getExportLang = function () {
    return _exportLangOverride || _getLang();
  };

  var _withExportLang = async function (lang, fn) {
    var target = (lang && lang !== 'app' && SUPPORTED_LANGS.indexOf(String(lang).toLowerCase()) !== -1)
      ? String(lang).toLowerCase()
      : _getUiLang();
    await _ensureLangLoadedAsync(target, true);
    var prev = _exportLangOverride;
    _exportLangOverride = target;
    try {
      return await fn(target);
    } finally {
      _exportLangOverride = prev;
    }
  };

  if (typeof window !== 'undefined') {
    window.getLang = _getLang;
    window.getUiLang = _getUiLang;
    window.getLocale = _getLocale;
    window.setPageLang = _setPageLang;
    window.updateLangButtons = _updateLangButtons;
    window.t = _t;
    window.tFmt = _tFmt;
    window.i18nT = _t;
    window.I18N = STRINGS;
    window.applyTranslations = _applyTranslations;
    window.i18n = {
      t: _t,
      tFmt: _tFmt,
      getLang: _getLang,
      getUiLang: _getUiLang,
      getCurrentLanguage: _getLang,
      getLocale: _getLocale,
      setPageLang: _setPageLang,
      setExportLang: _setExportLang,
      getExportLang: _getExportLang,
      withExportLang: _withExportLang,
      applyTranslations: _applyTranslations,
      ensureLangLoaded: _ensureLangLoaded,
      ensureLangLoadedAsync: _ensureLangLoadedAsync,
      SUPPORTED_LANGS: SUPPORTED_LANGS,
      STRINGS: STRINGS
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {
      t: _t,
      tFmt: _tFmt,
      getLang: _getLang,
      getUiLang: _getUiLang,
      getCurrentLanguage: _getLang,
      getLocale: _getLocale,
      setPageLang: _setPageLang,
      setExportLang: _setExportLang,
      getExportLang: _getExportLang,
      withExportLang: _withExportLang,
      applyTranslations: _applyTranslations,
      ensureLangLoaded: _ensureLangLoaded,
      ensureLangLoadedAsync: _ensureLangLoadedAsync,
      SUPPORTED_LANGS: SUPPORTED_LANGS,
      STRINGS: STRINGS
    };
  }
})();
