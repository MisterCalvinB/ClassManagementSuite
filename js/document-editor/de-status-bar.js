/* Document Editor — Live Status Bar
 * Displays word count, character count, reading time, estimated pages,
 * and cursor Line/Column without rebuilding DOM nodes.
 */
(function (global) {
  'use strict';

  let _timer = null;
  let _wiredEditor = null;

  function _t(key, fallback) {
    if (typeof global.t === 'function') {
      const v = global.t(key);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      const v = global.i18n.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function _stripToPlainText(raw, docType) {
    const src = String(raw || '');
    if (!src.trim()) return '';
    if (docType === 'html') {
      return src
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return src
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`[^`]*`/g, ' ')
      .replace(/[#>*_~|\[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _computeStats(raw, docType) {
    const plain = _stripToPlainText(raw, docType);
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    const chars = plain.length;
    const readingMin = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
    const preview = document.getElementById('preview-content');
    let pages = 1;
    if (preview && preview.classList.contains('paged-mode')) {
      const count = preview.querySelectorAll('.doc-page-sheet').length;
      if (count > 0) pages = count;
    } else if (words > 0) {
      pages = Math.max(1, Math.ceil(words / 450));
    }
    return { words, chars, readingMin, pages };
  }

  function updateStatusBar() {
    const wordsEl = document.getElementById('de-sb-words');
    const charsEl = document.getElementById('de-sb-chars');
    const readEl = document.getElementById('de-sb-reading');
    const pagesEl = document.getElementById('de-sb-pages');
    if (!wordsEl && !charsEl && !readEl && !pagesEl) return;

    const ed = (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor : global.mdEditor;
    const raw = (ed && typeof ed.getValue === 'function') ? ed.getValue() : '';
    const docType = (typeof currentDocType !== 'undefined') ? currentDocType : 'md';
    const stats = _computeStats(raw, docType);

    if (wordsEl) wordsEl.textContent = stats.words + ' ' + _t('deSbWords', 'words');
    if (charsEl) charsEl.textContent = stats.chars + ' ' + _t('deSbChars', 'chars');
    if (readEl) readEl.textContent = stats.readingMin + ' ' + _t('deSbMinRead', 'min read');
    if (pagesEl) {
      const lbl = stats.pages === 1 ? _t('deSbPage', 'page') : _t('deSbPages', 'pages');
      pagesEl.textContent = stats.pages + ' ' + lbl;
    }
  }

  function updateCursor() {
    const posEl = document.getElementById('de-sb-cursor');
    if (!posEl) return;
    const ed = (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor : global.mdEditor;
    if (!ed || typeof ed.getPosition !== 'function') return;
    const pos = ed.getPosition();
    if (!pos) return;
    posEl.textContent = _t('deSbLn', 'Ln') + ' ' + pos.lineNumber + ', ' + _t('deSbCol', 'Col') + ' ' + pos.column;
  }

  function scheduleUpdate() {
    if (_timer) clearTimeout(_timer);
    _timer = setTimeout(function () {
      _timer = null;
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(updateStatusBar);
      } else {
        updateStatusBar();
      }
    }, 180);
  }

  function attachToEditor() {
    const ed = (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor : global.mdEditor;
    if (!ed || ed === _wiredEditor) return;
    _wiredEditor = ed;
    if (typeof ed.onDidChangeModelContent === 'function') {
      ed.onDidChangeModelContent(scheduleUpdate);
    }
    if (typeof ed.onDidChangeCursorPosition === 'function') {
      ed.onDidChangeCursorPosition(updateCursor);
    }
    updateStatusBar();
    updateCursor();
  }

  function init() {
    updateStatusBar();
    const tries = [150, 500, 1200, 2500];
    tries.forEach(function (ms) {
      setTimeout(attachToEditor, ms);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.DeStatusBar = {
    update: updateStatusBar,
    updateCursor: updateCursor,
    scheduleUpdate: scheduleUpdate,
    attachToEditor: attachToEditor
  };
})(typeof window !== 'undefined' ? window : this);
