/**
 * export-styles-service.js
 * Centralized service for discovering, caching, previewing, and embedding
 * selectable CSS export styles (Light Neobrutalist, Modern, Classic, Plain, Dyslexic & ADHD Friendly, plus user custom styles).
 *
 * Conforms to:
 * - export-standards: clean semantic CSS classes, embedded stylesheet, no inline styles
 * - smooth-dom-sync: instant in-place <style> updates in preview iframes without reloading
 * - neobrutalist-css: Light Neobrutalist dropdown styling
 * - i18n-key-manager: localized string support
 */

(function () {
  'use strict';

  var DEFAULT_BUILTIN_STYLES = [
    {
      id: 'export-light-neobrutalist.css',
      filename: 'export-light-neobrutalist.css',
      name: 'Light Neobrutalist',
      description: 'Bold charcoal borders, solid block offset shadows, and warm neutral tones.',
      tags: ['default', 'neobrutalist', 'bold'],
      isCustom: false,
      target: 'exportCss'
    },
    {
      id: 'export-modern.css',
      filename: 'export-modern.css',
      name: 'Modern Minimalist',
      description: 'Crisp white canvas, refined hairline borders, modern sans-serif typography, and subtle rounded corners.',
      tags: ['modern', 'clean', 'minimalist'],
      isCustom: false,
      target: 'exportCss'
    },
    {
      id: 'export-classic.css',
      filename: 'export-classic.css',
      name: 'Classic Academic',
      description: 'Traditional academic styling with serif typography, formal horizontal rules, and booktabs table layout.',
      tags: ['classic', 'academic', 'serif', 'formal'],
      isCustom: false,
      target: 'exportCss'
    },
    {
      id: 'export-plain.css',
      filename: 'export-plain.css',
      name: 'Plain / Eco (Black & White)',
      description: 'High-contrast, zero-ink-waste stylesheet designed for school photocopiers and monochrome handouts.',
      tags: ['plain', 'eco', 'bw', 'monochrome', 'print'],
      isCustom: false,
      target: 'exportCss'
    },
    {
      id: 'export-dys.css',
      filename: 'export-dys.css',
      name: 'Dyslexic & ADHD Friendly',
      description: 'High-readability OpenDyslexic & Lexend typography, increased letter and line spacing, warm anti-glare canvas, and chunked focus anchors.',
      tags: ['dys', 'dyslexia', 'adhd', 'accessibility', 'inclusive', 'readable', 'sen'],
      isCustom: false,
      target: 'exportCss'
    }
  ];

  var EXPORT_TOOLS = [
    { key: 'adminGroups', i18nKey: 'gcAppAdminGroups', fallback: 'Administrative Groups' },
    { key: 'classPlan', i18nKey: 'gcAppClassPlan', fallback: 'Class Plan' },
    { key: 'documentEditor', i18nKey: 'gcAppDocumentEditor', fallback: 'Document Editor' },
    { key: 'gradeSheet', i18nKey: 'gcAppGradeSheet', fallback: 'Grade Sheet' },
    { key: 'lessonCreator', i18nKey: 'gcAppLessonCreator', fallback: 'Lesson Creator' },
    { key: 'participationTracker', i18nKey: 'gcAppParticipationTracker', fallback: 'Participation Tracker' },
    { key: 'planner', i18nKey: 'gcAppPlanner', fallback: 'Planner' },
    { key: 'referenceBuilder', i18nKey: 'gcAppReferenceBuilder', fallback: 'Reference Builder' },
    { key: 'scheduleMaker', i18nKey: 'gcAppScheduleMaker', fallback: 'Schedule Maker' },
    { key: 'testCreator', i18nKey: 'gcAppTestCreator', fallback: 'Test Creator' }
  ];

  var _styleListCache = null;
  var _styleContentCache = {};
  var _activeDropdowns = [];
  var _selectionListeners = [];
  var _persistQueue = Promise.resolve();
  var WEB_CUSTOM_INDEX_KEY = 'cmt_custom_export_css_index';
  var WEB_CUSTOM_PREFIX = 'cmt_custom_export_css_';
  var _bc = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('cmt-export-styles-updated') : null;

  function _emitSelectionEvent(detail) {
    _activeDropdowns.forEach(function (dd) {
      if (typeof dd.refresh === 'function') {
        try { dd.refresh(); } catch (_) {}
      }
    });
    _selectionListeners.forEach(function (fn) {
      try { fn(detail); } catch (_) {}
    });
  }

  if (_bc) {
    _bc.onmessage = function (ev) {
      var data = ev && ev.data ? ev.data : {};
      if (data.type === 'selection-updated') {
        _emitSelectionEvent(data);
        return;
      }
      _styleListCache = null;
      _styleContentCache = {};
      _emitSelectionEvent({ type: 'styles-updated', styleId: data.styleId || null });
    };
  }

  function _broadcastSelection(detail) {
    var payload = Object.assign({ type: 'selection-updated' }, detail || {});
    _emitSelectionEvent(payload);
    if (_bc) {
      try { _bc.postMessage(payload); } catch (_) {}
    }
  }

  function _clearAllLocalAppOverrides() {
    try {
      var toRemove = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('cmt_export_style_') === 0 && k !== 'cmt_export_style_default') {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { localStorage.removeItem(k); });
    } catch (_) {}
  }

  function _persistExportStyleConfig(opts) {
    if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.saveJson !== 'function') {
      return Promise.resolve();
    }
    _persistQueue = _persistQueue.then(async function () {
      try {
        var data = {};
        if (typeof Desktop.readJson === 'function') {
          var expRes = await Desktop.readJson('user', 'export-config.json');
          if (expRes && expRes.ok && expRes.data && typeof expRes.data === 'object') {
            data = expRes.data;
          }
        }
        if (opts && Object.prototype.hasOwnProperty.call(opts, 'defaultExportStyle')) {
          data.defaultExportStyle = opts.defaultExportStyle;
        }
        if (opts && opts.clearAllOverrides) {
          data.appExportStyles = {};
        } else if (opts && opts.setAppOverride) {
          if (!data.appExportStyles || typeof data.appExportStyles !== 'object') {
            data.appExportStyles = {};
          }
          if (opts.setAppOverride.styleId) {
            data.appExportStyles[opts.setAppOverride.toolKey] = opts.setAppOverride.styleId;
          } else {
            delete data.appExportStyles[opts.setAppOverride.toolKey];
          }
        }
        if (typeof window !== 'undefined') {
          if (!window.CMT_EXPORT_CONFIG || typeof window.CMT_EXPORT_CONFIG !== 'object') {
            window.CMT_EXPORT_CONFIG = {};
          }
          if (data.defaultExportStyle) window.CMT_EXPORT_CONFIG.defaultExportStyle = data.defaultExportStyle;
          if (data.appExportStyles) window.CMT_EXPORT_CONFIG.appExportStyles = Object.assign({}, data.appExportStyles);
        }
        await Desktop.saveJson('user', 'export-config.json', data);
      } catch (err) {
        console.warn('[ExportStylesService] Could not persist export-config.json:', err);
      }
    });
    return _persistQueue;
  }

  function _readWebCustomIndex() {
    try {
      var raw = localStorage.getItem(WEB_CUSTOM_INDEX_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function _writeWebCustomIndex(list) {
    try { localStorage.setItem(WEB_CUSTOM_INDEX_KEY, JSON.stringify(list || [])); } catch (_) {}
  }

  function _notifyStylesChanged(styleId) {
    _styleListCache = null;
    if (styleId) delete _styleContentCache[styleId];
    else _styleContentCache = {};
    if (_bc) {
      try { _bc.postMessage({ type: 'updated', styleId: styleId || null }); } catch (_) {}
    }
  }

  // Helper to get localized string if i18n is available
  function t(key, fallback) {
    if (typeof window.t === 'function') {
      var val = window.t(key);
      if (val && val !== key) return val;
    }
    if (window.i18n && typeof window.i18n.t === 'function') {
      var v2 = window.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback || key;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Parse metadata header from CSS comment:
   * /*
   *  * Name: ...
   *  * Description: ...
   *  * Tags: ...
   *  *\/
   */
  function parseCssMetadata(cssText, fallbackFilename) {
    var meta = {
      name: '',
      description: '',
      tags: []
    };

    if (!cssText) return meta;

    var headerMatch = cssText.match(/\/\*([\s\S]*?)\*\//);
    if (headerMatch && headerMatch[1]) {
      var block = headerMatch[1];
      var nameM = block.match(/Name:\s*([^\r\n*]+)/i);
      if (nameM) meta.name = nameM[1].trim();

      var descM = block.match(/Description:\s*([^\r\n*]+)/i);
      if (descM) meta.description = descM[1].trim();

      var tagsM = block.match(/Tags:\s*([^\r\n*]+)/i);
      if (tagsM) {
        meta.tags = tagsM[1].split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
      }
    }

    if (!meta.name && fallbackFilename) {
      meta.name = fallbackFilename
        .replace(/\.css$/i, '')
        .replace(/^export[-_]?/i, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    }

    return meta;
  }

  /**
   * Inject dropdown styling into host page
   */
  function injectDropdownStyles() {
    if (document.getElementById('cmt-export-styles-service-css')) return;
    var s = document.createElement('style');
    s.id = 'cmt-export-styles-service-css';
    s.textContent = [
      '.exp-style-dropdown-wrap { position: relative; display: inline-flex; align-items: center; font-family: "Lexend", system-ui, sans-serif; font-size: 12px; }',
      '.exp-style-btn { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; background: #ffffff; border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555; cursor: pointer; font-weight: 700; color: #222222; font-size: 11.5px; transition: transform 0.1s ease, box-shadow 0.1s ease; user-select: none; }',
      '.exp-style-btn:hover { background: #fafaf7; }',
      '.exp-style-btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 #555555; }',
      '.exp-style-btn .arrow-icon { font-size: 9px; margin-left: 2px; color: #555555; }',
      '.exp-style-popover { position: absolute; top: calc(100% + 4px); left: 0; min-width: 280px; max-width: 340px; background: #ffffff; border: 2px solid #333333; border-radius: 8px; box-shadow: 4px 4px 0 #555555; z-index: 10050; padding: 8px; display: none; flex-direction: column; gap: 6px; }',
      '.exp-style-popover.open { display: flex; }',
      '.exp-style-search-input { width: 100%; box-sizing: border-box; padding: 6px 8px; font-size: 11px; font-family: inherit; font-weight: 600; border: 1.5px solid #333333; border-radius: 4px; outline: none; background: #fafaf7; }',
      '.exp-style-search-input:focus { border-color: #222222; background: #ffffff; }',
      '.exp-style-list { max-height: 220px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }',
      '.exp-style-group-header { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #777777; padding: 4px 6px 2px; letter-spacing: 0.04em; }',
      '.exp-style-item { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 5px; cursor: pointer; border: 1.5px solid transparent; transition: background 0.1s ease; }',
      '.exp-style-item:hover { background: #f5f5f0; }',
      '.exp-style-item.selected { background: #faf5e4; border-color: #e2c96e; }',
      '.exp-style-item-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; }',
      '.exp-style-item-title { font-weight: 700; color: #222222; font-size: 11.5px; }',
      '.exp-style-item-badge { font-size: 9px; font-weight: 800; padding: 1px 5px; border-radius: 3px; text-transform: uppercase; border: 1px solid #333333; }',
      '.exp-style-item-badge.builtin { background: #eff6ff; color: #1e40af; border-color: #93c5fd; }',
      '.exp-style-item-badge.custom { background: #fef3c7; color: #92400e; border-color: #fde68a; }',
      '.exp-style-item-desc { font-size: 10px; color: #555555; line-height: 1.3; }',
      '.exp-style-empty { font-size: 11px; color: #888888; font-style: italic; padding: 8px; text-align: center; }',
      '.exp-style-footer { border-top: 1.5px solid #e5e5e0; padding-top: 6px; margin-top: 2px; display: flex; justify-content: flex-end; }',
      '.exp-style-studio-btn { display: inline-flex; align-items: center; gap: 5px; width: 100%; justify-content: center; padding: 5px 8px; background: #faf5e4; border: 1.5px solid #333333; border-radius: 5px; font-family: inherit; font-size: 11px; font-weight: 700; color: #222222; cursor: pointer; box-shadow: 2px 2px 0 #555555; transition: transform 0.1s ease; }',
      '.exp-style-studio-btn:hover { background: #e2c96e; transform: translate(-1px, -1px); }',
      '.exp-page-guides-toggle { display: inline-flex; align-items: center; gap: 5px; margin-left: 8px; padding: 4px 9px; background: #ffffff; border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555; font-family: "Lexend", system-ui, sans-serif; font-size: 11px; font-weight: 700; color: #222222; cursor: pointer; user-select: none; white-space: nowrap; transition: background 0.1s ease; }',
      '.exp-page-guides-toggle:hover { background: #fafaf7; }',
      '.exp-page-guides-toggle input[type="checkbox"] { accent-color: #222222; width: 13px; height: 13px; cursor: pointer; margin: 0; }'
    ].join('\n');
    document.head.appendChild(s);
  }

  // Close open dropdown popovers on outside click
  document.addEventListener('click', function (e) {
    _activeDropdowns.forEach(function (dd) {
      if (!dd.wrapEl.contains(e.target)) {
        dd.popoverEl.classList.remove('open');
      }
    });
  });

  var ExportStylesService = {
    DEFAULT_STYLE_ID: 'export-light-neobrutalist.css',

    /**
     * Helper to resolve the configured teacher's name across config and localStorage
     * @returns {string} Teacher name or empty string
     */
    getTeacherName() {
      if (typeof window.getAppTeacherName === 'function') {
        return window.getAppTeacherName();
      }
      try {
        if (typeof window !== 'undefined' && window.CMT_APP_SETTINGS && window.CMT_APP_SETTINGS.teacherName) {
          return String(window.CMT_APP_SETTINGS.teacherName).trim();
        }
        var raw = localStorage.getItem('cmt-general-config');
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.teacherName) return String(parsed.teacherName).trim();
        }
        if (typeof CLASS_MANAGEMENT_CONFIG !== 'undefined' && CLASS_MANAGEMENT_CONFIG) {
          if (CLASS_MANAGEMENT_CONFIG.launcherSettings && CLASS_MANAGEMENT_CONFIG.launcherSettings.teacherName) {
            return String(CLASS_MANAGEMENT_CONFIG.launcherSettings.teacherName).trim();
          }
          if (CLASS_MANAGEMENT_CONFIG.teacherName) {
            return String(CLASS_MANAGEMENT_CONFIG.teacherName).trim();
          }
        }
      } catch (_) {}
      return '';
    },

    /**
     * Discover all available styles across css/export-css/ and user/export-css/
     * @param {boolean} forceRefresh
     * @returns {Promise<Array>} Array of style metadata objects
     */
    async loadAvailableStyles(forceRefresh) {
      if (_styleListCache && !forceRefresh) {
        return _styleListCache;
      }
      if (forceRefresh) {
        _styleListCache = null;
      }

      var styles = [];
      var isElectron = !!(window.Desktop && Desktop.isElectron());

      if (isElectron) {
        // 1. Scan built-in styles in css/export-css
        try {
          var resBuiltin = await Desktop.listByPath('exportCss', '', { extensions: ['.css'], recursive: false });
          if (resBuiltin && resBuiltin.ok && Array.isArray(resBuiltin.files) && resBuiltin.files.length) {
            for (var i = 0; i < resBuiltin.files.length; i++) {
              var f = resBuiltin.files[i];
              var filename = f.name || f.relativePath.split('/').pop() || f.relativePath;
              if (!/\.css$/i.test(filename)) continue;

              var styleId = filename;
              var content = await this.getStyleContent(styleId, 'exportCss', forceRefresh);
              var meta = parseCssMetadata(content, filename);

              styles.push({
                id: styleId,
                filename: filename,
                name: meta.name || filename,
                description: meta.description || '',
                tags: meta.tags || [],
                isCustom: false,
                target: 'exportCss'
              });
            }
          }
        } catch (err) {
          console.warn('[ExportStylesService] Built-in styles scan failed:', err);
        }

        // 2. Scan user custom styles in user/export-css (with fallback to user target)
        var userFiles = [];
        try {
          var resUser = await Desktop.listByPath('userExportCss', '', { extensions: ['.css'], recursive: false });
          if (resUser && resUser.ok && Array.isArray(resUser.files)) {
            userFiles = resUser.files;
          }
        } catch (err) {
          // If userExportCss target failed, fall back to checking user/export-css
        }

        if (!userFiles.length) {
          try {
            var resUserFallback = await Desktop.listByPath('user', 'export-css', { extensions: ['.css'], recursive: false });
            if (resUserFallback && resUserFallback.ok && Array.isArray(resUserFallback.files)) {
              userFiles = resUserFallback.files;
            }
          } catch (_) {}
        }

        for (var j = 0; j < userFiles.length; j++) {
          var uf = userFiles[j];
          var uFilename = uf.name || uf.relativePath.split('/').pop() || uf.relativePath;
          if (!/\.css$/i.test(uFilename)) continue;

          var uStyleId = 'user:' + uFilename;
          var uContent = await this.getStyleContent(uStyleId, 'userExportCss', forceRefresh);
          var uMeta = parseCssMetadata(uContent, uFilename);

          styles.push({
            id: uStyleId,
            filename: uFilename,
            name: uMeta.name || uFilename,
            description: uMeta.description || '',
            tags: uMeta.tags || [],
            isCustom: true,
            target: 'userExportCss'
          });
        }
      }

      // If no styles were discovered (web mode or read issue), use default builtin models + web localStorage custom styles
      if (!styles.length) {
        styles = DEFAULT_BUILTIN_STYLES.slice();
        var webNames = _readWebCustomIndex();
        for (var w = 0; w < webNames.length; w++) {
          var wFn = webNames[w];
          var wSid = 'user:' + wFn;
          var wCss = '';
          try { wCss = localStorage.getItem(WEB_CUSTOM_PREFIX + wFn) || ''; } catch (_) {}
          if (!wCss) continue;
          var wMeta = parseCssMetadata(wCss, wFn);
          styles.push({
            id: wSid,
            filename: wFn,
            name: wMeta.name || wFn,
            description: wMeta.description || '',
            tags: wMeta.tags || [],
            isCustom: true,
            target: 'userExportCss'
          });
        }
      } else {
        // Ensure default models are present if somehow missed
        DEFAULT_BUILTIN_STYLES.forEach(function (def) {
          var found = styles.some(function (s) { return s.filename === def.filename; });
          if (!found) styles.push(def);
        });
      }

      _styleListCache = styles;
      return styles;
    },

    /**
     * Get CSS content by styleId with memory caching
     * @param {string} styleId e.g. "export-light-neobrutalist.css" or "user:custom.css"
     * @param {string} [target] "exportCss" or "userExportCss"
     * @param {boolean} [forceRefresh] Bypass cache
     * @returns {Promise<string>} CSS text
     */
    async getStyleContent(styleId, target, forceRefresh) {
      if (!styleId) styleId = this.DEFAULT_STYLE_ID;
      if (!forceRefresh && _styleContentCache[styleId]) {
        return _styleContentCache[styleId];
      }

      var isUser = styleId.startsWith('user:');
      var filename = isUser ? styleId.replace(/^user:/, '') : styleId;
      var fileTarget = target || (isUser ? 'userExportCss' : 'exportCss');

      var cssText = '';

      if (window.Desktop && Desktop.isElectron()) {
        try {
          var r = await Desktop.readByPath(fileTarget, filename);
          if (r && r.ok && r.content) {
            cssText = r.content;
          } else if (isUser) {
            var rFb = await Desktop.readByPath('user', 'export-css/' + filename);
            if (rFb && rFb.ok && rFb.content) {
              cssText = rFb.content;
            }
          }
        } catch (err) {
          if (isUser) {
            try {
              var rFb2 = await Desktop.readByPath('user', 'export-css/' + filename);
              if (rFb2 && rFb2.ok && rFb2.content) {
                cssText = rFb2.content;
              }
            } catch (_) {}
          }
          console.warn('[ExportStylesService] Read by path failed for ' + styleId + ':', err);
        }
      }

      // Web fallback: fetch from ../css/export-css/ or read from localStorage for user:
      if (!cssText && isUser) {
        try {
          cssText = localStorage.getItem(WEB_CUSTOM_PREFIX + filename) || '';
        } catch (_) {}
      }
      if (!cssText && !isUser) {
        try {
          var fetchUrl = '../css/export-css/' + filename;
          var res = await fetch(fetchUrl);
          if (res.ok) {
            cssText = await res.text();
          }
        } catch (_) {}
      }

      if (cssText) {
        _styleContentCache[styleId] = cssText;
      }
      return cssText;
    },

    /**
     * Synchronously return cached CSS content for a styleId, or '' if not yet loaded.
     * @param {string} styleId
     * @returns {string}
     */
    getCachedStyleContent(styleId) {
      var id = styleId || this.DEFAULT_STYLE_ID;
      return _styleContentCache[id] || '';
    },

    /**
     * Extract a normalized ODT/DOCX style object from a stylesheet's CSS variables & rules.
     * @param {string} cssText
     * @returns {object}
     */
    extractDocStyleTokens(cssText) {
      var css = String(cssText || '');
      if (!css) return {};
      var readVar = function (name) {
        var re = new RegExp(name + '\\s*:\\s*([^;\\n}]+)', 'i');
        var m = css.match(re);
        return (m && m[1]) ? m[1].trim() : '';
      };
      var fontFamily = readVar('--exp-font-family');
      var fontSize = readVar('--exp-font-size');
      var lineHeight = readVar('--exp-line-height');
      var color = readVar('--exp-text-color') || readVar('--exp-color');
      var borderColor = readVar('--exp-border-color');
      var bgSurface = readVar('--exp-bg-surface');
      var bgPage = readVar('--exp-bg-page');
      var tableThBg = readVar('--exp-table-th-bg');
      var tableThColor = readVar('--exp-table-th-color') || color;
      var accent = readVar('--exp-accent-color') || readVar('--exp-accent-teal') || readVar('--exp-link-color');
      var codeBg = readVar('--exp-code-bg') || tableThBg || '';
      var codeColor = readVar('--exp-code-color') || color;
      var hrColor = readVar('--exp-hr-color') || borderColor;
      var bqBg = readVar('--exp-blockquote-bg') || bgSurface;
      var bqColor = readVar('--exp-blockquote-color') || '';
      var bqBorder = readVar('--exp-blockquote-border') || borderColor;
      var styles = {
        table: {},
        blockquote: {},
        code: {},
        link: {},
        hr: {},
        headings: {}
      };
      if (fontFamily) styles.fontFamily = fontFamily;
      if (fontSize) styles.fontSize = fontSize;
      if (lineHeight) styles.lineHeight = lineHeight;
      if (color) styles.color = color;
      if (tableThBg) styles.table.thBg = tableThBg;
      if (tableThColor) styles.table.thColor = tableThColor;
      if (borderColor) styles.table.borderColor = borderColor;
      if (bqBg) { styles.blockquote.bg = bqBg; styles.blockquote.backgroundColor = bqBg; }
      if (bqColor) styles.blockquote.color = bqColor;
      if (bqBorder) styles.blockquote.borderColor = bqBorder;
      if (codeBg) styles.code.bg = codeBg;
      if (codeColor) styles.code.color = codeColor;
      if (accent) styles.link.color = accent;
      if (hrColor) styles.hr.color = hrColor;
      return {
        fontFamily: fontFamily,
        fontSize: fontSize,
        lineHeight: lineHeight,
        color: color,
        borderColor: borderColor,
        bgSurface: bgSurface,
        bgPage: bgPage,
        tableThBg: tableThBg,
        tableThColor: tableThColor,
        styles: styles
      };
    },

    EXPORT_TOOLS: EXPORT_TOOLS,

    getExportTools() {
      return EXPORT_TOOLS.slice();
    },

    onChange(fn) {
      if (typeof fn !== 'function') return function () {};
      _selectionListeners.push(fn);
      return function () {
        _selectionListeners = _selectionListeners.filter(function (f) { return f !== fn; });
      };
    },

    async hydrateFromExportConfig() {
      if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.readJson !== 'function') return;
      try {
        var res = await Desktop.readJson('user', 'export-config.json');
        if (!res || !res.ok || !res.data || typeof res.data !== 'object') return;
        var cfg = res.data;
        if (typeof window !== 'undefined') {
          window.CMT_EXPORT_CONFIG = Object.assign(window.CMT_EXPORT_CONFIG || {}, cfg);
        }
        if (cfg.defaultExportStyle) {
          try { localStorage.setItem('cmt_export_style_default', cfg.defaultExportStyle); } catch (_) {}
        }
        if (cfg.appExportStyles && typeof cfg.appExportStyles === 'object') {
          _clearAllLocalAppOverrides();
          Object.keys(cfg.appExportStyles).forEach(function (k) {
            var val = cfg.appExportStyles[k];
            if (val) {
              try { localStorage.setItem('cmt_export_style_' + k, val); } catch (_) {}
            }
          });
        }
        _emitSelectionEvent({ type: 'selection-updated', scope: 'hydrate' });
      } catch (_) {}
    },

    /**
     * Get the global default export style
     * @returns {string} styleId
     */
    getDefaultStyle() {
      try {
        var def = localStorage.getItem('cmt_export_style_default');
        if (def) return def;
      } catch (_) {}
      return this.DEFAULT_STYLE_ID;
    },

    /**
     * Set the global default export style (without clearing per-app overrides)
     * @param {string} styleId
     */
    setDefaultStyle(styleId) {
      if (!styleId) return;
      try {
        localStorage.setItem('cmt_export_style_default', styleId);
      } catch (_) {}
      _persistExportStyleConfig({ defaultExportStyle: styleId });
      _broadcastSelection({ scope: 'default', styleId: styleId });
    },

    /**
     * Get explicit per-app style override, or '' if inheriting the global default
     * @param {string} toolKey
     * @returns {string}
     */
    getAppStyleOverride(toolKey) {
      if (!toolKey) return '';
      try {
        return localStorage.getItem('cmt_export_style_' + toolKey) || '';
      } catch (_) {
        return '';
      }
    },

    /**
     * Get teacher's saved preference for a tool, or suite default
     * @param {string} [toolKey] e.g. "planner", "scheduleMaker", "lessonCreator", "testCreator", "gradeSheet"
     * @returns {string} styleId
     */
    getSelectedStyle(toolKey) {
      var key = toolKey ? ('cmt_export_style_' + toolKey) : 'cmt_export_style_default';
      try {
        var saved = localStorage.getItem(key);
        if (saved) return saved;
        if (toolKey) {
          var def = localStorage.getItem('cmt_export_style_default');
          if (def) return def;
        }
      } catch (_) {}
      return this.DEFAULT_STYLE_ID;
    },

    /**
     * Save teacher's selected style for a specific tool (or global default if toolKey is omitted)
     * @param {string} [toolKey]
     * @param {string} styleId
     */
    setSelectedStyle(toolKey, styleId) {
      if (!toolKey) {
        this.setDefaultStyle(styleId);
        return;
      }
      if (!styleId) {
        this.clearSelectedStyle(toolKey);
        return;
      }
      try {
        localStorage.setItem('cmt_export_style_' + toolKey, styleId);
      } catch (_) {}
      _persistExportStyleConfig({ setAppOverride: { toolKey: toolKey, styleId: styleId } });
      _broadcastSelection({ scope: 'app', toolKey: toolKey, styleId: styleId });
    },

    /**
     * Clear a per-app override so the app falls back to the global default
     * @param {string} toolKey
     */
    clearSelectedStyle(toolKey) {
      if (!toolKey) return;
      try {
        localStorage.removeItem('cmt_export_style_' + toolKey);
      } catch (_) {}
      _persistExportStyleConfig({ setAppOverride: { toolKey: toolKey, styleId: '' } });
      _broadcastSelection({ scope: 'app', toolKey: toolKey, styleId: '' });
    },

    /**
     * Clear all per-app overrides while keeping the current global default
     */
    clearAllAppOverrides() {
      _clearAllLocalAppOverrides();
      _persistExportStyleConfig({ clearAllOverrides: true });
      _broadcastSelection({ scope: 'reset-apps' });
    },

    /**
     * Set a style as global default AND clear all per-app overrides so every export uses it
     * @param {string} styleId
     */
    applyStyleToAllExports(styleId) {
      if (!styleId) return;
      try {
        localStorage.setItem('cmt_export_style_default', styleId);
      } catch (_) {}
      _clearAllLocalAppOverrides();
      _persistExportStyleConfig({ defaultExportStyle: styleId, clearAllOverrides: true });
      _broadcastSelection({ scope: 'all', styleId: styleId });
    },

    /**
     * Save a custom user stylesheet to user/export-css/ (or localStorage in web mode)
     * @param {string} filename e.g. "my-theme.css"
     * @param {string} cssText
     * @returns {Promise<{ok:boolean, styleId:string, error?:string}>}
     */
    async saveCustomStyle(filename, cssText) {
      var clean = String(filename || '').trim().replace(/[^a-zA-Z0-9._-]/g, '-');
      if (!clean) return { ok: false, error: 'Invalid filename' };
      if (!/\.css$/i.test(clean)) clean += '.css';
      var styleId = 'user:' + clean;

      if (window.Desktop && Desktop.isElectron()) {
        try {
          var r = await Desktop.saveText('userExportCss', clean, cssText);
          if (r && r.ok) {
            _notifyStylesChanged(styleId);
            return { ok: true, styleId: styleId, filename: clean };
          }
          return { ok: false, error: (r && r.error) || 'Save failed' };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      }

      try {
        localStorage.setItem(WEB_CUSTOM_PREFIX + clean, cssText);
        var idx = _readWebCustomIndex();
        if (idx.indexOf(clean) === -1) {
          idx.push(clean);
          _writeWebCustomIndex(idx);
        }
        _notifyStylesChanged(styleId);
        return { ok: true, styleId: styleId, filename: clean };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    },

    /**
     * Delete a custom user stylesheet from user/export-css/ (or localStorage in web mode)
     * @param {string} styleIdOrFilename
     * @returns {Promise<{ok:boolean, error?:string}>}
     */
    async deleteCustomStyle(styleIdOrFilename) {
      var clean = String(styleIdOrFilename || '').replace(/^user:/, '').trim();
      if (!clean) return { ok: false, error: 'Invalid filename' };
      var styleId = 'user:' + clean;

      if (window.Desktop && Desktop.isElectron()) {
        try {
          var r = await Desktop.deleteByPath('userExportCss', clean);
          if (r && r.ok) {
            _notifyStylesChanged(styleId);
            return { ok: true };
          }
          return { ok: false, error: (r && r.error) || 'Delete failed' };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      }

      try {
        localStorage.removeItem(WEB_CUSTOM_PREFIX + clean);
        var idx = _readWebCustomIndex().filter(function (n) { return n !== clean; });
        _writeWebCustomIndex(idx);
        _notifyStylesChanged(styleId);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    },

    invalidateCache(styleId) {
      _notifyStylesChanged(styleId);
    },

    parseCssMetadata: parseCssMetadata,

    _parseCssLenToPx(token) {
      var s = String(token || '').trim().toLowerCase();
      var m = s.match(/^([0-9]+(?:\.[0-9]+)?)(mm|cm|in|pt|px)$/);
      if (!m) return null;
      var val = parseFloat(m[1]);
      var unit = m[2];
      if (unit === 'mm') return val * (96 / 25.4);
      if (unit === 'cm') return val * (960 / 25.4);
      if (unit === 'in') return val * 96;
      if (unit === 'pt') return val * (96 / 72);
      return val;
    },

    _resolvePreviewPageDimensionsPx(doc) {
      var paperSizesMm = {
        a4: [210, 297],
        letter: [215.9, 279.4],
        legal: [215.9, 355.6],
        a3: [297, 420],
        a5: [148, 210]
      };
      var pageSizeKey = 'a4';
      var isLandscape = false;
      var marginTopPx = this._parseCssLenToPx('14mm');
      var marginBottomPx = this._parseCssLenToPx('14mm');

      var pdfSettings = (typeof window !== 'undefined' && window.Desktop && typeof window.Desktop.getPdfExportSettings === 'function')
        ? window.Desktop.getPdfExportSettings()
        : ((typeof getPdfExportSettings === 'function') ? getPdfExportSettings() : null);
      if (pdfSettings) {
        if (pdfSettings.pageSize && paperSizesMm[String(pdfSettings.pageSize).toLowerCase()]) {
          pageSizeKey = String(pdfSettings.pageSize).toLowerCase();
        }
        if (pdfSettings.isLandscape) isLandscape = true;
        if (pdfSettings.margin) {
          var pm = String(pdfSettings.margin).trim().split(/\s+/);
          var t0 = this._parseCssLenToPx(pm[0]);
          if (t0 != null) {
            marginTopPx = t0;
            marginBottomPx = pm.length >= 3 ? (this._parseCssLenToPx(pm[2]) || t0) : t0;
          }
        }
      }

      if (doc) {
        var styles = doc.querySelectorAll('style');
        for (var i = 0; i < styles.length; i++) {
          var txt = styles[i].textContent || '';
          var matches = txt.match(/@page\s*\{([^}]*)\}/gi);
          if (!matches) continue;
          for (var j = 0; j < matches.length; j++) {
            var block = matches[j];
            var sizeM = block.match(/size\s*:\s*([^;]+);/i);
            if (sizeM && !/auto/i.test(sizeM[1])) {
              var sLow = sizeM[1].toLowerCase();
              Object.keys(paperSizesMm).forEach(function (k) {
                if (sLow.indexOf(k) !== -1) pageSizeKey = k;
              });
              if (sLow.indexOf('landscape') !== -1) isLandscape = true;
              else if (sLow.indexOf('portrait') !== -1) isLandscape = false;
            }
            var margM = block.match(/margin\s*:\s*([^;]+);/i);
            if (margM) {
              var parts = margM[1].trim().split(/\s+/);
              var topVal = this._parseCssLenToPx(parts[0]);
              if (topVal != null) {
                marginTopPx = topVal;
                marginBottomPx = parts.length >= 3 ? (this._parseCssLenToPx(parts[2]) || topVal) : topVal;
              }
            }
          }
        }
      }

      var dims = paperSizesMm[pageSizeKey] || paperSizesMm.a4;
      var heightMm = isLandscape ? dims[0] : dims[1];
      var totalPagePx = heightMm * (96 / 25.4);
      return {
        fullH: totalPagePx,
        contentH: Math.max(240, totalPagePx - marginTopPx - marginBottomPx)
      };
    },

    isPageGuidesEnabled() {
      try {
        var val = localStorage.getItem('cmt_export_preview_page_guides');
        if (val === '0' || val === 'false') return false;
      } catch (_) {}
      return true;
    },

    setPageGuidesEnabled(enabled) {
      var on = !!enabled;
      try {
        localStorage.setItem('cmt_export_preview_page_guides', on ? '1' : '0');
      } catch (_) {}
      var chks = document.querySelectorAll('.exp-page-guides-chk');
      for (var i = 0; i < chks.length; i++) {
        chks[i].checked = on;
      }
      var iframes = document.querySelectorAll('iframe');
      for (var j = 0; j < iframes.length; j++) {
        var ifr = iframes[j];
        if (ifr && ifr.contentDocument && ifr.contentDocument.getElementById('cmt-export-theme')) {
          this.renderPreviewPageGuides(ifr);
        }
      }
    },

    /**
     * Render visual dashed page-end indicators inside a multi-page preview iframe
     * @param {HTMLIFrameElement} iframeEl
     */
    renderPreviewPageGuides(iframeEl) {
      if (!iframeEl || !iframeEl.contentDocument || !iframeEl.contentDocument.body) return;
      var doc = iframeEl.contentDocument;
      var head = doc.head || doc.getElementsByTagName('head')[0];
      var body = doc.body;
      if (!head || !body) return;

      var existingWrap = doc.getElementById('cmt-preview-page-guides');
      if (existingWrap) existingWrap.remove();

      if (!this.isPageGuidesEnabled()) return;

      var guideCssId = 'cmt-preview-page-guides-css';
      if (!doc.getElementById(guideCssId)) {
        var gs = doc.createElement('style');
        gs.id = guideCssId;
        gs.textContent = [
          '.cmt-preview-page-guides { position: absolute; top: 0; left: 0; right: 0; height: 0; pointer-events: none; z-index: 99990; }',
          '.cmt-preview-page-line { position: absolute; left: 0; right: 0; border-top: 2px dashed #c96b6b; display: flex; justify-content: flex-end; align-items: center; }',
          '.cmt-preview-page-pill { transform: translateY(-50%); background: #fef08a; color: #222222; border: 1.5px solid #333333; border-radius: 4px; box-shadow: 2px 2px 0 #555555; padding: 1px 8px; font-family: "Lexend", system-ui, sans-serif; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; margin-right: 8px; white-space: nowrap; }',
          '@media print { .cmt-preview-page-guides, #cmt-preview-page-guides { display: none !important; } }'
        ].join('\n');
        head.appendChild(gs);
      }

      var pageDims = this._resolvePreviewPageDimensionsPx(doc);
      var pageH = pageDims.contentH;
      var fullPageH = pageDims.fullH;
      var win = doc.defaultView;
      var bodyStyle = (win && win.getComputedStyle) ? win.getComputedStyle(body) : null;
      var bodyPadTop = bodyStyle ? (parseFloat(bodyStyle.paddingTop) || 0) : 0;
      var bodyPadBottom = bodyStyle ? (parseFloat(bodyStyle.paddingBottom) || 0) : 0;
      var bodyRect = body.getBoundingClientRect();
      var totalH = Math.max(body.scrollHeight || 0, doc.documentElement ? doc.documentElement.scrollHeight : 0);

      var guidePositions = [];
      var explicitPages = body.querySelectorAll('.report-page, .student-page, .sm-session-page');
      var sheetEl = !explicitPages.length ? body.querySelector('.exam-sheet, .rb-doc') : null;

      if (explicitPages.length >= 1) {
        for (var p = 0; p < explicitPages.length; p++) {
          var pEl = explicitPages[p];
          var pRect = pEl.getBoundingClientRect();
          var pStyle = (win && win.getComputedStyle) ? win.getComputedStyle(pEl) : null;
          var pMinH = pStyle ? (parseFloat(pStyle.minHeight) || 0) : 0;
          // Containers with min-height >= full paper (e.g. .report-page, .student-page) already include their own margins
          var effectivePageH = pMinH >= fullPageH * 0.85 ? fullPageH : pageH;
          var pTop = pRect.top - bodyRect.top;
          var pHeight = pRect.height;

          if (!pEl.classList.contains('fit-one-page') && pHeight > effectivePageH * 1.04) {
            var subY = pTop + effectivePageH;
            while (subY < pTop + pHeight - 36 && guidePositions.length < 100) {
              guidePositions.push(subY);
              subY += effectivePageH;
            }
          }
          if (p < explicitPages.length - 1) {
            guidePositions.push(pRect.bottom - bodyRect.top);
          }
        }
      } else {
        var containerTop = bodyPadTop;
        var effectiveTotalH = totalH - bodyPadBottom;
        var stepH = pageH;

        if (sheetEl) {
          var sRect = sheetEl.getBoundingClientRect();
          var sStyle = (win && win.getComputedStyle) ? win.getComputedStyle(sheetEl) : null;
          var sPadBottom = sStyle ? (parseFloat(sStyle.paddingBottom) || 0) : 0;
          containerTop = sRect.top - bodyRect.top;
          stepH = fullPageH;
          // Measure actual content bottom inside the sheet so min-height: 297mm doesn't trigger a false page 2
          var contentBottom = containerTop;
          var children = sheetEl.children;
          for (var c = 0; c < children.length; c++) {
            var cRect = children[c].getBoundingClientRect();
            if (cRect.bottom - bodyRect.top > contentBottom) {
              contentBottom = cRect.bottom - bodyRect.top;
            }
          }
          effectiveTotalH = contentBottom + sPadBottom;
        }

        var forcedEls = body.querySelectorAll('.page-break-before, .class-page-break, .unit-page-break');
        var forcedYs = [];
        for (var f = 0; f < forcedEls.length; f++) {
          var fy = forcedEls[f].getBoundingClientRect().top - bodyRect.top;
          if (fy > containerTop + 20) forcedYs.push(fy);
        }
        forcedYs.sort(function (a, b) { return a - b; });

        var cursorY = containerTop;
        var fIdx = 0;
        var safety = 0;
        while ((cursorY + stepH * 1.02 < effectiveTotalH || fIdx < forcedYs.length) && safety < 100) {
          safety++;
          while (fIdx < forcedYs.length && forcedYs[fIdx] <= cursorY + 20) {
            fIdx++;
          }
          var nextAutoY = cursorY + stepH;
          if (fIdx < forcedYs.length && forcedYs[fIdx] <= nextAutoY + 8) {
            guidePositions.push(forcedYs[fIdx]);
            cursorY = forcedYs[fIdx];
            fIdx++;
          } else if (nextAutoY < effectiveTotalH - 20) {
            guidePositions.push(nextAutoY);
            cursorY = nextAutoY;
          } else {
            break;
          }
        }
      }

      // Sort and deduplicate positions that are within 36px of each other
      guidePositions.sort(function (a, b) { return a - b; });
      var deduped = [];
      for (var d = 0; d < guidePositions.length; d++) {
        if (!deduped.length || guidePositions[d] - deduped[deduped.length - 1] >= 36) {
          deduped.push(guidePositions[d]);
        }
      }
      guidePositions = deduped;

      if (!guidePositions.length) return;

      if (bodyStyle && bodyStyle.position === 'static') {
        body.style.position = 'relative';
      }

      var labelTpl = t('exportPreviewPageEnd', 'End of Page {n}');
      var wrap = doc.createElement('div');
      wrap.id = 'cmt-preview-page-guides';
      wrap.className = 'cmt-preview-page-guides no-print';

      for (var g = 0; g < guidePositions.length; g++) {
        var line = doc.createElement('div');
        line.className = 'cmt-preview-page-line';
        line.style.top = Math.round(guidePositions[g]) + 'px';

        var pill = doc.createElement('span');
        pill.className = 'cmt-preview-page-pill';
        pill.textContent = labelTpl.replace('{n}', String(g + 1));

        line.appendChild(pill);
        wrap.appendChild(line);
      }

      body.appendChild(wrap);
    },

    /**
     * Apply raw CSS text directly to a preview iframe in-place (60fps, zero disk I/O)
     */
    applyCssTextToIframe(iframeEl, cssText) {
      if (!iframeEl || !iframeEl.contentDocument) return;
      var doc = iframeEl.contentDocument;
      var head = doc.head || doc.getElementsByTagName('head')[0];
      if (!head) return;
      var existing = doc.getElementById('cmt-export-theme');
      if (existing) {
        existing.textContent = cssText || '';
      } else {
        var styleEl = doc.createElement('style');
        styleEl.id = 'cmt-export-theme';
        styleEl.textContent = cssText || '';
        head.appendChild(styleEl);
      }
      var self = this;
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            self.renderPreviewPageGuides(iframeEl);
          });
        });
      } else {
        self.renderPreviewPageGuides(iframeEl);
      }
      if (!iframeEl.dataset.cmtPageGuidesResizeBound && iframeEl.contentWindow) {
        iframeEl.dataset.cmtPageGuidesResizeBound = '1';
        var resizeTimer = null;
        iframeEl.contentWindow.addEventListener('resize', function () {
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function () {
            self.renderPreviewPageGuides(iframeEl);
          }, 150);
        });
      }
    },

    /**
     * Apply chosen style directly to a live preview iframe without reloading srcdoc
     * @param {HTMLIFrameElement} iframeEl
     * @param {string} styleId
     */
    async applyStyleToIframe(iframeEl, styleId) {
      if (!iframeEl || !iframeEl.contentDocument) return;
      var cssText = await this.getStyleContent(styleId, null, true);
      if (!cssText) return;
      this.applyCssTextToIframe(iframeEl, cssText);
    },

    /**
     * Embed chosen CSS into an HTML string before exporting to file or printPdf
     * @param {string} html
     * @param {string} [styleId]
     * @param {string} [toolKey] Optional toolKey fallback to resolve preference if styleId is omitted
     * @returns {Promise<string>} modified HTML string
     */
    async injectStyleIntoHtml(html, styleId, toolKey) {
      if (!styleId && toolKey) {
        styleId = this.getSelectedStyle(toolKey);
      }
      if (!styleId) {
        styleId = this.getSelectedStyle();
      }
      var css = await this.getStyleContent(styleId, null, true);
      if (!css) return html;

      var pdfSettings = (typeof window !== 'undefined' && window.Desktop && typeof window.Desktop.getPdfExportSettings === 'function')
        ? window.Desktop.getPdfExportSettings()
        : ((typeof getPdfExportSettings === 'function') ? getPdfExportSettings() : null);

      if (pdfSettings && css) {
        if (pdfSettings.margin || pdfSettings.pageSize) {
          css = css.replace(/@page\s*\{([^}]*)\}/gi, function (match, content) {
            var updated = content;
            if (pdfSettings.margin) {
              if (/margin\s*:[^;]+;/i.test(updated)) {
                updated = updated.replace(/margin\s*:[^;]+;/i, 'margin: ' + pdfSettings.margin + ';');
              } else {
                updated += '\n  margin: ' + pdfSettings.margin + ';';
              }
            }
            if (pdfSettings.pageSize && /size\s*:\s*auto/i.test(updated)) {
              var ori = pdfSettings.isLandscape ? 'landscape' : 'portrait';
              updated = updated.replace(/size\s*:\s*auto/i, 'size: ' + pdfSettings.pageSize + ' ' + ori);
            }
            return '@page {\n  ' + updated.trim() + '\n}';
          });
        }
      }

      var styleTag = '<style id="cmt-export-theme">\n' + css + '\n</style>';

      // If document already has #cmt-export-theme, replace it
      if (html.indexOf('id="cmt-export-theme"') !== -1) {
        return html.replace(/<style\s+id="cmt-export-theme"[^>]*>[\s\S]*?<\/style>/i, styleTag);
      }

      // If document has </head>, append right before </head> so theme overrides base inline styles
      if (/<\/head>/i.test(html)) {
        return html.replace(/<\/head>/i, '  ' + styleTag + '\n</head>');
      }

      // If document has <head> without </head>, append after <head>
      if (/<head[^>]*>/i.test(html)) {
        return html.replace(/(<head[^>]*>)/i, '$1\n  ' + styleTag);
      }

      // Fallback: prepend to entire html
      return styleTag + '\n' + html;
    },

    /**
     * Create and mount a Searchable Style Dropdown UI component
     * @param {HTMLElement} containerEl Target container
     * @param {Object} options Configuration options
     * @param {string} [options.toolKey] Tool identifier for saving preference
     * @param {string} [options.currentStyleId] Initially selected style
     * @param {function} [options.onChange] Callback on style change: (styleId, styleObj) => void
     * @returns {Object} Controller object with { getSelected(), setSelected() }
     */
    async renderStyleSelector(containerEl, options) {
      if (!containerEl) return null;
      injectDropdownStyles();

      options = options || {};
      var toolKey = options.toolKey || '';
      var currentStyleId = options.currentStyleId || this.getSelectedStyle(toolKey);
      var onChange = options.onChange || function () {};

      var allStyles = await this.loadAvailableStyles();

      var wrap = document.createElement('div');
      wrap.className = 'exp-style-dropdown-wrap';

      var triggerBtn = document.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.className = 'exp-style-btn';
      triggerBtn.setAttribute('data-i18n-title', 'exportStyleLabel');

      var popover = document.createElement('div');
      popover.className = 'exp-style-popover';

      var searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'exp-style-search-input';
      searchInput.placeholder = t('exportStyleSearchPlaceholder', 'Search styles...');

      var listEl = document.createElement('ul');
      listEl.className = 'exp-style-list';

      popover.appendChild(searchInput);
      popover.appendChild(listEl);

      if (typeof location === 'undefined' || !/css-studio\.html/i.test(location.pathname || '')) {
        var footer = document.createElement('div');
        footer.className = 'exp-style-footer';
        var studioBtn = document.createElement('button');
        studioBtn.type = 'button';
        studioBtn.className = 'exp-style-studio-btn';
        studioBtn.innerHTML = '<img src="../assets/icons/palette.svg" style="width:12px;height:12px;" alt="" /> <span>' + esc(t('exportStyleOpenStudio', 'Customize in CSS Studio')) + '</span>';
        studioBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          popover.classList.remove('open');
          if (window.Desktop && typeof Desktop.openTool === 'function') {
            Desktop.openTool('css-studio.html', { query: { style: ddState.selectedId || '' } });
          } else {
            window.open('css-studio.html?style=' + encodeURIComponent(ddState.selectedId || ''), '_blank');
          }
        });
        footer.appendChild(studioBtn);
        popover.appendChild(footer);
      }

      wrap.appendChild(triggerBtn);
      wrap.appendChild(popover);

      var modalRoot = containerEl.closest ? containerEl.closest('[id*="preview" i], [id*="report" i], .modal, .modal-card, .modal-box') : null;
      var isPreviewContext = options.showPageGuidesToggle === true ||
        /preview|report/i.test(containerEl.id || '') ||
        !!(modalRoot && modalRoot.querySelector('iframe'));
      if (options.showPageGuidesToggle !== false && isPreviewContext) {
        var guideLabel = document.createElement('label');
        guideLabel.className = 'exp-page-guides-toggle';
        var guideChk = document.createElement('input');
        guideChk.type = 'checkbox';
        guideChk.className = 'exp-page-guides-chk';
        guideChk.checked = this.isPageGuidesEnabled();
        var guideSpan = document.createElement('span');
        guideSpan.textContent = t('exportPreviewPageGuidesToggle', 'Page breaks');
        guideLabel.appendChild(guideChk);
        guideLabel.appendChild(guideSpan);
        guideChk.addEventListener('change', function () {
          ExportStylesService.setPageGuidesEnabled(guideChk.checked);
        });
        wrap.appendChild(guideLabel);
      }

      containerEl.innerHTML = '';
      containerEl.appendChild(wrap);

      var ddState = {
        wrapEl: wrap,
        popoverEl: popover,
        toolKey: toolKey,
        selectedId: currentStyleId,
        refresh: function () {
          var nextId = ExportStylesService.getSelectedStyle(toolKey);
          if (nextId && nextId !== ddState.selectedId) {
            ddState.selectedId = nextId;
            updateTriggerLabel();
            renderList(searchInput.value);
          }
        }
      };
      _activeDropdowns.push(ddState);

      function updateTriggerLabel() {
        var cur = allStyles.find(function (s) { return s.id === ddState.selectedId; });
        var label = cur ? cur.name : (t('exportStyleLabel', 'Export Style'));
        triggerBtn.innerHTML = '<img src="../assets/icons/layout.svg" class="btn-icon" alt="" style="width:13px;height:13px;" /> ' +
          '<span>' + esc(label) + '</span> ' +
          '<span class="arrow-icon">▾</span>';
      }

      function renderList(query) {
        listEl.innerHTML = '';
        var q = String(query || '').trim().toLowerCase();

        var filtered = allStyles.filter(function (s) {
          if (!q) return true;
          if (s.name.toLowerCase().indexOf(q) !== -1) return true;
          if (s.description && s.description.toLowerCase().indexOf(q) !== -1) return true;
          if (s.tags && s.tags.some(function (tg) { return tg.indexOf(q) !== -1; })) return true;
          return false;
        });

        if (!filtered.length) {
          var empty = document.createElement('li');
          empty.className = 'exp-style-empty';
          empty.textContent = t('exportStyleNoResults', 'No matching styles found');
          listEl.appendChild(empty);
          return;
        }

        var builtin = filtered.filter(function (s) { return !s.isCustom; });
        var custom = filtered.filter(function (s) { return s.isCustom; });

        function appendGroup(title, items, isCustomGroup) {
          if (!items.length) return;
          var gh = document.createElement('li');
          gh.className = 'exp-style-group-header';
          gh.textContent = title;
          listEl.appendChild(gh);

          items.forEach(function (st) {
            var li = document.createElement('li');
            li.className = 'exp-style-item' + (st.id === ddState.selectedId ? ' selected' : '');

            var header = document.createElement('div');
            header.className = 'exp-style-item-header';

            var titleSpan = document.createElement('span');
            titleSpan.className = 'exp-style-item-title';
            titleSpan.textContent = st.name;

            var badgeSpan = document.createElement('span');
            badgeSpan.className = 'exp-style-item-badge ' + (isCustomGroup ? 'custom' : 'builtin');
            badgeSpan.textContent = isCustomGroup ? t('exportStyleUserCustom', 'Custom') : t('exportStyleBuiltIn', 'Built-in');

            header.appendChild(titleSpan);
            header.appendChild(badgeSpan);
            li.appendChild(header);

            if (st.description) {
              var descSpan = document.createElement('span');
              descSpan.className = 'exp-style-item-desc';
              descSpan.textContent = st.description;
              li.appendChild(descSpan);
            }

            li.addEventListener('click', function () {
              ddState.selectedId = st.id;
              ExportStylesService.setSelectedStyle(toolKey, st.id);
              updateTriggerLabel();
              popover.classList.remove('open');
              onChange(st.id, st);
            });

            listEl.appendChild(li);
          });
        }

        appendGroup(t('exportStyleBuiltInHeader', 'Standard Models'), builtin, false);
        appendGroup(t('exportStyleUserCustomHeader', 'Custom Styles (user/)'), custom, true);
      }

      triggerBtn.addEventListener('click', async function (e) {
        e.stopPropagation();
        var isOpen = popover.classList.contains('open');
        _activeDropdowns.forEach(function (d) { d.popoverEl.classList.remove('open'); });
        if (!isOpen) {
          popover.classList.add('open');
          searchInput.value = '';
          try {
            allStyles = await ExportStylesService.loadAvailableStyles(true);
          } catch (_) {}
          renderList('');
          setTimeout(function () { searchInput.focus(); }, 50);
        }
      });

      searchInput.addEventListener('input', function () {
        renderList(searchInput.value);
      });

      updateTriggerLabel();
      renderList('');

      return {
        getSelected() {
          return ddState.selectedId;
        },
        setSelected(id) {
          ddState.selectedId = id;
          ExportStylesService.setSelectedStyle(toolKey, id);
          updateTriggerLabel();
          renderList(searchInput.value);
        }
      };
    }
  };

  window.ExportStylesService = ExportStylesService;
  if (typeof window !== 'undefined') {
    setTimeout(function () {
      ExportStylesService.hydrateFromExportConfig();
      if (window.Desktop && typeof Desktop.onDataChanged === 'function') {
        Desktop.onDataChanged(function (ev) {
          if (ev && ev.filename === 'export-config.json') {
            ExportStylesService.hydrateFromExportConfig();
          }
        });
      }
    }, 0);
  }
})();
