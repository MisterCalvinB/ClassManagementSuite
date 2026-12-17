/**
 * js/viewer/viewer-search.js
 * Super-fast in-document search with Word + Sentence popover for Viewer.
 */
(function (root) {
  'use strict';

  var MAX_RENDERED_RESULTS = 150;
  var MAX_MATCHES_TOTAL = 2000;
  var SENTENCE_RADIUS = 200;
  var PDF_BATCH_SIZE = 8;

  var _deps = null;
  var _els = null;

  var _docGen = 0;
  var _indexPromise = null;
  var _pagesIndex = []; // [{ pageNum, rawText, lowerText }]
  var _indexComplete = false;

  var _matches = []; // [{ pageNum, occInPage, start, end, word, before, hit, after }]
  var _activeIdx = -1;
  var _lastQuery = '';
  var _popoverOpen = false;
  var _searchRaf = null;
  var _activeInlineMarks = [];
  var _activePdfSpans = [];

  function t(key, fallback) {
    if (_deps && typeof _deps.t === 'function') {
      var val = _deps.t(key);
      if (val && val !== key) return val;
    }
    if (root.i18n && typeof root.i18n.t === 'function') {
      var v2 = root.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function getState() {
    return (_deps && typeof _deps.getState === 'function') ? _deps.getState() : null;
  }

  function getViewport() {
    return (_deps && typeof _deps.getViewport === 'function') ? _deps.getViewport() : document.getElementById('viewport');
  }

  function normalizeText(str) {
    return String(str || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function stripHtmlToText(html) {
    if (!html) return '';
    try {
      var doc = new DOMParser().parseFromString(String(html), 'text/html');
      if (!doc || !doc.body) return '';
      var bad = doc.body.querySelectorAll('script, style, noscript');
      for (var i = 0; i < bad.length; i++) bad[i].remove();
      return normalizeText(doc.body.textContent || '');
    } catch (_) {
      return normalizeText(String(html).replace(/<[^>]+>/g, ' '));
    }
  }

  function joinPdfTextItems(items) {
    if (!items || !items.length) return '';
    var parts = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it.str !== 'string') continue;
      var s = it.str;
      if (s) parts.push(s);
      if (it.hasEOL) parts.push('\n');
      else if (s && !/\s$/.test(s)) parts.push(' ');
    }
    return normalizeText(parts.join(''));
  }

  function isWordChar(ch) {
    if (!ch) return false;
    return !/[\s.,;:!?()[\]{}"'«»„“”‘’—–/\\<>|@#$%^&*+=~`]/.test(ch);
  }

  function extractWordAndSentence(rawText, start, end) {
    var len = rawText.length;

    // Expand to full word(s) containing the match
    var wStart = start;
    var wEnd = end;
    while (wStart > 0 && isWordChar(rawText.charAt(wStart - 1))) wStart--;
    while (wEnd < len && isWordChar(rawText.charAt(wEnd))) wEnd++;
    var word = rawText.slice(wStart, wEnd).trim();
    if (!word) word = rawText.slice(start, end);

    // Scan backwards for sentence start
    var minStart = Math.max(0, start - SENTENCE_RADIUS);
    var sStart = minStart;
    for (var i = start - 1; i >= minStart; i--) {
      var ch = rawText.charAt(i);
      if (ch === '\n') {
        sStart = i + 1;
        break;
      }
      if ((ch === '.' || ch === '!' || ch === '?') && (i + 1 >= start || /\s/.test(rawText.charAt(i + 1)))) {
        sStart = i + 1;
        break;
      }
    }
    while (sStart < start && /\s/.test(rawText.charAt(sStart))) sStart++;

    // Scan forwards for sentence end
    var maxEnd = Math.min(len, end + SENTENCE_RADIUS);
    var sEnd = maxEnd;
    for (var j = end; j < maxEnd; j++) {
      var ch2 = rawText.charAt(j);
      if (ch2 === '\n') {
        sEnd = j;
        break;
      }
      if (ch2 === '.' || ch2 === '!' || ch2 === '?') {
        sEnd = j + 1;
        break;
      }
    }
    while (sEnd > end && /\s/.test(rawText.charAt(sEnd - 1))) sEnd--;

    var prefixEllipsis = (sStart > 0 && sStart === minStart && !/\s/.test(rawText.charAt(sStart - 1))) ? '...' : '';
    var suffixEllipsis = (sEnd < len && sEnd === maxEnd) ? '...' : '';

    var before = prefixEllipsis + rawText.slice(sStart, start).replace(/\n+/g, ' ');
    var hit = rawText.slice(start, end).replace(/\n+/g, ' ');
    var after = rawText.slice(end, sEnd).replace(/\n+/g, ' ') + suffixEllipsis;

    return {
      word: word,
      before: before,
      hit: hit,
      after: after
    };
  }

  async function buildIndex(gen) {
    var st = getState();
    if (!st || !st.docFormat || st.docFormat === 'image') {
      _pagesIndex = [];
      _indexComplete = true;
      return;
    }

    var fmt = st.docFormat;
    if (fmt === 'pdf' && st.pdfDoc) {
      var total = st.numPages || st.pdfDoc.numPages || 0;
      var result = new Array(total);
      for (var base = 1; base <= total; base += PDF_BATCH_SIZE) {
        if (gen !== _docGen) return;
        var batch = [];
        var endP = Math.min(total, base + PDF_BATCH_SIZE - 1);
        for (var p = base; p <= endP; p++) {
          (function (pageNum) {
            batch.push(
              st.pdfDoc.getPage(pageNum)
                .then(function (page) { return page.getTextContent(); })
                .then(function (tc) {
                  var raw = joinPdfTextItems(tc && tc.items);
                  result[pageNum - 1] = {
                    pageNum: pageNum,
                    rawText: raw,
                    lowerText: raw.toLowerCase()
                  };
                })
                .catch(function () {
                  result[pageNum - 1] = { pageNum: pageNum, rawText: '', lowerText: '' };
                })
            );
          })(p);
        }
        await Promise.all(batch);
        if (gen !== _docGen) return;
        // Publish partial index so search works immediately even on huge PDFs
        _pagesIndex = result.filter(Boolean);
        if (_lastQuery && _popoverOpen) {
          runSearch(_lastQuery, { preserveActive: true });
        }
      }
      if (gen !== _docGen) return;
      _pagesIndex = result.filter(Boolean);
      _indexComplete = true;
      return;
    }

    if (fmt === 'epub' && st.epubData && Array.isArray(st.epubData.chapters)) {
      var chapters = st.epubData.chapters;
      var epubPages = [];
      for (var c = 0; c < chapters.length; c++) {
        var ch = chapters[c];
        var rawCh = stripHtmlToText(ch ? ch.html : '');
        epubPages.push({
          pageNum: c + 1,
          rawText: rawCh,
          lowerText: rawCh.toLowerCase()
        });
      }
      if (gen !== _docGen) return;
      _pagesIndex = epubPages;
      _indexComplete = true;
      return;
    }

    if (fmt === 'html') {
      var rawHtml = stripHtmlToText(st.docTextContent || '');
      _pagesIndex = [{ pageNum: 1, rawText: rawHtml, lowerText: rawHtml.toLowerCase() }];
      _indexComplete = true;
      return;
    }

    // md / txt
    var rawTxt = normalizeText(st.docTextContent || '');
    _pagesIndex = [{ pageNum: 1, rawText: rawTxt, lowerText: rawTxt.toLowerCase() }];
    _indexComplete = true;
  }

  function ensureIndexed() {
    if (_indexComplete) return Promise.resolve();
    if (_indexPromise) return _indexPromise;
    var gen = _docGen;
    _indexPromise = buildIndex(gen).finally(function () {
      if (gen === _docGen) _indexPromise = null;
    });
    return _indexPromise;
  }

  function clearInDocHighlights() {
    for (var i = 0; i < _activePdfSpans.length; i++) {
      if (_activePdfSpans[i]) _activePdfSpans[i].classList.remove('doc-search-pdf-hit');
    }
    _activePdfSpans = [];

    for (var j = 0; j < _activeInlineMarks.length; j++) {
      var mark = _activeInlineMarks[j];
      if (mark && mark.parentNode) {
        var parent = mark.parentNode;
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
      }
    }
    _activeInlineMarks = [];
  }

  function highlightInReflowableContainer(container, query, occInPage) {
    if (!container || !query) return;
    var qLower = query.toLowerCase();
    var qLen = qLower.length;
    var walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    var node;
    var seen = 0;
    while ((node = walker.nextNode())) {
      var txt = node.nodeValue || '';
      var lower = txt.toLowerCase();
      var from = 0;
      var idx;
      while ((idx = lower.indexOf(qLower, from)) !== -1) {
        if (seen === occInPage) {
          var range = container.ownerDocument.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + qLen);
          var mark = container.ownerDocument.createElement('mark');
          mark.className = 'doc-search-inline-hit';
          try {
            range.surroundContents(mark);
            _activeInlineMarks.push(mark);
            mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
          } catch (_) {
            if (node.parentElement) node.parentElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
          return;
        }
        seen++;
        from = idx + qLen;
      }
    }
  }

  async function highlightMatchInDocument(match) {
    if (!match) return;
    clearInDocHighlights();
    var st = getState();
    var vp = getViewport();
    if (!st || !vp) return;

    if (st.docFormat === 'pdf') {
      if (_deps && typeof _deps.jumpToPage === 'function') {
        _deps.jumpToPage(match.pageNum);
      }
      var pageWrap = vp.querySelector('.page-container[data-page-num="' + match.pageNum + '"]');
      if (!pageWrap) return;

      if (pageWrap._renderingPromise) {
        try { await pageWrap._renderingPromise; } catch (_) {}
      }
      // Wait one micro-frame if textLayer is still populating
      var textLayer = pageWrap.querySelector('.textLayer');
      if (!textLayer) return;

      var spans = textLayer.querySelectorAll('span');
      if (!spans.length) {
        await new Promise(function (r) { setTimeout(r, 80); });
        spans = textLayer.querySelectorAll('span');
      }

      var qLower = _lastQuery.trim().toLowerCase();
      if (!qLower) return;

      // Concatenate span text to match across span boundaries too
      var spanOffsets = [];
      var full = '';
      for (var i = 0; i < spans.length; i++) {
        var sText = spans[i].textContent || '';
        var sStart = full.length;
        full += sText;
        spanOffsets.push({ span: spans[i], start: sStart, end: full.length });
        if (sText && !/\s$/.test(sText)) full += ' ';
      }

      var fullLower = full.toLowerCase();
      var from = 0;
      var foundIdx = -1;
      var seen = 0;
      while (true) {
        var idx = fullLower.indexOf(qLower, from);
        if (idx === -1) break;
        if (seen === match.occInPage) {
          foundIdx = idx;
          break;
        }
        seen++;
        from = idx + Math.max(1, qLower.length);
      }

      if (foundIdx === -1) {
        // Fallback: first occurrence on page
        foundIdx = fullLower.indexOf(qLower);
      }

      if (foundIdx !== -1) {
        var hitEnd = foundIdx + qLower.length;
        var firstSpan = null;
        for (var k = 0; k < spanOffsets.length; k++) {
          var so = spanOffsets[k];
          if (so.end > foundIdx && so.start < hitEnd) {
            so.span.classList.add('doc-search-pdf-hit');
            _activePdfSpans.push(so.span);
            if (!firstSpan) firstSpan = so.span;
          }
        }
        if (firstSpan) {
          firstSpan.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
      return;
    }

    if (st.docFormat === 'epub') {
      if (st.currentPage !== match.pageNum && _deps && typeof _deps.jumpToPage === 'function') {
        _deps.jumpToPage(match.pageNum);
      }
      var epubBody = vp.querySelector('.viewer-doc-body');
      highlightInReflowableContainer(epubBody, _lastQuery.trim(), match.occInPage);
      return;
    }

    if (st.docFormat === 'html') {
      var iframe = vp.querySelector('iframe');
      if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
        highlightInReflowableContainer(iframe.contentDocument.body, _lastQuery.trim(), match.occInPage);
      }
      return;
    }

    // md / txt
    var body = vp.querySelector('.viewer-doc-body, .viewer-txt-body');
    highlightInReflowableContainer(body, _lastQuery.trim(), match.occInPage);
  }

  function updateCountBadge() {
    if (!_els || !_els.count) return;
    if (!_lastQuery.trim()) {
      _els.count.textContent = '';
      _els.count.style.display = 'none';
      return;
    }
    _els.count.style.display = 'inline-flex';
    if (!_matches.length) {
      _els.count.textContent = '0';
      _els.count.classList.add('is-empty');
    } else {
      _els.count.classList.remove('is-empty');
      _els.count.textContent = (_activeIdx >= 0 ? (_activeIdx + 1) + '/' : '') + _matches.length;
    }
  }

  function renderPopover() {
    if (!_els || !_els.popover || !_els.list) return;
    var q = _lastQuery.trim();
    if (!q || !_popoverOpen) {
      _els.popover.classList.remove('open');
      return;
    }

    _els.popover.classList.add('open');
    var list = _els.list;
    list.innerHTML = '';

    var st = getState();
    var isEpub = st && st.docFormat === 'epub';
    var isMultiPage = st && (st.docFormat === 'pdf' || st.docFormat === 'epub');

    if (_els.summary) {
      if (!_indexComplete && !_pagesIndex.length) {
        _els.summary.textContent = t('viewerSearchIndexing', 'Indexing document...');
      } else if (_matches.length === 0) {
        _els.summary.textContent = t('viewerSearchNoMatches', 'No matches found');
      } else if (_matches.length >= MAX_MATCHES_TOTAL) {
        _els.summary.textContent = MAX_MATCHES_TOTAL + '+ ' + t('viewerSearchMatches', 'matches');
      } else {
        _els.summary.textContent = _matches.length + ' ' + (_matches.length === 1
          ? t('viewerSearchMatchSingle', 'match')
          : t('viewerSearchMatches', 'matches'));
      }
    }

    if (!_matches.length) {
      var empty = document.createElement('div');
      empty.className = 'doc-search-empty';
      empty.textContent = (!_indexComplete && !_pagesIndex.length)
        ? t('viewerSearchIndexing', 'Indexing document...')
        : t('viewerSearchNoMatches', 'No matches found');
      list.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();
    var limit = Math.min(_matches.length, MAX_RENDERED_RESULTS);
    for (var i = 0; i < limit; i++) {
      var m = _matches[i];
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'doc-search-item' + (i === _activeIdx ? ' active' : '');
      item.dataset.matchIdx = String(i);

      var topRow = document.createElement('div');
      topRow.className = 'doc-search-item-top';

      var wordPill = document.createElement('span');
      wordPill.className = 'doc-search-word-pill';
      wordPill.textContent = m.word;
      topRow.appendChild(wordPill);

      if (isMultiPage) {
        var pageBadge = document.createElement('span');
        pageBadge.className = 'doc-search-page-badge';
        pageBadge.textContent = (isEpub ? t('viewerSearchChapterShort', 'Ch.') : t('viewerSearchPageShort', 'p.')) + ' ' + m.pageNum;
        topRow.appendChild(pageBadge);
      }

      var sentEl = document.createElement('div');
      sentEl.className = 'doc-search-sentence';
      if (m.before) sentEl.appendChild(document.createTextNode(m.before));
      var mark = document.createElement('mark');
      mark.className = 'doc-search-mark';
      mark.textContent = m.hit;
      sentEl.appendChild(mark);
      if (m.after) sentEl.appendChild(document.createTextNode(m.after));

      item.appendChild(topRow);
      item.appendChild(sentEl);
      frag.appendChild(item);
    }

    if (_matches.length > MAX_RENDERED_RESULTS) {
      var more = document.createElement('div');
      more.className = 'doc-search-more';
      more.textContent = t('viewerSearchShowingFirst', 'Showing first {n} of {total} matches')
        .replace('{n}', String(MAX_RENDERED_RESULTS))
        .replace('{total}', String(_matches.length));
      frag.appendChild(more);
    }

    list.appendChild(frag);
  }

  function runSearch(query, opts) {
    opts = opts || {};
    var q = String(query || '');
    _lastQuery = q;
    var qTrim = q.trim();
    var qLower = qTrim.toLowerCase();

    if (_els && _els.clearBtn) {
      _els.clearBtn.style.display = q.length ? 'inline-flex' : 'none';
    }

    if (!qLower) {
      _matches = [];
      _activeIdx = -1;
      _popoverOpen = false;
      clearInDocHighlights();
      updateCountBadge();
      renderPopover();
      return;
    }

    var results = [];
    var qLen = qLower.length;
    for (var p = 0; p < _pagesIndex.length; p++) {
      var page = _pagesIndex[p];
      if (!page || !page.lowerText) continue;
      var lower = page.lowerText;
      var from = 0;
      var occ = 0;
      while (true) {
        var idx = lower.indexOf(qLower, from);
        if (idx === -1) break;
        var ctx = extractWordAndSentence(page.rawText, idx, idx + qLen);
        results.push({
          pageNum: page.pageNum,
          occInPage: occ,
          start: idx,
          end: idx + qLen,
          word: ctx.word,
          before: ctx.before,
          hit: ctx.hit,
          after: ctx.after
        });
        occ++;
        from = idx + qLen;
        if (results.length >= MAX_MATCHES_TOTAL) break;
      }
      if (results.length >= MAX_MATCHES_TOTAL) break;
    }

    _matches = results;
    if (!opts.preserveActive) {
      _activeIdx = results.length ? 0 : -1;
    } else if (_activeIdx >= results.length) {
      _activeIdx = results.length ? 0 : -1;
    }

    _popoverOpen = true;
    updateCountBadge();
    renderPopover();
  }

  function goToMatch(idx) {
    if (!_matches.length) return;
    var n = _matches.length;
    _activeIdx = ((idx % n) + n) % n;
    updateCountBadge();

    if (_els && _els.list) {
      var prev = _els.list.querySelector('.doc-search-item.active');
      if (prev) prev.classList.remove('active');
      var next = _els.list.querySelector('.doc-search-item[data-match-idx="' + _activeIdx + '"]');
      if (next) {
        next.classList.add('active');
        next.scrollIntoView({ block: 'nearest' });
      }
    }

    highlightMatchInDocument(_matches[_activeIdx]);
  }

  function focusSearch() {
    if (!_els || !_els.input) return;
    var st = getState();
    if (!st || !st.docFormat || st.docFormat === 'image' || st.isPresentation) return;
    ensureIndexed();
    _els.input.focus();
    _els.input.select();
    if (_els.input.value.trim()) {
      _popoverOpen = true;
      renderPopover();
    }
  }

  function clearSearch() {
    if (_els && _els.input) _els.input.value = '';
    runSearch('');
  }

  function closePopover() {
    _popoverOpen = false;
    if (_els && _els.popover) _els.popover.classList.remove('open');
  }

  function onDocumentLoaded() {
    _docGen++;
    _indexPromise = null;
    _pagesIndex = [];
    _indexComplete = false;
    _matches = [];
    _activeIdx = -1;
    _lastQuery = '';
    _popoverOpen = false;
    clearInDocHighlights();

    var st = getState();
    var show = !!(st && st.docFormat && st.docFormat !== 'image' && !st.isPresentation);
    if (_els && _els.wrap) {
      _els.wrap.style.display = show ? 'inline-flex' : 'none';
    }
    if (_els && _els.input) _els.input.value = '';
    updateCountBadge();
    renderPopover();

    if (show) {
      // Pre-index immediately in background for instant search
      setTimeout(function () { ensureIndexed(); }, 60);
    }
  }

  function onDocumentDestroyed() {
    _docGen++;
    _indexPromise = null;
    _pagesIndex = [];
    _indexComplete = false;
    _matches = [];
    _activeIdx = -1;
    _lastQuery = '';
    _popoverOpen = false;
    clearInDocHighlights();
    if (_els && _els.wrap) _els.wrap.style.display = 'none';
    if (_els && _els.input) _els.input.value = '';
    updateCountBadge();
    renderPopover();
  }

  function init(deps) {
    _deps = deps || {};
    _els = {
      wrap: document.getElementById('docSearchWrap'),
      input: document.getElementById('docSearchInput'),
      count: document.getElementById('docSearchCount'),
      clearBtn: document.getElementById('docSearchClearBtn'),
      prevBtn: document.getElementById('docSearchPrevBtn'),
      nextBtn: document.getElementById('docSearchNextBtn'),
      popover: document.getElementById('docSearchPopover'),
      summary: document.getElementById('docSearchSummary'),
      list: document.getElementById('docSearchList')
    };

    if (!_els.wrap || !_els.input) return;

    _els.input.addEventListener('focus', function () {
      ensureIndexed();
      if (_els.input.value.trim()) {
        _popoverOpen = true;
        renderPopover();
      }
    });

    _els.input.addEventListener('input', function () {
      var val = _els.input.value;
      ensureIndexed();
      if (_searchRaf) cancelAnimationFrame(_searchRaf);
      _searchRaf = requestAnimationFrame(function () {
        _searchRaf = null;
        runSearch(val);
      });
    });

    _els.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (_matches.length) {
          goToMatch(e.shiftKey ? (_activeIdx - 1) : (_activeIdx < 0 ? 0 : _activeIdx + 1));
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (_popoverOpen) {
          closePopover();
        } else {
          clearSearch();
          _els.input.blur();
        }
      } else if (e.key === 'ArrowDown' && _matches.length) {
        e.preventDefault();
        _popoverOpen = true;
        renderPopover();
        goToMatch(_activeIdx + 1);
      } else if (e.key === 'ArrowUp' && _matches.length) {
        e.preventDefault();
        _popoverOpen = true;
        renderPopover();
        goToMatch(_activeIdx - 1);
      }
    });

    if (_els.clearBtn) {
      _els.clearBtn.addEventListener('click', function () {
        clearSearch();
        _els.input.focus();
      });
    }

    if (_els.prevBtn) {
      _els.prevBtn.addEventListener('click', function () {
        if (!_matches.length) return;
        _popoverOpen = true;
        renderPopover();
        goToMatch(_activeIdx - 1);
      });
    }

    if (_els.nextBtn) {
      _els.nextBtn.addEventListener('click', function () {
        if (!_matches.length) return;
        _popoverOpen = true;
        renderPopover();
        goToMatch(_activeIdx + 1);
      });
    }

    if (_els.list) {
      _els.list.addEventListener('click', function (e) {
        var btn = e.target.closest('.doc-search-item');
        if (!btn) return;
        var idx = parseInt(btn.dataset.matchIdx, 10);
        if (!isNaN(idx)) {
          goToMatch(idx);
        }
      });
    }

    document.addEventListener('mousedown', function (e) {
      if (!_popoverOpen) return;
      if (_els.wrap && _els.wrap.contains(e.target)) return;
      closePopover();
    });
  }

  root.ViewerSearch = {
    init: init,
    onDocumentLoaded: onDocumentLoaded,
    onDocumentDestroyed: onDocumentDestroyed,
    focusSearch: focusSearch,
    clearSearch: clearSearch,
    closePopover: closePopover
  };
})(window);
