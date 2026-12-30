'use strict';

/**
 * Code-to-Preview scroll synchronization for Document Editor.
 * Moves the preview pane to the matching position whenever the user
 * selects, navigates, or edits text in the Monaco code editor in split view.
 */
(function () {
  let _syncTimer = null;
  let _suppressUntil = 0;
  let _boundEditor = null;
  let _cursorDisposable = null;
  let _contentDisposable = null;

  const CURSOR_DEBOUNCE_MS = 110;
  const CONTENT_DEBOUNCE_MS = 220;
  const SCROLL_EPSILON_PX = 8;
  const HIGHLIGHT_CLASS = 'cmt-inspected-preview-elem';

  function _clearPreviewHighlight() {
    if (typeof lastInspectedPreviewEl !== 'undefined' && lastInspectedPreviewEl) {
      lastInspectedPreviewEl.classList.remove(HIGHLIGHT_CLASS);
      lastInspectedPreviewEl = null;
    }
  }

  function _highlightPreviewElement(el, previewContent) {
    if (!el || !previewContent || el === previewContent) return;
    if (el.classList && (el.classList.contains('doc-sheet') || el.classList.contains('doc-sheet-content') || el.classList.contains('doc-pages-container'))) {
      return;
    }
    if (typeof lastInspectedPreviewEl !== 'undefined' && lastInspectedPreviewEl && lastInspectedPreviewEl !== el) {
      lastInspectedPreviewEl.classList.remove(HIGHLIGHT_CLASS);
    }
    el.classList.add(HIGHLIGHT_CLASS);
    if (typeof lastInspectedPreviewEl !== 'undefined') {
      lastInspectedPreviewEl = el;
    }
  }

  function suppressNext(ms) {
    const duration = (typeof ms === 'number' && ms > 0) ? ms : 350;
    _suppressUntil = Math.max(_suppressUntil, Date.now() + duration);
    if (_syncTimer) {
      clearTimeout(_syncTimer);
      _syncTimer = null;
    }
  }

  function _stripTags(str) {
    return String(str || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _normalizeText(str) {
    return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function _getDomDepth(el, root) {
    let depth = 0;
    let cur = el;
    while (cur && cur !== root) {
      depth++;
      cur = cur.parentElement;
    }
    return depth;
  }

  function _findTargetBySourceLine(previewContent, activeLine) {
    const nodes = previewContent.querySelectorAll('[data-source-line]');
    if (!nodes || nodes.length === 0) return null;

    let bestExact = null;
    let bestSpan = Infinity;
    let bestDepth = -1;

    let prevEl = null;
    let prevEnd = -Infinity;
    let nextEl = null;
    let nextStart = Infinity;

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const start = parseInt(el.getAttribute('data-source-line'), 10);
      if (!Number.isFinite(start) || start <= 0) continue;
      const rawEnd = parseInt(el.getAttribute('data-source-end-line'), 10);
      const end = (Number.isFinite(rawEnd) && rawEnd >= start) ? rawEnd : start;

      if (activeLine >= start && activeLine <= end) {
        const span = end - start;
        const depth = _getDomDepth(el, previewContent);
        if (span < bestSpan || (span === bestSpan && depth > bestDepth)) {
          bestExact = { el, start, end };
          bestSpan = span;
          bestDepth = depth;
        }
      } else if (end < activeLine && end > prevEnd) {
        prevEnd = end;
        prevEl = { el, start, end };
      } else if (start > activeLine && start < nextStart) {
        nextStart = start;
        nextEl = { el, start, end };
      }
    }

    if (bestExact) return { type: 'exact', ...bestExact };
    if (prevEl && nextEl) return { type: 'between', prev: prevEl, next: nextEl };
    if (prevEl) return { type: 'exact', ...prevEl };
    if (nextEl) return { type: 'exact', ...nextEl };
    return null;
  }

  function _findTargetByText(previewContent, query, ratio) {
    const clean = _normalizeText(query);
    if (clean.length < 2) return null;

    const snippet = clean.slice(0, 60);
    const shortSnippet = clean.length > 24 ? clean.slice(0, 24) : snippet;

    const walker = document.createTreeWalker(
      previewContent,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (parent.closest('.katex-mathml, script, style, noscript')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const candidates = [];
    let node;
    while ((node = walker.nextNode())) {
      const text = _normalizeText(node.nodeValue);
      if (text.includes(snippet) || (shortSnippet.length >= 4 && text.includes(shortSnippet))) {
        const el = node.parentElement;
        if (el) candidates.push(el);
      }
    }

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    const scrollEl = document.getElementById('preview-scroll');
    const totalHeight = scrollEl ? Math.max(1, scrollEl.scrollHeight) : 1;
    const scrollRectTop = scrollEl ? scrollEl.getBoundingClientRect().top : 0;
    const scrollTop = scrollEl ? scrollEl.scrollTop : 0;

    let bestEl = candidates[0];
    let bestDist = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      const rect = el.getBoundingClientRect();
      const elRatio = Math.max(0, Math.min(1, (rect.top - scrollRectTop + scrollTop) / totalHeight));
      const dist = Math.abs(elRatio - ratio);
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = el;
      }
    }
    return bestEl;
  }

  function _scrollToY(previewScroll, targetY, elementHeight, forceScroll) {
    const viewH = previewScroll.clientHeight;
    const maxScroll = Math.max(0, previewScroll.scrollHeight - viewH);
    if (maxScroll <= 0) return;

    const currentTop = previewScroll.scrollTop;
    const pad = Math.min(48, viewH * 0.12);

    if (!forceScroll) {
      const elBottom = targetY + Math.max(0, elementHeight);
      const isVisible = targetY >= currentTop + pad && elBottom <= currentTop + viewH - pad;
      const isTallSpanning = elementHeight > viewH * 0.7 && targetY >= currentTop + pad * 0.5 && targetY <= currentTop + viewH - pad;
      if (isVisible || isTallSpanning) return;
    }

    const desiredTop = Math.max(0, Math.min(maxScroll, targetY - viewH * 0.35));
    if (Math.abs(desiredTop - currentTop) < SCROLL_EPSILON_PX) return;

    previewScroll.scrollTo({ top: desiredTop, behavior: 'smooth' });
  }

  function syncToPreview(options) {
    if (Date.now() < _suppressUntil) return;
    if (typeof currentViewMode !== 'undefined' && currentViewMode !== 'split') return;
    if (typeof _deIsDetached !== 'undefined' && _deIsDetached) return;
    if (typeof mdEditor === 'undefined' || !mdEditor) return;

    const previewScroll = document.getElementById('preview-scroll');
    const previewContent = document.getElementById('preview-content');
    if (!previewScroll || !previewContent) return;

    const model = mdEditor.getModel();
    if (!model) return;

    const sel = mdEditor.getSelection();
    const pos = mdEditor.getPosition();
    const hasSelection = !!(sel && !sel.isEmpty());
    const activeLine = hasSelection
      ? sel.startLineNumber
      : (pos ? pos.lineNumber : 1);
    const totalLines = Math.max(1, model.getLineCount());
    const lineRatio = totalLines > 1
      ? Math.max(0, Math.min(1, (activeLine - 1) / (totalLines - 1)))
      : 0;

    const forceScroll = !!(options && options.force) || hasSelection;
    const isMd = (typeof currentDocType !== 'undefined' && currentDocType === 'md');
    const isExactPdf = (typeof previewExactPdfMode !== 'undefined' && previewExactPdfMode);

    const scrollRect = previewScroll.getBoundingClientRect();
    const currentScrollTop = previewScroll.scrollTop;

    // 1. Markdown exact / interpolated source-line mapping
    if (isMd && !isExactPdf) {
      const match = _findTargetBySourceLine(previewContent, activeLine);
      if (match) {
        if (match.type === 'exact') {
          _highlightPreviewElement(match.el, previewContent);
          const rect = match.el.getBoundingClientRect();
          if (rect.height > 0 || rect.width > 0) {
            let relTop = rect.top - scrollRect.top + currentScrollTop;
            let effHeight = rect.height;
            if (match.end > match.start && rect.height > previewScroll.clientHeight * 0.7) {
              const frac = (activeLine - match.start) / (match.end - match.start);
              relTop += frac * rect.height;
              effHeight = 28;
            }
            _scrollToY(previewScroll, relTop, effHeight, forceScroll);
            return;
          }
        } else if (match.type === 'between') {
          _clearPreviewHighlight();
          const prevRect = match.prev.el.getBoundingClientRect();
          const nextRect = match.next.el.getBoundingClientRect();
          const prevBottom = prevRect.bottom - scrollRect.top + currentScrollTop;
          const nextTop = nextRect.top - scrollRect.top + currentScrollTop;
          const gap = Math.max(1, match.next.start - match.prev.end);
          const frac = Math.max(0, Math.min(1, (activeLine - match.prev.end) / gap));
          const targetY = prevBottom + frac * Math.max(0, nextTop - prevBottom);
          _scrollToY(previewScroll, targetY, 24, forceScroll);
          return;
        }
      }
    }

    // 2. HTML / fallback text content matching
    if (!isExactPdf && (typeof currentDocType === 'undefined' || currentDocType !== 'typ')) {
      const rawQuery = hasSelection
        ? model.getValueInRange(sel)
        : model.getLineContent(activeLine);
      const stripped = _stripTags(rawQuery);
      if (stripped.length >= 2) {
        const matchedEl = _findTargetByText(previewContent, stripped, lineRatio);
        if (matchedEl) {
          _highlightPreviewElement(matchedEl, previewContent);
          const rect = matchedEl.getBoundingClientRect();
          if (rect.height > 0 || rect.width > 0) {
            const relTop = rect.top - scrollRect.top + currentScrollTop;
            _scrollToY(previewScroll, relTop, rect.height, forceScroll);
            return;
          }
        }
      }
    }

    // 3. Proportional fallback (Typst, exact PDF preview, comments/blank lines)
    _clearPreviewHighlight();
    const maxScroll = Math.max(0, previewScroll.scrollHeight - previewScroll.clientHeight);
    const targetTop = lineRatio * maxScroll;
    if (forceScroll || Math.abs(targetTop - currentScrollTop) > previewScroll.clientHeight * 0.4) {
      if (Math.abs(targetTop - currentScrollTop) >= SCROLL_EPSILON_PX) {
        previewScroll.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    }
  }

  function scheduleSync(delayMs) {
    if (Date.now() < _suppressUntil) return;
    if (_syncTimer) clearTimeout(_syncTimer);
    _syncTimer = setTimeout(() => {
      _syncTimer = null;
      syncToPreview();
    }, delayMs);
  }

  function dispose() {
    if (_syncTimer) {
      clearTimeout(_syncTimer);
      _syncTimer = null;
    }
    if (_cursorDisposable) {
      _cursorDisposable.dispose();
      _cursorDisposable = null;
    }
    if (_contentDisposable) {
      _contentDisposable.dispose();
      _contentDisposable = null;
    }
    _boundEditor = null;
  }

  function init() {
    if (typeof mdEditor === 'undefined' || !mdEditor) return false;
    if (_boundEditor === mdEditor) return true;
    dispose();
    _boundEditor = mdEditor;

    if (typeof mdEditor.onDidChangeCursorSelection === 'function') {
      _cursorDisposable = mdEditor.onDidChangeCursorSelection((e) => {
        if (Date.now() < _suppressUntil) return;
        // Ignore pure programmatic selection restores when not typing/navigating
        if (e && e.source === 'modelChange') {
          scheduleSync(CONTENT_DEBOUNCE_MS);
          return;
        }
        scheduleSync(CURSOR_DEBOUNCE_MS);
      });
    }

    if (typeof mdEditor.onDidChangeModelContent === 'function') {
      _contentDisposable = mdEditor.onDidChangeModelContent(() => {
        if (Date.now() < _suppressUntil) return;
        scheduleSync(CONTENT_DEBOUNCE_MS);
      });
    }

    return true;
  }

  window.DeCodePreviewSync = {
    init,
    dispose,
    suppressNext,
    syncToPreview,
    scheduleSync
  };
})();
