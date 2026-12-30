/**
 * js/shared/translate-service.js
 * Shared offline LLM translation service for AI Studio and context menus.
 * Single source of truth for language definitions, preferences, prompt building,
 * and SlmService.generateText() streaming translation calls.
 */
(function (global) {
  'use strict';

  var PREFS_KEY = 'cmt-translate-prefs';

  var LANGUAGES = [
    { code: 'auto', name: 'Auto-detect', nativeName: 'Auto-detect', sourceOnly: true },
    { code: 'en', name: 'English', nativeName: 'English' },
    { code: 'fr', name: 'French', nativeName: 'Fran\u00e7ais' },
    { code: 'de', name: 'German', nativeName: 'Deutsch' },
    { code: 'it', name: 'Italian', nativeName: 'Italiano' },
    { code: 'es', name: 'Spanish', nativeName: 'Espa\u00f1ol' },
    { code: 'pt', name: 'Portuguese', nativeName: 'Portugu\u00eas' },
    { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
    { code: 'pl', name: 'Polish', nativeName: 'Polski' },
    { code: 'ru', name: 'Russian', nativeName: '\u0420\u0443\u0441\u0441\u043a\u0438\u0439' },
    { code: 'uk', name: 'Ukrainian', nativeName: '\u0423\u043a\u0440\u0430\u0457\u043d\u0441\u044c\u043a\u0430' },
    { code: 'cs', name: 'Czech', nativeName: '\u010ce\u0161tina' },
    { code: 'ro', name: 'Romanian', nativeName: 'Rom\u00e2n\u0103' },
    { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
    { code: 'da', name: 'Danish', nativeName: 'Dansk' },
    { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
    { code: 'el', name: 'Greek', nativeName: '\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac' },
    { code: 'tr', name: 'Turkish', nativeName: 'T\u00fcrk\u00e7e' },
    { code: 'ar', name: 'Arabic', nativeName: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629' },
    { code: 'ja', name: 'Japanese', nativeName: '\u65e5\u672c\u8a9e' },
    { code: 'ko', name: 'Korean', nativeName: '\ud55c\uad6d\uc5b4' },
    { code: 'zh', name: 'Chinese (Simplified)', nativeName: '\u4e2d\u6587' }
  ];

  var DEFAULT_PREFS = {
    sourceLang: 'auto',
    targetLang: 'fr',
    formality: 'default',
    recentSourceLangs: ['en', 'fr', 'de'],
    recentTargetLangs: ['fr', 'en', 'de'],
    lastModelId: '',
    autoTranslate: false
  };

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _getDefaultTargetLang() {
    var uiLang = '';
    try {
      if (global.i18n && typeof global.i18n.getLanguage === 'function') {
        uiLang = String(global.i18n.getLanguage() || '').toLowerCase().slice(0, 2);
      }
    } catch (_) {}
    if (uiLang === 'fr' || uiLang === 'de' || uiLang === 'it') return uiLang;
    return 'fr';
  }

  function getPrefs() {
    var base = Object.assign({}, DEFAULT_PREFS, { targetLang: _getDefaultTargetLang() });
    try {
      var raw = global.localStorage && global.localStorage.getItem(PREFS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.sourceLang) base.sourceLang = String(parsed.sourceLang);
          if (parsed.targetLang && parsed.targetLang !== 'auto') base.targetLang = String(parsed.targetLang);
          if (parsed.formality === 'default' || parsed.formality === 'formal' || parsed.formality === 'informal') {
            base.formality = parsed.formality;
          }
          if (Array.isArray(parsed.recentSourceLangs) && parsed.recentSourceLangs.length) {
            base.recentSourceLangs = parsed.recentSourceLangs.filter(function (c) { return c && c !== 'auto'; }).slice(0, 3);
          }
          if (Array.isArray(parsed.recentTargetLangs) && parsed.recentTargetLangs.length) {
            base.recentTargetLangs = parsed.recentTargetLangs.filter(function (c) { return c && c !== 'auto'; }).slice(0, 3);
          }
          if (typeof parsed.lastModelId === 'string') base.lastModelId = parsed.lastModelId;
          if (typeof parsed.autoTranslate === 'boolean') base.autoTranslate = parsed.autoTranslate;
        }
      }
    } catch (_) {}
    return base;
  }

  function savePrefs(patch) {
    var current = getPrefs();
    var next = Object.assign({}, current, patch || {});
    if (next.targetLang === 'auto' || !next.targetLang) next.targetLang = current.targetLang || 'fr';
    if (!next.sourceLang) next.sourceLang = 'auto';

    if (patch && patch.sourceLang && patch.sourceLang !== 'auto') {
      var rs = [patch.sourceLang].concat((current.recentSourceLangs || []).filter(function (c) { return c !== patch.sourceLang; }));
      next.recentSourceLangs = rs.slice(0, 3);
    }
    if (patch && patch.targetLang && patch.targetLang !== 'auto') {
      var rt = [patch.targetLang].concat((current.recentTargetLangs || []).filter(function (c) { return c !== patch.targetLang; }));
      next.recentTargetLangs = rt.slice(0, 3);
    }

    try {
      if (global.localStorage) global.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch (_) {}
    return next;
  }

  function getLanguages(includeAuto) {
    if (includeAuto) return LANGUAGES.slice();
    return LANGUAGES.filter(function (l) { return !l.sourceOnly; });
  }

  function getLanguageByCode(code) {
    var c = String(code || '').toLowerCase();
    for (var i = 0; i < LANGUAGES.length; i++) {
      if (LANGUAGES[i].code === c) return LANGUAGES[i];
    }
    return null;
  }

  function getLanguageName(code) {
    var entry = getLanguageByCode(code);
    if (entry) {
      if (entry.code === 'auto') return _t('trAutoDetect', 'Auto-detect');
      return entry.name;
    }
    return String(code || 'English');
  }

  function getLanguageLabel(code) {
    var entry = getLanguageByCode(code);
    if (!entry) return String(code || '');
    if (entry.code === 'auto') return _t('trAutoDetect', 'Auto-detect');
    if (entry.nativeName && entry.nativeName !== entry.name) {
      return entry.name + ' (' + entry.nativeName + ')';
    }
    return entry.name;
  }

  function buildPrompt(options) {
    var opts = options || {};
    var text = String(opts.text || '').trim();
    var sourceCode = String(opts.sourceLang || 'auto').toLowerCase();
    var targetCode = String(opts.targetLang || 'fr').toLowerCase();
    var formality = opts.formality || 'default';

    var targetName = getLanguageName(targetCode);
    var sourceClause = sourceCode === 'auto'
      ? 'from the detected source language '
      : ('from ' + getLanguageName(sourceCode) + ' ');

    var toneClause = '';
    if (formality === 'formal') {
      toneClause = ' Use a formal, polite register (e.g., vous/Sie/Lei where applicable).';
    } else if (formality === 'informal') {
      toneClause = ' Use an informal, friendly register (e.g., tu/du/tu where applicable).';
    }

    var systemPrompt =
      'You are an accurate, faithful translator. Translate the user text ' +
      sourceClause + 'into ' + targetName + '.' + toneClause +
      ' Preserve original formatting, line breaks, and punctuation. ' +
      'Output ONLY the translation itself with no preamble, no quotes, no notes, and no explanations.';

    return {
      systemPrompt: systemPrompt,
      userPrompt: text
    };
  }

  function _cleanTranslationOutput(raw) {
    var s = String(raw == null ? '' : raw);
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, '');
    s = s.replace(/<think>[\s\S]*$/gi, '');
    return s.trim();
  }

  function _estimateMaxTokens(text) {
    var len = String(text || '').length;
    var roughWords = Math.max(8, Math.ceil(len / 4));
    return Math.min(2048, Math.max(128, Math.ceil(roughWords * 3.0) + 64));
  }

  async function listInstalledModels() {
    if (!global.SlmService || typeof global.SlmService.listAvailableModels !== 'function') {
      return { models: [], activeModelId: '' };
    }
    try {
      var res = await global.SlmService.listAvailableModels();
      var all = (res && Array.isArray(res.models)) ? res.models : (Array.isArray(res) ? res : []);
      var installed = all.filter(function (m) { return m && (m.isInstalled || m.installed); });
      var activeId = (res && res.activeModelId) || (global.SlmService.getActiveModel ? global.SlmService.getActiveModel() : '') || '';
      return { models: installed, activeModelId: activeId };
    } catch (_) {
      return { models: [], activeModelId: '' };
    }
  }

  function translate(options) {
    var opts = options || {};
    var text = String(opts.text || '').trim();
    if (!text) {
      return Promise.resolve({ ok: false, error: _t('trEmptySource', 'Enter text to translate.') });
    }
    if (!global.SlmService || typeof global.SlmService.generateText !== 'function') {
      return Promise.resolve({ ok: false, error: _t('slmStatusError', 'Local AI unavailable.') });
    }

    var built = buildPrompt({
      text: text,
      sourceLang: opts.sourceLang || 'auto',
      targetLang: opts.targetLang || 'fr',
      formality: opts.formality || 'default'
    });

    var reqPromise = global.SlmService.generateText({
      modelId: opts.modelId || undefined,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      temperature: 0.15,
      doSample: false,
      topK: 20,
      enableThinking: false,
      maxNewTokens: opts.maxNewTokens || _estimateMaxTokens(text),
      signal: opts.signal || null,
      onToken: typeof opts.onToken === 'function'
        ? function (delta, fullSoFar, meta) {
            opts.onToken(delta, _cleanTranslationOutput(fullSoFar), meta);
          }
        : null
    });

    var wrapped = reqPromise.then(function (res) {
      if (res && res.ok) {
        return Object.assign({}, res, {
          text: _cleanTranslationOutput(res.text || res.output || '')
        });
      }
      return res;
    });
    if (reqPromise.requestId) wrapped.requestId = reqPromise.requestId;
    if (typeof reqPromise.abort === 'function') wrapped.abort = reqPromise.abort;
    return wrapped;
  }

  function openInAiStudio(opts) {
    var o = opts || {};
    var text = String(o.text || '');
    var source = String(o.sourceLang || 'auto');
    var target = String(o.targetLang || _getDefaultTargetLang());
    var params = new URLSearchParams();
    params.set('tab', 'translate');
    if (text) params.set('text', text);
    if (source) params.set('source', source);
    if (target) params.set('target', target);
    if (o.autoRun) params.set('autorun', '1');

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('cmt-ai-studio');
        ch.postMessage({
          type: 'open-translate',
          text: text,
          sourceLang: source,
          targetLang: target,
          autorun: Boolean(o.autoRun)
        });
        ch.close();
      }
    } catch (_) {}

    var url = 'ai-studio.html?' + params.toString();
    if (global.Desktop && typeof global.Desktop.openTool === 'function') {
      global.Desktop.openTool(url);
    } else if (global.location) {
      global.location.href = url;
    }
  }

  global.TranslateService = {
    LANGUAGES: LANGUAGES.slice(),
    getLanguages: getLanguages,
    getLanguageByCode: getLanguageByCode,
    getLanguageName: getLanguageName,
    getLanguageLabel: getLanguageLabel,
    getPrefs: getPrefs,
    savePrefs: savePrefs,
    buildPrompt: buildPrompt,
    listInstalledModels: listInstalledModels,
    translate: translate,
    openInAiStudio: openInAiStudio,
    cleanOutput: _cleanTranslationOutput
  };
})(typeof window !== 'undefined' ? window : this);
