/**
 * js/viewer/viewer-pos-highlight.js
 * Viewer adapter for window.PosHighlightEngine.
 * Supports PDF (non-destructive .pos-highlight-layer overlay), EPUB, HTML, MD, and TXT.
 */
(function (root) {
  'use strict';

  var _deps = null;
  var _btn = null;

  var _source = 'wordbank'; // 'wordbank' | 'ai'
  var _selectedBanks = null; // null => all
  var _hiddenPos = new Set();
  var _activePosMap = null; // word(lower) -> canonical POS
  var _activeSourceMap = null; // word(lower) -> source label
  var _aiPageCache = Object.create(null); // pageKey -> posMap
  var _counts = Object.create(null);

  function getState() {
    return (_deps && typeof _deps.getState === 'function') ? _deps.getState() : null;
  }

  function getViewport() {
    return (_deps && typeof _deps.getViewport === 'function') ? _deps.getViewport() : document.getElementById('viewer-viewport');
  }

  function showToast(msg, isErr) {
    if (_deps && typeof _deps.showToast === 'function') _deps.showToast(msg, isErr);
  }

  function t(key, fallback) {
    if (_deps && typeof _deps.t === 'function') {
      var v = _deps.t(key);
      if (v && v !== key) return v;
    }
    if (root.i18n && typeof root.i18n.t === 'function') {
      var v2 = root.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function isSupportedDoc(st) {
    if (!st || st.isPresentation) return false;
    var fmt = st.docFormat;
    return fmt === 'pdf' || fmt === 'epub' || fmt === 'html' || fmt === 'md' || fmt === 'txt';
  }

  function updateButtonState() {
    if (!_btn) return;
    var st = getState();
    var show = isSupportedDoc(st);
    _btn.style.display = show ? 'inline-flex' : 'none';
    _btn.classList.toggle('pos-hl-btn-active', Boolean(_activePosMap && Object.keys(_activePosMap).length));
  }

  function getActiveReflowableContainer() {
    var st = getState();
    var vp = getViewport();
    if (!st || !vp) return { el: null, isIframe: false };
    if (st.docFormat === 'html') {
      var iframe = vp.querySelector('iframe.viewer-html-frame');
      if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
        return { el: iframe.contentDocument.body, isIframe: true };
      }
      return { el: null, isIframe: true };
    }
    return { el: vp.querySelector('.viewer-doc-body, .viewer-txt-body'), isIframe: false };
  }

  function applyHiddenClassesToScope() {
    var eng = root.PosHighlightEngine;
    if (!eng) return;
    var vp = getViewport();
    if (vp) eng.setHiddenCategories(vp, _hiddenPos);
    var ref = getActiveReflowableContainer();
    if (ref.isIframe && ref.el) eng.setHiddenCategories(ref.el, _hiddenPos);
  }

  function recomputeCounts() {
    var eng = root.PosHighlightEngine;
    if (!eng) return Object.create(null);
    var st = getState();
    if (st && st.docFormat === 'html') {
      var ref = getActiveReflowableContainer();
      _counts = ref.el ? eng.countCategoriesInElement(ref.el) : Object.create(null);
      return _counts;
    }
    var vp = getViewport();
    _counts = vp ? eng.countCategoriesInElement(vp) : Object.create(null);
    return _counts;
  }

  function refreshPageOverlay(pageWrap) {
    var eng = root.PosHighlightEngine;
    if (!eng || !pageWrap) return;
    if (!_activePosMap || !Object.keys(_activePosMap).length) {
      eng.clearPdfOverlay(pageWrap);
      return;
    }
    eng.renderPdfOverlay(pageWrap, _activePosMap, { sourceMap: _activeSourceMap });
    applyHiddenClassesToScope();
  }

  function applyToAllRenderedPdfPages() {
    var vp = getViewport();
    if (!vp) return;
    var pages = vp.querySelectorAll('.page-container');
    for (var i = 0; i < pages.length; i++) {
      refreshPageOverlay(pages[i]);
    }
  }

  function refreshReflowable() {
    var eng = root.PosHighlightEngine;
    var st = getState();
    if (!eng || !st || st.docFormat === 'pdf') return;
    var ref = getActiveReflowableContainer();
    if (!ref.el) return;
    if (!_activePosMap || !Object.keys(_activePosMap).length) {
      eng.clearMarksFromElement(ref.el);
      _counts = Object.create(null);
      return;
    }
    eng.applyMarksToElement(ref.el, _activePosMap, { isIframe: ref.isIframe, clearFirst: true, sourceMap: _activeSourceMap });
    applyHiddenClassesToScope();
    recomputeCounts();
  }

  function clearHighlights() {
    var eng = root.PosHighlightEngine;
    _activePosMap = null;
    _counts = Object.create(null);
    if (eng) {
      var vp = getViewport();
      if (vp) {
        var pages = vp.querySelectorAll('.page-container');
        for (var i = 0; i < pages.length; i++) eng.clearPdfOverlay(pages[i]);
        eng.clearMarksFromElement(vp);
      }
      var ref = getActiveReflowableContainer();
      if (ref.isIframe && ref.el) eng.clearMarksFromElement(ref.el);
    }
    updateButtonState();
  }

  function extractCurrentScopeText() {
    var st = getState();
    var vp = getViewport();
    if (!st || !vp) return '';
    if (st.docFormat === 'pdf') {
      var pNum = st.currentPage || 1;
      var wrap = vp.querySelector('.page-container[data-page-num="' + pNum + '"]');
      var tl = wrap ? wrap.querySelector('.textLayer') : null;
      return tl ? (tl.textContent || '') : '';
    }
    var ref = getActiveReflowableContainer();
    return ref.el ? (ref.el.innerText || ref.el.textContent || '') : (st.docTextContent || '');
  }

  async function applyWordbanks(filenames) {
    var eng = root.PosHighlightEngine;
    if (!eng) return {};
    if (!filenames || !filenames.length) {
      clearHighlights();
      return {};
    }
    var wbData = await eng.loadWordPosData(filenames, false);
    var posMap = wbData.posMap;
    var sourceMap = wbData.sourceMap;
    eng.applyClosedClassGuard(posMap, sourceMap);
    _activePosMap = posMap;
    _activeSourceMap = sourceMap;
    var st = getState();
    if (st && st.docFormat === 'pdf') {
      applyToAllRenderedPdfPages();
    } else {
      refreshReflowable();
    }
    applyHiddenClassesToScope();
    updateButtonState();
    return recomputeCounts();
  }

  async function runAiOnCurrentScope(aiOpts) {
    var eng = root.PosHighlightEngine;
    var st = getState();
    if (!eng || !st) return { counts: {} };
    var cacheKey = (st.pdfFilename || 'doc') + '::p' + (st.currentPage || 1);
    if (_aiPageCache[cacheKey]) {
      _activePosMap = _aiPageCache[cacheKey];
      if (st.docFormat === 'pdf') applyToAllRenderedPdfPages();
      else refreshReflowable();
      applyHiddenClassesToScope();
      updateButtonState();
      return { counts: recomputeCounts() };
    }

    var text = extractCurrentScopeText();
    var words = eng.extractUniqueWords(text, { maxWords: 360 });
    if (!words.length) {
      showToast(t('viewerPosNoText', 'No text available to analyze.'), true);
      return { counts: {} };
    }

    var res = await eng.classifyWordsWithAi(words, {
      contextText: text,
      signal: aiOpts && aiOpts.signal,
      onProgress: aiOpts && aiOpts.onProgress
    });
    if (!res || !res.ok) {
      showToast((res && res.error) || t('viewerPosNoModel', 'AI POS classification failed.'), true);
      return { counts: {} };
    }
    if (!res.aborted && res.posMap && Object.keys(res.posMap).length > 0) {
      _aiPageCache[cacheKey] = res.posMap;
    }
    var aiSourceMap = Object.create(null);
    Object.keys(res.posMap || {}).forEach(function (w) {
      aiSourceMap[w] = eng.ENGLISH_CLOSED_CLASS_POS[w] ? 'lexicon' : 'AI';
    });
    var proper = eng.detectMidSentenceProperNouns(text);
    proper.forEach(function (pw) {
      if (res.posMap && res.posMap[pw] && res.posMap[pw] !== 'noun') {
        res.posMap[pw] = 'noun';
        aiSourceMap[pw] = 'proper noun';
      }
    });
    _activePosMap = res.posMap;
    _activeSourceMap = aiSourceMap;
    if (st.docFormat === 'pdf') applyToAllRenderedPdfPages();
    else refreshReflowable();
    applyHiddenClassesToScope();
    updateButtonState();
    var counts = recomputeCounts();
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k] || 0; });
    if (total === 0) {
      showToast('No matching POS words were returned by AI.', true);
    }
    return { counts: counts };
  }

  async function applyBothOnCurrentScope(bothOpts) {
    var eng = root.PosHighlightEngine;
    var st = getState();
    if (!eng || !st) return { counts: {} };
    var filenames = (bothOpts && bothOpts.filenames) || [];
    var wbMap = Object.create(null);
    var sourceMap = Object.create(null);
    if (filenames.length) {
      var wbData = await eng.loadWordPosData(filenames, false);
      wbMap = wbData.posMap;
      sourceMap = wbData.sourceMap;
    }
    eng.applyClosedClassGuard(wbMap, sourceMap);
    _activePosMap = wbMap;
    _activeSourceMap = sourceMap;
    if (st.docFormat === 'pdf') applyToAllRenderedPdfPages();
    else refreshReflowable();
    applyHiddenClassesToScope();
    updateButtonState();

    var text = extractCurrentScopeText();
    var remaining = eng.extractUniqueWords(text, { maxWords: 360, skipMap: wbMap });
    var mergedMap = Object.assign(Object.create(null), wbMap);

    if (remaining.length > 0 && eng.isAiEnabled()) {
      var aiRes = await eng.classifyWordsWithAi(remaining, {
        contextText: text,
        signal: bothOpts && bothOpts.signal,
        onProgress: bothOpts && bothOpts.onProgress
      });
      if (aiRes && aiRes.ok && aiRes.posMap) {
        Object.keys(aiRes.posMap).forEach(function (w) {
          if (!Object.prototype.hasOwnProperty.call(mergedMap, w)) {
            mergedMap[w] = aiRes.posMap[w];
            sourceMap[w] = eng.ENGLISH_CLOSED_CLASS_POS[w] ? 'lexicon' : 'AI';
          }
        });
      } else if (aiRes && !aiRes.ok && aiRes.error) {
        showToast(aiRes.error, true);
      }
    }

    var proper = eng.detectMidSentenceProperNouns(text);
    proper.forEach(function (pw) {
      if (mergedMap[pw] && mergedMap[pw] !== 'noun') {
        mergedMap[pw] = 'noun';
        sourceMap[pw] = 'proper noun';
      }
    });
    eng.applyClosedClassGuard(mergedMap, sourceMap);

    _activePosMap = mergedMap;
    _activeSourceMap = sourceMap;
    if (st.docFormat === 'pdf') applyToAllRenderedPdfPages();
    else refreshReflowable();
    applyHiddenClassesToScope();
    updateButtonState();
    return { counts: recomputeCounts() };
  }

  function openPopover() {
    var eng = root.PosHighlightEngine;
    if (!eng || !_btn) return;
    var st = getState();
    if (!isSupportedDoc(st)) return;

    eng.openPopover({
      anchorEl: _btn,
      title: t('viewerPosTitle', 'POS Highlighting'),
      source: _source,
      selectedBanks: _selectedBanks,
      hiddenPos: _hiddenPos,
      counts: recomputeCounts(),
      analyzeLabel: t('viewerPosAnalyzePage', 'Analyze Page'),
      onSourceChange: function (src) { _source = src; },
      onBanksChange: function (banks) { _selectedBanks = banks; },
      onApplyWordbanks: applyWordbanks,
      onRunAi: runAiOnCurrentScope,
      onApplyBoth: applyBothOnCurrentScope,
      onTogglePos: function () { applyHiddenClassesToScope(); },
      onSetAllPos: function () { applyHiddenClassesToScope(); },
      onClear: clearHighlights
    });
  }

  function onDocumentLoaded() {
    _aiPageCache = Object.create(null);
    updateButtonState();
    // Re-apply active wordbank highlight automatically for convenience
    if (_activePosMap && _source === 'wordbank') {
      var st = getState();
      if (st && st.docFormat !== 'pdf') {
        setTimeout(refreshReflowable, 80);
      }
    }
  }

  function onDocumentDestroyed() {
    if (root.PosHighlightEngine) root.PosHighlightEngine.closePopover();
    _aiPageCache = Object.create(null);
    _counts = Object.create(null);
    updateButtonState();
  }

  function init(deps) {
    _deps = deps || {};
    _btn = document.getElementById('posHighlightBtn');
    if (!_btn) return;
    _btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPopover();
    });
    updateButtonState();
  }

  root.ViewerPosHighlight = {
    init: init,
    onDocumentLoaded: onDocumentLoaded,
    onDocumentDestroyed: onDocumentDestroyed,
    refreshPageOverlay: refreshPageOverlay,
    refreshReflowable: refreshReflowable,
    clearHighlights: clearHighlights,
    openPopover: openPopover
  };
})(window);
