/**
 * js/viewer/viewer-read-aloud.js
 * Read Aloud controller for Viewer (PDF, EPUB, HTML, TXT, Markdown) using TtsService.
 */
(function (global) {
  'use strict';

  var _ctx = null;
  var _sessionRunId = 0;
  var _isContinuousReading = false;
  var _unsubscribeTts = null;

  function _t(key, fallback) {
    if (_ctx && typeof _ctx.t === 'function') {
      var res = _ctx.t(key);
      if (res && res !== key) return res;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _toast(msg, isError) {
    if (_ctx && typeof _ctx.showToast === 'function') {
      _ctx.showToast(msg, !!isError);
    } else if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _getState() {
    return (_ctx && typeof _ctx.getState === 'function') ? _ctx.getState() : null;
  }

  function _extractTextFromHtmlString(htmlStr) {
    if (!htmlStr) return '';
    try {
      var parser = new DOMParser();
      var doc = parser.parseFromString(String(htmlStr), 'text/html');
      if (!doc || !doc.body) return '';
      var unwanted = doc.body.querySelectorAll('script, style, noscript, svg');
      for (var i = 0; i < unwanted.length; i++) {
        unwanted[i].remove();
      }
      var brs = doc.body.querySelectorAll('br');
      for (var b = 0; b < brs.length; b++) {
        brs[b].replaceWith('\n');
      }
      var blocks = doc.body.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, tr, section, article');
      for (var k = 0; k < blocks.length; k++) {
        blocks[k].appendChild(doc.createTextNode('\n'));
      }
      return (doc.body.textContent || '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch (_) {
      return '';
    }
  }

  async function extractPageText(pageNum) {
    var st = _getState();
    if (!st || !st.docFormat) return '';

    if (st.docFormat === 'pdf' && st.pdfDoc) {
      try {
        var page = await st.pdfDoc.getPage(pageNum);
        var content = await page.getTextContent();
        var items = (content && content.items) ? content.items : [];
        var parts = [];
        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          if (!item || typeof item.str !== 'string') continue;
          parts.push(item.str);
          if (item.hasEOL) parts.push('\n');
          else parts.push(' ');
        }
        return parts.join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
      } catch (_) {
        return '';
      }
    }

    if (st.docFormat === 'epub' && st.epubData && Array.isArray(st.epubData.chapters)) {
      var chIdx = Math.max(0, Math.min(st.epubData.chapters.length - 1, (pageNum || 1) - 1));
      var ch = st.epubData.chapters[chIdx];
      return ch ? _extractTextFromHtmlString(ch.html) : '';
    }

    if (st.docFormat === 'html') {
      var viewport = (_ctx && typeof _ctx.getViewport === 'function') ? _ctx.getViewport() : null;
      if (viewport) {
        var frame = viewport.querySelector('.viewer-html-frame');
        if (frame && frame.contentDocument && frame.contentDocument.body) {
          var txt = frame.contentDocument.body.innerText || frame.contentDocument.body.textContent || '';
          if (txt && txt.trim()) return txt.trim();
        }
      }
      return _extractTextFromHtmlString(st.docTextContent || '');
    }

    if (st.docFormat === 'md' || st.docFormat === 'txt') {
      return String(st.docTextContent || '').trim();
    }

    return '';
  }

  function getSelectedText() {
    try {
      var winSel = global.getSelection ? global.getSelection() : null;
      if (winSel && winSel.toString().trim()) {
        return winSel.toString().trim();
      }
    } catch (_) {}

    var st = _getState();
    var viewport = (_ctx && typeof _ctx.getViewport === 'function') ? _ctx.getViewport() : null;
    if (st && st.docFormat === 'html' && viewport) {
      try {
        var htmlFrame = viewport.querySelector('.viewer-html-frame');
        if (htmlFrame && htmlFrame.contentDocument && htmlFrame.contentDocument.getSelection) {
          var fSel = htmlFrame.contentDocument.getSelection();
          if (fSel && fSel.toString().trim()) return fSel.toString().trim();
        }
      } catch (_) {}
    }

    if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('pdf-text-box-content')) {
      var boxText = (document.activeElement.textContent || '').trim();
      if (boxText) return boxText;
    }

    return '';
  }

  function _syncUi(ttsState) {
    var btn = document.getElementById('readAloudBtn');
    var icon = document.getElementById('readAloudIcon');
    var label = document.getElementById('readAloudLabel');
    var stopBtn = document.getElementById('readAloudStopBtn');
    var pillBtn = document.getElementById('btn-pdf-pill-read-aloud');

    var active = (ttsState === 'speaking' || ttsState === 'synthesizing' || ttsState === 'paused');

    if (btn) {
      btn.classList.toggle('active', active);
    }
    if (stopBtn) {
      stopBtn.style.display = active ? 'inline-flex' : 'none';
    }
    if (icon) {
      if (ttsState === 'speaking') {
        icon.src = '../assets/icons/pause.svg';
      } else if (ttsState === 'paused') {
        icon.src = '../assets/icons/play.svg';
      } else {
        icon.src = '../assets/icons/volume.svg';
      }
    }
    if (label) {
      if (ttsState === 'speaking') {
        label.textContent = _t('viewerPauseReading', 'Pause');
      } else if (ttsState === 'paused') {
        label.textContent = _t('viewerResumeReading', 'Resume');
      } else if (ttsState === 'synthesizing') {
        label.textContent = _t('viewerSynthesizing', 'Preparing...');
      } else {
        label.textContent = _t('viewerReadAloud', 'Read Aloud');
      }
    }
    if (pillBtn) {
      pillBtn.classList.toggle('active', ttsState === 'speaking');
    }
  }

  async function _speakText(rawText, runId) {
    if (!global.TtsService) return { ok: false, error: 'TTS service unavailable' };
    var res = await global.TtsService.speak(rawText);
    if (runId !== _sessionRunId) return { ok: false, cancelled: true };
    if (res && !res.ok && res.error) {
      _toast(res.error, true);
    }
    return res;
  }

  async function readFromPage(startPage) {
    var st = _getState();
    if (!st || !st.docFormat || !global.TtsService) return;

    _sessionRunId += 1;
    var runId = _sessionRunId;
    _isContinuousReading = true;

    var totalPages = Math.max(1, st.numPages || 1);
    var pageNum = Math.max(1, Math.min(totalPages, startPage || st.currentPage || 1));
    var spokeAny = false;

    while (pageNum <= totalPages && runId === _sessionRunId && _isContinuousReading) {
      var curState = _getState();
      if (!curState || !curState.docFormat) break;

      if ((curState.docFormat === 'pdf' || curState.docFormat === 'epub') && curState.currentPage !== pageNum) {
        if (_ctx && typeof _ctx.jumpToPage === 'function') {
          _ctx.jumpToPage(pageNum);
        }
      }

      var text = await extractPageText(pageNum);
      if (runId !== _sessionRunId || !_isContinuousReading) break;

      var clean = global.TtsService.sanitizeText(text);
      if (clean) {
        spokeAny = true;
        var res = await _speakText(text, runId);
        if (runId !== _sessionRunId || !_isContinuousReading || !res || !res.ok) {
          break;
        }
      }

      pageNum += 1;
    }

    if (runId === _sessionRunId) {
      _isContinuousReading = false;
      if (!spokeAny) {
        _toast(_t('viewerNoTextToRead', 'No readable text found on this page.'), true);
      }
      _syncUi(global.TtsService.getState());
    }
  }

  async function speakSelection() {
    if (!global.TtsService) return;
    var selected = getSelectedText();
    if (!selected) return;
    _sessionRunId += 1;
    var runId = _sessionRunId;
    _isContinuousReading = false;
    if (global.TtsMiniPlayer && typeof global.TtsMiniPlayer.show === 'function') {
      global.TtsMiniPlayer.show();
    }
    await _speakText(selected, runId);
  }

  function stop() {
    _sessionRunId += 1;
    _isContinuousReading = false;
    if (global.TtsService && typeof global.TtsService.stop === 'function') {
      global.TtsService.stop();
    }
    _syncUi('idle');
  }

  function togglePlayPause() {
    if (!global.TtsService) return;
    var current = global.TtsService.getState();
    if (current === 'speaking') {
      global.TtsService.pause();
      return;
    }
    if (current === 'paused') {
      global.TtsService.resume();
      return;
    }
    if (current === 'synthesizing') {
      stop();
      return;
    }

    var selected = getSelectedText();
    if (selected) {
      speakSelection();
      return;
    }

    var st = _getState();
    if (!st || !st.docFormat) return;
    readFromPage(st.currentPage || 1);
  }

  function isActive() {
    if (!global.TtsService) return false;
    var s = global.TtsService.getState();
    return s === 'speaking' || s === 'synthesizing' || s === 'paused';
  }

  function init(ctx) {
    _ctx = ctx || {};
    if (_unsubscribeTts) {
      try { _unsubscribeTts(); } catch (_) {}
      _unsubscribeTts = null;
    }
    if (global.TtsService && typeof global.TtsService.onStateChange === 'function') {
      _unsubscribeTts = global.TtsService.onStateChange(function (nextState) {
        _syncUi(nextState);
      });
    }

    var readBtn = document.getElementById('readAloudBtn');
    if (readBtn) {
      readBtn.addEventListener('click', function () {
        togglePlayPause();
      });
    }

    var stopBtn = document.getElementById('readAloudStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', function () {
        stop();
      });
    }

    var voicesBtn = document.getElementById('ttsVoicesBtn');
    if (voicesBtn) {
      voicesBtn.addEventListener('click', function () {
        if (typeof global.openTtsModelModal === 'function') {
          global.openTtsModelModal();
        }
      });
    }

    var pillReadBtn = document.getElementById('btn-pdf-pill-read-aloud');
    if (pillReadBtn) {
      pillReadBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        speakSelection();
        var dictPill = document.getElementById('pdf-dict-selection-pill');
        if (dictPill) dictPill.style.display = 'none';
      });
    }

    var pillTranslateBtn = document.getElementById('btn-pdf-pill-translate');
    if (pillTranslateBtn) {
      pillTranslateBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var selectedText = getSelectedText();
        var dictPill = document.getElementById('pdf-dict-selection-pill');
        if (dictPill) dictPill.style.display = 'none';
        if (!selectedText || !global.TranslateModal || typeof global.TranslateModal.open !== 'function') return;
        var _t = function (k, fb) {
          return (global.i18n && typeof global.i18n.t === 'function' && global.i18n.t(k) !== k) ? global.i18n.t(k) : fb;
        };
        function _sendBoard(type, txt) {
          var payload = {
            type: type,
            text: txt,
            html: String(txt || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>'),
            ts: Date.now()
          };
          try {
            if (typeof BroadcastChannel !== 'undefined') {
              var ch = new BroadcastChannel('cmt-ai-studio');
              ch.postMessage(payload);
              ch.close();
            }
          } catch (_) {}
          try { localStorage.setItem('cmt-ai-pending-board-note', JSON.stringify(payload)); } catch (_) {}
          if (typeof global.showToast === 'function') {
            global.showToast(type === 'send-to-board-nodes'
              ? _t('aisSentToBoardNodesToast', 'Sent to Board as node(s)')
              : _t('aisSentToBoardToast', 'Sent to Board as sticky note'));
          }
        }
        global.TranslateModal.open({
          text: selectedText,
          title: _t('trBtnLabel', 'Translate'),
          actions: [
            {
              id: 'pdf-send-board-note',
              label: _t('aisSendToBoardBtn', 'Send to Board'),
              icon: '../assets/icons/board.svg',
              className: 'cmt-tr-btn-primary',
              onClick: function (translated, _meta, closeFn) {
                _sendBoard('send-to-board-note', translated);
                if (typeof closeFn === 'function') closeFn();
              }
            },
            {
              id: 'pdf-send-board-node',
              label: _t('aisSendToBoardNodesBtn', 'Send as Node(s)'),
              icon: '../assets/icons/plus.svg',
              onClick: function (translated, _meta, closeFn) {
                _sendBoard('send-to-board-nodes', translated);
                if (typeof closeFn === 'function') closeFn();
              }
            }
          ]
        });
      });
    }

    _syncUi(global.TtsService ? global.TtsService.getState() : 'idle');
  }

  global.ViewerReadAloud = {
    init: init,
    togglePlayPause: togglePlayPause,
    speakSelection: speakSelection,
    readFromPage: readFromPage,
    extractPageText: extractPageText,
    getSelectedText: getSelectedText,
    stop: stop,
    isActive: isActive
  };
})(typeof window !== 'undefined' ? window : globalThis);
