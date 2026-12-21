/**
 * Class Management Tools — Board AI Pickers
 * On-demand local SLM (SlmService) generation for Board word pickers:
 * - con-network-body (Word Network: all categories or single category)
 * - con-trans-picker-body (Translation / IPA / Etymology)
 * - con-def-picker-body (Definitions)
 * - con-rel-picker-body (Synonyms / Antonyms)
 */
(function (global) {
  'use strict';

  var _activeGeneration = null; // { barEl, btnEl, statusEl, aborted }
  var _mountedBars = {}; // containerId -> { barEl, ... }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _getDefaultTransLang() {
    var lang = (global.i18n && typeof global.i18n.getLang === 'function')
      ? String(global.i18n.getLang() || '').toLowerCase()
      : 'en';
    if (lang === 'de') return 'german';
    if (lang === 'it') return 'italian';
    return 'french';
  }

  function _stripHtml(html) {
    if (!html) return '';
    var tmp = document.createElement('div');
    tmp.innerHTML = String(html);
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  /**
   * Collect brief board context for a node (group title, attached notes, neighbors)
   * so polysemous words get accurate AI suggestions.
   */
  function getNodeContextHint(node) {
    if (!node) return '';
    var parts = [];
    var allNodes = (typeof global.conGetNodes === 'function' ? global.conGetNodes() : global.conNodes) || [];
    var allNotes = (typeof global.conGetNotes === 'function' ? global.conGetNotes() : global.conNotes) || [];
    var allGroups = (typeof global.conGetGroups === 'function' ? global.conGetGroups() : global.conGroups) || [];
    var allEdges = (typeof global.conGetEdges === 'function' ? global.conGetEdges() : global.conEdges) || [];
    var nodeIdStr = String(node.id);

    // Group title
    for (var gIdx = 0; gIdx < allGroups.length; gIdx++) {
      var g = allGroups[gIdx];
      if (!g) continue;
      var members = Array.isArray(g.nodeIds) ? g.nodeIds : (Array.isArray(g.nodes) ? g.nodes : []);
      if (members.some(function (id) { return String(id) === nodeIdStr; })) {
        var gTitle = String(g.title || g.name || g.label || '').trim();
        if (gTitle) parts.push('Topic group: "' + gTitle + '"');
        break;
      }
    }

    // Attached note text
    for (var nIdx = 0; nIdx < allNotes.length; nIdx++) {
      var nt = allNotes[nIdx];
      if (!nt || String(nt.nodeId) !== nodeIdStr) continue;
      var txt = (nt.text || _stripHtml(nt.html) || '').replace(/\s+/g, ' ').trim();
      if (txt) {
        parts.push('Note: "' + txt.slice(0, 140) + '"');
        break;
      }
    }

    // Connected neighbor words
    var neighborIds = new Set();
    allEdges.forEach(function (e) {
      if (!e) return;
      var fromId = e.a != null ? e.a : e.from;
      var toId = e.b != null ? e.b : e.to;
      if (String(fromId) === nodeIdStr) neighborIds.add(String(toId));
      else if (String(toId) === nodeIdStr) neighborIds.add(String(fromId));
    });
    if (neighborIds.size > 0) {
      var neighbors = [];
      allNodes.forEach(function (n) {
        if (!n || !neighborIds.has(String(n.id))) return;
        var lbl = (n.baseWord || (n.el && n.el.textContent) || '').replace(/\s+/g, ' ').trim();
        if (lbl && neighbors.length < 6) neighbors.push(lbl);
      });
      if (neighbors.length > 0) {
        parts.push('Connected words: ' + neighbors.join(', '));
      }
    }

    return parts.join('; ');
  }

  function _normalizeWordList(arr, excludeSet, maxCount) {
    var out = [];
    var seen = new Set(excludeSet || []);
    if (!Array.isArray(arr)) return out;
    for (var i = 0; i < arr.length; i++) {
      var raw = arr[i];
      var s = typeof raw === 'string' ? raw.trim() : (raw && (raw.word || raw.term || raw.text) ? String(raw.word || raw.term || raw.text).trim() : '');
      if (!s) continue;
      var key = s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
      if (maxCount && out.length >= maxCount) break;
    }
    return out;
  }

  function _setBarStatus(bar, text, state) {
    if (!bar || !bar.statusEl) return;
    bar.statusEl.textContent = text || '';
    bar.statusEl.className = 'con-ai-status' + (state ? ' is-' + state : '');
    if (bar.modelBtn) {
      bar.modelBtn.style.display = state === 'no-model' ? '' : 'none';
    }
  }

  function _setBarBusy(bar, busy) {
    if (!bar || !bar.btnEl) return;
    bar.btnEl.classList.toggle('is-busy', !!busy);
    var labelEl = bar.btnEl.querySelector('.con-ai-gen-label');
    if (labelEl) {
      labelEl.textContent = busy
        ? _t('conAiStopBtn', 'Stop')
        : _t('conAiGenerateBtn', 'Generate with AI');
    }
  }

  function abortActive() {
    if (_activeGeneration) {
      _activeGeneration.aborted = true;
      _setBarBusy(_activeGeneration.bar, false);
      if (_activeGeneration.bar && _activeGeneration.bar.statusEl &&
          _activeGeneration.bar.statusEl.classList.contains('is-loading')) {
        _setBarStatus(_activeGeneration.bar, '', '');
      }
      _activeGeneration = null;
    }
    if (global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }
  }

  function _isAiBoardEnabled() {
    return !global.DevFeatures || global.DevFeatures.isEnabled('aiBoard');
  }

  function _extractVocabLinesFromText(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    var lines = rawText.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var fallbackItems = [];
    var currentItem = null;
    var BLACKLIST_KEYS = new Set([
      'title', 'width', 'height', 'style', 'border', 'color', 'background',
      'margin', 'padding', 'font', 'type', 'version', 'task', 'database',
      'system', 'user', 'assistant', 'role', 'status', 'error', 'warning',
      'note', 'notes', 'instruction', 'instructions', 'rule', 'rules',
      'schema', 'format', 'code', 'class', 'id', 'count', 'level', 'model',
      'table', 'column', 'columns', 'row', 'rows', 'property', 'properties',
      'key', 'keys', 'value', 'values', 'target', 'view', 'size',
      'english', 'german', 'french', 'italian', 'spanish', 'portuguese', 'russian', 'chinese', 'japanese', 'latin',
      'examplesentence', 'sentence', 'sentences', 'translation', 'translations', 'equivalent',
      'topic', 'theme', 'concept', 'concepts', 'definition', 'definitions', 'meaning',
      'synonym', 'synonyms', 'antonym', 'antonyms', 'hypernym', 'hyponym', 'partofspeech'
    ]);
    lines.forEach(function (line) {
      var kvMatch = line.match(/^(?:[-*•\d.]+\s*)?([a-zA-Z_]+)\s*[:=-]\s*(.+)$/);
      if (kvMatch) {
        var k = kvMatch[1].toLowerCase().trim();
        var v = kvMatch[2].replace(/^["']|["']$/g, '').trim();
        if (k === 'word' || k === 'term' || k === 'label') {
          var vLower = v.toLowerCase();
          if (v.length >= 2 && v.length <= 35 && v.split(/\s+/).length <= 4 && !BLACKLIST_KEYS.has(vLower) && !/example\s*sentence|illustrat|translation|equivalent/i.test(v)) {
            if (currentItem && currentItem.word) fallbackItems.push(currentItem);
            currentItem = { word: v, relation: 'related', pos: 'noun', def: '' };
          }
        } else if (k === 'relation' || k === 'link' || k === 'type') {
          if (currentItem) currentItem.relation = v;
        } else if (k === 'pos' || k === 'partofspeech') {
          if (currentItem) currentItem.pos = v;
        } else if (k === 'def' || k === 'definition') {
          if (currentItem) currentItem.def = v;
        } else if (!BLACKLIST_KEYS.has(k) && /^[A-Za-z\s'-]{2,35}$/.test(kvMatch[1].trim()) && v.length > 2) {
          var candidateWord = kvMatch[1].trim();
          var candLower = candidateWord.toLowerCase();
          if (!BLACKLIST_KEYS.has(candLower) && candidateWord.split(/\s+/).length <= 4 && !/example\s*sentence|illustrat|translation|equivalent/i.test(candidateWord)) {
            if (currentItem && currentItem.word) fallbackItems.push(currentItem);
            currentItem = { word: candidateWord, relation: 'related', pos: 'noun', def: v };
          }
        }
      } else {
        var bulletMatch = line.match(/^(?:[-*•\d.]+\s*)?([A-Za-z\s'-]{2,30})(?:\s*\(([^)]+)\))?\s*[:–-]\s*(.+)$/);
        if (bulletMatch) {
          var candWord = bulletMatch[1].trim();
          var candLower = candWord.toLowerCase();
          if (!BLACKLIST_KEYS.has(candLower) && candWord.split(/\s+/).length <= 4 && !/example\s*sentence|illustrat|translation|equivalent/i.test(candWord)) {
            if (currentItem && currentItem.word) fallbackItems.push(currentItem);
            currentItem = {
              word: candWord,
              relation: 'related',
              pos: (bulletMatch[2] || 'noun').trim(),
              def: (bulletMatch[3] || '').trim()
            };
          }
        }
      }
    });
    if (currentItem && currentItem.word) fallbackItems.push(currentItem);
    return fallbackItems.length > 0 ? fallbackItems : null;
  }

  /**
   * Mount or retrieve the reusable Light Neobrutalist AI bar in a modal body.
   */
  function mountBar(opts) {
    var container = document.getElementById(opts.containerId);
    if (!container) return null;

    var existing = _mountedBars[opts.containerId];
    if (!_isAiBoardEnabled()) {
      if (existing && existing.barEl && existing.barEl.parentNode) {
        existing.barEl.remove();
      }
      delete _mountedBars[opts.containerId];
      return null;
    }
    if (existing && existing.barEl && existing.barEl.parentNode === container) {
      existing.onGenerate = opts.onGenerate;
      existing.onSaveSelected = opts.onSaveSelected;
      if (existing.langSelect) {
        existing.langSelect.style.display = opts.showLangSelect ? '' : 'none';
      }
      if (existing.saveBtn) {
        existing.saveBtn.style.display = typeof opts.onSaveSelected === 'function' ? '' : 'none';
      }
      _setBarStatus(existing, '', '');
      _setBarBusy(existing, false);
      return existing;
    }

    var barEl = document.createElement('div');
    barEl.className = 'con-picker-ai-bar';

    var rowTop = document.createElement('div');
    rowTop.className = 'con-picker-ai-row';

    var genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.className = 'con-ai-gen-btn';
    var icon = document.createElement('img');
    icon.src = '../assets/icons/sparkles.svg';
    icon.alt = '';
    icon.className = 'btn-icon';
    var genLabel = document.createElement('span');
    genLabel.className = 'con-ai-gen-label';
    genLabel.textContent = _t('conAiGenerateBtn', 'Generate with AI');
    genBtn.appendChild(icon);
    genBtn.appendChild(genLabel);

    var langSelect = document.createElement('select');
    langSelect.className = 'con-ai-lang-select';
    langSelect.title = _t('conAiTargetLangTitle', 'Target language');
    var langOpts = [
      { value: 'english', label: 'EN' },
      { value: 'french', label: 'FR' },
      { value: 'german', label: 'DE' },
      { value: 'italian', label: 'IT' },
      { value: 'all', label: _t('conAiLangAll', 'FR + DE + IT') }
    ];
    langOpts.forEach(function (o) {
      var opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      langSelect.appendChild(opt);
    });
    langSelect.value = _getDefaultTransLang();
    langSelect.style.display = opts.showLangSelect ? '' : 'none';

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'con-ai-save-db-btn';
    saveBtn.title = _t('conAiSaveSelectedTitle', 'Save currently selected items to your vocabulary database');
    var saveIcon = document.createElement('img');
    saveIcon.src = '../assets/icons/save.svg';
    saveIcon.alt = '';
    saveIcon.className = 'btn-icon';
    var saveSpan = document.createElement('span');
    saveSpan.textContent = _t('conAiSaveToDb', 'Save to Vocab DB');
    saveBtn.appendChild(saveIcon);
    saveBtn.appendChild(saveSpan);
    if (typeof opts.onSaveSelected !== 'function') {
      saveBtn.style.display = 'none';
    }

    rowTop.appendChild(genBtn);
    rowTop.appendChild(langSelect);
    rowTop.appendChild(saveBtn);

    var statusRow = document.createElement('div');
    statusRow.className = 'con-picker-ai-status-row';
    var statusEl = document.createElement('span');
    statusEl.className = 'con-ai-status';
    statusEl.setAttribute('aria-live', 'polite');

    var modelBtn = document.createElement('button');
    modelBtn.type = 'button';
    modelBtn.className = 'con-ai-model-btn';
    modelBtn.style.display = 'none';
    modelBtn.textContent = _t('conAiChooseModel', 'Choose Model');
    modelBtn.addEventListener('click', function () {
      if (global.SlmModelModal && typeof global.SlmModelModal.open === 'function') {
        global.SlmModelModal.open();
      }
    });

    statusRow.appendChild(statusEl);
    statusRow.appendChild(modelBtn);

    barEl.appendChild(rowTop);
    barEl.appendChild(statusRow);

    if (opts.insertAfterSelector) {
      var anchor = container.querySelector(opts.insertAfterSelector);
      if (anchor && anchor.nextSibling) {
        container.insertBefore(barEl, anchor.nextSibling);
      } else {
        container.insertBefore(barEl, container.firstChild);
      }
    } else {
      container.insertBefore(barEl, container.firstChild);
    }

    var barObj = {
      containerId: opts.containerId,
      barEl: barEl,
      btnEl: genBtn,
      langSelect: langSelect,
      saveBtn: saveBtn,
      statusEl: statusEl,
      modelBtn: modelBtn,
      onGenerate: opts.onGenerate,
      onSaveSelected: opts.onSaveSelected
    };
    _mountedBars[opts.containerId] = barObj;

    saveBtn.addEventListener('click', async function () {
      if (typeof barObj.onSaveSelected !== 'function') return;
      saveBtn.disabled = true;
      try {
        var saved = await barObj.onSaveSelected(barObj);
        if (saved === true) {
          _setBarStatus(barObj, _t('conAiSavedToDb', 'Saved to Vocab DB.'), 'ok');
        } else if (saved === 'empty') {
          _setBarStatus(barObj, _t('conAiNothingSelectedToSave', 'Select at least one item to save.'), '');
        }
      } finally {
        saveBtn.disabled = false;
      }
    });

    genBtn.addEventListener('click', function () {
      if (_activeGeneration && _activeGeneration.bar === barObj) {
        abortActive();
        return;
      }
      if (typeof barObj.onGenerate === 'function') {
        barObj.onGenerate(barObj);
      }
    });

    return barObj;
  }

  /**
   * Execute an SLM JSON generation request tied to a mounted AI bar.
   */
  async function runBarGeneration(bar, slmOpts) {
    if (!bar || !_isAiBoardEnabled()) return null;
    if (!global.SlmService || typeof global.SlmService.generateJson !== 'function') {
      _setBarStatus(bar, _t('conAiUnavailable', 'Local AI (SlmService) is not available.'), 'error');
      return null;
    }

    var activeModel = typeof global.SlmService.getActiveModel === 'function'
      ? global.SlmService.getActiveModel()
      : '';
    if (!activeModel) {
      _setBarStatus(bar, _t('conAiNoModel', 'No AI model selected.'), 'no-model');
      return null;
    }

    abortActive();
    var token = { bar: bar, aborted: false };
    _activeGeneration = token;
    _setBarBusy(bar, true);

    var ready = typeof global.SlmService.isReady === 'function' && global.SlmService.isReady();
    _setBarStatus(
      bar,
      ready ? _t('conAiGenerating', 'Generating suggestions...') : _t('conAiLoadingModel', 'Loading AI model...'),
      'loading'
    );

    try {
      var res = await global.SlmService.generateJson(Object.assign({
        temperature: 0.25,
        doSample: false,
        promptDownloadIfMissing: false
      }, slmOpts));

      if (token.aborted || _activeGeneration !== token) return null;
      _activeGeneration = null;
      _setBarBusy(bar, false);

      if (!res || !res.ok || !res.data) {
        if (res && !res.aborted && res.rawText) {
          var lineFallback = _extractVocabLinesFromText(res.rawText);
          if (lineFallback) return lineFallback;
        }
        var errMsg = (res && res.error) ? String(res.error) : _t('conAiFailed', 'Could not generate suggestions.');
        var isMissing = /no model|not found|download|selected/i.test(errMsg);
        _setBarStatus(bar, errMsg, isMissing ? 'no-model' : 'error');
        return null;
      }

      return res.data;
    } catch (err) {
      if (token.aborted || _activeGeneration !== token) return null;
      _activeGeneration = null;
      _setBarBusy(bar, false);
      _setBarStatus(bar, (err && err.message) || _t('conAiFailed', 'Could not generate suggestions.'), 'error');
      return null;
    }
  }

  /**
   * Generate synonyms or antonyms for con-rel-picker-body.
   */
  async function generateRelatedForPicker(bar, node, word, relation, existingWords) {
    var relLabel = relation === 'antonyms' ? 'antonyms' : 'synonyms';
    var ctxHint = getNodeContextHint(node);
    var exclude = new Set((existingWords || []).map(function (w) { return String(w).toLowerCase(); }));
    exclude.add(String(word || '').toLowerCase());

    var prompt = 'Word: "' + word + '"\n' +
      (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
      (existingWords && existingWords.length ? ('Already listed (do not repeat): ' + existingWords.join(', ') + '\n') : '') +
      'Provide 6 to 8 accurate ' + relLabel + ' for "' + word + '" in the same language as the word.\n' +
      'Return ONLY a JSON array of strings, e.g. ["word1", "word2"].';

    var data = await runBarGeneration(bar, {
      systemPrompt: 'You are a precise lexicographer and language teacher. Output only valid JSON.',
      userPrompt: prompt,
      expectObject: false,
      maxNewTokens: 180
    });
    if (!data) return [];

    var arr = Array.isArray(data) ? data : (Array.isArray(data[relLabel]) ? data[relLabel] : []);
    var items = _normalizeWordList(arr, exclude, 10);
    _setBarStatus(
      bar,
      items.length
        ? _t('conAiAddedCount', 'Added {n} AI suggestions').replace('{n}', String(items.length))
        : _t('conAiNoNewItems', 'No new suggestions found.'),
      items.length ? 'ok' : ''
    );
    return items;
  }

  /**
   * Generate concise definitions for con-def-picker-body.
   */
  async function generateDefinitionsForPicker(bar, node, word, existingChoices) {
    var ctxHint = getNodeContextHint(node);
    var existingTexts = (existingChoices || []).map(function (c) { return String(c.text || '').toLowerCase(); });

    var prompt = 'Word: "' + word + '"\n' +
      (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
      'Provide 2 to 3 clear, concise learner-friendly definitions of "' + word + '".\n' +
      'Return ONLY a JSON array of objects with keys "pos" (part of speech, e.g. "noun", "verb", "adj") and "definition" (short clear meaning).\n' +
      'Example: [{"pos":"noun","definition":"..."}]';

    var data = await runBarGeneration(bar, {
      systemPrompt: 'You are a concise dictionary editor for students. Output only valid JSON.',
      userPrompt: prompt,
      expectObject: false,
      maxNewTokens: 280
    });
    if (!data) return [];

    var arr = Array.isArray(data) ? data : (Array.isArray(data.definitions) ? data.definitions : []);
    var out = [];
    arr.forEach(function (item) {
      var pos = '';
      var def = '';
      if (typeof item === 'string') {
        def = item.trim();
      } else if (item && typeof item === 'object') {
        pos = String(item.pos || item.partOfSpeech || '').trim();
        def = String(item.definition || item.def || item.meaning || item.text || '').trim();
      }
      if (!def) return;
      var norm = def.toLowerCase();
      if (existingTexts.indexOf(norm) !== -1) return;
      existingTexts.push(norm);
      out.push({
        label: pos ? (pos + ' · AI') : 'AI',
        text: def,
        isAi: true
      });
    });

    _setBarStatus(
      bar,
      out.length
        ? _t('conAiAddedCount', 'Added {n} AI suggestions').replace('{n}', String(out.length))
        : _t('conAiNoNewItems', 'No new suggestions found.'),
      out.length ? 'ok' : ''
    );
    return out;
  }

  /**
   * Generate translation(s), IPA, or etymology for con-trans-picker-body.
   */
  async function generateTransMetaForPicker(bar, node, word, mode, targetLang, existingChoices) {
    var ctxHint = getNodeContextHint(node);
    var existingTexts = (existingChoices || []).map(function (c) { return String(c.text || '').toLowerCase(); });
    var out = [];

    if (mode === 'ipa') {
      var ipaPrompt = 'Word: "' + word + '"\n' +
        (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
        'Provide the standard IPA phonetic transcription(s) for "' + word + '" enclosed in slashes like /.../.\n' +
        'Return ONLY a JSON array of objects: [{"label":"IPA","text":"/.../"}].';
      var ipaData = await runBarGeneration(bar, {
        systemPrompt: 'You are an expert phonetician. Output only valid JSON. If unsure, return [] rather than inventing phonetics.',
        userPrompt: ipaPrompt,
        expectObject: false,
        maxNewTokens: 140
      });
      if (!ipaData) return [];
      var ipaArr = Array.isArray(ipaData) ? ipaData : [ipaData];
      ipaArr.forEach(function (it) {
        var txt = typeof it === 'string' ? it.trim() : String((it && (it.text || it.ipa)) || '').trim();
        if (!txt) return;
        if (existingTexts.indexOf(txt.toLowerCase()) !== -1) return;
        existingTexts.push(txt.toLowerCase());
        out.push({ label: ((it && it.label) ? String(it.label) : 'IPA') + ' · AI', text: txt, isAi: true, field: 'ipa' });
      });
    } else if (mode === 'etymology') {
      var etyPrompt = 'Word: "' + word + '"\n' +
        (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
        'Provide a concise 1-sentence etymology (word origin and roots) for "' + word + '".\n' +
        'Return ONLY a JSON object: {"etymology":"..."}.';
      var etyData = await runBarGeneration(bar, {
        systemPrompt: 'You are an expert etymologist. Output only valid JSON.',
        userPrompt: etyPrompt,
        expectObject: true,
        maxNewTokens: 180
      });
      if (!etyData) return [];
      var etyTxt = typeof etyData === 'string' ? etyData.trim() : String(etyData.etymology || etyData.text || '').trim();
      if (etyTxt && existingTexts.indexOf(etyTxt.toLowerCase()) === -1) {
        out.push({ label: 'Etymology · AI', text: etyTxt, isAi: true, field: 'etymology' });
      }
    } else {
      var langMap = { english: 'English', french: 'French', german: 'German', italian: 'Italian' };
      var requestedLangs = targetLang === 'all' ? ['french', 'german', 'italian'] : [langMap[targetLang] ? targetLang : 'french'];
      var langNames = requestedLangs.map(function (k) { return langMap[k]; }).join(', ');
      var keysHint = requestedLangs.map(function (k) { return '"' + k + '": "..."'; }).join(', ');

      var trPrompt = 'Word: "' + word + '"\n' +
        (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
        'Translate "' + word + '" into ' + langNames + ' (concise word/phrase equivalents).\n' +
        'Return ONLY a JSON object with keys: {' + keysHint + '}.';

      var trData = await runBarGeneration(bar, {
        systemPrompt: 'You are a bilingual lexicographer. Output only valid JSON.',
        userPrompt: trPrompt,
        expectObject: true,
        maxNewTokens: 160
      });
      if (!trData || typeof trData !== 'object') return [];

      requestedLangs.forEach(function (k) {
        var val = trData[k] || trData[langMap[k]] || trData[langMap[k].toLowerCase()];
        var list = Array.isArray(val) ? val : (val ? [val] : []);
        list.forEach(function (v) {
          var txt = String(v || '').trim();
          if (!txt || existingTexts.indexOf(txt.toLowerCase()) !== -1) return;
          existingTexts.push(txt.toLowerCase());
          var shortTag = k === 'english' ? 'EN' : (k === 'french' ? 'FR' : (k === 'german' ? 'DE' : 'IT'));
          out.push({ label: shortTag + ' · AI', text: txt, isAi: true, field: k });
        });
      });
    }

    _setBarStatus(
      bar,
      out.length
        ? _t('conAiAddedCount', 'Added {n} AI suggestions').replace('{n}', String(out.length))
        : _t('conAiNoNewItems', 'No new suggestions found.'),
      out.length ? 'ok' : ''
    );
    return out;
  }

  /**
   * Generate all Word Network categories at once for con-network-body.
   */
  async function generateNetworkAll(bar, node, word, existingByCat) {
    var ctxHint = getNodeContextHint(node);
    var prompt = 'Word: "' + word + '"\n' +
      (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
      'Build a lexical word network for "' + word + '".\n' +
      'Return ONLY a JSON object with these keys:\n' +
      '{\n' +
      '  "synonyms": ["..."],\n' +
      '  "antonyms": ["..."],\n' +
      '  "otherForms": ["..."],\n' +
      '  "hypernym": ["..."],\n' +
      '  "hyponym": ["..."],\n' +
      '  "ipa": "/.../",\n' +
      '  "french": "...",\n' +
      '  "german": "...",\n' +
      '  "italian": "...",\n' +
      '  "etymology": "short 1-sentence origin"\n' +
      '}\n' +
      'Keep arrays to 3-5 concise items each.';

    var data = await runBarGeneration(bar, {
      systemPrompt: 'You are an expert lexicographer. Output only valid JSON. Leave fields empty ("") or [] if unsure rather than inventing facts.',
      userPrompt: prompt,
      expectObject: true,
      maxNewTokens: 640
    });
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    var result = {};
    var addedTotal = 0;
    var arrayKeys = ['synonyms', 'antonyms', 'otherForms', 'hypernym', 'hyponym'];
    var singleKeys = ['ipa', 'french', 'german', 'italian', 'etymology'];

    arrayKeys.forEach(function (k) {
      var existing = new Set((existingByCat[k] || []).map(function (w) { return String(w).toLowerCase(); }));
      existing.add(String(word || '').toLowerCase());
      var items = _normalizeWordList(Array.isArray(data[k]) ? data[k] : (data[k] ? [data[k]] : []), existing, 6);
      if (items.length) {
        result[k] = items;
        addedTotal += items.length;
      }
    });

    singleKeys.forEach(function (k) {
      var existing = new Set((existingByCat[k] || []).map(function (w) { return String(w).toLowerCase(); }));
      var raw = data[k];
      var val = Array.isArray(raw) ? String(raw[0] || '').trim() : String(raw || '').trim();
      if (val && !existing.has(val.toLowerCase())) {
        result[k] = [val];
        addedTotal += 1;
      }
    });

    _setBarStatus(
      bar,
      addedTotal
        ? _t('conAiAddedCount', 'Added {n} AI suggestions').replace('{n}', String(addedTotal))
        : _t('conAiNoNewItems', 'No new suggestions found.'),
      addedTotal ? 'ok' : ''
    );
    return result;
  }

  /**
   * Generate items for a single Word Network category row.
   */
  async function generateNetworkCategory(bar, node, word, catKey, catLabel, isSingleValue, existingWords) {
    var ctxHint = getNodeContextHint(node);
    var exclude = new Set((existingWords || []).map(function (w) { return String(w).toLowerCase(); }));
    exclude.add(String(word || '').toLowerCase());

    var prompt;
    if (isSingleValue) {
      prompt = 'Word: "' + word + '"\n' +
        (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
        'Provide the ' + catLabel + ' for "' + word + '".\n' +
        'Return ONLY a JSON array with 1 concise string: ["value"].';
    } else {
      prompt = 'Word: "' + word + '"\n' +
        (ctxHint ? ('Context: ' + ctxHint + '\n') : '') +
        (existingWords && existingWords.length ? ('Already listed (do not repeat): ' + existingWords.join(', ') + '\n') : '') +
        'Provide 4 to 6 ' + catLabel + ' for "' + word + '".\n' +
        'Return ONLY a JSON array of strings: ["word1", "word2"].';
    }

    var data = await runBarGeneration(bar, {
      systemPrompt: 'You are an expert lexicographer. Output only valid JSON.',
      userPrompt: prompt,
      expectObject: false,
      maxNewTokens: 180
    });
    if (!data) return [];

    var arr = Array.isArray(data) ? data : (Array.isArray(data[catKey]) ? data[catKey] : (data[catKey] ? [data[catKey]] : []));
    var items = _normalizeWordList(arr, exclude, isSingleValue ? 1 : 6);
    _setBarStatus(
      bar,
      items.length
        ? _t('conAiAddedCount', 'Added {n} AI suggestions').replace('{n}', String(items.length))
        : _t('conAiNoNewItems', 'No new suggestions found.'),
      items.length ? 'ok' : ''
    );
    return items;
  }

  function _mergeEntryPatch(entry, patch) {
    var arrayFields = ['synonyms', 'antonyms', 'otherForms', 'hypernym', 'hyponym', 'definition'];
    arrayFields.forEach(function (f) {
      if (!Array.isArray(patch[f]) || !patch[f].length) return;
      var cur = Array.isArray(entry[f]) ? entry[f].slice() : (entry[f] ? [entry[f]] : []);
      var seen = new Set(cur.map(function (v) { return String(v).trim().toLowerCase(); }));
      patch[f].forEach(function (v) {
        var s = String(v || '').trim();
        if (s && !seen.has(s.toLowerCase())) {
          seen.add(s.toLowerCase());
          cur.push(s);
        }
      });
      entry[f] = cur;
    });

    var scalarFields = ['ipa', 'french', 'german', 'italian', 'etymology'];
    scalarFields.forEach(function (f) {
      if (!patch[f]) return;
      var val = String(patch[f]).trim();
      if (!val) return;
      if (!entry[f] || !String(entry[f]).trim()) {
        entry[f] = val;
      }
    });
  }

  /**
   * Merge selected AI items into vocabBank and persist to a chosen customWordbanks .js file
   * (updating an existing file or creating a new one via pickCustomDbFile), with localStorage fallback.
   */
  async function persistToVocabDb(word, patch) {
    if (!word || !patch) return false;
    var bank = global.vocabBank;
    if (!Array.isArray(bank)) return false;

    var trimmedWord = String(word).trim();
    var key = trimmedWord.toLowerCase();
    if (!key) return false;

    var entry = bank.find(function (e) { return e && e.word && e.word.toLowerCase() === key; });
    if (!entry) {
      entry = { word: trimmedWord, _custom: true };
      bank.push(entry);
    }
    _mergeEntryPatch(entry, patch);

    if (global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() &&
        typeof global.pickCustomDbFile === 'function' && typeof global.conUpsertWordsInCustomFile === 'function') {
      try {
        var filename = await global.pickCustomDbFile();
        if (!filename) return false;
        await global.conUpsertWordsInCustomFile(filename, [{ word: trimmedWord, patch: patch }], { mode: 'merge' });
        if (typeof global.mdbToast === 'function') {
          global.mdbToast('"' + trimmedWord + '" saved to ' + filename);
        }
        return true;
      } catch (_) {}
    }

    if (typeof global.awGetCustomWords === 'function' && typeof global.awSaveCustomWords === 'function') {
      try {
        var custom = global.awGetCustomWords();
        if (!Array.isArray(custom)) custom = [];
        var cEntry = custom.find(function (e) { return e && e.word && e.word.toLowerCase() === key; });
        if (!cEntry) {
          cEntry = Object.assign({ word: trimmedWord, _custom: true }, JSON.parse(JSON.stringify(entry)));
          custom.push(cEntry);
        } else {
          _mergeEntryPatch(cEntry, patch);
        }
        global.awSaveCustomWords(custom);
        return true;
      } catch (_) {}
    }
    return false;
  }

  global.BoardAiPickers = {
    mountBar: mountBar,
    abortActive: abortActive,
    isSaveToDbEnabled: function () { return false; },
    persistToVocabDb: persistToVocabDb,
    generateRelatedForPicker: generateRelatedForPicker,
    generateDefinitionsForPicker: generateDefinitionsForPicker,
    generateTransMetaForPicker: generateTransMetaForPicker,
    generateNetworkAll: generateNetworkAll,
    generateNetworkCategory: generateNetworkCategory
  };

})(typeof window !== 'undefined' ? window : this);
