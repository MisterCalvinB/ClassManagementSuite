/* Document Editor — Language-Aware Spellcheck Control
 * Adds a compact toggle + language selector in the status bar and applies
 * spellcheck + lang attributes to active editing surfaces.
 */
(function (global) {
  'use strict';

  const KEY_ENABLED = 'cmt-de-spellcheck-enabled';
  const KEY_LANG = 'cmt-de-spellcheck-lang';

  function _readBool(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === null) return fallback;
      return v === '1';
    } catch (_) {
      return fallback;
    }
  }

  function _readLang() {
    try {
      return localStorage.getItem(KEY_LANG) || 'auto';
    } catch (_) {
      return 'auto';
    }
  }

  function _resolveEffectiveLang(lang) {
    if (lang && lang !== 'auto') return lang;
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      return global.i18n.getLang() || 'en';
    }
    return document.documentElement.lang || 'en';
  }

  function applySpellcheck() {
    const enabled = _readBool(KEY_ENABLED, true);
    const langPref = _readLang();
    const effLang = _resolveEffectiveLang(langPref);

    const targets = [
      document.getElementById('preview-content'),
      document.getElementById('md-editor-container'),
      document.querySelector('#md-editor-container textarea')
    ];
    targets.forEach(function (el) {
      if (!el) return;
      el.setAttribute('spellcheck', enabled ? 'true' : 'false');
      el.setAttribute('lang', effLang);
    });

    const toggleBtn = document.getElementById('de-sb-spell-toggle');
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-active', enabled);
      toggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    }
    const langSel = document.getElementById('de-sb-spell-lang');
    if (langSel && langSel.value !== langPref) {
      langSel.value = langPref;
    }
  }

  function toggleSpellcheck() {
    const next = !_readBool(KEY_ENABLED, true);
    try { localStorage.setItem(KEY_ENABLED, next ? '1' : '0'); } catch (_) {}
    applySpellcheck();
  }

  function setLang(lang) {
    const val = ['auto', 'en', 'fr', 'de', 'it'].includes(lang) ? lang : 'auto';
    try { localStorage.setItem(KEY_LANG, val); } catch (_) {}
    applySpellcheck();
  }

  function init() {
    const toggleBtn = document.getElementById('de-sb-spell-toggle');
    const langSel = document.getElementById('de-sb-spell-lang');
    if (toggleBtn) toggleBtn.addEventListener('click', toggleSpellcheck);
    if (langSel) langSel.addEventListener('change', function () { setLang(this.value); });

    applySpellcheck();
    // Monaco creates its hidden textarea asynchronously; re-apply once mounted.
    [400, 1200, 2500].forEach(function (ms) {
      setTimeout(applySpellcheck, ms);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.DeSpellcheck = {
    apply: applySpellcheck,
    toggle: toggleSpellcheck,
    setLang: setLang
  };
})(typeof window !== 'undefined' ? window : this);
