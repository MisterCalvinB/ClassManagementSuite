/**
 * js/manage-database/mdb-ai-prefs.js
 * Lightweight localStorage persistence for Manage Database AI model choices
 * and modal options (Batch Autofill, AI Field Picker, Verify Database / AI Check,
 * and Quick Word List Creator).
 */
(function (root) {
  'use strict';

  var KEYS = {
    modelAutofill: 'mdb_ai_model_autofill',
    modelCheck: 'mdb_ai_model_check',
    bafOptions: 'mdb_baf_options',
    fieldPicker: 'mdb_ai_fp_options',
    dbvOptions: 'mdb_dbv_options',
    qwlOptions: 'mdb_qwl_options',
    addAiOptions: 'mdb_add_ai_options',
    aiSortOptions: 'mdb_ai_sort_options'
  };

  var WORDBANK_CORE_AUTOFILL_FIELDS = Object.freeze([
    'partOfSpeech',
    'ipa',
    'definition',
    'exampleSentence',
    'synonyms',
    'antonyms',
    'level'
  ]);

  var WORDBANK_EXCLUDED_AUTOFILL_FIELDS = Object.freeze([
    'word',
    'id',
    'picture',
    'occurrences',
    'percentage',
    'percentile',
    'sourceLanguage'
  ]);

  var WORDBANK_EXCLUDED_SET = new Set(WORDBANK_EXCLUDED_AUTOFILL_FIELDS);

  function isFieldExcludedFromAutofill(typeKey, fieldKey) {
    if (!fieldKey || typeof fieldKey !== 'string') return true;
    if (fieldKey.charAt(0) === '_') return true;
    if (typeKey === 'wordbanks' && WORDBANK_EXCLUDED_SET.has(fieldKey)) return true;
    return false;
  }

  function getDefaultAutofillFields(typeKey, availableKeys) {
    var filtered = Array.isArray(availableKeys)
      ? availableKeys.filter(function (k) { return !isFieldExcludedFromAutofill(typeKey, k); })
      : null;

    if (typeKey === 'wordbanks') {
      if (!filtered || !filtered.length) return WORDBANK_CORE_AUTOFILL_FIELDS.slice();
      var availSet = new Set(filtered);
      var core = WORDBANK_CORE_AUTOFILL_FIELDS.filter(function (k) { return availSet.has(k); });
      return core.length ? core : WORDBANK_CORE_AUTOFILL_FIELDS.slice();
    }

    return filtered ? filtered.slice() : [];
  }

  function tr(key, fallback) {
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function safeGet(key) {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (value === undefined || value === null || value === '') {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, String(value));
      }
    } catch (_) {}
  }

  function readJson(key, fallback) {
    var raw = safeGet(key);
    if (!raw) return fallback;
    try {
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(key, obj) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(key, JSON.stringify(obj || {}));
    } catch (_) {}
  }

  function modelKeyForTask(task) {
    return task === 'check' ? KEYS.modelCheck : KEYS.modelAutofill;
  }

  function getModel(task) {
    var val = safeGet(modelKeyForTask(task));
    return val ? String(val).trim() : '';
  }

  function setModel(task, modelId) {
    var clean = String(modelId || '').trim();
    safeSet(modelKeyForTask(task), clean);
    return clean;
  }

  function shortModelLabel(model) {
    if (!model) return '';
    return String(model.name || model.id || '').trim();
  }

  /**
   * Populate a <select> element with available local SLM models and restore the
   * saved per-task selection. Binds a single change listener to persist updates.
   */
  async function populateModelSelect(selectEl, task) {
    if (!selectEl) return;
    var normTask = task === 'check' ? 'check' : 'autofill';
    var savedId = getModel(normTask);

    if (!selectEl.getAttribute('data-mdb-model-bound')) {
      selectEl.setAttribute('data-mdb-model-bound', normTask);
      selectEl.addEventListener('change', function () {
        setModel(normTask, selectEl.value || '');
      });
    }

    var models = [];
    var globalActiveId = '';
    if (root.SlmService && typeof root.SlmService.listAvailableModels === 'function') {
      try {
        var res = await root.SlmService.listAvailableModels();
        if (res && res.ok) {
          globalActiveId = String(res.activeModel || '').trim();
          if (Array.isArray(res.models)) {
            models = res.models.filter(function (m) {
              if (!m || !m.id) return false;
              // Include installed models; check SlmService's isInstalled flag first
              if (m.isInstalled !== undefined) return Boolean(m.isInstalled);
              if (m.installed !== undefined) return Boolean(m.installed);
              return true;
            });
          }
        }
      } catch (_) {}
    }

    if (!globalActiveId && root.SlmService && typeof root.SlmService.getActiveModel === 'function') {
      try { globalActiveId = String(root.SlmService.getActiveModel() || '').trim(); } catch (_) {}
    }

    var globalMeta = models.find(function (m) { return m.id === globalActiveId; });
    var globalName = globalMeta ? shortModelLabel(globalMeta) : (globalActiveId || '');
    var defaultLabel = tr('mdbAiModelGlobalDefault', 'Global default');
    if (globalName) defaultLabel += ' (' + globalName + ')';

    // Update options cleanly via DocumentFragment
    var frag = document.createDocumentFragment();
    var optDefault = document.createElement('option');
    optDefault.value = '';
    optDefault.textContent = defaultLabel;
    frag.appendChild(optDefault);

    var hasSavedInList = !savedId;
    for (var i = 0; i < models.length; i++) {
      var m = models[i];
      var opt = document.createElement('option');
      opt.value = m.id;
      var lbl = shortModelLabel(m);
      if (m.tier) lbl += ' [' + m.tier + ']';
      opt.textContent = lbl;
      if (m.id === savedId) hasSavedInList = true;
      frag.appendChild(opt);
    }

    if (!models.length) {
      var optInfo = document.createElement('option');
      optInfo.value = '__none__';
      optInfo.disabled = true;
      optInfo.textContent = tr('mdbAiModelNoInstalled', 'No offline models installed');
      frag.appendChild(optInfo);
    }

    if (savedId && !hasSavedInList) {
      var optSaved = document.createElement('option');
      optSaved.value = savedId;
      optSaved.textContent = savedId;
      frag.appendChild(optSaved);
    }

    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    selectEl.appendChild(frag);
    selectEl.value = savedId || '';
  }

  function getBatchAutofillOptions() {
    var data = readJson(KEYS.bafOptions, {});
    return {
      engine: data.engine === 'local' || data.engine === 'ai_only' ? data.engine : 'hybrid',
      scope: data.scope === 'all' ? 'all' : 'selected',
      overwrite: data.overwrite === 'all' ? 'all' : 'empty',
      arrayStrategy: data.arrayStrategy === 'replace' || data.arrayStrategy === 'empty_only' ? data.arrayStrategy : 'merge',
      fieldsByType: (data.fieldsByType && typeof data.fieldsByType === 'object') ? data.fieldsByType : {},
      fieldFormatsByType: (data.fieldFormatsByType && typeof data.fieldFormatsByType === 'object') ? data.fieldFormatsByType : {}
    };
  }

  function saveBatchAutofillOptions(patch) {
    var cur = getBatchAutofillOptions();
    var p = patch || {};
    if (p.engine === 'hybrid' || p.engine === 'local' || p.engine === 'ai_only') cur.engine = p.engine;
    if (p.scope === 'selected' || p.scope === 'all') cur.scope = p.scope;
    if (p.overwrite === 'empty' || p.overwrite === 'all') cur.overwrite = p.overwrite;
    if (p.arrayStrategy === 'merge' || p.arrayStrategy === 'replace' || p.arrayStrategy === 'empty_only') {
      cur.arrayStrategy = p.arrayStrategy;
    }
    if (p.typeKey && Array.isArray(p.fields)) {
      cur.fieldsByType[p.typeKey] = p.fields.slice();
    }
    if (p.typeKey && p.fieldFormats && typeof p.fieldFormats === 'object') {
      cur.fieldFormatsByType[p.typeKey] = Object.assign({}, p.fieldFormats);
    }
    writeJson(KEYS.bafOptions, cur);
    return cur;
  }

  function getFieldPickerFields(typeKey) {
    if (!typeKey) return null;
    var data = readJson(KEYS.fieldPicker, {});
    var map = (data.selectedFieldsByType && typeof data.selectedFieldsByType === 'object') ? data.selectedFieldsByType : {};
    return Array.isArray(map[typeKey]) ? map[typeKey].slice() : null;
  }

  function saveFieldPickerFields(typeKey, fieldKeys) {
    if (!typeKey || !Array.isArray(fieldKeys)) return;
    var data = readJson(KEYS.fieldPicker, {});
    if (!data.selectedFieldsByType || typeof data.selectedFieldsByType !== 'object') {
      data.selectedFieldsByType = {};
    }
    data.selectedFieldsByType[typeKey] = fieldKeys.slice();
    writeJson(KEYS.fieldPicker, data);
  }

  function getDbvOptions() {
    var data = readJson(KEYS.dbvOptions, {});
    return {
      includeAi: Boolean(data.includeAi),
      status: typeof data.status === 'string' && data.status ? data.status : 'pending',
      severity: typeof data.severity === 'string' && data.severity ? data.severity : 'all',
      category: typeof data.category === 'string' && data.category ? data.category : 'all'
    };
  }

  function saveDbvOptions(patch) {
    var cur = getDbvOptions();
    var p = patch || {};
    if (typeof p.includeAi === 'boolean') cur.includeAi = p.includeAi;
    if (typeof p.status === 'string' && p.status) cur.status = p.status;
    if (typeof p.severity === 'string' && p.severity) cur.severity = p.severity;
    if (typeof p.category === 'string' && p.category) cur.category = p.category;
    writeJson(KEYS.dbvOptions, cur);
    return cur;
  }

  function getQuickWordListOptions() {
    var data = readJson(KEYS.qwlOptions, {});
    return {
      targetMode: data.targetMode === 'existing' ? 'existing' : 'new',
      sourceLanguage: typeof data.sourceLanguage === 'string' && data.sourceLanguage ? data.sourceLanguage : 'en',
      level: typeof data.level === 'string' ? data.level : '',
      theme: typeof data.theme === 'string' ? data.theme : '',
      keywords: typeof data.keywords === 'string' ? data.keywords : '',
      skipDuplicates: data.skipDuplicates === undefined ? true : Boolean(data.skipDuplicates),
      runAiAutofill: Boolean(data.runAiAutofill),
      autofillFields: Array.isArray(data.autofillFields)
        ? data.autofillFields.filter(function (k) { return !isFieldExcludedFromAutofill('wordbanks', k); })
        : null,
      separator: typeof data.separator === 'string' && data.separator ? data.separator : 'auto',
      customSeparator: typeof data.customSeparator === 'string' ? data.customSeparator : ''
    };
  }

  function saveQuickWordListOptions(patch) {
    var cur = getQuickWordListOptions();
    var p = patch || {};
    if (p.targetMode === 'new' || p.targetMode === 'existing') cur.targetMode = p.targetMode;
    if (typeof p.sourceLanguage === 'string' && p.sourceLanguage) cur.sourceLanguage = p.sourceLanguage;
    if (typeof p.level === 'string') cur.level = p.level;
    if (typeof p.theme === 'string') cur.theme = p.theme;
    if (typeof p.keywords === 'string') cur.keywords = p.keywords;
    if (typeof p.skipDuplicates === 'boolean') cur.skipDuplicates = p.skipDuplicates;
    if (typeof p.runAiAutofill === 'boolean') cur.runAiAutofill = p.runAiAutofill;
    if (p.autofillFields === null) {
      cur.autofillFields = null;
    } else if (Array.isArray(p.autofillFields)) {
      cur.autofillFields = p.autofillFields.filter(function (k) {
        return !isFieldExcludedFromAutofill('wordbanks', k);
      });
    }
    if (typeof p.separator === 'string' && p.separator) cur.separator = p.separator;
    if (typeof p.customSeparator === 'string') cur.customSeparator = p.customSeparator;
    writeJson(KEYS.qwlOptions, cur);
    return cur;
  }

  function getAddModalAiFields(typeKey) {
    if (!typeKey) return null;
    var data = readJson(KEYS.addAiOptions, {});
    var map = (data.fieldsByType && typeof data.fieldsByType === 'object') ? data.fieldsByType : {};
    if (!Array.isArray(map[typeKey])) return null;
    return map[typeKey].filter(function (k) { return !isFieldExcludedFromAutofill(typeKey, k); });
  }

  function saveAddModalAiFields(typeKey, fieldKeys) {
    if (!typeKey || !Array.isArray(fieldKeys)) return;
    var data = readJson(KEYS.addAiOptions, {});
    if (!data.fieldsByType || typeof data.fieldsByType !== 'object') {
      data.fieldsByType = {};
    }
    data.fieldsByType[typeKey] = fieldKeys.filter(function (k) {
      return !isFieldExcludedFromAutofill(typeKey, k);
    });
    writeJson(KEYS.addAiOptions, data);
  }

  function getAiSortOptions() {
    var d = readJson(KEYS.aiSortOptions, {});
    return {
      mode: (d.mode === 'keywords' || d.mode === 'both') ? d.mode : 'themes',
      scope: (d.scope === 'selected' || d.scope === 'all') ? d.scope : 'display',
      engine: d.engine === 'heuristic' ? 'heuristic' : 'ai',
      maxGroups: (Number(d.maxGroups) >= 3 && Number(d.maxGroups) <= 20) ? Math.round(Number(d.maxGroups)) : 8,
      allowMultiGroup: Boolean(d.allowMultiGroup),
      targetField: (d.targetField === 'theme' || d.targetField === 'keywords' || d.targetField === 'both') ? d.targetField : 'auto',
      applyMode: d.applyMode === 'replace' ? 'replace' : 'merge',
      modelId: typeof d.modelId === 'string' ? d.modelId : ''
    };
  }

  function saveAiSortOptions(patch) {
    var cur = getAiSortOptions();
    var p = patch || {};
    if (p.mode === 'themes' || p.mode === 'keywords' || p.mode === 'both') cur.mode = p.mode;
    if (p.scope === 'selected' || p.scope === 'display' || p.scope === 'all') cur.scope = p.scope;
    if (p.engine === 'ai' || p.engine === 'heuristic') cur.engine = p.engine;
    if (p.maxGroups !== undefined) {
      var n = parseInt(p.maxGroups, 10);
      if (Number.isFinite(n)) cur.maxGroups = Math.max(3, Math.min(20, n));
    }
    if (typeof p.allowMultiGroup === 'boolean') cur.allowMultiGroup = p.allowMultiGroup;
    if (p.targetField === 'auto' || p.targetField === 'theme' || p.targetField === 'keywords' || p.targetField === 'both') {
      cur.targetField = p.targetField;
    }
    if (p.applyMode === 'merge' || p.applyMode === 'replace') cur.applyMode = p.applyMode;
    if (typeof p.modelId === 'string') cur.modelId = p.modelId;
    writeJson(KEYS.aiSortOptions, cur);
    return cur;
  }

  root.MdbAiPrefs = {
    KEYS: KEYS,
    WORDBANK_CORE_AUTOFILL_FIELDS: WORDBANK_CORE_AUTOFILL_FIELDS,
    WORDBANK_EXCLUDED_AUTOFILL_FIELDS: WORDBANK_EXCLUDED_AUTOFILL_FIELDS,
    isFieldExcludedFromAutofill: isFieldExcludedFromAutofill,
    getDefaultAutofillFields: getDefaultAutofillFields,
    getModel: getModel,
    setModel: setModel,
    populateModelSelect: populateModelSelect,
    getBatchAutofillOptions: getBatchAutofillOptions,
    saveBatchAutofillOptions: saveBatchAutofillOptions,
    getFieldPickerFields: getFieldPickerFields,
    saveFieldPickerFields: saveFieldPickerFields,
    getDbvOptions: getDbvOptions,
    saveDbvOptions: saveDbvOptions,
    getQuickWordListOptions: getQuickWordListOptions,
    saveQuickWordListOptions: saveQuickWordListOptions,
    getAddModalAiFields: getAddModalAiFields,
    saveAddModalAiFields: saveAddModalAiFields,
    getAiSortOptions: getAiSortOptions,
    saveAiSortOptions: saveAiSortOptions
  };
})(typeof window !== 'undefined' ? window : globalThis);
