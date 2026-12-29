/**
 * js/manage-database/quick-word-list-modal.js
 * Quick Word List Creator modal for Manage Database (wordbanks).
 * Lets teachers paste/type words (newlines, commas, semicolons), preview
 * parsed & deduplicated items, apply shared metadata, target a new or
 * existing wordbank file, and optionally run AI Autofill immediately.
 */
(function (root) {
  'use strict';

  var PREVIEW_CHIP_CAP = 60;
  var _previewTimer = null;
  var _bound = false;

  function $(id) { return document.getElementById(id); }

  function bridge() { return root.MdbQuickWordListBridge || null; }
  function prefs() { return root.MdbAiPrefs || null; }

  function tr(key, fallback) {
    try {
      var b = bridge();
      if (b && typeof b.t === 'function') {
        var r = b.t(key);
        if (r && r !== key) return r;
      }
      if (root.i18n && typeof root.i18n.t === 'function') {
        var r2 = root.i18n.t(key);
        if (r2 && r2 !== key) return r2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function trFmt(key, vars, fallback) {
    var s = tr(key, fallback || key);
    if (!vars || typeof vars !== 'object') return s;
    Object.keys(vars).forEach(function (k) {
      s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
    });
    return s;
  }

  function toast(msg, isErr) {
    var b = bridge();
    if (b && typeof b.showToast === 'function') b.showToast(msg, Boolean(isErr));
    else if (typeof root.showToast === 'function') root.showToast(msg, Boolean(isErr));
  }

  /**
   * Split raw text using MdbWordListParser according to the selected separator.
   */
  function getSelectedSeparator() {
    var sel = $('qwl-separator');
    var sep = (sel && sel.value) ? sel.value : 'auto';
    var customEl = $('qwl-custom-sep');
    var customSep = customEl ? customEl.value : '';
    return { separator: sep, customSeparator: customSep };
  }

  function syncCustomSeparatorUi() {
    var sel = $('qwl-separator');
    var customEl = $('qwl-custom-sep');
    if (customEl) {
      customEl.classList.toggle('hidden', !sel || sel.value !== 'custom');
    }
  }

  function parseWords(rawText, options) {
    var parser = root.MdbWordListParser;
    if (parser && typeof parser.parseWords === 'function') {
      return parser.parseWords(rawText, options || getSelectedSeparator()).words;
    }
    var text = String(rawText || '');
    if (!text.trim()) return [];
    var parts = text.split(/[\r\n,;]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var item = String(parts[i] || '')
        .replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (item) out.push(item);
    }
    return out;
  }

  function parseTagList(raw) {
    return parseWords(raw, { separator: 'auto' });
  }

  function getExistingWordSet(targetFile) {
    var set = new Set();
    if (!targetFile || !Array.isArray(targetFile.records)) return set;
    for (var i = 0; i < targetFile.records.length; i++) {
      var rec = targetFile.records[i];
      if (rec && rec.word) {
        set.add(String(rec.word).trim().toLowerCase());
      }
    }
    return set;
  }

  function getLoadedWordbankFiles() {
    var b = bridge();
    if (!b || !b.S || b.S.typeKey !== 'wordbanks' || !Array.isArray(b.S.files)) return [];
    return b.S.files.map(function (f, idx) { return { file: f, index: idx }; })
      .filter(function (entry) { return entry.file && entry.file.status === 'loaded'; });
  }

  function getSelectedTargetMode() {
    var checked = document.querySelector('input[name="qwl-target-mode"]:checked');
    return (checked && checked.value === 'existing') ? 'existing' : 'new';
  }

  function getSelectedExistingFileIndex() {
    var sel = $('qwl-existing-file');
    if (!sel || sel.value === '') return -1;
    var n = Number(sel.value);
    return isNaN(n) ? -1 : n;
  }

  function syncTargetModeUi() {
    var mode = getSelectedTargetMode();
    var newWrap = $('qwl-new-file-wrap');
    var extWrap = $('qwl-existing-file-wrap');
    var submitLbl = $('qwl-submit-btn-label');
    if (newWrap) newWrap.classList.toggle('hidden', mode !== 'new');
    if (extWrap) extWrap.classList.toggle('hidden', mode !== 'existing');
    if (submitLbl) {
      submitLbl.textContent = mode === 'existing'
        ? tr('mdbQwlAddBtn', 'Add Words')
        : tr('mdbQwlCreateBtn', 'Create Word List');
    }
    var aiWrap = $('qwl-ai-options-wrap');
    var aiCb = $('qwl-run-ai-cb');
    if (aiWrap && aiCb) {
      aiWrap.classList.toggle('hidden', !aiCb.checked);
    }
    schedulePreview();
  }

  var FALLBACK_CORE_FIELDS = [
    'partOfSpeech',
    'ipa',
    'definition',
    'exampleSentence',
    'synonyms',
    'antonyms',
    'level'
  ];

  function getEligibleAutofillFields() {
    var b = bridge();
    var p = prefs();
    var schema = (b && b.S && Array.isArray(b.S.schema) && b.S.schema.length)
      ? b.S.schema
      : (b && typeof b.getDefaultSchema === 'function' ? b.getDefaultSchema('wordbanks') : []);

    var out = [];
    var seen = new Set();
    for (var i = 0; i < schema.length; i++) {
      var f = schema[i];
      if (!f || !f.key) continue;
      if (seen.has(f.key)) continue;
      var excluded = p && typeof p.isFieldExcludedFromAutofill === 'function'
        ? p.isFieldExcludedFromAutofill('wordbanks', f.key)
        : (f.key === 'word' || f.key.charAt(0) === '_');
      if (excluded) continue;
      seen.add(f.key);
      out.push({
        key: f.key,
        label: f.customLabel || f.key.replace(/([A-Z])/g, ' $1').replace(/^./, function (c) { return c.toUpperCase(); })
      });
    }
    return out;
  }

  function getCoreFieldSet(availableKeys) {
    var p = prefs();
    if (p && typeof p.getDefaultAutofillFields === 'function') {
      return new Set(p.getDefaultAutofillFields('wordbanks', availableKeys));
    }
    return new Set(FALLBACK_CORE_FIELDS);
  }

  function getSelectedAutofillFields() {
    var listEl = $('qwl-ai-fields-list');
    if (!listEl) return [];
    var cbs = listEl.querySelectorAll('input[type="checkbox"].qwl-ai-field-cb:checked');
    var out = [];
    for (var i = 0; i < cbs.length; i++) {
      if (cbs[i].value) out.push(cbs[i].value);
    }
    return out;
  }

  function renderAutofillFields(overrideSelected) {
    var listEl = $('qwl-ai-fields-list');
    if (!listEl) return;
    var fields = getEligibleAutofillFields();
    var availKeys = fields.map(function (f) { return f.key; });
    var coreSet = getCoreFieldSet(availKeys);

    var selectedSet = null;
    if (Array.isArray(overrideSelected)) {
      selectedSet = new Set(overrideSelected);
    } else {
      var p = prefs();
      var saved = p ? p.getQuickWordListOptions() : null;
      if (saved && Array.isArray(saved.autofillFields)) {
        selectedSet = new Set(saved.autofillFields);
      } else {
        selectedSet = coreSet;
      }
    }

    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var lbl = document.createElement('label');
      lbl.className = 'qwl-ai-field-chip' + (coreSet.has(f.key) ? ' is-core' : '');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'qwl-ai-field-cb';
      cb.value = f.key;
      cb.checked = selectedSet.has(f.key);
      var span = document.createElement('span');
      span.textContent = f.label;
      lbl.appendChild(cb);
      lbl.appendChild(span);
      frag.appendChild(lbl);
    }
    listEl.appendChild(frag);
  }

  function setAutofillFieldPreset(preset) {
    var fields = getEligibleAutofillFields();
    var availKeys = fields.map(function (f) { return f.key; });
    var target = [];
    if (preset === 'core') {
      target = Array.from(getCoreFieldSet(availKeys));
    } else if (preset === 'all') {
      target = availKeys;
    } else if (preset === 'none') {
      target = [];
    }
    renderAutofillFields(target);
    persistCurrentOptions();
  }

  function persistCurrentOptions() {
    var p = prefs();
    if (!p || typeof p.saveQuickWordListOptions !== 'function') return;
    var sepOpts = getSelectedSeparator();
    var patch = {
      targetMode: getSelectedTargetMode(),
      sourceLanguage: ($('qwl-source-lang') && $('qwl-source-lang').value) || 'en',
      level: ($('qwl-level') && $('qwl-level').value) || '',
      theme: ($('qwl-theme') && $('qwl-theme').value) || '',
      keywords: ($('qwl-keywords') && $('qwl-keywords').value) || '',
      skipDuplicates: Boolean($('qwl-skip-dupes-cb') && $('qwl-skip-dupes-cb').checked),
      runAiAutofill: Boolean($('qwl-run-ai-cb') && $('qwl-run-ai-cb').checked),
      separator: sepOpts.separator,
      customSeparator: sepOpts.customSeparator
    };
    if ($('qwl-ai-fields-list') && $('qwl-ai-fields-list').querySelector('.qwl-ai-field-cb')) {
      patch.autofillFields = getSelectedAutofillFields();
    }
    p.saveQuickWordListOptions(patch);
  }

  function computeAnalysis() {
    var raw = ($('qwl-words-input') && $('qwl-words-input').value) || '';
    var skipDupes = Boolean($('qwl-skip-dupes-cb') && $('qwl-skip-dupes-cb').checked);
    var parsed = parseWords(raw);
    var mode = getSelectedTargetMode();
    var existingSet = new Set();
    if (mode === 'existing') {
      var b = bridge();
      var fi = getSelectedExistingFileIndex();
      if (b && b.S && b.S.files && b.S.files[fi]) {
        existingSet = getExistingWordSet(b.S.files[fi]);
      }
    }

    var seen = new Set();
    var items = [];
    var newWords = [];
    var dupeCount = 0;
    for (var i = 0; i < parsed.length; i++) {
      var w = parsed[i];
      var key = w.toLowerCase();
      var isDupe = seen.has(key) || existingSet.has(key);
      if (isDupe) dupeCount++;
      seen.add(key);
      var willSkip = isDupe && skipDupes;
      if (!willSkip) newWords.push(w);
      items.push({ word: w, isDupe: isDupe, willSkip: willSkip });
    }
    return {
      total: parsed.length,
      dupeCount: dupeCount,
      items: items,
      newWords: newWords
    };
  }

  function renderPreview() {
    var countEl = $('qwl-preview-count');
    var chipsEl = $('qwl-preview-chips');
    var submitBtn = $('qwl-submit-btn');
    var analysis = computeAnalysis();

    if (countEl) {
      var txt = trFmt('mdbQwlPreviewCount', { n: analysis.newWords.length }, '{n} word(s) ready');
      if (analysis.dupeCount > 0) {
        txt += ' · ' + trFmt('mdbQwlDupeCount', { n: analysis.dupeCount }, '{n} duplicate(s)');
      }
      countEl.textContent = txt;
    }

    if (submitBtn) {
      submitBtn.disabled = analysis.newWords.length === 0;
    }

    if (!chipsEl) return;
    while (chipsEl.firstChild) chipsEl.removeChild(chipsEl.firstChild);
    if (!analysis.items.length) return;

    var frag = document.createDocumentFragment();
    var cap = Math.min(analysis.items.length, PREVIEW_CHIP_CAP);
    for (var i = 0; i < cap; i++) {
      var it = analysis.items[i];
      var span = document.createElement('span');
      span.className = 'qwl-chip' + (it.isDupe ? (it.willSkip ? ' is-dupe-skip' : ' is-dupe') : '');
      span.textContent = it.word;
      frag.appendChild(span);
    }
    if (analysis.items.length > cap) {
      var more = document.createElement('span');
      more.className = 'qwl-chip qwl-chip-more';
      more.textContent = '+' + (analysis.items.length - cap);
      frag.appendChild(more);
    }
    chipsEl.appendChild(frag);
  }

  function schedulePreview() {
    if (_previewTimer) clearTimeout(_previewTimer);
    _previewTimer = setTimeout(renderPreview, 60);
  }

  function populateExistingFileSelect() {
    var sel = $('qwl-existing-file');
    if (!sel) return;
    var loaded = getLoadedWordbankFiles();
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < loaded.length; i++) {
      var opt = document.createElement('option');
      opt.value = String(loaded[i].index);
      opt.textContent = loaded[i].file.name + ' (' + ((loaded[i].file.records && loaded[i].file.records.length) || 0) + ')';
      frag.appendChild(opt);
    }
    sel.appendChild(frag);
    return loaded.length;
  }

  function syncAiVisibility() {
    var runAiLabel = $('qwl-run-ai-label');
    var aiWrap = $('qwl-ai-options-wrap');
    var aiEnabled = !(root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function')
      || root.DevFeatures.isEnabled('aiDocumentWordbank');
    if (runAiLabel) runAiLabel.classList.toggle('hidden', !aiEnabled);
    if (!aiEnabled && aiWrap) aiWrap.classList.add('hidden');
  }

  function open() {
    bindEvents();
    var bg = $('qwl-modal-bg');
    var b = bridge();
    if (!bg || !b || !b.S) return;
    if (b.S.typeKey !== 'wordbanks') {
      toast(tr('mdbQwlWordbanksOnly', 'Quick Word List is available for Word Banks.'), true);
      return;
    }

    var errEl = $('qwl-err');
    if (errEl) errEl.textContent = '';

    var loadedCount = populateExistingFileSelect();
    var p = prefs();
    var saved = p ? p.getQuickWordListOptions() : {
      targetMode: 'new',
      sourceLanguage: 'en',
      level: '',
      theme: '',
      keywords: '',
      skipDuplicates: true,
      runAiAutofill: false
    };

    var useExisting = saved.targetMode === 'existing' && loadedCount > 0;
    var rNew = $('qwl-mode-new');
    var rExt = $('qwl-mode-existing');
    if (rExt) rExt.disabled = loadedCount === 0;
    if (rNew) rNew.checked = !useExisting;
    if (rExt) rExt.checked = useExisting;

    if ($('qwl-source-lang')) $('qwl-source-lang').value = saved.sourceLanguage || 'en';
    if ($('qwl-level')) $('qwl-level').value = saved.level || '';
    if ($('qwl-theme')) $('qwl-theme').value = saved.theme || '';
    if ($('qwl-keywords')) $('qwl-keywords').value = saved.keywords || '';
    if ($('qwl-skip-dupes-cb')) $('qwl-skip-dupes-cb').checked = saved.skipDuplicates !== false;
    if ($('qwl-run-ai-cb')) $('qwl-run-ai-cb').checked = Boolean(saved.runAiAutofill);
    if ($('qwl-separator')) $('qwl-separator').value = saved.separator || 'auto';
    if ($('qwl-custom-sep')) $('qwl-custom-sep').value = saved.customSeparator || '';
    setUrlStatus('', false);
    syncCustomSeparatorUi();

    var aiModelSel = $('qwl-ai-model-select');
    if (aiModelSel && p && typeof p.populateModelSelect === 'function') {
      p.populateModelSelect(aiModelSel, 'autofill');
    }

    syncAiVisibility();
    renderAutofillFields();
    syncTargetModeUi();
    renderPreview();
    bg.classList.remove('hidden');

    setTimeout(function () {
      var mode = getSelectedTargetMode();
      var focusEl = mode === 'new' ? $('qwl-new-file-name') : $('qwl-words-input');
      if (focusEl && !focusEl.value) focusEl.focus();
      else if ($('qwl-words-input')) $('qwl-words-input').focus();
    }, 60);
  }

  function close() {
    var bg = $('qwl-modal-bg');
    if (bg) bg.classList.add('hidden');
  }

  function buildWordRecord(word, meta) {
    var rec = {
      word: word,
      sourceLanguage: meta.sourceLanguage || 'en'
    };
    if (meta.level) rec.level = meta.level;
    if (meta.theme.length) rec.theme = meta.theme.slice();
    if (meta.keywords.length) rec.keywords = meta.keywords.slice();
    var b = bridge();
    if (b && typeof b.ensureWordbankRecordId === 'function') {
      b.ensureWordbankRecordId(rec);
    }
    return rec;
  }

  async function submit() {
    var b = bridge();
    if (!b || !b.S) return;
    var errEl = $('qwl-err');
    if (errEl) errEl.textContent = '';

    var analysis = computeAnalysis();
    if (!analysis.newWords.length) {
      if (errEl) errEl.textContent = tr('mdbQwlErrNoWords', 'Please enter at least one word.');
      return;
    }

    var mode = getSelectedTargetMode();
    var meta = {
      sourceLanguage: ($('qwl-source-lang') && $('qwl-source-lang').value) || 'en',
      level: ($('qwl-level') && $('qwl-level').value) || '',
      theme: parseTagList(($('qwl-theme') && $('qwl-theme').value) || ''),
      keywords: parseTagList(($('qwl-keywords') && $('qwl-keywords').value) || '')
    };
    var runAiAfter = Boolean($('qwl-run-ai-cb') && $('qwl-run-ai-cb').checked)
      && (!(root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function')
        || root.DevFeatures.isEnabled('aiDocumentWordbank'));
    var chosenModelId = ($('qwl-ai-model-select') && $('qwl-ai-model-select').value)
      || (prefs() ? prefs().getModel('autofill') : '')
      || '';
    var chosenFields = runAiAfter ? getSelectedAutofillFields() : [];
    if (runAiAfter && chosenFields.length === 0) {
      if (errEl) errEl.textContent = tr('mdbQwlErrNoAiFields', 'Select at least one field for AI Autofill, or uncheck Run AI Autofill.');
      return;
    }

    persistCurrentOptions();

    var submitBtn = $('qwl-submit-btn');
    if (submitBtn) submitBtn.disabled = true;

    try {
      var targetFi = -1;
      var targetFile = null;
      var addedRecords = [];
      var targetItems = [];

      if (mode === 'new') {
        var nameInput = $('qwl-new-file-name');
        var name = nameInput ? nameInput.value.trim() : '';
        if (!name) {
          if (errEl) errEl.textContent = tr('mdbQwlErrNoFileName', 'Please enter a file name.');
          return;
        }
        if (!name.toLowerCase().endsWith('.js')) name += '.js';

        var existingNames = new Set((b.S.files || []).map(function (f) { return String(f.name || '').toLowerCase(); }));
        if (existingNames.has(name.toLowerCase())) {
          if (errEl) errEl.textContent = tr('mdbQwlErrFileExists', 'A file with this name already exists.');
          return;
        }

        addedRecords = analysis.newWords.map(function (w) { return buildWordRecord(w, meta); });
        var def = b.getTypeDef('wordbanks');
        var varName = (b.VAR_NAME_DEFAULTS && b.VAR_NAME_DEFAULTS.wordbanks) || 'wordBank';
        var content = b.buildJsContent(varName, addedRecords, 'wordbanks');
        var saveRes = await b.Desktop.saveText(def.target, name, content);
        if (!saveRes || !saveRes.ok) {
          if (errEl) errEl.textContent = (saveRes && saveRes.error) || tr('mdbErrFailedCreate', 'Failed to create file.');
          return;
        }

        targetFile = { name: name, varName: varName, records: addedRecords, status: 'loaded', size: 0 };
        b.S.files.push(targetFile);
        targetFi = b.S.files.length - 1;
        if (b._gsc && b._gsc.wordbanks) {
          b._gsc.wordbanks[name] = { records: addedRecords, varName: varName };
        }
        b.S.counts.wordbanks = b.S.files.length;
        if (typeof b.updateSidebarCount === 'function') b.updateSidebarCount('wordbanks');
        if (typeof b.broadcastDatabaseChange === 'function') b.broadcastDatabaseChange('wordbanks', name, 'create');

        for (var i = 0; i < addedRecords.length; i++) {
          targetItems.push({ fi: targetFi, ri: i, file: targetFile, rec: addedRecords[i] });
        }
      } else {
        targetFi = getSelectedExistingFileIndex();
        targetFile = b.S.files[targetFi];
        if (!targetFile || !Array.isArray(targetFile.records)) {
          if (errEl) errEl.textContent = tr('mdbQwlErrNoFileName', 'Please choose an existing file.');
          return;
        }
        var startIdx = targetFile.records.length;
        addedRecords = analysis.newWords.map(function (w) { return buildWordRecord(w, meta); });
        for (var j = 0; j < addedRecords.length; j++) {
          targetFile.records.push(addedRecords[j]);
          targetItems.push({ fi: targetFi, ri: startIdx + j, file: targetFile, rec: addedRecords[j] });
        }
        if (typeof b.saveFile === 'function') {
          await b.saveFile(targetFi);
        }
      }

      if (typeof b.renderAll === 'function') b.renderAll();

      if ($('qwl-words-input')) $('qwl-words-input').value = '';
      if ($('qwl-new-file-name')) $('qwl-new-file-name').value = '';
      close();

      toast(trFmt('mdbQwlCreatedToast', { n: addedRecords.length, file: targetFile.name }, 'Added {n} word(s) to {file}.'));

      if (runAiAfter && targetItems.length > 0 && root.MdbAi && typeof root.MdbAi.runBatchAutofill === 'function') {
        var fieldsToFill = chosenFields.length ? chosenFields : FALLBACK_CORE_FIELDS.slice();
        var res = await root.MdbAi.runBatchAutofill(targetItems, fieldsToFill, 'hybrid', {
          overwriteMode: 'empty',
          arrayStrategy: 'merge',
          modelId: chosenModelId || undefined
        });
        if (res && !res.alreadyRunning) {
          if (typeof b.renderAll === 'function') b.renderAll();
        }
      }
    } catch (err) {
      if (errEl) errEl.textContent = (err && err.message) ? err.message : String(err);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function setUrlStatus(msg, isErr) {
    var el = $('qwl-url-status');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      el.classList.remove('is-err');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
    el.classList.toggle('is-err', Boolean(isErr));
  }

  async function fetchFromWebsite() {
    var parser = root.MdbWordListParser;
    var urlInput = $('qwl-url-input');
    var fetchBtn = $('qwl-fetch-url-btn');
    var wordsEl = $('qwl-words-input');
    if (!parser || !urlInput || !wordsEl) return;

    var rawUrl = urlInput.value.trim();
    if (!rawUrl) {
      setUrlStatus(tr('mdbUrlErrEmpty', 'Please enter a website URL.'), true);
      urlInput.focus();
      return;
    }

    if (fetchBtn) fetchBtn.disabled = true;
    setUrlStatus(tr('mdbUrlFetching', 'Reading website HTML...'), false);

    try {
      var res = await parser.fetchWebsiteWords(rawUrl, { minLength: 2, dedupe: true });
      if (!res || !res.ok) {
        var errMsg = (res && res.errorKey) ? tr(res.errorKey, res.error) : ((res && res.error) || tr('mdbUrlErrFetch', 'Failed to read website.'));
        setUrlStatus(errMsg, true);
        return;
      }

      var sepOpts = getSelectedSeparator();
      var joined = parser.joinWords(res.words, sepOpts.separator, sepOpts.customSeparator);
      var existing = wordsEl.value.trim();
      var glue = sepOpts.separator === 'space' ? ' '
        : sepOpts.separator === 'comma' ? ', '
          : sepOpts.separator === 'semicolon' ? '; '
            : (sepOpts.separator === 'custom' && sepOpts.customSeparator) ? sepOpts.customSeparator
              : '\n';
      wordsEl.value = existing ? (existing + glue + joined) : joined;
      renderPreview();

      var statusMsg = trFmt('mdbUrlFetchedOk', { n: res.uniqueCount }, 'Extracted {n} unique word(s) from page.');
      if (res.title) statusMsg += ' (' + res.title + ')';
      setUrlStatus(statusMsg, false);
    } catch (err) {
      setUrlStatus((err && err.message) ? err.message : String(err), true);
    } finally {
      if (fetchBtn) fetchBtn.disabled = false;
    }
  }

  function bindEvents() {
    if (_bound) return;
    var bg = $('qwl-modal-bg');
    if (!bg) return;
    _bound = true;

    bg.addEventListener('click', function (ev) {
      if (ev.target === bg) close();
    });

    var closeBtn = $('qwl-close-btn');
    var cancelBtn = $('qwl-cancel-btn');
    var submitBtn = $('qwl-submit-btn');
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (cancelBtn) cancelBtn.addEventListener('click', close);
    if (submitBtn) submitBtn.addEventListener('click', submit);

    var rNew = $('qwl-mode-new');
    var rExt = $('qwl-mode-existing');
    if (rNew) rNew.addEventListener('change', function () { persistCurrentOptions(); syncTargetModeUi(); });
    if (rExt) rExt.addEventListener('change', function () { persistCurrentOptions(); syncTargetModeUi(); });

    var extSel = $('qwl-existing-file');
    if (extSel) extSel.addEventListener('change', schedulePreview);

    var wordsEl = $('qwl-words-input');
    if (wordsEl) wordsEl.addEventListener('input', schedulePreview);

    var sepSel = $('qwl-separator');
    if (sepSel) sepSel.addEventListener('change', function () {
      syncCustomSeparatorUi();
      persistCurrentOptions();
      schedulePreview();
      if (sepSel.value === 'custom' && $('qwl-custom-sep')) $('qwl-custom-sep').focus();
    });
    var customSepEl = $('qwl-custom-sep');
    if (customSepEl) customSepEl.addEventListener('input', function () {
      persistCurrentOptions();
      schedulePreview();
    });

    var fetchBtn = $('qwl-fetch-url-btn');
    if (fetchBtn) fetchBtn.addEventListener('click', fetchFromWebsite);
    var urlInput = $('qwl-url-input');
    if (urlInput) urlInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        fetchFromWebsite();
      }
    });

    var aiFieldsList = $('qwl-ai-fields-list');
    if (aiFieldsList) {
      aiFieldsList.addEventListener('change', function (ev) {
        if (ev.target && ev.target.classList && ev.target.classList.contains('qwl-ai-field-cb')) {
          persistCurrentOptions();
        }
      });
    }
    var aiCoreBtn = $('qwl-ai-fields-core-btn');
    if (aiCoreBtn) aiCoreBtn.addEventListener('click', function () { setAutofillFieldPreset('core'); });
    var aiAllBtn = $('qwl-ai-fields-all-btn');
    if (aiAllBtn) aiAllBtn.addEventListener('click', function () { setAutofillFieldPreset('all'); });
    var aiNoneBtn = $('qwl-ai-fields-none-btn');
    if (aiNoneBtn) aiNoneBtn.addEventListener('click', function () { setAutofillFieldPreset('none'); });

    ['qwl-source-lang', 'qwl-level', 'qwl-theme', 'qwl-keywords', 'qwl-skip-dupes-cb', 'qwl-run-ai-cb'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('change', function () {
        persistCurrentOptions();
        if (id === 'qwl-run-ai-cb') syncTargetModeUi();
        if (id === 'qwl-skip-dupes-cb') schedulePreview();
      });
    });
  }

  root.MdbQuickWordList = {
    open: open,
    close: close,
    parseWords: parseWords
  };
})(typeof window !== 'undefined' ? window : globalThis);
