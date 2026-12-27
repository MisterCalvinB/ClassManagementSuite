/**
 * js/board/board-dynamic-translate.js
 * Dynamic translation sync for Board sticky notes linked through translation.
 * One-way (source note -> linked translation note(s)) with:
 * - Debounced updates (~1.5s after typing stops) + immediate flush on blur
 * - Per-target abort/cancellation of stale in-flight LLM requests
 * - Cycle protection for multi-hop chains (A -> B -> C)
 * - In-place DOM updates + mirror micro-messages (no undo spam, no DOM rebuilds)
 * - Pause/resume toggle and unlink support via note mini-actions button
 */
(function (global) {
  'use strict';

  var DEBOUNCE_MS = 1500;
  var _debounceTimers = new Map();     // targetNoteId -> timeoutId
  var _inFlightAborts = new Map();     // targetNoteId -> abortFn
  var _inFlightTokens = new Map();     // targetNoteId -> numeric generation token
  var _nextToken = 1;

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

  function _isMirrorWindow() {
    try {
      return typeof location !== 'undefined' && String(location.search || '').indexOf('mirror=1') !== -1;
    } catch (_) {
      return false;
    }
  }

  function _isDevAllowed() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('aiBoard');
    }
    return true;
  }

  function _getAllNotes() {
    if (typeof global.conGetNotes === 'function') {
      return global.conGetNotes() || [];
    }
    return Array.isArray(global.conNotes) ? global.conNotes : [];
  }

  function _findNoteById(noteId) {
    if (!noteId) return null;
    var key = String(noteId);
    var notes = _getAllNotes();
    for (var i = 0; i < notes.length; i++) {
      if (notes[i] && String(notes[i].id) === key) return notes[i];
    }
    return null;
  }

  function _getNoteEl(noteId) {
    if (!noteId) return null;
    if (typeof global.wnGetNoteElementById === 'function') {
      return global.wnGetNoteElementById(noteId);
    }
    return document.querySelector('.con-word-note[data-id="' + String(noteId) + '"]');
  }

  function _normalizeText(s) {
    return String(s || '').replace(/\r/g, '').trim();
  }

  function _normalizeLinesText(s) {
    return String(s || '').replace(/\r/g, '');
  }

  function _splitLines(s) {
    var norm = _normalizeLinesText(s);
    if (!norm.trim()) return [];
    return norm.split('\n');
  }

  function _splitHtmlLines(html) {
    var raw = String(html || '');
    if (!raw) return [];
    var trimmedRaw = raw.trim();
    // Normalize common block-to-line breaks produced by contentEditable editors
    var normalized = raw
      .replace(/<\/div>\s*<div[^>]*>/gi, '\n')
      .replace(/<div[^>]*>/gi, '\n')
      .replace(/<\/div>/gi, '')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<p[^>]*>/gi, '')
      .replace(/<\/p>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n');
    // Avoid spurious leading empty line when content starts directly with <div>
    if (normalized.charAt(0) === '\n' && /^<div[^>]*>/i.test(trimmedRaw)) {
      normalized = normalized.slice(1);
    }
    // Strip a single trailing newline artifact from closing </p>
    if (normalized.endsWith('\n') && /<\/p>\s*$/i.test(trimmedRaw)) {
      normalized = normalized.slice(0, -1);
    }
    return normalized.split('\n');
  }

  function _stripHtmlTags(s) {
    return String(s || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .trim();
  }

  function _getTargetLines(targetNote) {
    var noteEl = _getNoteEl(targetNote.id);
    var editor = noteEl ? noteEl.querySelector('.wn-note-editor, textarea') : null;
    if (editor && editor.tagName !== 'TEXTAREA') {
      return _splitHtmlLines(editor.innerHTML || '');
    }
    return _splitLines(editor ? editor.value : targetNote.text);
  }

  function _canPatchSliceAligned(targetNote, prevLines) {
    var targetLines = _getTargetLines(targetNote);
    if (targetLines.length === prevLines.length) return 'exact';
    var prevNonEmpty = prevLines.filter(function (l) { return _normalizeText(l) !== ''; });
    var targetNonEmpty = targetLines.filter(function (l) { return _stripHtmlTags(l) !== ''; });
    if (prevNonEmpty.length > 0 && prevNonEmpty.length === targetNonEmpty.length) {
      return 'nonempty';
    }
    return 'none';
  }

  function _computeLineDiff(prevLines, nextLines) {
    var prev = Array.isArray(prevLines) ? prevLines : [];
    var next = Array.isArray(nextLines) ? nextLines : [];
    var prefix = 0;
    while (prefix < prev.length && prefix < next.length && prev[prefix] === next[prefix]) {
      prefix++;
    }
    var suffix = 0;
    while (
      suffix < (prev.length - prefix) &&
      suffix < (next.length - prefix) &&
      prev[prev.length - 1 - suffix] === next[next.length - 1 - suffix]
    ) {
      suffix++;
    }
    return {
      prefix: prefix,
      suffix: suffix,
      prevStart: prefix,
      prevEnd: prev.length - suffix,
      nextStart: prefix,
      nextEnd: next.length - suffix,
      removedCount: (prev.length - suffix) - prefix,
      addedLines: next.slice(prefix, next.length - suffix),
      isPureAppend: prefix === prev.length && suffix === 0 && next.length > prev.length,
      isPureDelete: prefix + suffix === next.length && prev.length > next.length
    };
  }

  function _cloneLink(link) {
    if (!link || typeof link !== 'object' || !link.sourceNoteId) return null;
    var lastText = typeof link.lastSourceText === 'string' ? link.lastSourceText : '';
    var lastLines = Array.isArray(link.lastSourceLines)
      ? link.lastSourceLines.slice()
      : _splitLines(lastText);
    return {
      sourceNoteId: String(link.sourceNoteId),
      sourceLang: String(link.sourceLang || 'auto'),
      targetLang: String(link.targetLang || 'fr'),
      modelId: String(link.modelId || ''),
      enabled: link.enabled !== false,
      lastSourceText: lastText,
      lastSourceLines: lastLines
    };
  }

  function _clearTargetPending(targetId) {
    var key = String(targetId);
    var timer = _debounceTimers.get(key);
    if (timer != null) {
      clearTimeout(timer);
      _debounceTimers.delete(key);
    }
    var abortFn = _inFlightAborts.get(key);
    if (typeof abortFn === 'function') {
      _inFlightAborts.delete(key);
      try { abortFn(); } catch (_) {}
    }
    // Bump token so any late promise resolution is ignored
    _inFlightTokens.set(key, _nextToken++);
  }

  function _setSyncState(noteEl, noteData, state) {
    if (!noteEl) noteEl = noteData ? _getNoteEl(noteData.id) : null;
    if (!noteEl) return;
    var hasLink = !!(noteData && noteData.translationLink && noteData.translationLink.sourceNoteId);
    var btn = noteEl.querySelector('.wn-note-mini-btn[data-action="tr-sync"]');

    if (!hasLink || !_isDevAllowed()) {
      noteEl.removeAttribute('data-tr-sync');
      if (btn) {
        btn.style.display = 'none';
        btn.removeAttribute('data-tr-sync');
        btn.classList.remove('active');
      }
      return;
    }

    var effectiveState = state;
    if (!effectiveState) {
      effectiveState = noteData.translationLink.enabled === false ? 'paused' : 'synced';
    }
    noteEl.setAttribute('data-tr-sync', effectiveState);
    if (btn) {
      btn.style.display = '';
      btn.setAttribute('data-tr-sync', effectiveState);
      btn.classList.toggle('active', effectiveState === 'synced' || effectiveState === 'syncing');
      var tip = _t('trSyncActive', 'Dynamic translation active (click to pause)');
      if (effectiveState === 'paused') tip = _t('trSyncPaused', 'Dynamic translation paused (click to resume)');
      else if (effectiveState === 'syncing') tip = _t('trSyncSyncing', 'Updating translation...');
      else if (effectiveState === 'error') tip = _t('trSyncError', 'Dynamic translation failed (click to retry)');
      btn.title = tip;
      btn.setAttribute('aria-label', tip);
    }
  }

  function syncBadge(noteEl, noteData) {
    if (!noteData) return;
    var key = String(noteData.id || '');
    var state = null;
    if (_inFlightAborts.has(key)) state = 'syncing';
    else if (noteData.translationLink && noteData.translationLink.enabled === false) state = 'paused';
    _setSyncState(noteEl, noteData, state);
  }

  function _finalizeTargetUpdate(targetNote, editor) {
    if (editor) {
      if (typeof global.wnSyncNoteDataFromEditor === 'function') {
        global.wnSyncNoteDataFromEditor(targetNote, editor);
      }
      if (typeof global.conNoteAutosize === 'function') {
        global.conNoteAutosize(editor, targetNote);
      }
      if (typeof global.conScheduleNoteMirrorUpdate === 'function') {
        global.conScheduleNoteMirrorUpdate(targetNote, editor);
      }
    }
    if (typeof global.conRedrawEdges === 'function') {
      global.conRedrawEdges({ preserveSizeCache: true });
    }
    if (typeof global.conMarkBoardDirty === 'function') {
      global.conMarkBoardDirty();
    }
  }

  function _appendTranslatedLinesInPlace(targetNote, appendedText) {
    var clean = String(appendedText || '').replace(/\r/g, '');
    var noteEl = _getNoteEl(targetNote.id);
    var editor = noteEl ? noteEl.querySelector('.wn-note-editor, textarea') : null;

    if (editor) {
      if (editor.tagName === 'TEXTAREA') {
        var cur = _normalizeLinesText(editor.value || '');
        editor.value = cur ? (cur + '\n' + clean) : clean;
      } else {
        // Append directly without rebuilding or overwriting existing DOM nodes
        var curHtml = String(editor.innerHTML || '');
        var hasContent = !!(curHtml && curHtml !== '<br>');
        var endsWithBr = /<br\s*\/?>\s*$/i.test(curHtml);
        var frag = document.createDocumentFragment();
        if (hasContent && !endsWithBr) frag.appendChild(document.createElement('br'));
        var newLines = clean.split('\n');
        for (var i = 0; i < newLines.length; i++) {
          if (i > 0) frag.appendChild(document.createElement('br'));
          frag.appendChild(document.createTextNode(newLines[i]));
        }
        editor.appendChild(frag);
      }
      _finalizeTargetUpdate(targetNote, editor);
    } else {
      var prev = _normalizeLinesText(targetNote.text || '');
      targetNote.text = prev ? (prev + '\n' + clean) : clean;
      targetNote.html = _escapeHtml(targetNote.text);
      _finalizeTargetUpdate(targetNote, null);
    }
  }

  function _splitTopLevelDomLines(editor) {
    // Partition direct childNodes split by <br> elements (preserving live DOM nodes)
    var lines = [[]];
    var children = editor.childNodes;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.nodeType === 1 && child.tagName === 'BR') {
        lines.push({ br: child });
        lines.push([]);
      } else {
        if (child.nodeType === 1 && /^(DIV|P|UL|OL|LI|TABLE|BLOCKQUOTE)$/i.test(child.tagName)) {
          return null; // Complex block structure; fall back to HTML string patch
        }
        lines[lines.length - 1].push(child);
      }
    }
    var segments = [];
    for (var j = 0; j < lines.length; j++) {
      if (Array.isArray(lines[j])) {
        segments.push({ nodes: lines[j], brAfter: (j + 1 < lines.length && lines[j + 1] && lines[j + 1].br) ? lines[j + 1].br : null });
      }
    }
    return segments;
  }

  function _patchDomLinesInPlace(editor, diff, newLines, alignMode) {
    if (alignMode === 'nonempty') return false;
    var segments = _splitTopLevelDomLines(editor);
    if (!segments) return false;
    var start = diff.prevStart;
    var suffixStart = Math.max(start, segments.length - diff.suffix);
    if (start > segments.length || suffixStart > segments.length) return false;

    var anchorNode = null;
    if (suffixStart < segments.length) {
      var firstSuffixSeg = segments[suffixStart];
      anchorNode = firstSuffixSeg.nodes.length ? firstSuffixSeg.nodes[0] : firstSuffixSeg.brAfter;
    }

    // Remove only nodes belonging to the replaced line slice [start, suffixStart)
    for (var i = start; i < suffixStart; i++) {
      var seg = segments[i];
      for (var k = 0; k < seg.nodes.length; k++) {
        if (seg.nodes[k].parentNode === editor) editor.removeChild(seg.nodes[k]);
      }
      if (seg.brAfter && seg.brAfter.parentNode === editor) {
        editor.removeChild(seg.brAfter);
      }
    }
    // Pure deletion at the end leaves a trailing <br> on the previous line; remove it
    if (newLines.length === 0 && suffixStart === segments.length && start > 0) {
      var prevSeg = segments[start - 1];
      if (prevSeg && prevSeg.brAfter && prevSeg.brAfter.parentNode === editor) {
        editor.removeChild(prevSeg.brAfter);
      }
    }

    var frag = document.createDocumentFragment();
    for (var n = 0; n < newLines.length; n++) {
      if (n > 0) frag.appendChild(document.createElement('br'));
      var esc = _escapeHtml(newLines[n]);
      var rendered = (typeof global.wnRenderMathHtml === 'function') ? global.wnRenderMathHtml(esc) : esc;
      if (rendered === esc && newLines[n].indexOf('<') === -1 && newLines[n].indexOf('&') === -1) {
        frag.appendChild(document.createTextNode(newLines[n]));
      } else {
        var tmp = document.createElement('span');
        tmp.innerHTML = rendered;
        while (tmp.firstChild) frag.appendChild(tmp.firstChild);
      }
    }
    if (suffixStart < segments.length && newLines.length > 0) {
      frag.appendChild(document.createElement('br'));
    }

    editor.insertBefore(frag, anchorNode);
    return true;
  }

  function _patchTranslatedSliceInPlace(targetNote, diff, translatedSliceText, alignMode) {
    var noteEl = _getNoteEl(targetNote.id);
    var editor = noteEl ? noteEl.querySelector('.wn-note-editor, textarea') : null;
    var hasSliceText = translatedSliceText != null && String(translatedSliceText) !== '';
    var newLines = hasSliceText ? _normalizeLinesText(translatedSliceText).split('\n') : [];

    // Pure append: never touch existing DOM nodes or HTML
    if (diff && diff.isPureAppend) {
      _appendTranslatedLinesInPlace(targetNote, translatedSliceText);
      return;
    }

    if (editor && editor.tagName !== 'TEXTAREA') {
      if (_patchDomLinesInPlace(editor, diff, newLines, alignMode)) {
        _finalizeTargetUpdate(targetNote, editor);
        return;
      }
      var existingHtmlLines = _splitHtmlLines(editor.innerHTML || '');
      if (alignMode === 'nonempty') {
        existingHtmlLines = existingHtmlLines.filter(function (ln) { return _stripHtmlTags(ln) !== ''; });
      }
      var prefixHtml = existingHtmlLines.slice(0, diff.prevStart);
      var suffixStart = Math.max(diff.prevStart, existingHtmlLines.length - diff.suffix);
      var suffixHtml = diff.suffix > 0 ? existingHtmlLines.slice(suffixStart) : [];
      var newHtmlLines = newLines.map(function (ln) {
        var esc = _escapeHtml(ln);
        return (typeof global.wnRenderMathHtml === 'function') ? global.wnRenderMathHtml(esc) : esc;
      });
      var mergedHtml = prefixHtml.concat(newHtmlLines, suffixHtml).join('<br>');
      editor.innerHTML = mergedHtml;
      _finalizeTargetUpdate(targetNote, editor);
      return;
    }

    var existingTextLines = _splitLines(editor ? editor.value : targetNote.text);
    if (alignMode === 'nonempty') {
      existingTextLines = existingTextLines.filter(function (ln) { return _normalizeText(ln) !== ''; });
    }
    var pLines = existingTextLines.slice(0, diff.prevStart);
    var sStart = Math.max(diff.prevStart, existingTextLines.length - diff.suffix);
    var sLines = diff.suffix > 0 ? existingTextLines.slice(sStart) : [];
    var mergedText = pLines.concat(newLines, sLines).join('\n');
    if (editor && editor.tagName === 'TEXTAREA') {
      editor.value = mergedText;
      _finalizeTargetUpdate(targetNote, editor);
    } else {
      targetNote.text = mergedText;
      targetNote.html = mergedText ? _escapeHtml(mergedText) : '';
      _finalizeTargetUpdate(targetNote, null);
    }
  }

  function _applyTranslatedTextInPlace(targetNote, nextText) {
    var clean = String(nextText || '');
    var html = clean ? _escapeHtml(clean) : '';
    var noteEl = _getNoteEl(targetNote.id);
    var editor = noteEl ? noteEl.querySelector('.wn-note-editor, textarea') : null;

    if (editor) {
      if (editor.tagName === 'TEXTAREA') {
        editor.value = clean;
      } else {
        var rendered = (typeof global.wnRenderMathHtml === 'function')
          ? global.wnRenderMathHtml(html)
          : html;
        editor.innerHTML = rendered;
      }
      _finalizeTargetUpdate(targetNote, editor);
    } else {
      targetNote.text = clean;
      targetNote.html = html;
      _finalizeTargetUpdate(targetNote, null);
    }
  }

  function _runTranslationForTarget(sourceNote, targetNote, visitedSet) {
    if (_isMirrorWindow() || !_isDevAllowed()) return;
    if (!sourceNote || !targetNote || !targetNote.translationLink) return;
    var link = targetNote.translationLink;
    if (link.enabled === false) return;

    var sourceId = String(sourceNote.id);
    var targetId = String(targetNote.id);
    if (sourceId === targetId) return;

    var nextVisited = new Set(visitedSet ? Array.from(visitedSet) : [sourceId]);
    if (nextVisited.has(targetId)) return; // cycle guard
    nextVisited.add(targetId);

    var rawSource = _normalizeLinesText(sourceNote.text || '');
    var sourceText = _normalizeText(rawSource);
    var prevText = _normalizeText(link.lastSourceText || '');
    if (sourceText === prevText) {
      _setSyncState(null, targetNote, 'synced');
      return;
    }

    // Cancel any existing in-flight request for this target
    var prevAbort = _inFlightAborts.get(targetId);
    if (typeof prevAbort === 'function') {
      _inFlightAborts.delete(targetId);
      try { prevAbort(); } catch (_) {}
    }

    // Empty source clears target cleanly without calling LLM
    if (!sourceText) {
      link.lastSourceText = '';
      link.lastSourceLines = [];
      _applyTranslatedTextInPlace(targetNote, '');
      _setSyncState(null, targetNote, 'synced');
      onSourceNoteChanged(targetId, { immediate: true, _visited: nextVisited });
      return;
    }

    var prevLines = Array.isArray(link.lastSourceLines)
      ? link.lastSourceLines
      : _splitLines(link.lastSourceText || '');
    var nextLines = _splitLines(rawSource);
    var diff = _computeLineDiff(prevLines, nextLines);
    var alignMode = 'none';
    var patchDiff = diff;
    var canIncremental = false;

    if (prevLines.length > 0 && link.lastSourceText !== '\u0000__force_retry__') {
      if (diff.isPureAppend) {
        // Pure append never touches existing target lines
        canIncremental = true;
        alignMode = 'append';
      } else {
        alignMode = _canPatchSliceAligned(targetNote, prevLines);
        if (alignMode === 'exact') {
          canIncremental = true;
        } else if (alignMode === 'nonempty') {
          var prevNE = prevLines.filter(function (l) { return _normalizeText(l) !== ''; });
          var nextNE = nextLines.filter(function (l) { return _normalizeText(l) !== ''; });
          patchDiff = _computeLineDiff(prevNE, nextNE);
          canIncremental = true;
        }
      }
    }

    // Pure deletion: remove deleted slice without calling LLM
    if (canIncremental && patchDiff.isPureDelete) {
      link.lastSourceText = sourceText;
      link.lastSourceLines = nextLines;
      _patchTranslatedSliceInPlace(targetNote, patchDiff, '', alignMode);
      _setSyncState(null, targetNote, 'synced');
      onSourceNoteChanged(targetId, { immediate: true, _visited: nextVisited });
      return;
    }

    // Whitespace-only addition (e.g. pressing Enter before typing): don't call LLM yet
    var sliceText = canIncremental ? patchDiff.addedLines.join('\n') : sourceText;
    if (canIncremental && !_normalizeText(sliceText)) {
      if (patchDiff.isPureAppend && patchDiff.addedLines.length > 0) {
        link.lastSourceText = sourceText;
        link.lastSourceLines = nextLines;
        _setSyncState(null, targetNote, 'synced');
      }
      return;
    }

    if (!global.TranslateService || typeof global.TranslateService.translate !== 'function') {
      _setSyncState(null, targetNote, 'error');
      return;
    }

    var myToken = _nextToken++;
    _inFlightTokens.set(targetId, myToken);
    _setSyncState(null, targetNote, 'syncing');

    var req = global.TranslateService.translate({
      text: sliceText,
      sourceLang: link.sourceLang || 'auto',
      targetLang: link.targetLang || 'fr',
      modelId: link.modelId || undefined
    });

    if (req && typeof req.abort === 'function') {
      _inFlightAborts.set(targetId, function () { req.abort(); });
    }

    Promise.resolve(req).then(function (res) {
      if (_inFlightTokens.get(targetId) !== myToken) return; // superseded
      _inFlightAborts.delete(targetId);

      // Re-verify note and link still exist and remain enabled
      var liveTarget = _findNoteById(targetId);
      if (!liveTarget || !liveTarget.translationLink || liveTarget.translationLink.enabled === false) {
        return;
      }

      if (res && res.ok && typeof res.text === 'string' && res.text.trim()) {
        liveTarget.translationLink.lastSourceText = sourceText;
        liveTarget.translationLink.lastSourceLines = nextLines;
        if (canIncremental) {
          _patchTranslatedSliceInPlace(liveTarget, patchDiff, res.text.trim(), alignMode);
        } else {
          _applyTranslatedTextInPlace(liveTarget, res.text.trim());
        }
        _setSyncState(null, liveTarget, 'synced');
        // Propagate to any downstream linked notes with cycle protection
        onSourceNoteChanged(targetId, { immediate: true, _visited: nextVisited });
      } else if (res && res.aborted) {
        _setSyncState(null, liveTarget, liveTarget.translationLink.enabled === false ? 'paused' : 'synced');
      } else {
        _setSyncState(null, liveTarget, 'error');
      }
    }).catch(function () {
      if (_inFlightTokens.get(targetId) !== myToken) return;
      _inFlightAborts.delete(targetId);
      var liveTarget = _findNoteById(targetId);
      if (liveTarget && liveTarget.translationLink) {
        _setSyncState(null, liveTarget, 'error');
      }
    });
  }

  function onSourceNoteChanged(sourceNoteId, opts) {
    if (_isMirrorWindow() || !_isDevAllowed()) return;
    if (!sourceNoteId) return;

    var o = opts || {};
    var sourceId = String(sourceNoteId);
    var sourceNote = _findNoteById(sourceId);
    if (!sourceNote) return;

    var visited = o._visited instanceof Set ? o._visited : new Set([sourceId]);
    var notes = _getAllNotes();
    var sourceText = _normalizeText(sourceNote.text || '');

    for (var i = 0; i < notes.length; i++) {
      var candidate = notes[i];
      if (!candidate || !candidate.translationLink) continue;
      if (String(candidate.translationLink.sourceNoteId) !== sourceId) continue;
      if (candidate.translationLink.enabled === false) continue;

      var targetId = String(candidate.id);
      if (visited.has(targetId)) continue;

      if (sourceText === _normalizeText(candidate.translationLink.lastSourceText)) {
        var existingTimer = _debounceTimers.get(targetId);
        if (existingTimer != null) {
          clearTimeout(existingTimer);
          _debounceTimers.delete(targetId);
        }
        continue;
      }

      var prevTimer = _debounceTimers.get(targetId);
      if (prevTimer != null) {
        clearTimeout(prevTimer);
        _debounceTimers.delete(targetId);
      }

      if (o.immediate) {
        _runTranslationForTarget(sourceNote, candidate, visited);
      } else {
        (function (srcId, tgtId, vis) {
          var tid = setTimeout(function () {
            _debounceTimers.delete(tgtId);
            var sNote = _findNoteById(srcId);
            var tNote = _findNoteById(tgtId);
            if (sNote && tNote && tNote.translationLink && tNote.translationLink.enabled !== false) {
              _runTranslationForTarget(sNote, tNote, vis);
            }
          }, DEBOUNCE_MS);
          _debounceTimers.set(tgtId, tid);
        })(sourceId, targetId, visited);
      }
    }
  }

  function attachLink(targetNoteOrId, opts) {
    var targetNote = (typeof targetNoteOrId === 'object' && targetNoteOrId)
      ? targetNoteOrId
      : _findNoteById(targetNoteOrId);
    if (!targetNote || !opts || !opts.sourceNoteId) return false;
    if (String(targetNote.id) === String(opts.sourceNoteId)) return false;

    targetNote.translationLink = _cloneLink({
      sourceNoteId: opts.sourceNoteId,
      sourceLang: opts.sourceLang || 'auto',
      targetLang: opts.targetLang || 'fr',
      modelId: opts.modelId || '',
      enabled: opts.enabled !== false,
      lastSourceText: typeof opts.lastSourceText === 'string' ? opts.lastSourceText : ''
    });

    _setSyncState(null, targetNote, targetNote.translationLink.enabled ? 'synced' : 'paused');
    if (typeof global.conMarkBoardDirty === 'function') global.conMarkBoardDirty();
    return true;
  }

  function detachLink(noteId) {
    var note = _findNoteById(noteId);
    if (!note || !note.translationLink) return false;
    _clearTargetPending(note.id);
    delete note.translationLink;
    _setSyncState(null, note, null);
    if (typeof global.conMarkBoardDirty === 'function') global.conMarkBoardDirty();
    if (typeof global.showToast === 'function') {
      global.showToast(_t('trSyncUnlinked', 'Dynamic translation unlinked'));
    }
    return true;
  }

  function toggleEnabled(noteId) {
    var note = _findNoteById(noteId);
    if (!note || !note.translationLink) return false;
    var el = _getNoteEl(note.id);
    var curState = el ? el.getAttribute('data-tr-sync') : '';

    // Clicking while in error retries immediately
    if (curState === 'error' && note.translationLink.enabled !== false) {
      var srcRetry = _findNoteById(note.translationLink.sourceNoteId);
      if (srcRetry) {
        note.translationLink.lastSourceText = '\u0000__force_retry__';
        _runTranslationForTarget(srcRetry, note, new Set([String(srcRetry.id)]));
      }
      return true;
    }

    var nextEnabled = note.translationLink.enabled === false;
    note.translationLink.enabled = nextEnabled;
    if (!nextEnabled) {
      _clearTargetPending(note.id);
      _setSyncState(el, note, 'paused');
    } else {
      _setSyncState(el, note, 'synced');
      var srcNote = _findNoteById(note.translationLink.sourceNoteId);
      if (srcNote && _normalizeText(srcNote.text) !== _normalizeText(note.translationLink.lastSourceText)) {
        _runTranslationForTarget(srcNote, note, new Set([String(srcNote.id)]));
      }
    }
    if (typeof global.conMarkBoardDirty === 'function') global.conMarkBoardDirty();
    return nextEnabled;
  }

  function handleSourceDeleted(sourceNoteId) {
    if (!sourceNoteId) return;
    var key = String(sourceNoteId);
    _clearTargetPending(key);
    var notes = _getAllNotes();
    var changed = false;
    for (var i = 0; i < notes.length; i++) {
      var nt = notes[i];
      if (!nt || !nt.translationLink) continue;
      if (String(nt.translationLink.sourceNoteId) === key) {
        _clearTargetPending(nt.id);
        delete nt.translationLink;
        _setSyncState(null, nt, null);
        changed = true;
      }
    }
    if (changed && typeof global.conMarkBoardDirty === 'function') {
      global.conMarkBoardDirty();
    }
  }

  global.BoardDynamicTranslate = {
    attachLink: attachLink,
    detachLink: detachLink,
    toggleEnabled: toggleEnabled,
    handleSourceDeleted: handleSourceDeleted,
    onSourceNoteChanged: onSourceNoteChanged,
    syncBadge: syncBadge,
    cloneLink: _cloneLink
  };
})(typeof window !== 'undefined' ? window : this);
