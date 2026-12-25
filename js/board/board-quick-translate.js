/**
 * js/board/board-quick-translate.js
 * Lightweight Quick Translate popover for Board node and note mini-actions.
 * Asks only: destination language + addition type (replace, duplicate, new note).
 * Also lazily attaches the hover mini translate button (.con-node-translate-btn)
 * to Board nodes via delegated mouseover (zero per-node DOM overhead).
 */
(function (global) {
  'use strict';

  var MODE_KEY = 'cmt-quick-tr-mode';
  var _popover = null;
  var _activeAbort = null;
  var _docMouseDown = null;
  var _docKeyDown = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\r?\n/g, '<br>');
  }

  function _isDevAllowed() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('aiBoard');
    }
    return true;
  }

  function _getSavedMode() {
    try {
      var v = global.localStorage && global.localStorage.getItem(MODE_KEY);
      if (v === 'replace' || v === 'duplicate' || v === 'new-note' || v === 'linked-note') return v;
    } catch (_) {}
    return 'duplicate';
  }

  function _saveMode(mode) {
    try {
      if (global.localStorage) global.localStorage.setItem(MODE_KEY, mode);
    } catch (_) {}
  }

  function _toast(msg, isErr) {
    if (typeof global.showToast === 'function') global.showToast(msg, isErr);
    else if (typeof global.mdbToast === 'function') global.mdbToast(msg, isErr);
  }

  function close() {
    if (_activeAbort) {
      try { _activeAbort(); } catch (_) {}
      _activeAbort = null;
    }
    if (_docMouseDown) {
      document.removeEventListener('mousedown', _docMouseDown, true);
      _docMouseDown = null;
    }
    if (_docKeyDown) {
      document.removeEventListener('keydown', _docKeyDown, true);
      _docKeyDown = null;
    }
    if (_popover && _popover.parentNode) {
      _popover.parentNode.removeChild(_popover);
    }
    _popover = null;
  }

  function _positionPopover(pop, anchorEl) {
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 720;
    var rect = anchorEl && anchorEl.getBoundingClientRect
      ? anchorEl.getBoundingClientRect()
      : { left: vw / 2 - 120, right: vw / 2 + 120, top: vh / 2 - 80, bottom: vh / 2 + 80 };
    var pw = pop.offsetWidth || 256;
    var ph = pop.offsetHeight || 195;

    var left = rect.left;
    if (left + pw > vw - 10) left = vw - pw - 10;
    if (left < 10) left = 10;

    var top = rect.bottom + 8;
    if (top + ph > vh - 10) top = Math.max(10, rect.top - ph - 8);

    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  async function _applyResult(mode, translated, targetNode, targetNote, meta) {
    var clean = String(translated || '').trim();
    if (!clean) return;
    var html = _escapeHtml(clean);

    if (typeof window.conPushUndo === 'function') window.conPushUndo();

    if (mode === 'replace') {
      if (targetNode && !targetNote) {
        var cleanOneLine = clean.replace(/\s+/g, ' ').trim();
        if (typeof window.conApplyNodeTextEdit === 'function') {
          await window.conApplyNodeTextEdit(targetNode, cleanOneLine, { forceRenderOnNoChange: true });
        } else {
          targetNode.baseWord = cleanOneLine;
          if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(targetNode);
        }
      } else if (targetNote && typeof window.wnApplyAiContentToNote === 'function') {
        window.wnApplyAiContentToNote(targetNote, clean, html, 'replace');
      } else if (targetNote) {
        targetNote.text = clean;
        targetNote.html = html;
      }
    } else if (mode === 'duplicate') {
      if (targetNode && !targetNote) {
        var dupText = clean.replace(/\s+/g, ' ').trim();
        if (typeof window.conDuplicateNodeById === 'function') {
          var dupId = window.conDuplicateNodeById(targetNode.id, 46, 34);
          var nodesAfter = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
          var dupNode = dupId ? nodesAfter.find(function (n) { return String(n.id) === String(dupId); }) : null;
          if (dupNode) {
            if (typeof window.conApplyNodeTextEdit === 'function') {
              await window.conApplyNodeTextEdit(dupNode, dupText, { forceRenderOnNoChange: true });
            } else {
              dupNode.baseWord = dupText;
              if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(dupNode);
            }
          }
        } else if (typeof window.conAddWordAt === 'function') {
          window.conAddWordAt(dupText, (Number(targetNode.x) || 120) + 46, (Number(targetNode.y) || 120) + 34, null);
        }
      } else if (targetNote && typeof window.conDuplicateNoteData === 'function') {
        var dupNote = window.conDuplicateNoteData(targetNote, 28, 22);
        if (dupNote && typeof window.wnApplyAiContentToNote === 'function') {
          window.wnApplyAiContentToNote(dupNote, clean, html, 'replace');
        } else if (dupNote) {
          dupNote.text = clean;
          dupNote.html = html;
        }
      }
    } else if (mode === 'new-note' || mode === 'linked-note') {
      if (typeof window.conAddNoteObject === 'function') {
        var isLinked = (mode === 'linked-note');
        var srcX = targetNode ? (Number(targetNode.x) || 160) : (targetNote ? (Number(targetNote.x) || 160) : 160);
        var srcY = targetNode ? (Number(targetNode.y) || 160) : (targetNote ? (Number(targetNote.y) || 160) : 160);
        var noteStyle = (typeof window.conGetDefaultNoteStyle === 'function')
          ? window.conGetDefaultNoteStyle(isLinked)
          : { bg: '#fef9c3', color: '#1e1e1e', fontSize: 14, edgeColor: '#e2c96e' };
        var newNoteId = window.conAddNoteObject({
          nodeId: (isLinked && targetNode) ? targetNode.id : null,
          text: clean,
          html: html,
          x: Math.max(24, srcX + 90),
          y: Math.max(24, srcY + 36),
          bg: noteStyle.bg,
          color: noteStyle.color,
          fontSize: noteStyle.fontSize,
          borderWidth: noteStyle.borderWidth,
          borderStyle: noteStyle.borderStyle,
          borderColor: noteStyle.borderColor,
          width: 240,
          height: 92
        });
        if (newNoteId && typeof newNoteId === 'object') newNoteId = newNoteId.id;
        if (isLinked) {
          var anchorId = targetNode ? targetNode.id : (targetNote ? targetNote.id : null);
          if (newNoteId && anchorId && typeof window.conAddEdge === 'function') {
            window.conAddEdge(anchorId, newNoteId, 'forward', noteStyle.edgeColor || '#e2c96e');
          }
          if (newNoteId && targetNote && window.BoardDynamicTranslate && typeof window.BoardDynamicTranslate.attachLink === 'function') {
            window.BoardDynamicTranslate.attachLink(newNoteId, {
              sourceNoteId: targetNote.id,
              sourceLang: (meta && meta.sourceLang) || 'auto',
              targetLang: (meta && meta.targetLang) || 'fr',
              modelId: (meta && meta.modelId) || '',
              lastSourceText: (meta && typeof meta.sourceText === 'string') ? meta.sourceText : String(targetNote.text || ''),
              enabled: true
            });
          }
        }
      }
    }

    if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
    if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
    if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
      window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
  }

  function open(options) {
    close();
    if (!_isDevAllowed()) return;
    if (!global.TranslateService) {
      _toast('TranslateService unavailable.', true);
      return;
    }

    var opts = options || {};
    var allNodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
    var targetNode = opts.nodeId ? (allNodes.find(function (n) { return String(n.id) === String(opts.nodeId); }) || null) : null;
    var targetNote = opts.noteId ? (allNotes.find(function (nt) { return String(nt.id) === String(opts.noteId); }) || null) : null;

    var text = typeof opts.text === 'string' ? opts.text.trim() : '';
    if (!text && targetNode) text = String(targetNode.baseWord || (targetNode.el && targetNode.el.textContent) || '').trim();
    if (!text && targetNote) text = String(targetNote.text || '').trim();
    if (!text) {
      _toast(_t('trEmptySource', 'Enter text to translate.'), true);
      return;
    }

    var prefs = global.TranslateService.getPrefs();
    var selectedMode = _getSavedMode();

    var pop = document.createElement('div');
    pop.id = 'cmt-qtr-popover';
    pop.className = 'cmt-qtr-popover';
    pop.setAttribute('role', 'dialog');

    // Header
    var head = document.createElement('div');
    head.className = 'cmt-qtr-head';
    var title = document.createElement('span');
    title.className = 'cmt-qtr-title';
    var gIcon = document.createElement('img');
    gIcon.src = '../assets/icons/globe.svg';
    gIcon.alt = '';
    var titleTxt = document.createElement('span');
    titleTxt.textContent = _t('trQuickTitle', 'Quick Translate');
    title.appendChild(gIcon);
    title.appendChild(titleTxt);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cmt-qtr-close';
    var closeTip = _t('close', 'Close');
    closeBtn.title = closeTip;
    closeBtn.setAttribute('data-hover-help', closeTip);
    closeBtn.setAttribute('aria-label', closeTip);
    closeBtn.innerHTML = '<img src="../assets/icons/close.svg" alt="" />';
    head.appendChild(title);
    head.appendChild(closeBtn);

    // Body
    var body = document.createElement('div');
    body.className = 'cmt-qtr-body';

    var langRow = document.createElement('label');
    langRow.className = 'cmt-qtr-label';
    var langSel = document.createElement('select');
    langSel.className = 'cmt-qtr-select';
    var langTip = _t('trTipTargetLang', 'Choose the destination language');
    langSel.title = langTip;
    langSel.setAttribute('data-hover-help', langTip);
    var langs = global.TranslateService.getLanguages(false);
    langs.forEach(function (l) {
      var o = document.createElement('option');
      o.value = l.code;
      o.textContent = global.TranslateService.getLanguageLabel(l.code);
      langSel.appendChild(o);
    });
    if (prefs.targetLang && langs.some(function (l) { return l.code === prefs.targetLang; })) {
      langSel.value = prefs.targetLang;
    }
    langRow.appendChild(langSel);

    var modeRow = document.createElement('div');
    modeRow.className = 'cmt-qtr-modes';
    var modeBtns = [];
    [
      ['replace', _t('trActionReplace', 'Replace'), _t('trTipReplace', 'Replace the original text with the translation')],
      ['duplicate', _t('trActionDuplicate', 'Duplicate'), _t('trTipDuplicate', 'Duplicate this element with the translated text, keeping its style')],
      ['new-note', _t('trActionNewNote', 'New note'), _t('trTipNewNote', 'Create a new standalone sticky note with the translation')],
      ['linked-note', _t('trActionLinkedNote', 'New linked note'), _t('trTipLinkedNote', 'Create a new sticky note linked to this element with an arrow')]
    ].forEach(function (item) {
      var mb = document.createElement('button');
      mb.type = 'button';
      mb.className = 'cmt-qtr-mode-btn' + (selectedMode === item[0] ? ' active' : '');
      mb.setAttribute('data-mode', item[0]);
      mb.title = item[2];
      mb.setAttribute('data-hover-help', item[2]);
      mb.textContent = item[1];
      mb.addEventListener('click', function () {
        selectedMode = item[0];
        _saveMode(selectedMode);
        modeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === selectedMode); });
      });
      modeBtns.push(mb);
      modeRow.appendChild(mb);
    });

    var foot = document.createElement('div');
    foot.className = 'cmt-qtr-foot';
    var statusEl = document.createElement('span');
    statusEl.className = 'cmt-qtr-status';
    var runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'cmt-qtr-run-btn';
    var runTip = _t('trTipRun', 'Translate text using the active local LLM');
    runBtn.title = runTip;
    runBtn.setAttribute('data-hover-help', runTip);
    runBtn.textContent = _t('trTranslateBtn', 'Translate');
    foot.appendChild(statusEl);
    foot.appendChild(runBtn);

    body.appendChild(langRow);
    body.appendChild(modeRow);
    body.appendChild(foot);
    pop.appendChild(head);
    pop.appendChild(body);
    document.body.appendChild(pop);
    _popover = pop;

    _positionPopover(pop, opts.anchorEl || null);

    var running = false;
    var statusUnsub = null;
    function _clearStatusUnsub() {
      if (typeof statusUnsub === 'function') {
        try { statusUnsub(); } catch (_) {}
        statusUnsub = null;
      }
    }

    closeBtn.addEventListener('click', function () {
      _clearStatusUnsub();
      close();
    });
    langSel.addEventListener('change', function () {
      global.TranslateService.savePrefs({ targetLang: langSel.value });
    });

    runBtn.addEventListener('click', async function () {
      if (running) {
        _clearStatusUnsub();
        if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }
        running = false;
        runBtn.textContent = _t('trTranslateBtn', 'Translate');
        runBtn.classList.remove('is-stop');
        statusEl.textContent = _t('trStopped', 'Stopped');
        return;
      }

      var tgt = langSel.value || 'fr';
      global.TranslateService.savePrefs({ targetLang: tgt });
      running = true;
      runBtn.textContent = _t('boardAiStopBtn', 'Stop');
      runBtn.classList.add('is-stop');
      statusEl.classList.remove('is-error');
      statusEl.textContent = _t('trTranslating', 'Translating\u2026');

      _clearStatusUnsub();
      if (global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
        statusUnsub = global.SlmService.onStatusChange(function (st) {
          if (_popover !== pop || !running || !st) return;
          if (st.state === 'loading') {
            var pct = typeof st.progress === 'number' ? ' ' + Math.round(st.progress) + '%' : '';
            statusEl.textContent = _t('slmStatusLoading', 'Loading model\u2026') + pct;
          } else if (st.state === 'generating' && st.tokenCount > 0) {
            statusEl.textContent = _t('trTranslating', 'Translating\u2026') + ' (' + st.tokenCount + ' tok)';
          }
        });
      }

      var tokCount = 0;
      var req = global.TranslateService.translate({
        text: text,
        sourceLang: 'auto',
        targetLang: tgt,
        modelId: prefs.lastModelId || undefined,
        onToken: function () {
          if (_popover !== pop || !running) return;
          tokCount++;
          statusEl.textContent = _t('trTranslating', 'Translating\u2026') + ' (' + tokCount + ' tok)';
        }
      });
      _activeAbort = typeof req.abort === 'function' ? function () { req.abort(); } : null;

      try {
        var res = await req;
        _clearStatusUnsub();
        if (_popover !== pop) return;
        _activeAbort = null;
        running = false;
        runBtn.textContent = _t('trTranslateBtn', 'Translate');
        runBtn.classList.remove('is-stop');
        if (res && res.ok && res.text && String(res.text).trim()) {
          await _applyResult(selectedMode, res.text, targetNode, targetNote, {
            sourceLang: 'auto',
            targetLang: tgt,
            modelId: prefs.lastModelId || '',
            sourceText: text
          });
          close();
        } else if (res && res.aborted) {
          statusEl.textContent = _t('trStopped', 'Stopped');
        } else {
          statusEl.textContent = (res && res.error) || _t('slmStatusError', 'Failed');
          statusEl.classList.add('is-error');
        }
      } catch (err) {
        _clearStatusUnsub();
        if (_popover !== pop) return;
        _activeAbort = null;
        running = false;
        runBtn.textContent = _t('trTranslateBtn', 'Translate');
        runBtn.classList.remove('is-stop');
        statusEl.textContent = (err && err.message) || _t('slmStatusError', 'Failed');
        statusEl.classList.add('is-error');
      }
    });

    _docMouseDown = function (e) {
      if (e.target && e.target.closest && e.target.closest('.slm-cc-backdrop')) return;
      if (_popover && !_popover.contains(e.target) && (!opts.anchorEl || !opts.anchorEl.contains(e.target))) {
        _clearStatusUnsub();
        close();
      }
    };
    _docKeyDown = function (e) {
      if (e.key === 'Escape') {
        if (document.querySelector('.slm-cc-backdrop')) return;
        e.stopPropagation();
        _clearStatusUnsub();
        close();
      }
    };
    setTimeout(function () {
      if (_popover === pop) {
        document.addEventListener('mousedown', _docMouseDown, true);
        document.addEventListener('keydown', _docKeyDown, true);
      }
    }, 0);
  }

  function _attachNodeHoverButton() {
    var board = document.getElementById('constellation-board');
    if (!board || board.dataset.qtrHoverBound) return;
    board.dataset.qtrHoverBound = '1';

    board.addEventListener('mouseover', function (e) {
      if (!_isDevAllowed()) return;
      var nodeEl = e.target.closest && e.target.closest('.con-node');
      if (!nodeEl || nodeEl.querySelector('.con-node-translate-btn')) return;
      var nodeId = nodeEl.getAttribute('data-id') || nodeEl.dataset.id || '';
      if (!nodeId) return;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-node-translate-btn';
      btn.setAttribute('data-dev-feature', 'aiBoard');
      btn.title = _t('trQuickTitle', 'Quick Translate');
      btn.innerHTML = '<img src="../assets/icons/globe.svg" class="btn-icon" alt="" />';
      btn.addEventListener('mousedown', function (ev) {
        ev.stopPropagation();
        ev.preventDefault();
      });
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        ev.preventDefault();
        open({ anchorEl: btn, nodeId: nodeId });
      });
      nodeEl.appendChild(btn);
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _attachNodeHoverButton, { once: true });
    } else {
      _attachNodeHoverButton();
    }
  }

  global.BoardQuickTranslate = {
    open: open,
    close: close
  };
  global.boardQuickTranslateOpen = open;
})(typeof window !== 'undefined' ? window : this);
