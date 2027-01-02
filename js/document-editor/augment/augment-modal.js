/**
 * js/document-editor/augment/augment-modal.js
 * 4-mode SidePanelController modal for Word Annotations:
 * - Supports both 'tagged' (Batch Tag Mode queue) and 'scan' (full-document scan)
 * - Dynamic columns for Translation, Definition, IPA, Grammar Form
 * - Multi-field DB autofill (linked DB -> all DBs -> dictionary worker)
 * - Resilient numbered-JSON AI autofill across all requested layers
 * - Saves lexical fields to linked WordbankSchema DB + document overrides
 */
(function (global) {
  'use strict';

  const Store = () => global.DeAugmentStore;
  const Db = () => global.DeAugmentDb;

  const STOPWORDS = new Set([
    'the','and','for','are','but','not','you','all','can','had','her','was','one','our','out','day','get','has','him','his','how','its','may','new','now','old','see','two','way','who','did','let','put','say','she','too','use','that','with','have','this','will','your','from','they','know','want','been','good','much','some','time','very','when','come','here','just','like','long','make','many','more','only','over','such','take','than','them','well','were','what','into','also','back','each','even','most','then','there','these','those','would','could','should','about','after','before','being','between','other','their','where','which','while','because','through','during',
    'les','des','une','est','sur','pas','que','qui','pour','dans','par','plus','tout','avec','sont','vous','nous','elle','mais','bien','aux','ces','cet','cette','son','ses','leur','leurs','nos','vos','mon','ton','mes','tes','avoir','être','faire','dit','comme','aussi','très','sans','sous','encore','donc','car','puis','déjà','même','entre','chez','vers','après','avant','pendant',
    'der','die','das','den','dem','des','ein','eine','einen','einem','einer','und','oder','aber','nicht','von','mit','auf','für','ist','sind','war','waren','wird','werden','hat','haben','ich','sie','wir','ihr','auch','noch','nur','schon','sehr','wenn','weil','dass','nach','vor','über','unter','zwischen','durch','gegen','ohne','bei','aus','zum','zur','wie','was','wer','wo','hier','dort',
    'che','non','per','una','uno','del','della','delle','dei','degli','con','sono','era','essere','avere','come','più','molto','anche','quando','dove','qui','tutto','tutti','loro','suo','sua','suoi','sue','mio','mia','tuo','tua','nostro','vostro','questo','questa','quello','quella','tra','fra','dopo','prima','senza','sotto','sopra','gli','nel','nella','sul','sulla'
  ]);

  const FIELD_TO_LANG_NAME = {
    english: 'English',
    french: 'French',
    german: 'German',
    italian: 'Italian',
    word: 'auto'
  };

  const SP_APP_ID = 'document-editor-gloss';
  const SP_PANEL_ID = 'word-gloss';

  let _backdrop = null;
  let _sidePanel = null;
  let _rows = []; // [{ word, lower, count, status, selected, entryIndex, translation, definition, ipa, grammar }]
  let _filter = 'all';
  let _search = '';
  let _source = 'scan';
  let _activeCols = ['translation', 'definition', 'ipa', 'grammar'];
  let _abortCtrl = null;
  let _busy = false;

  function _getEl(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      const el = global.SidePanelController.getEl(id);
      if (el) return el;
    }
    return _backdrop ? _backdrop.querySelector('#' + id) : document.getElementById(id);
  }

  function _aiEnabled() {
    if (!global.DevFeatures || typeof global.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(global.DevFeatures.isEnabled('aiDocumentEditor') || global.DevFeatures.isEnabled('aiDocumentWordbank'));
  }

  function _extractPlainText() {
    const raw = (global.mdEditor && typeof global.mdEditor.getValue === 'function') ? global.mdEditor.getValue() : '';
    const stripped = Store().stripMetaFromText(raw);
    return stripped
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`[^`]*`/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[#*_~>\[\]()|]/g, ' ');
  }

  function _extractContextSnippet(plainText, word) {
    if (!plainText || !word) return '';
    const lowerText = plainText.toLowerCase();
    const target = String(word).trim().toLowerCase();
    if (!target) return '';
    const idx = lowerText.indexOf(target);
    if (idx < 0) return '';
    // Expand to nearest sentence boundary within ~140 chars each side
    const maxBefore = Math.max(0, idx - 120);
    const maxAfter = Math.min(plainText.length, idx + target.length + 120);
    let start = maxBefore;
    for (let i = idx - 1; i >= maxBefore; i--) {
      const ch = plainText[i];
      if (ch === '.' || ch === '!' || ch === '?' || ch === '\n') { start = i + 1; break; }
    }
    let end = maxAfter;
    for (let i = idx + target.length; i < maxAfter; i++) {
      const ch = plainText[i];
      if (ch === '.' || ch === '!' || ch === '?' || ch === '\n') { end = i + (ch === '\n' ? 0 : 1); break; }
    }
    return plainText.slice(start, end).replace(/\s+/g, ' ').trim().slice(0, 220);
  }

  function _makeRow(word, lower, count, context) {
    const cfg = Store().getConfig();
    const item = cfg.items[lower] || {};
    const dbHit = Db().lookupItemInActiveDb(lower);
    const dbVals = (dbHit && dbHit.values) || {};
    const vals = {};
    Store().LAYER_KEYS.forEach(k => { vals[k] = item[k] || dbVals[k] || ''; });
    const hasAllActive = _activeCols.every(k => Boolean(vals[k]));
    const status = dbHit ? (hasAllActive ? 'ok' : 'missing') : (Store().LAYER_KEYS.some(k => Boolean(item[k])) ? 'ok' : 'new');
    const hasAnyItem = Store().LAYER_KEYS.some(k => Boolean(item[k]));
    const hasAnyDb = Store().LAYER_KEYS.some(k => Boolean(dbVals[k]));
    const source = hasAnyDb ? 'db' : (hasAnyItem ? 'manual' : '');
    return Object.assign({
      word,
      lower,
      count: count || 1,
      context: String(context || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      status,
      source,
      selected: _source === 'tagged' ? true : status !== 'ok',
      entryIndex: dbHit ? dbHit.index : -1
    }, vals);
  }

  function _buildRows() {
    const plain = _extractPlainText();
    if (_source === 'tagged') {
      const q = global.DeAugmentTag ? global.DeAugmentTag.getTaggedQueue() : [];
      return q.map(it => {
        const ctx = it.context || _extractContextSnippet(plain, it.word);
        return _makeRow(it.word, it.lower, it.count || 1, ctx);
      });
    }
    const tokens = Store().tokenize(plain);
    const freq = new Map();
    tokens.forEach(tok => {
      if (tok.lower.length < 3 || /^\d+$/.test(tok.lower) || STOPWORDS.has(tok.lower)) return;
      const cur = freq.get(tok.lower);
      if (cur) cur.count++;
      else freq.set(tok.lower, { word: tok.word, lower: tok.lower, count: 1, context: _extractContextSnippet(plain, tok.word) });
    });
    const list = [];
    freq.forEach(info => list.push(_makeRow(info.word, info.lower, info.count, info.context)));
    list.sort((a, b) => {
      const rank = s => s === 'missing' ? 0 : (s === 'new' ? 1 : 2);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      if (b.count !== a.count) return b.count - a.count;
      return a.lower.localeCompare(b.lower);
    });
    return list;
  }

  function _colLabel(k) {
    const t = Store().t;
    if (k === 'translation') return t('deAugLayerTranslation', 'Translation');
    if (k === 'definition') return t('deAugLayerDefinition', 'Definition');
    if (k === 'ipa') return t('deAugLayerIpa', 'IPA');
    if (k === 'grammar') return t('deAugLayerGrammar', 'Grammar');
    return k;
  }

  function _setProgress(pct, label) {
    if (!_backdrop) return;
    const fill = _getEl('de-gloss-modal-progress-fill');
    const txt = _getEl('de-gloss-modal-progress-text');
    if (fill) {
      fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, pct)) + ')';
    }
    if (txt) txt.textContent = label || '';
  }

  function _setBusyUi(busy) {
    _busy = busy;
    const aiBtn = _getEl('de-gloss-modal-ai-btn');
    const dictBtn = _getEl('de-gloss-modal-dict-btn');
    const saveBtn = _getEl('de-gloss-modal-save');
    const modelSel = _getEl('de-gloss-modal-ai-model');
    if (aiBtn) aiBtn.disabled = busy;
    if (dictBtn) dictBtn.disabled = busy;
    if (saveBtn) saveBtn.disabled = busy;
    if (modelSel) modelSel.disabled = busy;
  }

  function _recomputeRowStatus(row) {
    if (!row) return;
    const hasAllActive = _activeCols.every(k => Boolean(String(row[k] || '').trim()));
    if (row.entryIndex >= 0) {
      row.status = hasAllActive ? 'ok' : 'missing';
    } else if (_activeCols.some(k => Boolean(String(row[k] || '').trim()))) {
      row.status = hasAllActive ? 'ok' : 'missing';
    } else {
      row.status = 'new';
    }
  }

  function _sourceBadgeHtml(source) {
    const t = Store().t;
    const esc = Store().esc;
    if (source === 'ai') return '<span class="de-aug-src-badge de-aug-src-ai"><img src="../assets/icons/sparkles.svg" alt="" />AI</span>';
    if (source === 'db') return '<span class="de-aug-src-badge de-aug-src-db">DB</span>';
    if (source === 'manual') return '<span class="de-aug-src-badge de-aug-src-manual">' + esc(t('deAugSrcManual', 'Manual')) + '</span>';
    return '<span class="de-aug-muted">-</span>';
  }

  function _patchRowInPlace(idx, row) {
    const tbody = _getEl('de-gloss-modal-tbody');
    if (!tbody || !row) return false;
    const tr = tbody.querySelector('tr[data-row-idx="' + idx + '"]');
    if (!tr) return false;
    _recomputeRowStatus(row);
    const t = Store().t;
    const pill = tr.querySelector('.de-gloss-pill');
    if (pill) {
      pill.className = 'de-gloss-pill ' + (row.status === 'new' ? 'de-gloss-pill-new' : (row.status === 'missing' ? 'de-gloss-pill-missing' : 'de-gloss-pill-ok'));
      pill.textContent = row.status === 'new' ? t('deGlossStatusNew', 'New') : (row.status === 'missing' ? t('deGlossStatusMissing', 'Missing') : t('deGlossStatusInDb', 'In DB'));
    }
    const srcCell = tr.querySelector('.de-aug-src-cell');
    if (srcCell) srcCell.innerHTML = _sourceBadgeHtml(row.source);
    const chk = tr.querySelector('.de-gloss-row-chk');
    if (chk) chk.checked = Boolean(row.selected);
    _activeCols.forEach(k => {
      const inp = tr.querySelector('.de-aug-row-inp[data-layer="' + k + '"]');
      if (inp && document.activeElement !== inp && inp.value !== (row[k] || '')) {
        inp.value = row[k] || '';
      }
    });
    return true;
  }

  function _renderTable() {
    if (!_backdrop) return;
    const thead = _getEl('de-gloss-modal-thead');
    const tbody = _getEl('de-gloss-modal-tbody');
    if (!tbody) return;
    const esc = Store().esc;
    const t = Store().t;

    if (thead) {
      thead.innerHTML = '<tr>' +
        '<th class="de-aug-chk-cell"></th>' +
        '<th class="de-aug-word-cell">' + esc(t('deGlossColWord', 'Word')) + '</th>' +
        '<th class="de-aug-count-cell">' + esc(t('deGlossColCount', 'Count')) + '</th>' +
        '<th class="de-aug-status-cell">' + esc(t('deGlossColStatus', 'Status')) + '</th>' +
        '<th class="de-aug-src-cell">' + esc(t('mdbAutofillColSource', 'Source')) + '</th>' +
        _activeCols.map(k => '<th>' + esc(_colLabel(k)) + '</th>').join('') +
        '<th class="de-aug-ctx-cell">' + esc(t('deAugColContext', 'Context')) + '</th>' +
        '</tr>';
    }

    const q = _search.trim().toLowerCase();
    const visible = _rows.filter(r => {
      if (_filter === 'new' && r.status !== 'new') return false;
      if (_filter === 'missing' && r.status !== 'missing') return false;
      if (_filter === 'untranslated' && r.status === 'ok') return false;
      if (q && !r.lower.includes(q) && !String(r.context || '').toLowerCase().includes(q) && !_activeCols.some(k => String(r[k] || '').toLowerCase().includes(q))) return false;
      return true;
    });

    if (!visible.length) {
      tbody.innerHTML = '<tr><td colspan="' + (6 + _activeCols.length) + '" class="de-aug-empty-cell">' +
        esc(t('deGlossModalEmpty', 'No matching words found.')) + '</td></tr>';
      return;
    }

    tbody.innerHTML = visible.map(r => {
      const idx = _rows.indexOf(r);
      const pillCls = r.status === 'new' ? 'de-gloss-pill-new' : (r.status === 'missing' ? 'de-gloss-pill-missing' : 'de-gloss-pill-ok');
      const pillTxt = r.status === 'new' ? t('deGlossStatusNew', 'New') : (r.status === 'missing' ? t('deGlossStatusMissing', 'Missing') : t('deGlossStatusInDb', 'In DB'));
      const inputs = _activeCols.map(k =>
        '<td><input type="text" class="de-gloss-input de-aug-row-inp" data-idx="' + idx + '" data-layer="' + k + '" value="' + esc(r[k] || '') + '" placeholder="' + esc(_colLabel(k)) + '…" /></td>'
      ).join('');
      const ctxText = String(r.context || '').trim();
      const ctxHtml = ctxText
        ? '<div class="de-aug-ctx-snippet" title="' + esc(ctxText) + '">' + esc(ctxText) + '</div>'
        : '<span class="de-aug-muted">-</span>';
      return '<tr data-row-idx="' + idx + '">' +
        '<td class="de-aug-chk-cell"><input type="checkbox" class="de-gloss-row-chk" data-idx="' + idx + '"' + (r.selected ? ' checked' : '') + ' /></td>' +
        '<td class="de-aug-word-cell"><strong>' + esc(r.word) + '</strong></td>' +
        '<td class="de-aug-count-cell"><span class="de-aug-count-pill">' + esc(String(r.count || 1)) + '</span></td>' +
        '<td class="de-aug-status-cell"><span class="de-gloss-pill ' + pillCls + '">' + esc(pillTxt) + '</span></td>' +
        '<td class="de-aug-src-cell">' + _sourceBadgeHtml(r.source) + '</td>' +
        inputs +
        '<td class="de-aug-ctx-cell">' + ctxHtml + '</td>' +
        '</tr>';
    }).join('');
  }

  async function _autofillWithDictionary() {
    if (_busy) return;
    const targets = _rows.filter(r => r.selected);
    if (!targets.length) {
      if (typeof global.showToast === 'function') global.showToast(Store().t('deGlossSelectSomeToast', 'Select at least one word first.'), true);
      return;
    }
    _setBusyUi(true);
    _setProgress(0.05, Store().t('deGlossDictSearching', 'Searching databases…'));
    let filled = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        const res = await Db().searchAllDatabasesForItem(row.lower, row.word);
        let rowFilled = false;
        _activeCols.forEach(k => {
          if (!row[k] && res.values[k]) {
            row[k] = res.values[k];
            rowFilled = true;
          }
        });
        if (rowFilled) {
          filled++;
          row.source = 'db';
          const idx = _rows.indexOf(row);
          if (!_patchRowInPlace(idx, row)) _renderTable();
        }
        _setProgress((i + 1) / targets.length, (i + 1) + ' / ' + targets.length);
      }
      if (typeof global.showToast === 'function') {
        global.showToast(filled
          ? Store().t('deGlossDictFilledToast', 'Filled {n} item(s).').replace('{n}', String(filled))
          : Store().t('deGlossDictNoneToast', 'No database matches found for selected items.'));
      }
    } finally { _setBusyUi(false); }
  }

  function _parseJsonObject(raw) {
    let str = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/gi, '').trim();
    str = str.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    if (!str) return null;
    if (global.SlmService && typeof global.SlmService.extractJsonFromText === 'function') {
      const ex = global.SlmService.extractJsonFromText(str);
      if (ex && typeof ex === 'object') return ex;
    }
    try { return JSON.parse(str); } catch (_) {}
    if (!str.startsWith('{') && !str.startsWith('[') && /"[^"]+"\s*:/.test(str)) {
      const w = '{' + str;
      try { return JSON.parse(w); } catch (_) {}
      if (!w.endsWith('}')) { try { return JSON.parse(w + '}'); } catch (_) {} }
    }
    const m = str.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch (_) {} }
    return null;
  }

  const AI_MODEL_STORAGE_KEY = 'de_aug_ai_model';

  function _getSavedModelId() {
    try {
      return String(localStorage.getItem(AI_MODEL_STORAGE_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  }

  function _setSavedModelId(modelId) {
    try {
      const clean = String(modelId || '').trim();
      if (!clean || clean === '__none__') localStorage.removeItem(AI_MODEL_STORAGE_KEY);
      else localStorage.setItem(AI_MODEL_STORAGE_KEY, clean);
    } catch (_) {}
  }

  function _getSelectedModelId() {
    const sel = _getEl('de-gloss-modal-ai-model');
    if (sel && sel.value && sel.value !== '__none__') return sel.value;
    if (sel && sel.value === '') return '';
    return _getSavedModelId();
  }

  async function _populateModelSelect() {
    const sel = _getEl('de-gloss-modal-ai-model');
    if (!sel) return;
    const savedId = _getSavedModelId();
    const t = Store().t;
    let models = [];
    let globalActiveId = '';
    if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
      try {
        const res = await global.SlmService.listAvailableModels();
        if (res && res.ok) {
          globalActiveId = String(res.activeModel || '').trim();
          if (Array.isArray(res.models)) {
            models = res.models.filter(m => {
              if (!m || !m.id) return false;
              if (m.isInstalled !== undefined) return Boolean(m.isInstalled);
              if (m.installed !== undefined) return Boolean(m.installed);
              return true;
            });
          }
        }
      } catch (_) {}
    }
    if (!globalActiveId && global.SlmService && typeof global.SlmService.getActiveModel === 'function') {
      try { globalActiveId = String(global.SlmService.getActiveModel() || '').trim(); } catch (_) {}
    }
    const globalMeta = models.find(m => m.id === globalActiveId);
    const globalName = globalMeta ? String(globalMeta.name || globalMeta.id || '').trim() : globalActiveId;
    let defaultLabel = t('deAugAiModelGlobalDefault', 'Global default');
    if (globalName) defaultLabel += ' (' + globalName + ')';

    const frag = document.createDocumentFragment();
    const optDefault = document.createElement('option');
    optDefault.value = '';
    optDefault.textContent = defaultLabel;
    frag.appendChild(optDefault);

    let hasSaved = !savedId;
    models.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      let lbl = String(m.name || m.id || '').trim();
      if (m.tier) lbl += ' [' + m.tier + ']';
      opt.textContent = lbl;
      if (m.id === savedId) hasSaved = true;
      frag.appendChild(opt);
    });
    if (!models.length) {
      const optNone = document.createElement('option');
      optNone.value = '__none__';
      optNone.disabled = true;
      optNone.textContent = t('deAugAiModelNoInstalled', 'No offline models installed');
      frag.appendChild(optNone);
    }
    if (savedId && !hasSaved) {
      const optSaved = document.createElement('option');
      optSaved.value = savedId;
      optSaved.textContent = savedId;
      frag.appendChild(optSaved);
    }
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    sel.appendChild(frag);
    sel.value = savedId || '';
  }

  async function _autofillWithAi() {
    if (_busy || !_aiEnabled()) return;
    if (!global.SlmService || typeof global.SlmService.generateText !== 'function') {
      if (typeof global.showToast === 'function') global.showToast(Store().t('deGlossAiUnavailable', 'Local AI service is not available.'), true);
      return;
    }
    const targets = _rows.filter(r => r.selected && _activeCols.some(k => !r[k]));
    if (!targets.length) {
      if (typeof global.showToast === 'function') global.showToast(Store().t('deGlossSelectSomeToast', 'Select at least one incomplete item first.'), true);
      return;
    }

    _setBusyUi(true);
    _abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const cancelBtn = _getEl('de-gloss-modal-cancel-ai');
    if (cancelBtn) cancelBtn.style.display = 'inline-flex';

    const cfg = Store().getConfig();
    const srcLang = FIELD_TO_LANG_NAME[cfg.sourceField] || 'auto';
    const tgtLang = FIELD_TO_LANG_NAME[cfg.layers.translation.field] || cfg.layers.translation.field || 'French';
    const orderedCols = _activeCols.slice().sort((a, b) => {
      const rank = { ipa: 0, grammar: 1, definition: 2, translation: 3 };
      return (rank[a] ?? 9) - (rank[b] ?? 9);
    });
    const srcLabel = srcLang !== 'auto' ? srcLang : 'source';
    const buildFieldSpec = (k) => {
      if (k === 'ipa') return '"ipa": IPA pronunciation of the ORIGINAL ' + srcLabel + ' word/phrase (NEVER the translation), wrapped in /.../';
      if (k === 'grammar') return '"grammar": part of speech & key form of the ORIGINAL ' + srcLabel + ' word/phrase (e.g. "n.", "v. irr. go/went/gone")';
      if (k === 'definition') return '"definition": short simple definition of the ORIGINAL ' + srcLabel + ' word/phrase';
      if (k === 'translation') return '"translation": concise ' + tgtLang + ' translation (natural if phrase/sentence)';
      return '"' + k + '"';
    };
    const BATCH = 15;
    const totalBatches = Math.max(1, Math.ceil(targets.length / BATCH));
    const overallStart = Date.now();
    let totalTokens = 0;
    let filled = 0;
    const detailEl = _getEl('de-gloss-modal-ai-detail');
    if (detailEl) { detailEl.hidden = false; detailEl.textContent = Store().t('deGlossAiStarting', 'Preparing local AI model…'); }

    try {
      for (let start = 0; start < targets.length; start += BATCH) {
        if (_abortCtrl && _abortCtrl.signal.aborted) break;
        const batchIdx = Math.floor(start / BATCH) + 1;
        const slice = targets.slice(start, start + BATCH);
        const batchCols = orderedCols.filter(k => slice.some(r => !r[k]));
        if (!batchCols.length) continue;

        const fieldSpecs = batchCols.map(buildFieldSpec).join('; ');
        const exampleShape = '{' + batchCols.map(k => '"' + k + '":"..."').join(',') + '}';
        const keyList = batchCols.map(k => '"' + k + '"').join(', ');
        const hasIpa = batchCols.includes('ipa');
        const hasGrammar = batchCols.includes('grammar');
        const hasDef = batchCols.includes('definition');
        const hasTrans = batchCols.includes('translation');

        const ctxFields = [];
        if (hasDef) ctxFields.push('"definition"');
        if (hasTrans) ctxFields.push('"translation"');
        if (hasGrammar) ctxFields.push('"grammar"');
        const origFields = [];
        if (hasIpa) origFields.push('"ipa"');
        if (hasGrammar) origFields.push('"grammar"');
        if (hasDef) origFields.push('"definition"');

        const sysParts = ['You are a concise dictionary and language tutor preparing student handouts.'];
        if (ctxFields.length) {
          sysParts.push('Always use the provided sentence context to choose the accurate meaning for ' + ctxFields.join(', ') + '.');
        }
        if (origFields.length && hasTrans) {
          sysParts.push('Always describe the ORIGINAL source word/phrase for ' + origFields.join(', ') + ', never the translation.');
        } else if (hasIpa || hasGrammar) {
          sysParts.push('Always describe the ORIGINAL source word/phrase.');
        }
        sysParts.push('Return strictly valid JSON containing ONLY the requested key(s): ' + keyList + '.');
        const systemPrompt = sysParts.join(' ');

        const approxWords = slice.reduce((s, r) => s + String(r.word || '').trim().split(/\s+/).length, 0);
        const maxTokens = Math.min(2048, Math.max(256, approxWords * 10 + slice.length * batchCols.length * 22));
        let batchTokens = 0;
        let lastTick = 0;
        const batchLabel = Store().t('deGlossAiBatchLabel', 'Generating…') + ' ' + batchIdx + '/' + totalBatches;
        _setProgress(start / targets.length, batchLabel + ' · 0 tok');

        const numbered = slice.map((r, i) => {
          const ctx = String(r.context || '').trim();
          const useCtx = ctx && ctx.toLowerCase() !== r.lower && ctx.length > r.word.length + 3;
          return (i + 1) + '. ' + r.word + (useCtx ? (' [context: "' + ctx.replace(/"/g, "'") + '"]') : '');
        }).join('\n');

        const userParts = [
          'For each numbered original item below' + (srcLang !== 'auto' ? (' (language: ' + srcLang + ')') : '') +
          ', provide ONLY: ' + fieldSpecs + '.'
        ];
        if (ctxFields.length) {
          userParts.push('IMPORTANT: Use each item\'s [context: "..."] to choose the exact sense in context for ' + ctxFields.join(' and ') + '. Do NOT include the context itself in the output.');
        }
        if (origFields.length && hasTrans) {
          userParts.push(origFields.join(' and ') + ' MUST describe the ORIGINAL numbered item, NOT the translation.');
        }
        userParts.push('ONLY output the key(s) ' + keyList + ' — do NOT add any extra fields.');
        userParts.push('Return ONLY valid JSON mapping item number to an object, e.g. {"1":' + exampleShape + '}.');
        const userPrompt = userParts.join(' ') + '\n' + numbered;

        const selectedModelId = _getSelectedModelId();
        const res = await global.SlmService.generateText({
          modelId: selectedModelId || undefined,
          systemPrompt,
          userPrompt,
          temperature: 0.1,
          doSample: false,
          enableThinking: false,
          stopOnJsonComplete: true,
          assistantPrefix: '{',
          maxNewTokens: maxTokens,
          signal: _abortCtrl ? _abortCtrl.signal : undefined,
          onToken: (_tok, partial, meta) => {
            const count = (meta && meta.tokenCount) ? meta.tokenCount : (batchTokens + 1);
            const delta = Math.max(0, count - batchTokens);
            batchTokens = count;
            totalTokens += delta;
            const now = Date.now();
            if (now - lastTick < 80) return;
            lastTick = now;
            const elapsedSec = ((now - overallStart) / 1000).toFixed(1);
            const tps = (meta && meta.tokensPerSec)
              ? Number(meta.tokensPerSec).toFixed(1)
              : (totalTokens / Math.max(0.1, (now - overallStart) / 1000)).toFixed(1);
            const frac = (start + Math.min(0.92, batchTokens / maxTokens) * slice.length) / targets.length;
            _setProgress(frac, batchLabel + ' · ' + totalTokens + ' tok · ' + tps + ' tok/s · ' + elapsedSec + 's');
            if (detailEl && partial) {
              const snippet = String(partial).replace(/\s+/g, ' ').trim();
              detailEl.textContent = snippet.length > 96 ? ('…' + snippet.slice(-96)) : snippet;
            }
          }
        });

        if (!res || !res.ok) {
          if (res && res.aborted) break;
          if (typeof global.showToast === 'function') global.showToast((res && res.error) || Store().t('deGlossAiUnavailable', 'Local AI service is not available.'), true);
          break;
        }

        if (res.tokenCount && res.tokenCount > batchTokens) {
          totalTokens += (res.tokenCount - batchTokens);
        }

        const text = typeof res === 'string' ? res : (res.text || res.output || res.content || '');
        const parsed = _parseJsonObject(text);
        const container = (parsed && parsed.items && typeof parsed.items === 'object') ? parsed.items : parsed;
        if (container && typeof container === 'object') {
          slice.forEach((row, i) => {
            const key = String(i + 1);
            let obj = container[key] || container[row.lower] || (slice.length === 1 ? container : null);
            if (!obj || typeof obj !== 'object') {
              if (typeof obj === 'string' && batchCols.length === 1) {
                obj = { [batchCols[0]]: obj };
              } else return;
            }
            let updated = false;
            batchCols.forEach(k => {
              const v = String(obj[k] == null ? '' : obj[k]).trim();
              if (v && !row[k]) { row[k] = v; updated = true; }
            });
            if (updated) {
              filled++;
              row.source = 'ai';
              const idx = _rows.indexOf(row);
              _patchRowInPlace(idx, row);
            }
          });
        }
      }
      const totalSec = ((Date.now() - overallStart) / 1000).toFixed(1);
      const doneLbl = Store().t('deAugProgressDone', '{filled} / {total} done')
        .replace('{filled}', String(filled))
        .replace('{total}', String(targets.length));
      const summary = doneLbl + (totalTokens > 0 ? (' · ' + totalTokens + ' tok · ' + totalSec + 's') : '');
      _setProgress(1, summary);
      if (detailEl) detailEl.textContent = '';
      if (detailEl) detailEl.hidden = true;
      if (typeof global.showToast === 'function') {
        global.showToast(Store().t('deGlossAiDoneToast', 'AI filled {n} item(s).').replace('{n}', String(filled)));
      }
    } finally {
      _setBusyUi(false);
      _abortCtrl = null;
      if (cancelBtn) cancelBtn.style.display = 'none';
      if (detailEl) detailEl.hidden = true;
    }
  }

  async function _saveAndApply() {
    if (_busy) return;
    const cfg = Store().getConfig();
    const toSave = _rows.filter(r => r.selected && _activeCols.some(k => String(r[k] || '').trim()));
    if (!toSave.length) {
      if (typeof global.showToast === 'function') global.showToast(Store().t('deGlossNothingToSave', 'Enter at least one annotation before saving.'), true);
      return;
    }

    // 1. Always save into document metadata items (works with or without a linked wordbank!)
    toSave.forEach(row => {
      const existing = cfg.items[row.lower] || { display: row.word };
      existing.display = row.word;
      Store().LAYER_KEYS.forEach(k => {
        const v = String(row[k] || '').trim();
        if (v) existing[k] = v;
      });
      cfg.items[row.lower] = existing;
      cfg.hiddenWords = cfg.hiddenWords.filter(w => w !== row.lower);
    });

    // 2. Also sync lexical fields into linked wordbank if one is linked
    const urn = Db().getActiveWordbankUrn();
    if (urn) {
      const entries = Db().getLoadedEntries();
      const transField = cfg.layers.translation.field || 'french';
      const srcField = cfg.sourceField || 'word';
      toSave.forEach(row => {
        let rec = row.entryIndex >= 0 ? entries[row.entryIndex] : null;
        if (!rec) {
          rec = { id: 'wb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7), word: row.word };
          if (srcField !== 'word') rec[srcField] = row.word;
          entries.push(rec);
        }
        if (row.translation) rec[transField] = String(row.translation).trim();
        if (row.definition) rec.definition = String(row.definition).trim();
        if (row.ipa) rec.ipa = String(row.ipa).trim();
        if (row.grammar) rec.partOfSpeech = String(row.grammar).trim();
      });
      await Db().saveWordbankEntries(urn, entries);
    }

    if (_source === 'tagged' && global.DeAugmentTag) global.DeAugmentTag.clearTaggedQueue();
    cfg.enabled = true;
    Db().invalidateIndex();
    Store().persistConfigToEditor();
    if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
    Store().schedulePreviewRender();
    close();
    if (typeof global.showToast === 'function') {
      global.showToast(Store().t('deGlossSavedToast', 'Saved {n} annotation(s) and applied to document.').replace('{n}', String(toSave.length)));
    }
  }

  function _ensureModal() {
    if (_backdrop) return _backdrop;
    const t = Store().t;
    const esc = Store().esc;
    const bd = document.createElement('div');
    bd.id = 'de-gloss-modal-backdrop';
    bd.hidden = true;
    bd.innerHTML =
      '<div class="de-gloss-modal de-aug-modal" role="dialog" aria-modal="true">' +
        '<div class="de-gloss-modal-head">' +
          '<span id="de-gloss-modal-title">' + esc(t('deAugModalTitle', 'Autofill Word Annotations')) + '</span>' +
          '<button type="button" class="de-gloss-close-btn" id="de-gloss-modal-close" aria-label="Close"><img src="../assets/icons/close.svg" alt="" /></button>' +
        '</div>' +
        '<div class="de-gloss-modal-toolbar">' +
          '<select class="de-gloss-select de-aug-filter-sel" id="de-gloss-modal-filter">' +
            '<option value="all">' + esc(t('deGlossFilterAll', 'All words')) + '</option>' +
            '<option value="untranslated">' + esc(t('deGlossFilterUntranslated', 'New & missing')) + '</option>' +
            '<option value="new">' + esc(t('deGlossFilterNew', 'New only')) + '</option>' +
            '<option value="missing">' + esc(t('deGlossFilterMissing', 'Missing fields')) + '</option>' +
          '</select>' +
          '<input type="text" class="de-gloss-input de-aug-search-inp" id="de-gloss-modal-search" placeholder="' + esc(t('deGlossSearchPlaceholder', 'Filter…')) + '" />' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-sel-all">' + esc(t('deGlossSelectAll', 'All')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-sel-none">' + esc(t('deGlossSelectNone', 'None')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-dict-btn"><img src="../assets/icons/dictionary.svg" alt="" />' + esc(t('deGlossTagFillDb', 'Fill with DB')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-accent" id="de-gloss-modal-ai-btn"><img src="../assets/icons/sparkles.svg" alt="" />' + esc(t('deGlossAutofillAi', 'AI Autofill')) + '</button>' +
          '<select class="de-gloss-select de-aug-ai-model-sel" id="de-gloss-modal-ai-model" title="' + esc(t('deAugAiModelGlobalDefault', 'Global default')) + '"></select>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-ai-manage-btn" title="' + esc(t('deAugAiModelManage', 'Manage AI Models…')) + '" aria-label="' + esc(t('deAugAiModelManage', 'Manage AI Models…')) + '"><img src="../assets/icons/settings.svg" alt="" /></button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-danger" id="de-gloss-modal-cancel-ai" style="display:none;">' + esc(t('btnCancel', 'Cancel')) + '</button>' +
        '</div>' +
        '<div class="de-gloss-modal-body">' +
          '<table class="de-gloss-table"><thead id="de-gloss-modal-thead"></thead><tbody id="de-gloss-modal-tbody"></tbody></table>' +
        '</div>' +
        '<div class="de-gloss-modal-foot">' +
          '<div class="de-gloss-progress-wrap">' +
            '<div class="de-gloss-progress-bar"><div class="de-gloss-progress-fill" id="de-gloss-modal-progress-fill"></div></div>' +
            '<span id="de-gloss-modal-progress-text"></span>' +
            '<span id="de-gloss-modal-ai-detail" class="de-aug-ai-detail" hidden></span>' +
          '</div>' +
          '<div class="de-aug-foot-actions">' +
            '<button type="button" class="de-gloss-btn" id="de-gloss-modal-cancel">' + esc(t('btnCancel', 'Cancel')) + '</button>' +
            '<button type="button" class="de-gloss-btn de-gloss-btn-primary" id="de-gloss-modal-save">' + esc(t('deAugSaveApply', 'Save & Apply')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(bd);
    _backdrop = bd;

    if (!_sidePanel && global.SidePanelController && typeof global.SidePanelController.register === 'function') {
      _sidePanel = global.SidePanelController.register({
        appId: SP_APP_ID,
        storagePrefix: 'cmt-sp-de-gloss',
        navSelector: '#toolbar, .de-toolbar, header, #app-nav',
        minWidth: 400,
        defaultWidth: 700,
        defaultMode: 'modal',
        showSwitchStrip: false,
        panels: [{
          id: SP_PANEL_ID,
          overlayId: 'de-gloss-modal-backdrop',
          panelSelector: '.de-gloss-modal',
          headerSelector: '.de-gloss-modal-head',
          icon: '../assets/icons/globe.svg',
          labelKey: 'deAugModalTitle',
          fallbackLabel: 'Autofill Word Annotations',
          isOpen: (ov) => !ov.hidden,
          openFn: (ov) => { ov.hidden = false; },
          closeFn: (ov) => { ov.hidden = true; }
        }]
      });
    }

    bd.querySelector('#de-gloss-modal-close').addEventListener('click', close);
    bd.querySelector('#de-gloss-modal-cancel').addEventListener('click', close);
    bd.addEventListener('click', (e) => {
      if (e.target === bd && bd.classList.contains('cmt-sp-mode-modal')) close();
    });
    bd.querySelector('#de-gloss-modal-filter').addEventListener('change', (e) => { _filter = e.target.value; _renderTable(); });
    bd.querySelector('#de-gloss-modal-search').addEventListener('input', (e) => { _search = e.target.value; _renderTable(); });
    bd.querySelector('#de-gloss-modal-sel-all').addEventListener('click', () => { _rows.forEach(r => { r.selected = true; }); _renderTable(); });
    bd.querySelector('#de-gloss-modal-sel-none').addEventListener('click', () => { _rows.forEach(r => { r.selected = false; }); _renderTable(); });
    bd.querySelector('#de-gloss-modal-dict-btn').addEventListener('click', _autofillWithDictionary);
    bd.querySelector('#de-gloss-modal-ai-btn').addEventListener('click', _autofillWithAi);
    const aiModelSel = bd.querySelector('#de-gloss-modal-ai-model');
    if (aiModelSel) {
      aiModelSel.addEventListener('change', () => { _setSavedModelId(aiModelSel.value || ''); });
      aiModelSel.addEventListener('focus', () => { if (!_busy) _populateModelSelect(); });
    }
    const aiManageBtn = bd.querySelector('#de-gloss-modal-ai-manage-btn');
    if (aiManageBtn) aiManageBtn.addEventListener('click', () => {
      if (global.SlmModelModal && typeof global.SlmModelModal.open === 'function') {
        global.SlmModelModal.open();
      }
    });
    bd.querySelector('#de-gloss-modal-cancel-ai').addEventListener('click', () => { if (_abortCtrl) _abortCtrl.abort(); });
    bd.querySelector('#de-gloss-modal-save').addEventListener('click', _saveAndApply);

    const tbody = bd.querySelector('#de-gloss-modal-tbody');
    tbody.addEventListener('change', (e) => {
      const chk = e.target.closest('.de-gloss-row-chk');
      if (chk) { const idx = parseInt(chk.getAttribute('data-idx'), 10); if (_rows[idx]) _rows[idx].selected = chk.checked; }
    });
    tbody.addEventListener('input', (e) => {
      const inp = e.target.closest('.de-aug-row-inp');
      if (inp) {
        const idx = parseInt(inp.getAttribute('data-idx'), 10);
        const layer = inp.getAttribute('data-layer');
        if (_rows[idx] && layer) {
          _rows[idx][layer] = inp.value;
          if (inp.value.trim()) {
            _rows[idx].selected = true;
            _rows[idx].source = 'manual';
            const tr = inp.closest('tr');
            const srcCell = tr && tr.querySelector('.de-aug-src-cell');
            if (srcCell) srcCell.innerHTML = _sourceBadgeHtml('manual');
          }
        }
      }
    });
    return bd;
  }

  async function open(options) {
    const opts = options && typeof options === 'object' ? options : {};
    _source = opts.source === 'tagged' ? 'tagged' : 'scan';
    if (Array.isArray(opts.focusLayers) && opts.focusLayers.length) {
      _activeCols = opts.focusLayers.filter(k => Store().LAYER_KEYS.includes(k));
    } else {
      const active = Store().getActiveLayers();
      _activeCols = active.length ? active : ['translation'];
    }

    const bd = _ensureModal();
    await Db().refreshLinkedWordbanks();
    _rows = _buildRows();
    _filter = _source === 'tagged' ? 'all' : 'untranslated';
    _search = '';

    const titleEl = _getEl('de-gloss-modal-title');
    if (titleEl) {
      titleEl.textContent = _source === 'tagged'
        ? Store().t('deGlossModalTaggedTitle', 'Autofill Tagged Words')
        : Store().t('deAugModalTitle', 'Autofill Word Annotations');
    }
    const filterEl = _getEl('de-gloss-modal-filter');
    const searchEl = _getEl('de-gloss-modal-search');
    const aiBtnEl = _getEl('de-gloss-modal-ai-btn');
    const aiModelEl = _getEl('de-gloss-modal-ai-model');
    const aiManageEl = _getEl('de-gloss-modal-ai-manage-btn');
    const showAi = _aiEnabled();
    if (filterEl) filterEl.value = _filter;
    if (searchEl) searchEl.value = '';
    if (aiBtnEl) aiBtnEl.style.display = showAi ? 'inline-flex' : 'none';
    if (aiModelEl) aiModelEl.style.display = showAi ? 'inline-block' : 'none';
    if (aiManageEl) aiManageEl.style.display = showAi ? 'inline-flex' : 'none';
    if (showAi) _populateModelSelect();
    const countLbl = (_source === 'tagged'
      ? Store().t('deAugTaggedCount', '{n} tagged item(s)')
      : Store().t('deAugCandidateCount', '{n} candidate item(s)')
    ).replace('{n}', String(_rows.length));
    _setProgress(0, countLbl);
    _renderTable();
    bd.hidden = false;
    if (global.SidePanelController && typeof global.SidePanelController.isDetached === 'function' &&
        global.SidePanelController.isDetached(SP_APP_ID + ':' + SP_PANEL_ID)) {
      global.SidePanelController.detach(SP_APP_ID, SP_PANEL_ID);
    }
    if (opts.autoAction === 'dict') _autofillWithDictionary();
    else if (opts.autoAction === 'ai') _autofillWithAi();
  }

  function close() {
    if (_abortCtrl) _abortCtrl.abort();
    if (global.SidePanelController && typeof global.SidePanelController.isDetached === 'function' &&
        global.SidePanelController.isDetached(SP_APP_ID + ':' + SP_PANEL_ID)) {
      global.SidePanelController.reattach(SP_APP_ID, SP_PANEL_ID, true);
      return;
    }
    if (_backdrop) _backdrop.hidden = true;
  }

  global.DeAugmentModal = { open, close };
  global.DeWordGlossModal = global.DeAugmentModal;
})(typeof window !== 'undefined' ? window : this);
