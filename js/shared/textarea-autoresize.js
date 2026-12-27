/**
 * Shared auto-resize helper for form and editor <textarea> elements.
 * Grows textareas vertically to display their full content without internal scrolling.
 *
 * Exclusions (kept scrollable / fixed-size):
 * - Elements with [data-no-autoresize]
 * - Readonly textareas (previews / export dumps)
 * - Code / CSS / HTML / JSON / raw / bulk-paste editors
 * - Board canvas sticky notes (.con-word-note, .ta-word-note)
 * - Hidden / unrendered elements (resized once they become visible)
 */
(function (root) {
  'use strict';

  var EXCLUDED_SELECTOR = [
    '[data-no-autoresize]',
    '[readonly]',
    '.con-word-note textarea',
    '.ta-word-note textarea',
    '.ubh-code-textarea',
    '.tc-custom-html-textarea',
    '.rb-code-textarea',
    '.rb-css-code',
    '.sound-js',
    '.ais-tr-textarea',
    '#csCodeFallback',
    '#ubhHtmlTextarea',
    '#ubhCssTextarea',
    '#gs-tpl-mgr-html',
    '#gs-tpl-mgr-css',
    '#gs-ai-report-editor',
    '#pt-ai-report-editor',
    '#add-snip-code',
    '#add-css-code',
    '#db-import-textarea',
    '#aw-bulk-json',
    '#bulkAddPasteArea',
    '#pasteInput',
    '#dr-paste-textarea',
    '#epub-ch-edit-text',
    '#ai-prompt-textarea',
    '#ff-_raw',
    '#ff-_bulk',
    '#ff-_wordLines'
  ].join(',');

  var MIN_FLOOR_PX = 38;
  var _rafId = 0;
  var _pendingRoot = null;

  function isExcluded(el) {
    if (!el || el.tagName !== 'TEXTAREA') return true;
    if (el.readOnly) return true;
    try {
      if (el.matches(EXCLUDED_SELECTOR)) return true;
    } catch (_) {}
    if (el.closest && el.closest('[data-no-autoresize]')) return true;
    return false;
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    return el.offsetParent !== null || el.getClientRects().length > 0;
  }

  function getMinHeight(el) {
    if (el.dataset.taMinHeight) {
      var cached = parseFloat(el.dataset.taMinHeight);
      if (!isNaN(cached) && cached > 0) return cached;
    }
    var cs = window.getComputedStyle(el);
    var parsed = parseFloat(cs.minHeight);
    var h = (!isNaN(parsed) && parsed > 0) ? parsed : (el.offsetHeight || MIN_FLOOR_PX);
    var result = Math.max(MIN_FLOOR_PX, Math.min(h, 240));
    el.dataset.taMinHeight = String(result);
    return result;
  }

  function resize(el) {
    if (isExcluded(el) || !isVisible(el)) return;
    var minH = getMinHeight(el);
    el.style.overflowY = 'hidden';
    el.style.resize = 'none';
    el.style.height = 'auto';
    var borderY = (el.offsetHeight - el.clientHeight) || 0;
    var nextH = Math.max(minH, el.scrollHeight + borderY);
    el.style.height = nextH + 'px';
  }

  function resizeAll(container) {
    var scope = container && typeof container.querySelectorAll === 'function' ? container : document;
    var nodes = scope.querySelectorAll('textarea');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isExcluded(el) && isVisible(el)) list.push(el);
    }
    if (!list.length) return;

    // Pass 1: read min-heights and apply auto-height resets
    var mins = new Array(list.length);
    for (var j = 0; j < list.length; j++) {
      var item = list[j];
      mins[j] = getMinHeight(item);
      item.style.overflowY = 'hidden';
      item.style.resize = 'none';
      item.style.height = 'auto';
    }

    // Pass 2: batch read scrollHeight & borders
    var heights = new Array(list.length);
    for (var k = 0; k < list.length; k++) {
      var ta = list[k];
      var borderY = (ta.offsetHeight - ta.clientHeight) || 0;
      heights[k] = Math.max(mins[k], ta.scrollHeight + borderY);
    }

    // Pass 3: batch write final heights
    for (var m = 0; m < list.length; m++) {
      list[m].style.height = heights[m] + 'px';
    }
  }

  function scheduleResizeAll(container) {
    _pendingRoot = container || document;
    if (_rafId) return;
    _rafId = requestAnimationFrame(function () {
      var target = _pendingRoot || document;
      _pendingRoot = null;
      _rafId = 0;
      resizeAll(target);
    });
  }

  var _bound = false;
  function bind() {
    if (_bound) return;
    _bound = true;

    document.addEventListener('input', function (ev) {
      if (ev.target && ev.target.tagName === 'TEXTAREA') {
        resize(ev.target);
      }
    }, true);

    document.addEventListener('change', function (ev) {
      if (ev.target && ev.target.tagName === 'TEXTAREA') {
        resize(ev.target);
      }
    }, true);

    document.addEventListener('focusin', function (ev) {
      if (ev.target && ev.target.tagName === 'TEXTAREA') {
        resize(ev.target);
      }
    }, true);

    document.addEventListener('toggle', function (ev) {
      if (ev.target && ev.target.open) {
        scheduleResizeAll(ev.target);
      }
    }, true);

    window.addEventListener('resize', function () {
      scheduleResizeAll(document);
    }, { passive: true });

    // Re-size newly inserted textareas (e.g. dynamic modal/list renders)
    if (typeof MutationObserver === 'function') {
      var mo = new MutationObserver(function (mutations) {
        var sawTextarea = false;
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var n = added[j];
            if (n && n.nodeType === 1) {
              if (n.tagName === 'TEXTAREA' || (n.querySelector && n.querySelector('textarea'))) {
                sawTextarea = true;
                break;
              }
            }
          }
          if (sawTextarea) break;
        }
        if (sawTextarea) scheduleResizeAll(document);
      });
      var startObserve = function () {
        if (document.body) {
          mo.observe(document.body, { childList: true, subtree: true });
          scheduleResizeAll(document);
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startObserve, { once: true });
      } else {
        startObserve();
      }
    }

    // Catch modals revealed via CSS/class/display changes after a button click
    document.addEventListener('click', function () {
      scheduleResizeAll(document);
    }, { passive: true });
  }

  root.TextareaAutoResize = {
    resize: resize,
    resizeAll: resizeAll,
    scheduleResizeAll: scheduleResizeAll,
    isExcluded: isExcluded,
    bind: bind
  };

  if (typeof document !== 'undefined') {
    bind();
  }
})(typeof window !== 'undefined' ? window : this);
