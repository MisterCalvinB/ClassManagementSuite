/**
 * Class Management Tools — Board AI Suggestions for Unknown Words
 *
 * Provides clickable AI spelling/word correction suggestions (backed by SlmService)
 * for unknown words (words not found in vocabBank / custom databases) in:
 *   1. Node right-click context menu (#con-ctx-menu)
 *   2. Note right-click word metadata popup (#wn-sp-wordmeta)
 *   3. "Words Not in Database" modal (#unknown-words-overlay)
 *
 * Gated behind the `aiBoard` DevFeatures flag.
 */
(function (global) {
  'use strict';

  var Board = global.Board = global.Board || {};
  var _cache = new Map();
  var _nodeReqSeq = 0;
  var _noteReqSeq = 0;
  var _batchReqSeq = 0;
  var _batchRunning = false;
  var _activeNodeTarget = null;
  var _activeNoteTarget = null;
  var _activeBatchSection = 'constellation';
  var _activeBatchWords = [];

  function _t(key, fallback, vars) {
    var out = fallback || key;
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      var val = window.i18n.t(key);
      if (val && val !== key) out = val;
    }
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function _getUiLangName() {
    var code = 'en';
    try {
      if (window.i18n && typeof window.i18n.getLang === 'function') {
        code = String(window.i18n.getLang() || 'en').toLowerCase().slice(0, 2);
      } else if (window.i18n && window.i18n.currentLang) {
        code = String(window.i18n.currentLang).toLowerCase().slice(0, 2);
      }
    } catch (_) {}
    var map = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
    return map[code] || 'English';
  }

  function isEnabled() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('aiBoard');
    }
    return false;
  }

  function _isAiAvailable() {
    return !!(global.SlmService && (
      typeof global.SlmService.generateJson === 'function' ||
      typeof global.SlmService.generateText === 'function'
    ));
  }

  function _escapeRegExp(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function _isPlainWordNode(node) {
    if (!node) return false;
    if (node.isTimer || node.isImage || node.isPdf || node.isVideo || node.isSound || node.isAudio) return false;
    if (node.mediaType || node.pdfPage != null || node.attachment) return false;
    var word = String(node.baseWord || (node.el && (node.el.dataset.baseWord || node.el.textContent)) || '').trim();
    if (!word || !/[a-zA-Z\u00C0-\u024F]/.test(word)) return false;
    if (word.length > 60 || /[\r\n]/.test(word)) return false;
    return true;
  }

  function _normalizeSuggestionsList(rawList, originalWord) {
    var seen = new Set();
    var out = [];
    var origLower = String(originalWord || '').trim().toLowerCase();
    (rawList || []).forEach(function (entry) {
      var s = String(entry || '')
        .replace(/^[-*\u2022\d.)\s]+/, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .trim();
      if (!s) return;
      var key = s.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(s);
    });
    // Put non-identical corrections first, cap at 5
    out.sort(function (a, b) {
      var aSame = a.toLowerCase() === origLower ? 1 : 0;
      var bSame = b.toLowerCase() === origLower ? 1 : 0;
      return aSame - bSame;
    });
    return out.slice(0, 5);
  }

  function _extractListFromResponse(res, rawWord) {
    if (res && res.ok && Array.isArray(res.data)) {
      return _normalizeSuggestionsList(res.data, rawWord);
    }
    var txt = (res && (res.rawText || res.text)) ? String(res.rawText || res.text) : '';
    if (!txt) return [];
    var arrMatch = txt.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        var parsed = JSON.parse(arrMatch[0]);
        if (Array.isArray(parsed)) return _normalizeSuggestionsList(parsed, rawWord);
      } catch (_) {}
    }
    return _normalizeSuggestionsList(txt.split(/[\r\n,;]+/), rawWord);
  }

  async function fetchSuggestions(rawWord, opts) {
    opts = opts || {};
    var word = String(rawWord || '').trim();
    if (!word) return { ok: false, suggestions: [], reason: 'empty' };
    if (!isEnabled()) return { ok: false, suggestions: [], reason: 'disabled' };
    if (!_isAiAvailable()) return { ok: false, suggestions: [], reason: 'no-model' };

    var langName = _getUiLangName();
    var cleanWord = String(word || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
    if (!cleanWord) return { ok: true, suggestions: [] };

    var cacheKey = langName + ':' + cleanWord.toLowerCase();
    if (!opts.skipCache && _cache.has(cacheKey)) {
      return { ok: true, suggestions: _cache.get(cacheKey).slice(), cached: true };
    }

    var systemPrompt = 'You are a concise spelling correction assistant for ' + langName + ' vocabulary. ' +
      'Given a word that may be misspelled or mistyped, return ONLY a JSON array of up to 5 most likely intended valid words, ' +
      'ordered from most likely to least likely. If the word is already valid or unrecognizable, return []. Do not include explanations.';
    var userPrompt = 'Word:\n"""\n' + cleanWord + '\n"""\nSuggest likely spelling corrections as a JSON array of strings:';

    var suggestions = [];
    if (typeof global.SlmService.generateJson === 'function') {
      var jsonRes = await global.SlmService.generateJson({
        systemPrompt: systemPrompt,
        userPrompt: userPrompt,
        expectObject: false,
        maxNewTokens: 120,
        temperature: 0.2,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== false
      });
      if (jsonRes && jsonRes.ok === false && jsonRes.reason === 'cancelled') {
        return { ok: false, suggestions: [], reason: 'cancelled' };
      }
      suggestions = _extractListFromResponse(jsonRes, word);
    } else {
      var textRes = await global.SlmService.generateText({
        systemPrompt: systemPrompt,
        userPrompt: userPrompt,
        maxNewTokens: 120,
        temperature: 0.2,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== false
      });
      if (textRes && textRes.ok === false && textRes.reason === 'cancelled') {
        return { ok: false, suggestions: [], reason: 'cancelled' };
      }
      suggestions = _extractListFromResponse(textRes, word);
    }

    if (suggestions.length > 0) {
      _cache.set(cacheKey, suggestions.slice());
    }
    return { ok: true, suggestions: suggestions };
  }

  function _renderChips(container, suggestions, onPick) {
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    suggestions.forEach(function (word) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'board-ai-suggest-chip';
      btn.textContent = word;
      btn.title = word;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (typeof onPick === 'function') onPick(word);
      });
      container.appendChild(btn);
    });
  }

  function _setStatus(el, text, isError) {
    if (!el) return;
    el.textContent = text || '';
    el.style.display = text ? '' : 'none';
    el.classList.toggle('is-error', !!isError);
  }

  function _clearEl(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function _matchCase(original, replacement) {
    var orig = String(original || '');
    var rep = String(replacement || '');
    if (!orig || !rep) return rep;
    if (orig === orig.toUpperCase() && orig.length > 1) return rep.toUpperCase();
    if (orig[0] === orig[0].toUpperCase() && orig.slice(1) === orig.slice(1).toLowerCase()) {
      return rep[0].toUpperCase() + rep.slice(1);
    }
    return rep;
  }

  function _replaceWordInString(text, oldWord, newWord) {
    var src = String(text || '');
    if (!src || !oldWord) return { text: src, count: 0 };
    var rx = new RegExp('(^|[^\\w\\u00C0-\\u024F\u2019\'])(' + _escapeRegExp(oldWord) + ')(?=$|[^\\w\\u00C0-\\u024F\u2019\'])', 'gi');
    var count = 0;
    var updated = src.replace(rx, function (_, prefix, matched) {
      count++;
      return prefix + _matchCase(matched, newWord);
    });
    return { text: updated, count: count };
  }

  function _replaceWordInTextNodes(rootEl, oldWord, newWord, firstOnly) {
    if (!rootEl || !oldWord) return 0;
    var walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) nodes.push(n);
    var rx = new RegExp('(^|[^\\w\\u00C0-\\u024F\u2019\'])(' + _escapeRegExp(oldWord) + ')(?=$|[^\\w\\u00C0-\\u024F\u2019\'])', 'gi');
    var total = 0;
    for (var i = 0; i < nodes.length; i++) {
      var tn = nodes[i];
      var val = tn.nodeValue;
      if (!val) continue;
      var replacedCount = 0;
      var nextVal = val.replace(rx, function (full, prefix, matched) {
        if (firstOnly && total > 0) return full;
        replacedCount++;
        total++;
        return prefix + _matchCase(matched, newWord);
      });
      if (replacedCount > 0) {
        tn.nodeValue = nextVal;
        if (firstOnly && total > 0) break;
      }
    }
    return total;
  }

  function _syncNoteDataFromEditor(noteData, noteEl, editor) {
    if (!noteData || !editor) return;
    if (editor.tagName === 'TEXTAREA') {
      noteData.text = editor.value;
    } else {
      noteData.text = editor.innerText || editor.textContent || '';
      noteData.html = editor.innerHTML;
    }
    try {
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (_) {}
    if (typeof window.conSaveAutosave === 'function') {
      try { window.conSaveAutosave(); } catch (_) {}
    }
    if (typeof window.conScheduleBroadcast === 'function') {
      try { window.conScheduleBroadcast(); } catch (_) {}
    } else if (typeof window.conBroadcastMirror === 'function') {
      try { window.conBroadcastMirror(); } catch (_) {}
    }
  }

  async function applyToNode(nodeId, newWord) {
    var nodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var node = nodes.find(function (n) { return n && String(n.id) === String(nodeId); });
    if (!node) return false;
    var clean = String(newWord || '').trim();
    if (!clean) return false;

    if (typeof window.conApplyNodeTextEdit === 'function') {
      await window.conApplyNodeTextEdit(node, clean, { forceRenderOnNoChange: true });
    } else {
      if (typeof window.conPushUndo === 'function') window.conPushUndo();
      node.baseWord = clean;
      if (node.el) {
        node.el.dataset.baseWord = clean;
        if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(node);
        else node.el.textContent = clean;
      }
      if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
    }

    if (typeof window.conSyncCtxMenuWordUi === 'function') {
      window.conSyncCtxMenuWordUi(node);
    }
    var inputEl = document.getElementById('con-ctx-word-input');
    if (inputEl) inputEl.value = clean;
    if (typeof window.showToast === 'function') {
      window.showToast(_t('boardAiSuggestApplied', 'Replaced with "{word}".', { word: clean }));
    }
    return true;
  }

  function applyToNote(noteId, oldWord, newWord, savedRange) {
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
    var noteData = allNotes.find(function (nd) { return nd && String(nd.id) === String(noteId); });
    var noteEl = (typeof window.wnGetNoteElementById === 'function')
      ? window.wnGetNoteElementById(noteId)
      : document.querySelector('.con-word-note[data-id="' + noteId + '"], .ta-word-note[data-id="' + noteId + '"]');
    if (!noteEl) return false;
    var editor = noteEl.querySelector('.wn-note-editor, textarea');
    if (!editor) return false;

    var clean = String(newWord || '').trim();
    if (!clean) return false;

    if (typeof window.conPushUndo === 'function') window.conPushUndo();

    var replaced = false;
    if (editor.tagName === 'TEXTAREA') {
      var start = editor.selectionStart;
      var end = editor.selectionEnd;
      if (typeof start === 'number' && typeof end === 'number' && end > start) {
        var selTxt = editor.value.slice(start, end);
        if (selTxt.toLowerCase() === String(oldWord || '').toLowerCase()) {
          editor.value = editor.value.slice(0, start) + _matchCase(selTxt, clean) + editor.value.slice(end);
          replaced = true;
        }
      }
      if (!replaced) {
        var repRes = _replaceWordInString(editor.value, oldWord, clean);
        if (repRes.count > 0) {
          editor.value = repRes.text;
          replaced = true;
        }
      }
    } else {
      if (savedRange && editor.contains(savedRange.commonAncestorContainer) && !savedRange.collapsed) {
        var rangeTxt = savedRange.toString().trim();
        if (rangeTxt.toLowerCase() === String(oldWord || '').toLowerCase()) {
          try {
            savedRange.deleteContents();
            savedRange.insertNode(document.createTextNode(_matchCase(rangeTxt, clean)));
            replaced = true;
          } catch (_) {}
        }
      }
      if (!replaced) {
        replaced = _replaceWordInTextNodes(editor, oldWord, clean, true) > 0;
      }
    }

    if (!replaced) return false;

    _syncNoteDataFromEditor(noteData, noteEl, editor);

    var wordEl = document.getElementById('wn-sp-wordmeta-word');
    if (wordEl) wordEl.textContent = clean;
    if (typeof window.showToast === 'function') {
      window.showToast(_t('boardAiSuggestApplied', 'Replaced with "{word}".', { word: clean }));
    }
    var row = document.getElementById('wn-sp-ai-suggest-row');
    if (row) row.style.display = 'none';
    var btn = document.getElementById('wn-sp-ai-suggest-btn');
    if (btn) btn.style.display = 'none';
    return true;
  }

  function replaceWordAcrossBoard(oldWord, newWord, section) {
    var cleanNew = String(newWord || '').trim();
    var targetOld = String(oldWord || '').trim();
    if (!targetOld || !cleanNew) return 0;

    if (typeof window.conPushUndo === 'function') window.conPushUndo();
    var totalReplaced = 0;

    if (section === 'textanalysis') {
      var lines = (typeof window.taGetLines === 'function') ? window.taGetLines() : [];
      var lowerOld = targetOld.toLowerCase();
      (lines || []).forEach(function (line) {
        (line || []).forEach(function (tok) {
          if (tok && String(tok.text || '').toLowerCase() === lowerOld) {
            tok.text = _matchCase(tok.text, cleanNew);
            if (tok.el) tok.el.textContent = tok.text;
            totalReplaced++;
          }
        });
      });
    } else {
      var nodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
      var lower = targetOld.toLowerCase();
      nodes.forEach(function (n) {
        if (!n) return;
        var w = String(n.baseWord || (n.el && (n.el.dataset.baseWord || n.el.textContent)) || '').trim();
        if (w.toLowerCase() === lower) {
          var nextW = _matchCase(w, cleanNew);
          n.baseWord = nextW;
          if (n.el) {
            n.el.dataset.baseWord = nextW;
            if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(n);
            else n.el.textContent = nextW;
          }
          totalReplaced++;
        }
      });

      var notes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
      notes.forEach(function (nd) {
        if (!nd) return;
        var noteEl = (typeof window.wnGetNoteElementById === 'function')
          ? window.wnGetNoteElementById(nd.id)
          : document.querySelector('.con-word-note[data-id="' + nd.id + '"], .ta-word-note[data-id="' + nd.id + '"]');
        var editor = noteEl && noteEl.querySelector('.wn-note-editor, textarea');
        if (editor) {
          if (editor.tagName === 'TEXTAREA') {
            var res = _replaceWordInString(editor.value, targetOld, cleanNew);
            if (res.count > 0) {
              editor.value = res.text;
              _syncNoteDataFromEditor(nd, noteEl, editor);
              totalReplaced += res.count;
            }
          } else {
            var cnt = _replaceWordInTextNodes(editor, targetOld, cleanNew, false);
            if (cnt > 0) {
              _syncNoteDataFromEditor(nd, noteEl, editor);
              totalReplaced += cnt;
            }
          }
        } else if (typeof nd.text === 'string' && nd.text) {
          var res2 = _replaceWordInString(nd.text, targetOld, cleanNew);
          if (res2.count > 0) {
            nd.text = res2.text;
            if (typeof nd.html === 'string') {
              nd.html = _replaceWordInString(nd.html, targetOld, cleanNew).text;
            }
            totalReplaced += res2.count;
          }
        }
      });

      if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
      if (typeof window.conSaveAutosave === 'function') {
        try { window.conSaveAutosave(); } catch (_) {}
      }
      if (typeof window.conBroadcastMirror === 'function') {
        try { window.conBroadcastMirror(); } catch (_) {}
      }
    }

    // Update modal textarea list in-place
    _activeBatchWords = _activeBatchWords.filter(function (w) {
      return String(w || '').toLowerCase() !== targetOld.toLowerCase();
    });
    var ta = document.getElementById('unknown-words-text');
    if (ta) ta.value = _activeBatchWords.join('\n');

    if (typeof window.showToast === 'function') {
      window.showToast(_t('boardAiSuggestAppliedCount', 'Replaced {count} occurrence(s) with "{word}".', {
        count: totalReplaced,
        word: cleanNew
      }));
    }
    return totalReplaced;
  }

  // ── 1. Node Context Menu Integration ─────────────────────────────────────

  function syncNodeCtxUi(node, isUnknownWord) {
    var wrap = document.getElementById('con-ctx-ai-suggest-wrap');
    var btn = document.getElementById('con-ctx-ai-suggest-btn');
    var status = document.getElementById('con-ctx-ai-suggest-status');
    var chips = document.getElementById('con-ctx-ai-suggest-chips');
    if (!wrap || !btn) return;

    _nodeReqSeq++;
    _clearEl(chips);
    _setStatus(status, '', false);
    btn.disabled = false;

    var show = !!(isEnabled() && isUnknownWord && _isPlainWordNode(node));
    wrap.style.display = show ? '' : 'none';
    if (show) {
      var word = String(node.baseWord || (node.el && (node.el.dataset.baseWord || node.el.textContent)) || '').trim();
      _activeNodeTarget = { id: node.id, word: word };
    } else {
      _activeNodeTarget = null;
    }
  }

  async function runForNodeCtx() {
    if (!isEnabled() || !_activeNodeTarget) return;
    var target = _activeNodeTarget;
    var seq = ++_nodeReqSeq;
    var btn = document.getElementById('con-ctx-ai-suggest-btn');
    var status = document.getElementById('con-ctx-ai-suggest-status');
    var chips = document.getElementById('con-ctx-ai-suggest-chips');

    _clearEl(chips);
    if (!_isAiAvailable()) {
      _setStatus(status, _t('boardAiSuggestNoModel', 'No local AI model available.'), true);
      return;
    }

    if (btn) btn.disabled = true;
    _setStatus(status, _t('boardAiSuggestLoading', 'Thinking...'), false);
    try {
      var res = await fetchSuggestions(target.word, { promptDownloadIfMissing: true });
      if (seq !== _nodeReqSeq) return;
      if (res && res.suggestions && res.suggestions.length > 0) {
        _setStatus(status, '', false);
        _renderChips(chips, res.suggestions, function (picked) {
          applyToNode(target.id, picked);
        });
      } else if (res && res.reason === 'no-model') {
        _setStatus(status, _t('boardAiSuggestNoModel', 'No local AI model available.'), true);
      } else {
        _setStatus(status, _t('boardAiSuggestEmpty', 'No suggestions found.'), false);
      }
    } catch (_) {
      if (seq !== _nodeReqSeq) return;
      _setStatus(status, _t('boardAiSuggestError', 'Could not generate AI suggestions.'), true);
    } finally {
      if (seq === _nodeReqSeq && btn) btn.disabled = false;
    }
  }

  // ── 2. Note Word Metadata Popup Integration ──────────────────────────────

  function syncNoteWordMetaUi(meta, activeNote, savedRange) {
    var btn = document.getElementById('wn-sp-ai-suggest-btn');
    var row = document.getElementById('wn-sp-ai-suggest-row');
    var status = document.getElementById('wn-sp-ai-suggest-status');
    var chips = document.getElementById('wn-sp-ai-suggest-chips');
    if (!btn || !row) return;

    _noteReqSeq++;
    _clearEl(chips);
    _setStatus(status, '', false);
    btn.disabled = false;
    row.style.display = 'none';

    var word = meta ? String(meta.lookupWord || meta.word || '').trim() : '';
    var show = !!(isEnabled() && meta && !meta.entry && activeNote && word && /[a-zA-Z\u00C0-\u024F]/.test(word));
    btn.style.display = show ? 'inline-flex' : 'none';
    if (show) {
      var clonedRange = null;
      try {
        if (savedRange && typeof savedRange.cloneRange === 'function') clonedRange = savedRange.cloneRange();
      } catch (_) {}
      _activeNoteTarget = { noteId: activeNote.id, word: word, range: clonedRange };
    } else {
      _activeNoteTarget = null;
    }
  }

  async function runForNoteWordMeta() {
    if (!isEnabled() || !_activeNoteTarget) return;
    var target = _activeNoteTarget;
    var seq = ++_noteReqSeq;
    var btn = document.getElementById('wn-sp-ai-suggest-btn');
    var row = document.getElementById('wn-sp-ai-suggest-row');
    var status = document.getElementById('wn-sp-ai-suggest-status');
    var chips = document.getElementById('wn-sp-ai-suggest-chips');

    if (row) row.style.display = '';
    _clearEl(chips);
    if (!_isAiAvailable()) {
      _setStatus(status, _t('boardAiSuggestNoModel', 'No local AI model available.'), true);
      return;
    }

    if (btn) btn.disabled = true;
    _setStatus(status, _t('boardAiSuggestLoading', 'Thinking...'), false);
    try {
      var res = await fetchSuggestions(target.word, { promptDownloadIfMissing: true });
      if (seq !== _noteReqSeq) return;
      if (res && res.suggestions && res.suggestions.length > 0) {
        _setStatus(status, '', false);
        _renderChips(chips, res.suggestions, function (picked) {
          applyToNote(target.noteId, target.word, picked, target.range);
        });
      } else if (res && res.reason === 'no-model') {
        _setStatus(status, _t('boardAiSuggestNoModel', 'No local AI model available.'), true);
      } else {
        _setStatus(status, _t('boardAiSuggestEmpty', 'No suggestions found.'), false);
      }
    } catch (_) {
      if (seq !== _noteReqSeq) return;
      _setStatus(status, _t('boardAiSuggestError', 'Could not generate AI suggestions.'), true);
    } finally {
      if (seq === _noteReqSeq && btn) btn.disabled = false;
    }
  }

  // ── 3. Unknown Words Modal (Batch) Integration ───────────────────────────

  function syncUnknownWordsModal(section, unknownWords) {
    _batchReqSeq++;
    _batchRunning = false;
    _activeBatchSection = section || 'constellation';
    _activeBatchWords = Array.isArray(unknownWords) ? unknownWords.slice() : [];

    var btn = document.getElementById('unknown-words-ai-suggest-btn');
    var panel = document.getElementById('unknown-words-ai-panel');
    var list = document.getElementById('unknown-words-ai-list');
    var status = document.getElementById('unknown-words-ai-status');
    var cancelBtn = document.getElementById('unknown-words-ai-cancel-btn');

    if (panel) panel.style.display = 'none';
    _clearEl(list);
    _setStatus(status, '', false);
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (btn) {
      btn.disabled = _activeBatchWords.length === 0;
      btn.style.display = isEnabled() ? 'inline-flex' : 'none';
    }
  }

  function cancelBatch() {
    _batchReqSeq++;
    _batchRunning = false;
    var cancelBtn = document.getElementById('unknown-words-ai-cancel-btn');
    var runBtn = document.getElementById('unknown-words-ai-suggest-btn');
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (runBtn) runBtn.disabled = _activeBatchWords.length === 0;
  }

  function _appendBatchRow(listEl, originalWord, suggestions) {
    if (!listEl) return;
    var row = document.createElement('div');
    row.className = 'unknown-ai-row';

    var wordLabel = document.createElement('span');
    wordLabel.className = 'unknown-ai-word';
    wordLabel.textContent = originalWord;
    wordLabel.title = _t('boardAiSuggestOriginalLabel', 'Original word');
    row.appendChild(wordLabel);

    var chipsWrap = document.createElement('div');
    chipsWrap.className = 'board-ai-suggest-chips';
    if (suggestions && suggestions.length > 0) {
      _renderChips(chipsWrap, suggestions, function (picked) {
        replaceWordAcrossBoard(originalWord, picked, _activeBatchSection);
        row.remove();
      });
    } else {
      var none = document.createElement('span');
      none.className = 'board-ai-suggest-status';
      none.textContent = _t('boardAiSuggestEmpty', 'No suggestions found.');
      chipsWrap.appendChild(none);
    }
    row.appendChild(chipsWrap);
    listEl.appendChild(row);
  }

  async function runBatchForUnknownWords() {
    if (!isEnabled()) return;
    var panel = document.getElementById('unknown-words-ai-panel');
    var list = document.getElementById('unknown-words-ai-list');
    var status = document.getElementById('unknown-words-ai-status');
    var cancelBtn = document.getElementById('unknown-words-ai-cancel-btn');
    var runBtn = document.getElementById('unknown-words-ai-suggest-btn');

    if (panel) panel.style.display = '';
    _clearEl(list);

    var words = _activeBatchWords.slice();
    if (!words.length) {
      _setStatus(status, _t('boardAiSuggestBatchEmpty', 'No unknown words to check.'), false);
      return;
    }
    if (!_isAiAvailable()) {
      _setStatus(status, _t('boardAiSuggestNoModel', 'No local AI model available.'), true);
      return;
    }

    var seq = ++_batchReqSeq;
    _batchRunning = true;
    if (runBtn) runBtn.disabled = true;
    if (cancelBtn) cancelBtn.style.display = '';

    for (var i = 0; i < words.length; i++) {
      if (seq !== _batchReqSeq || !_batchRunning) break;
      _setStatus(status, _t('boardAiSuggestProgress', 'Checking {done} / {total}...', {
        done: i + 1,
        total: words.length
      }), false);
      try {
        var res = await fetchSuggestions(words[i], { promptDownloadIfMissing: i === 0 });
        if (seq !== _batchReqSeq || !_batchRunning) break;
        if (res && res.reason === 'cancelled') break;
        _appendBatchRow(list, words[i], res ? res.suggestions : []);
      } catch (_) {
        if (seq !== _batchReqSeq || !_batchRunning) break;
        _appendBatchRow(list, words[i], []);
      }
    }

    if (seq === _batchReqSeq) {
      _batchRunning = false;
      if (cancelBtn) cancelBtn.style.display = 'none';
      if (runBtn) runBtn.disabled = _activeBatchWords.length === 0;
      _setStatus(status, '', false);
    }
  }

  function _bindUiListeners() {
    var nodeBtn = document.getElementById('con-ctx-ai-suggest-btn');
    if (nodeBtn && !nodeBtn.dataset.aiSuggestBound) {
      nodeBtn.dataset.aiSuggestBound = '1';
      nodeBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        runForNodeCtx();
      });
    }

    var noteBtn = document.getElementById('wn-sp-ai-suggest-btn');
    if (noteBtn && !noteBtn.dataset.aiSuggestBound) {
      noteBtn.dataset.aiSuggestBound = '1';
      noteBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        runForNoteWordMeta();
      });
    }

    var modalBtn = document.getElementById('unknown-words-ai-suggest-btn');
    if (modalBtn && !modalBtn.dataset.aiSuggestBound) {
      modalBtn.dataset.aiSuggestBound = '1';
      modalBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        runBatchForUnknownWords();
      });
    }

    var cancelBtn = document.getElementById('unknown-words-ai-cancel-btn');
    if (cancelBtn && !cancelBtn.dataset.aiSuggestBound) {
      cancelBtn.dataset.aiSuggestBound = '1';
      cancelBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        cancelBatch();
      });
    }

    if (global.DevFeatures && typeof global.DevFeatures.onChange === 'function') {
      global.DevFeatures.onChange(function () {
        if (!isEnabled()) {
          var nodeWrap = document.getElementById('con-ctx-ai-suggest-wrap');
          if (nodeWrap) nodeWrap.style.display = 'none';
          var noteBtnEl = document.getElementById('wn-sp-ai-suggest-btn');
          if (noteBtnEl) noteBtnEl.style.display = 'none';
          var noteRow = document.getElementById('wn-sp-ai-suggest-row');
          if (noteRow) noteRow.style.display = 'none';
          var modalBtnEl = document.getElementById('unknown-words-ai-suggest-btn');
          if (modalBtnEl) modalBtnEl.style.display = 'none';
          cancelBatch();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _bindUiListeners, { once: true });
  } else {
    _bindUiListeners();
  }

  var api = {
    isEnabled: isEnabled,
    fetchSuggestions: fetchSuggestions,
    applyToNode: applyToNode,
    applyToNote: applyToNote,
    replaceWordAcrossBoard: replaceWordAcrossBoard,
    syncNodeCtxUi: syncNodeCtxUi,
    runForNodeCtx: runForNodeCtx,
    syncNoteWordMetaUi: syncNoteWordMetaUi,
    runForNoteWordMeta: runForNoteWordMeta,
    syncUnknownWordsModal: syncUnknownWordsModal,
    runBatchForUnknownWords: runBatchForUnknownWords,
    cancelBatch: cancelBatch
  };

  Board.aiSuggestions = api;
  window.BoardAiSuggestions = global.BoardAiSuggestions = api;
})(typeof window !== 'undefined' ? window : this);
