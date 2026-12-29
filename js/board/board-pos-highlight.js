/**
 * js/board/board-pos-highlight.js
 * Board Notes adapter for window.PosHighlightEngine.
 * Highlights POS words inside free-floating Board notes (preserving KaTeX spans),
 * supports zero-rebuild category toggling via CSS classes, and streams live updates
 * to the Board presentation mirror via the existing `note-text` micro-message.
 */
(function (root) {
  'use strict';

  var _source = 'wordbank'; // 'wordbank' | 'ai'
  var _selectedBanks = null; // null => all
  var _hiddenByNote = new Map(); // noteId -> Set<posId>
  var _aiCacheByNote = new Map(); // noteId -> posMap

  function t(key, fallback) {
    if (root.i18n && typeof root.i18n.t === 'function') {
      var v = root.i18n.t(key);
      if (v && v !== key) return v;
    }
    return fallback !== undefined ? fallback : key;
  }

  function toast(msg, isErr) {
    if (typeof root.showToast === 'function') root.showToast(msg, isErr);
  }

  function getHiddenSet(noteId) {
    var key = String(noteId);
    if (!_hiddenByNote.has(key)) _hiddenByNote.set(key, new Set());
    return _hiddenByNote.get(key);
  }

  function syncNoteDataAndMirror(noteData, editorEl) {
    if (!noteData || !editorEl) return;
    if (typeof root.wnSyncNoteDataFromEditor === 'function') {
      root.wnSyncNoteDataFromEditor(noteData, editorEl);
    } else {
      noteData.html = editorEl.innerHTML;
      noteData.text = editorEl.innerText || editorEl.textContent || '';
    }
    if (typeof root.conNoteAutosize === 'function') {
      root.conNoteAutosize(editorEl, noteData);
    }
    if (typeof root._conMirrorSend === 'function' && noteData.id) {
      root._conMirrorSend({
        type: 'note-text',
        id: String(noteData.id),
        html: noteData.html,
        text: noteData.text,
        baseWidth: noteData.liveBaseWidth,
        baseHeight: noteData.liveBaseHeight,
        width: noteData.width || noteData.liveBaseWidth,
        height: noteData.height || noteData.liveBaseHeight,
        manualSize: !!noteData.manualSize
      });
    }
    if (typeof root.conScheduleAutoSave === 'function') {
      root.conScheduleAutoSave();
    }
  }

  function updateNotePosButton(noteEl, hasMarks) {
    if (!noteEl) return;
    var btn = noteEl.querySelector('.wn-note-mini-btn[data-action="pos-highlight"]');
    if (btn) btn.classList.toggle('pos-hl-btn-active', Boolean(hasMarks));
  }

  function clearNote(noteData, noteEl, editorEl) {
    var eng = root.PosHighlightEngine;
    if (!eng || !editorEl) return;
    eng.clearMarksFromElement(editorEl);
    if (noteData && noteData.id != null) {
      _aiCacheByNote.delete(String(noteData.id));
    }
    updateNotePosButton(noteEl, false);
    syncNoteDataAndMirror(noteData, editorEl);
  }

  function openForNote(anchorEl, noteData, noteEl, editorEl) {
    var eng = root.PosHighlightEngine;
    if (!eng || !noteData || !editorEl) return;
    var noteId = String(noteData.id || '');
    var hiddenPos = getHiddenSet(noteId);

    eng.openPopover({
      anchorEl: anchorEl,
      title: t('boardNotePosTitle', 'Note POS Highlighting'),
      source: _source,
      selectedBanks: _selectedBanks,
      hiddenPos: hiddenPos,
      counts: eng.countCategoriesInElement(editorEl),
      analyzeLabel: t('viewerPosAnalyzeNote', 'Analyze Note'),
      onSourceChange: function (src) { _source = src; },
      onBanksChange: function (banks) { _selectedBanks = banks; },
      onApplyWordbanks: async function (filenames) {
        if (!filenames || !filenames.length) {
          clearNote(noteData, noteEl, editorEl);
          return {};
        }
        var wbData = await eng.loadWordPosData(filenames, false);
        var posMap = wbData.posMap;
        var sourceMap = wbData.sourceMap;
        eng.applyClosedClassGuard(posMap, sourceMap);
        var counts = eng.applyMarksToElement(editorEl, posMap, { clearFirst: true, sourceMap: sourceMap });
        eng.setHiddenCategories(noteEl, hiddenPos);
        var total = 0;
        Object.keys(counts).forEach(function (k) { total += counts[k] || 0; });
        updateNotePosButton(noteEl, total > 0);
        syncNoteDataAndMirror(noteData, editorEl);
        return counts;
      },
      onRunAi: async function (aiOpts) {
        var txt = String(editorEl.innerText || editorEl.textContent || '').trim();
        var words = eng.extractUniqueWords(txt, { maxWords: 280 });
        if (!words.length) {
          toast(t('viewerPosNoText', 'No text available to analyze.'), true);
          return { counts: {} };
        }
        var res = await eng.classifyWordsWithAi(words, {
          contextText: txt,
          signal: aiOpts && aiOpts.signal,
          onProgress: aiOpts && aiOpts.onProgress
        });
        if (!res || !res.ok) {
          toast((res && res.error) || t('viewerPosNoModel', 'AI POS classification failed.'), true);
          return { counts: {} };
        }
        var posMap = res.posMap || {};
        var sourceMap = Object.create(null);
        Object.keys(posMap).forEach(function (w) {
          sourceMap[w] = eng.ENGLISH_CLOSED_CLASS_POS[w] ? 'lexicon' : 'AI';
        });
        var proper = eng.detectMidSentenceProperNouns(txt);
        proper.forEach(function (pw) {
          if (posMap[pw] && posMap[pw] !== 'noun') {
            posMap[pw] = 'noun';
            sourceMap[pw] = 'proper noun';
          }
        });
        if (!res.aborted && Object.keys(posMap).length > 0) {
          _aiCacheByNote.set(noteId, { text: txt, posMap: posMap });
        }
        var counts = eng.applyMarksToElement(editorEl, posMap, { clearFirst: true, sourceMap: sourceMap });
        eng.setHiddenCategories(noteEl, hiddenPos);
        var total = 0;
        Object.keys(counts).forEach(function (k) { total += counts[k] || 0; });
        if (total === 0) {
          toast('No matching POS words were returned by AI.', true);
        }
        updateNotePosButton(noteEl, total > 0);
        syncNoteDataAndMirror(noteData, editorEl);
        return { counts: counts };
      },
      onApplyBoth: async function (bothOpts) {
        var filenames = (bothOpts && bothOpts.filenames) || [];
        var wbMap = Object.create(null);
        var sourceMap = Object.create(null);
        if (filenames.length) {
          var wbData = await eng.loadWordPosData(filenames, false);
          wbMap = wbData.posMap;
          sourceMap = wbData.sourceMap;
        }
        // Protect unambiguous closed-class function words (a, many, that, when, and, ago, etc.)
        eng.applyClosedClassGuard(wbMap, sourceMap);

        // Apply wordbank + closed-class matches immediately for instant visual feedback
        var counts = eng.applyMarksToElement(editorEl, wbMap, { clearFirst: true, sourceMap: sourceMap });
        eng.setHiddenCategories(noteEl, hiddenPos);
        syncNoteDataAndMirror(noteData, editorEl);

        var txt = String(editorEl.innerText || editorEl.textContent || '').trim();
        var remaining = eng.extractUniqueWords(txt, { maxWords: 280, skipMap: wbMap });
        var mergedMap = Object.assign(Object.create(null), wbMap);

        if (remaining.length > 0 && eng.isAiEnabled()) {
          var aiRes = await eng.classifyWordsWithAi(remaining, {
            contextText: txt,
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
            toast(aiRes.error, true);
          }
        }

        // Fix mid-sentence proper nouns (e.g. "Framton") mislabeled as adjective/preposition
        var proper = eng.detectMidSentenceProperNouns(txt);
        proper.forEach(function (pw) {
          if (mergedMap[pw] && mergedMap[pw] !== 'noun') {
            mergedMap[pw] = 'noun';
            sourceMap[pw] = 'proper noun';
          }
        });
        eng.applyClosedClassGuard(mergedMap, sourceMap);

        counts = eng.applyMarksToElement(editorEl, mergedMap, { clearFirst: true, sourceMap: sourceMap });
        eng.setHiddenCategories(noteEl, hiddenPos);
        var total = 0;
        Object.keys(counts).forEach(function (k) { total += counts[k] || 0; });
        updateNotePosButton(noteEl, total > 0);
        syncNoteDataAndMirror(noteData, editorEl);
        return { counts: counts };
      },
      onError: function (err) {
        toast((err && err.message) || 'POS highlighting failed.', true);
      },
      onTogglePos: function () {
        eng.setHiddenCategories(noteEl, hiddenPos);
      },
      onSetAllPos: function () {
        eng.setHiddenCategories(noteEl, hiddenPos);
      },
      onClear: function () {
        clearNote(noteData, noteEl, editorEl);
      }
    });
  }

  root.BoardPosHighlight = {
    openForNote: openForNote,
    clearNote: clearNote
  };
})(window);
