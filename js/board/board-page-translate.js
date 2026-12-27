/**
 * js/board/board-page-translate.js
 * Translates the current Board page into a newly duplicated Board page.
 * Preserves positions, styles, colours, edges, shapes, drawings, groups, and media,
 * while translating node labels, sticky notes, and optional group titles in-place.
 */
(function (global) {
  'use strict';

  var _popover = null;
  var _docMouseDown = null;
  var _docKeyDown = null;
  var _activeAbort = null;
  var _aborted = false;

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

  function _toast(msg, isErr) {
    if (typeof global.showToast === 'function') global.showToast(msg, isErr);
    else if (typeof global.mdbToast === 'function') global.mdbToast(msg, isErr);
  }

  function _close() {
    _aborted = true;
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
    var pw = pop.offsetWidth || 280;
    var ph = pop.offsetHeight || 220;
    var left = Math.round((vw - pw) / 2);
    var top = Math.round((vh - ph) / 3);

    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      var rect = anchorEl.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        left = rect.left;
        if (left + pw > vw - 12) left = vw - pw - 12;
        if (left < 12) left = 12;
        top = rect.bottom + 8;
        if (top + ph > vh - 12) top = Math.max(12, rect.top - ph - 8);
      }
    }

    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function _getNodes() {
    return (typeof global.conGetNodes === 'function' ? global.conGetNodes() : (global.conNodes || [])) || [];
  }

  function _getNotes() {
    return (typeof global.conGetNotes === 'function' ? global.conGetNotes() : (global.conNotes || [])) || [];
  }

  function _getGroups() {
    return (typeof global.conGetGroups === 'function' ? global.conGetGroups() : (global.conGroups || [])) || [];
  }

  function _getNodeText(node) {
    if (!node) return '';
    return String(node.baseWord || '').trim();
  }

  function _getNoteText(note) {
    if (!note) return '';
    return String(note.text || '').trim();
  }

  function _getGroupTitle(group) {
    if (!group) return '';
    return String(group.label || group.title || '').trim();
  }

  async function _translateText(text, targetLang, modelId) {
    var req = global.TranslateService.translate({
      text: text,
      sourceLang: 'auto',
      targetLang: targetLang,
      modelId: modelId || undefined
    });
    _activeAbort = typeof req.abort === 'function' ? function () { req.abort(); } : null;
    try {
      var res = await req;
      _activeAbort = null;
      return res;
    } catch (err) {
      _activeAbort = null;
      return { ok: false, error: (err && err.message) || 'Failed' };
    }
  }

  async function _runTranslatePage(opts, statusEl, pop) {
    var includeNodes = !!opts.includeNodes;
    var includeNotes = !!opts.includeNotes;
    var includeGroups = !!opts.includeGroups;
    var targetLang = opts.targetLang || 'fr';
    var prefs = global.TranslateService.getPrefs();
    var modelId = prefs && prefs.lastModelId ? prefs.lastModelId : '';

    var curNodes = _getNodes();
    var curNotes = _getNotes();
    var curGroups = _getGroups();

    var totalPreview =
      (includeNodes ? curNodes.filter(function (n) { return !!_getNodeText(n); }).length : 0) +
      (includeNotes ? curNotes.filter(function (nt) { return !!_getNoteText(nt); }).length : 0) +
      (includeGroups ? curGroups.filter(function (g) { return !!_getGroupTitle(g); }).length : 0);

    if (totalPreview === 0) {
      _toast(_t('trPageNothingToTranslate', 'No text found to translate on this page.'), true);
      return { ok: false, count: 0 };
    }

    if (typeof global.conDuplicatePageMiniThumb !== 'function') {
      _toast(_t('trPageDuplicateUnavailable', 'Page duplication is unavailable.'), true);
      return { ok: false, count: 0 };
    }

    var srcIdx = typeof global.conCurrentPageIndex === 'number' ? global.conCurrentPageIndex : 0;
    global.conDuplicatePageMiniThumb(srcIdx);
    if (typeof global.conPushUndo === 'function') global.conPushUndo();

    var nodes = _getNodes();
    var notes = _getNotes();
    var groups = _getGroups();
    var tasks = [];

    if (includeNodes) {
      nodes.forEach(function (n) {
        var txt = _getNodeText(n);
        if (txt) tasks.push({ kind: 'node', item: n, text: txt });
      });
    }
    if (includeNotes) {
      notes.forEach(function (nt) {
        var txt = _getNoteText(nt);
        if (txt) tasks.push({ kind: 'note', item: nt, text: txt });
      });
    }
    if (includeGroups) {
      groups.forEach(function (g) {
        var txt = _getGroupTitle(g);
        if (txt) tasks.push({ kind: 'group', item: g, text: txt });
      });
    }

    var doneNodes = 0;
    var doneNotes = 0;
    var doneGroups = 0;
    var failed = 0;

    for (var i = 0; i < tasks.length; i++) {
      if (_aborted || _popover !== pop) break;
      var task = tasks[i];
      statusEl.classList.remove('is-error');
      statusEl.textContent = _t('trPageProgress', 'Translating') + ' ' + (i + 1) + ' / ' + tasks.length + '\u2026';

      if (task.kind === 'note') {
        var noteHtmlSrc = String(
          task.item.html ||
          (task.item.el && task.item.el.querySelector('.wn-note-editor, [contenteditable="true"]')
            ? task.item.el.querySelector('.wn-note-editor, [contenteditable="true"]').innerHTML
            : '') ||
          ''
        );
        var listHelper = global.BoardNoteListTranslate;
        if (listHelper && typeof listHelper.hasHtmlLists === 'function' && listHelper.hasHtmlLists(noteHtmlSrc)) {
          var structRes = await listHelper.translateHtmlPreservingStructure(
            noteHtmlSrc,
            function (chunkText) { return _translateText(chunkText, targetLang, modelId); },
            function () { return _aborted || _popover !== pop; }
          );
          if (_aborted || _popover !== pop) break;
          if (structRes && structRes.aborted) break;
          if (structRes && structRes.ok) {
            if (typeof global.wnApplyAiContentToNote === 'function') {
              global.wnApplyAiContentToNote(task.item, structRes.text, structRes.html, 'replace', { skipUndo: true });
            } else {
              task.item.text = structRes.text;
              task.item.html = structRes.html;
              if (task.item.el) {
                var sta = task.item.el.querySelector('.wn-note-editor, [contenteditable="true"]');
                if (sta) sta.innerHTML = structRes.html;
              }
            }
            doneNotes++;
          } else {
            failed++;
          }
          continue;
        }
      }

      var res = await _translateText(task.text, targetLang, modelId);
      if (_aborted || _popover !== pop) break;
      if (!res || !res.ok || !res.text || !String(res.text).trim()) {
        if (res && res.aborted) break;
        failed++;
        continue;
      }

      var clean = String(res.text).trim();
      if (task.kind === 'node') {
        var cleanOneLine = clean.replace(/\s+/g, ' ').trim();
        if (typeof global.conApplyNodeTextEdit === 'function') {
          await global.conApplyNodeTextEdit(task.item, cleanOneLine, { forceRenderOnNoChange: true });
        } else {
          task.item.baseWord = cleanOneLine;
          if (typeof global.conRenderNodeLabel === 'function') global.conRenderNodeLabel(task.item);
        }
        doneNodes++;
      } else if (task.kind === 'note') {
        if (global.BoardNoteListTranslate && typeof global.BoardNoteListTranslate.restoreTextListMarkers === 'function') {
          clean = global.BoardNoteListTranslate.restoreTextListMarkers(task.text, clean);
        }
        var html = _escapeHtml(clean);
        if (typeof global.wnApplyAiContentToNote === 'function') {
          global.wnApplyAiContentToNote(task.item, clean, html, 'replace', { skipUndo: true });
        } else {
          task.item.text = clean;
          task.item.html = html;
          if (task.item.el) {
            var ta = task.item.el.querySelector('.wn-note-editor, [contenteditable="true"]');
            if (ta) ta.innerHTML = html;
          }
        }
        doneNotes++;
      } else if (task.kind === 'group') {
        var cleanTitle = clean.replace(/\s+/g, ' ').trim();
        if (typeof task.item.label === 'string') task.item.label = cleanTitle;
        if (typeof task.item.title === 'string') task.item.title = cleanTitle;
        if (task.item.el) {
          var lbl = task.item.el.querySelector('.con-group-label, .con-group-title');
          if (lbl) lbl.textContent = cleanTitle;
        }
        doneGroups++;
      }
    }

    if (typeof global.conRedrawEdges === 'function') global.conRedrawEdges();
    if (typeof global.conMarkBoardDirty === 'function') global.conMarkBoardDirty();
    if (typeof global.conQueueCurrentPageSnapshotPng === 'function' && typeof global.conCurrentPageIndex === 'number') {
      global.conQueueCurrentPageSnapshotPng(global.conCurrentPageIndex);
    }
    if (!global._conMirrorFrozen && typeof global._conMirrorBroadcast === 'function') {
      global._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }

    var totalDone = doneNodes + doneNotes + doneGroups;
    if (!_aborted) {
      var langLabel = global.TranslateService.getLanguageLabel(targetLang);
      var msg = _t('trPageDonePrefix', 'Translated') + ' ' + totalDone + ' ' +
        _t('trPageItemsTo', 'items to') + ' ' + langLabel +
        (failed ? ' (' + failed + ' failed)' : '') + '.';
      _toast(msg, totalDone === 0 && failed > 0);
    }
    return { ok: totalDone > 0, count: totalDone, failed: failed };
  }

  function open(anchorEl) {
    _close();
    if (!_isDevAllowed()) return;
    if (!global.TranslateService) {
      _toast('TranslateService unavailable.', true);
      return;
    }

    _aborted = false;
    var prefs = global.TranslateService.getPrefs();

    var pop = document.createElement('div');
    pop.id = 'cmt-tr-page-popover';
    pop.className = 'cmt-qtr-popover cmt-tr-page-popover';
    pop.setAttribute('role', 'dialog');

    var head = document.createElement('div');
    head.className = 'cmt-qtr-head';
    var title = document.createElement('span');
    title.className = 'cmt-qtr-title';
    var gIcon = document.createElement('img');
    gIcon.src = '../assets/icons/globe.svg';
    gIcon.alt = '';
    var titleTxt = document.createElement('span');
    titleTxt.textContent = _t('trPageTitle', 'Translate Page to New Page');
    title.appendChild(gIcon);
    title.appendChild(titleTxt);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cmt-qtr-close';
    closeBtn.title = _t('close', 'Close');
    closeBtn.setAttribute('aria-label', _t('close', 'Close'));
    closeBtn.innerHTML = '<img src="../assets/icons/close.svg" alt="" />';
    head.appendChild(title);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'cmt-qtr-body';

    var langRow = document.createElement('label');
    langRow.className = 'cmt-qtr-label';
    var langSel = document.createElement('select');
    langSel.className = 'cmt-qtr-select';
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

    var checksWrap = document.createElement('div');
    checksWrap.className = 'cmt-tr-page-checks';

    function _makeCheck(labelKey, fallback, checked) {
      var lbl = document.createElement('label');
      lbl.className = 'cmt-tr-page-check';
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = checked;
      var sp = document.createElement('span');
      sp.textContent = _t(labelKey, fallback);
      lbl.appendChild(chk);
      lbl.appendChild(sp);
      checksWrap.appendChild(lbl);
      return chk;
    }

    var chkNodes = _makeCheck('trPageOptNodes', 'Nodes', true);
    var chkNotes = _makeCheck('trPageOptNotes', 'Sticky notes', true);
    var chkGroups = _makeCheck('trPageOptGroups', 'Group titles', true);

    var foot = document.createElement('div');
    foot.className = 'cmt-qtr-foot';
    var statusEl = document.createElement('span');
    statusEl.className = 'cmt-qtr-status';
    var runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'cmt-qtr-run-btn';
    runBtn.textContent = _t('trPageRunBtn', 'Translate Page');
    foot.appendChild(statusEl);
    foot.appendChild(runBtn);

    body.appendChild(langRow);
    body.appendChild(checksWrap);
    body.appendChild(foot);
    pop.appendChild(head);
    pop.appendChild(body);
    document.body.appendChild(pop);
    _popover = pop;

    _positionPopover(pop, anchorEl || null);

    var running = false;
    closeBtn.addEventListener('click', _close);
    langSel.addEventListener('change', function () {
      global.TranslateService.savePrefs({ targetLang: langSel.value });
    });

    runBtn.addEventListener('click', async function () {
      if (running) {
        _aborted = true;
        if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }
        running = false;
        runBtn.textContent = _t('trPageRunBtn', 'Translate Page');
        runBtn.classList.remove('is-stop');
        statusEl.textContent = _t('trStopped', 'Stopped');
        return;
      }

      if (!chkNodes.checked && !chkNotes.checked && !chkGroups.checked) {
        _toast(_t('trPageSelectOne', 'Select at least one element type to translate.'), true);
        return;
      }

      var tgt = langSel.value || 'fr';
      global.TranslateService.savePrefs({ targetLang: tgt });
      running = true;
      _aborted = false;
      runBtn.textContent = _t('boardAiStopBtn', 'Stop');
      runBtn.classList.add('is-stop');

      var result = await _runTranslatePage({
        targetLang: tgt,
        includeNodes: chkNodes.checked,
        includeNotes: chkNotes.checked,
        includeGroups: chkGroups.checked
      }, statusEl, pop);

      if (_popover !== pop) return;
      running = false;
      runBtn.textContent = _t('trPageRunBtn', 'Translate Page');
      runBtn.classList.remove('is-stop');
      if (result && result.ok) {
        _close();
      }
    });

    _docMouseDown = function (e) {
      if (running) return;
      if (e.target && e.target.closest && e.target.closest('.slm-cc-backdrop')) return;
      if (_popover && !_popover.contains(e.target) && (!anchorEl || !anchorEl.contains(e.target))) {
        _close();
      }
    };
    _docKeyDown = function (e) {
      if (e.key === 'Escape') {
        if (document.querySelector('.slm-cc-backdrop')) return;
        e.stopPropagation();
        _close();
      }
    };
    setTimeout(function () {
      if (_popover === pop) {
        document.addEventListener('mousedown', _docMouseDown, true);
        document.addEventListener('keydown', _docKeyDown, true);
      }
    }, 0);
  }

  global.BoardPageTranslate = {
    open: open,
    close: _close
  };
  global.boardTranslatePageOpen = open;
})(typeof window !== 'undefined' ? window : this);
