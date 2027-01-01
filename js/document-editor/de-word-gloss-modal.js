/**
 * js/document-editor/de-word-gloss-modal.js
 * Auto-identify candidate words in the active Document Editor file,
 * autofill translations via local dictionary or local AI (SlmService/TranslateService),
 * allow inline review/editing, and save directly into the linked Manage Database wordbank.
 */
(function (global) {
  'use strict';

  const STOPWORDS = new Set([
    // English
    'the','and','for','are','but','not','you','all','can','had','her','was','one','our','out','day','get','has','him','his','how','its','may','new','now','old','see','two','way','who','did','let','put','say','she','too','use','that','with','have','this','will','your','from','they','know','want','been','good','much','some','time','very','when','come','here','just','like','long','make','many','more','only','over','such','take','than','them','well','were','what','into','also','back','each','even','most','then','there','these','those','would','could','should','about','after','before','being','between','other','their','where','which','while','because','through','during',
    // French
    'les','des','une','est','sur','pas','que','qui','pour','dans','par','plus','tout','avec','sont','vous','nous','elle','mais','bien','aux','ces','cet','cette','son','ses','leur','leurs','nos','vos','mon','ton','mes','tes','avoir','être','faire','dit','comme','aussi','très','sans','sous','encore','donc','car','puis','déjà','même','entre','chez','vers','après','avant','pendant',
    // German
    'der','die','das','den','dem','des','ein','eine','einen','einem','einer','und','oder','aber','nicht','von','mit','auf','für','ist','sind','war','waren','wird','werden','hat','haben','had','ich','sie','wir','ihr','auch','noch','nur','schon','sehr','wenn','weil','dass','nach','vor','über','unter','zwischen','durch','gegen','ohne','bei','aus','zum','zur','wie','was','wer','wo','hier','dort',
    // Italian
    'che','non','per','una','uno','del','della','delle','dei','degli','con','sono','era','essere','avere','come','più','molto','anche','quando','dove','qui','tutto','tutti','loro','suo','sua','suoi','sue','mio','mia','tuo','tua','nostro','vostro','questo','questa','quello','quella','tra','fra','dopo','prima','senza','sotto','sopra','gli','nel','nella','sul','sulla'
  ]);

  const FIELD_TO_LANG = {
    english: 'en',
    french: 'fr',
    german: 'de',
    italian: 'it',
    word: 'auto',
    definition: 'en'
  };

  const FIELD_TO_LANG_NAME = {
    english: 'English',
    french: 'French',
    german: 'German',
    italian: 'Italian',
    word: 'auto',
    definition: 'English'
  };

  const SP_APP_ID = 'document-editor-gloss';
  const SP_PANEL_ID = 'word-gloss';

  let _backdrop = null;
  let _sidePanel = null;
  let _rows = []; // [{ word, lower, count, status: 'new'|'missing'|'ok', translation, selected, entryIndex }]
  let _filter = 'untranslated'; // 'all' | 'new' | 'missing' | 'untranslated'
  let _search = '';
  let _source = 'scan'; // 'scan' | 'tagged'
  let _abortCtrl = null;
  let _busy = false;

  function _getEl(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      const el = global.SidePanelController.getEl(id);
      if (el) return el;
    }
    return _backdrop ? _backdrop.querySelector('#' + id) : document.getElementById(id);
  }

  function _t(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof global.t === 'function') {
        const v2 = global.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _aiEnabled() {
    if (!global.DevFeatures || typeof global.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(global.DevFeatures.isEnabled('aiDocumentEditor') || global.DevFeatures.isEnabled('aiDocumentWordbank'));
  }

  function _extractPlainText() {
    const raw = (global.mdEditor && typeof global.mdEditor.getValue === 'function')
      ? global.mdEditor.getValue()
      : '';
    const stripped = (global.DeWordGloss && typeof global.DeWordGloss.stripMetaFromText === 'function')
      ? global.DeWordGloss.stripMetaFromText(raw)
      : raw;
    // Remove fenced code blocks, inline code, HTML tags, URLs, markdown symbols
    return stripped
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`[^`]*`/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[#*_~>\[\]()|]/g, ' ');
  }

  function _buildCandidates() {
    const plain = _extractPlainText();
    const gloss = global.DeWordGloss;
    if (!gloss) return [];
    const cfg = gloss.getConfig();
    const entries = gloss.getLoadedEntries();
    const srcField = cfg.sourceField || 'word';
    const tgtField = cfg.targetField || 'french';

    const dbMap = new Map();
    entries.forEach((e, idx) => {
      if (!e || typeof e !== 'object') return;
      const w = (gloss.fieldValue(e, srcField) || gloss.fieldValue(e, 'word')).toLowerCase();
      if (w && !dbMap.has(w)) {
        dbMap.set(w, { entry: e, idx, trans: gloss.fieldValue(e, tgtField) });
      }
      if (Array.isArray(e.otherForms)) {
        e.otherForms.forEach(f => {
          const fl = String(f || '').trim().toLowerCase();
          if (fl && !dbMap.has(fl)) {
            dbMap.set(fl, { entry: e, idx, trans: gloss.fieldValue(e, tgtField) });
          }
        });
      }
    });

    const tokens = gloss.tokenize(plain);
    const freq = new Map();
    tokens.forEach(tok => {
      if (tok.lower.length < 3) return;
      if (/^\d+$/.test(tok.lower)) return;
      if (STOPWORDS.has(tok.lower)) return;
      const cur = freq.get(tok.lower);
      if (cur) cur.count++;
      else freq.set(tok.lower, { word: tok.word, lower: tok.lower, count: 1 });
    });

    const list = [];
    freq.forEach(info => {
      const hit = dbMap.get(info.lower);
      let status = 'new';
      let translation = '';
      let entryIndex = -1;
      if (hit) {
        entryIndex = hit.idx;
        if (hit.trans) {
          status = 'ok';
          translation = hit.trans;
        } else {
          status = 'missing';
        }
      }
      if (cfg.overrides && cfg.overrides[info.lower]) {
        translation = cfg.overrides[info.lower];
      }
      list.push({
        word: info.word,
        lower: info.lower,
        count: info.count,
        status,
        translation,
        selected: status !== 'ok',
        entryIndex
      });
    });

    list.sort((a, b) => {
      const rank = s => s === 'missing' ? 0 : (s === 'new' ? 1 : 2);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      if (b.count !== a.count) return b.count - a.count;
      return a.lower.localeCompare(b.lower);
    });
    return list;
  }

  function _buildTaggedCandidates() {
    const gloss = global.DeWordGloss;
    if (!gloss || typeof gloss.getTaggedQueue !== 'function') return [];
    const queue = gloss.getTaggedQueue();
    if (!queue.length) return [];
    const cfg = gloss.getConfig();
    const entries = gloss.getLoadedEntries();
    const srcField = cfg.sourceField || 'word';
    const tgtField = cfg.targetField || 'french';

    const dbMap = new Map();
    entries.forEach((e, idx) => {
      if (!e || typeof e !== 'object') return;
      const w = (gloss.fieldValue(e, srcField) || gloss.fieldValue(e, 'word')).toLowerCase();
      if (w && !dbMap.has(w)) {
        dbMap.set(w, { entry: e, idx, trans: gloss.fieldValue(e, tgtField) });
      }
      if (Array.isArray(e.otherForms)) {
        e.otherForms.forEach(f => {
          const fl = String(f || '').trim().toLowerCase();
          if (fl && !dbMap.has(fl)) {
            dbMap.set(fl, { entry: e, idx, trans: gloss.fieldValue(e, tgtField) });
          }
        });
      }
    });

    return queue.map(item => {
      const hit = dbMap.get(item.lower);
      let status = 'new';
      let translation = '';
      let entryIndex = -1;
      if (hit) {
        entryIndex = hit.idx;
        if (hit.trans) {
          status = 'ok';
          translation = hit.trans;
        } else {
          status = 'missing';
        }
      }
      if (cfg.overrides && cfg.overrides[item.lower]) {
        translation = cfg.overrides[item.lower];
      }
      return {
        word: item.word,
        lower: item.lower,
        count: item.count || 1,
        status,
        translation,
        selected: true,
        entryIndex
      };
    });
  }

  function _setProgress(pct, label) {
    if (!_backdrop) return;
    const fill = _getEl('de-gloss-modal-progress-fill');
    const txt = _getEl('de-gloss-modal-progress-text');
    if (fill) {
      fill.style.width = '100%';
      fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, pct)) + ')';
    }
    if (txt) txt.textContent = label || '';
  }

  function _renderTable() {
    if (!_backdrop) return;
    const tbody = _getEl('de-gloss-modal-tbody');
    if (!tbody) return;
    const q = _search.trim().toLowerCase();
    const visible = _rows.filter(r => {
      if (_filter === 'new' && r.status !== 'new') return false;
      if (_filter === 'missing' && r.status !== 'missing') return false;
      if (_filter === 'untranslated' && r.status === 'ok') return false;
      if (q && !r.lower.includes(q) && !String(r.translation || '').toLowerCase().includes(q)) return false;
      return true;
    });

    if (!visible.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#666;padding:18px;">' +
        _esc(_t('deGlossModalEmpty', 'No matching words found.')) + '</td></tr>';
      return;
    }

    tbody.innerHTML = visible.map(r => {
      const idx = _rows.indexOf(r);
      const pillCls = r.status === 'new' ? 'de-gloss-pill-new' : (r.status === 'missing' ? 'de-gloss-pill-missing' : 'de-gloss-pill-ok');
      const pillTxt = r.status === 'new'
        ? _t('deGlossStatusNew', 'New')
        : (r.status === 'missing' ? _t('deGlossStatusMissing', 'Missing') : _t('deGlossStatusInDb', 'In DB'));
      return '<tr data-row-idx="' + idx + '">' +
        '<td style="width:32px;text-align:center;"><input type="checkbox" class="de-gloss-row-chk" data-idx="' + idx + '"' + (r.selected ? ' checked' : '') + ' /></td>' +
        '<td><strong>' + _esc(r.word) + '</strong></td>' +
        '<td style="width:52px;text-align:center;">' + r.count + '</td>' +
        '<td style="width:86px;"><span class="de-gloss-pill ' + pillCls + '">' + _esc(pillTxt) + '</span></td>' +
        '<td><input type="text" class="de-gloss-input de-gloss-row-trans" data-idx="' + idx + '" value="' + _esc(r.translation) + '" placeholder="' + _esc(_t('deGlossOverridePlaceholder', 'Translation…')) + '" /></td>' +
      '</tr>';
    }).join('');
  }

  function _getSelectedRows() {
    return _rows.filter(r => r.selected);
  }

  async function _autofillWithDictionary() {
    if (_busy) return;
    const targets = _getSelectedRows();
    if (!targets.length) {
      if (typeof global.showToast === 'function') global.showToast(_t('deGlossSelectSomeToast', 'Select at least one word first.'), true);
      return;
    }
    _busy = true;
    _setProgress(0.1, _t('deGlossDictSearching', 'Searching local dictionary…'));
    let filled = 0;

    try {
      const cfg = global.DeWordGloss.getConfig();
      const tgtLang = FIELD_TO_LANG[cfg.targetField] || 'fr';
      const srcLang = FIELD_TO_LANG[cfg.sourceField] || 'auto';

      // Search active wordbank + all other databases + local dictionary worker
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        let found = '';

        // 1. Check active linked wordbank exact match
        const entries = global.DeWordGloss.getLoadedEntries();
        const hit = entries.find(e => e && String(e.word || '').trim().toLowerCase() === row.lower);
        if (hit) found = global.DeWordGloss.fieldValue(hit, cfg.targetField);

        // 2. Reuse cross-database + worker-thread dictionary lookup
        if (!found && typeof global.DeWordGloss.searchAllDatabasesForWord === 'function') {
          try {
            const matches = await global.DeWordGloss.searchAllDatabasesForWord(row.lower, row.word);
            if (Array.isArray(matches) && matches[0] && matches[0].translation) {
              found = String(matches[0].translation).trim().slice(0, 80);
            }
          } catch (_) {}
        }

        // 3. Direct dictionary IPC fallback
        if (!found && global.electronApi && typeof global.electronApi.dictionarySearch === 'function') {
          try {
            const res = await global.electronApi.dictionarySearch({ q: row.word, scope: 'word', limit: 3 });
            if (res && res.ok && Array.isArray(res.results) && res.results[0] && res.results[0].definition) {
              found = String(res.results[0].definition).trim().slice(0, 80);
            }
          } catch (_) {}
        }

        if (found) {
          row.translation = found;
          filled++;
        }
        _setProgress((i + 1) / targets.length, (i + 1) + ' / ' + targets.length);
      }
      _renderTable();
      if (typeof global.showToast === 'function') {
        global.showToast(filled
          ? (_t('deGlossDictFilledToast', 'Filled {n} translation(s).').replace('{n}', String(filled)))
          : _t('deGlossDictNoneToast', 'No local dictionary matches found for selected words.'));
      }
    } finally {
      _busy = false;
    }
  }

  function _parseJsonObject(raw) {
    const str = String(raw || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .trim();
    if (!str) return null;
    if (global.SlmService && typeof global.SlmService.extractJsonFromText === 'function') {
      const extracted = global.SlmService.extractJsonFromText(str);
      if (extracted && typeof extracted === 'object') return extracted;
    }
    try { return JSON.parse(str); } catch (_) {}
    const m = str.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (_) {}
    }
    return null;
  }

  async function _autofillWithAi() {
    if (_busy || !_aiEnabled()) return;
    if (!global.SlmService || typeof global.SlmService.generateText !== 'function') {
      if (typeof global.showToast === 'function') global.showToast(_t('deGlossAiUnavailable', 'Local AI service is not available.'), true);
      return;
    }
    const targets = _getSelectedRows().filter(r => !r.translation || r.status !== 'ok');
    if (!targets.length) {
      if (typeof global.showToast === 'function') global.showToast(_t('deGlossSelectSomeToast', 'Select at least one untranslated word first.'), true);
      return;
    }

    _busy = true;
    _abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const cancelBtn = _getEl('de-gloss-modal-cancel-ai');
    if (cancelBtn) cancelBtn.style.display = 'inline-flex';

    const cfg = global.DeWordGloss.getConfig();
    const tgtField = cfg.targetField || 'french';
    const srcLang = FIELD_TO_LANG_NAME[cfg.sourceField] || 'auto';
    const tgtLang = FIELD_TO_LANG_NAME[tgtField] || tgtField;
    const BATCH = 25;
    let filled = 0;

    try {
      for (let start = 0; start < targets.length; start += BATCH) {
        if (_abortCtrl && _abortCtrl.signal.aborted) break;
        const slice = targets.slice(start, start + BATCH);
        const words = slice.map(r => r.word);
        _setProgress(start / targets.length, _t('deGlossAiBatchLabel', 'Translating…') + ' ' + start + '/' + targets.length);

        const userPrompt =
          'Translate each word below into ' + tgtLang + ' (concise 1-3 word gloss, suitable above the word in a text). ' +
          (srcLang !== 'auto' ? ('Source language: ' + srcLang + '. ') : '') +
          'Return ONLY valid JSON of the form {"translations":{"word":"translation"}}.\n' +
          'Words: ' + words.join(', ');

        const res = await global.SlmService.generateText({
          systemPrompt: 'You are a concise bilingual dictionary. Return strictly valid JSON with short single-sense glosses.',
          userPrompt: userPrompt,
          temperature: 0.1,
          doSample: false,
          enableThinking: false,
          stopOnJsonComplete: true,
          assistantPrefix: '{',
          maxNewTokens: Math.min(1024, Math.max(256, words.length * 24)),
          signal: _abortCtrl ? _abortCtrl.signal : undefined
        });

        if (!res || !res.ok) {
          if (res && res.aborted) break;
          if (typeof global.showToast === 'function') {
            global.showToast((res && res.error) || _t('deGlossAiUnavailable', 'Local AI service is not available.'), true);
          }
          break;
        }

        const text = typeof res === 'string' ? res : (res.text || res.output || res.content || '');
        const parsed = _parseJsonObject(text);
        const map = (parsed && parsed.translations && typeof parsed.translations === 'object') ? parsed.translations : parsed;
        if (map && typeof map === 'object' && !Array.isArray(map)) {
          const lowerMap = {};
          Object.keys(map).forEach(k => {
            lowerMap[k.trim().toLowerCase()] = String(map[k] == null ? '' : map[k]).trim();
          });
          slice.forEach(row => {
            const val = lowerMap[row.lower];
            if (val) {
              row.translation = val;
              filled++;
            }
          });
        }
        _renderTable();
      }
      _setProgress(1, filled + ' / ' + targets.length + ' done');
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deGlossAiDoneToast', 'AI filled {n} translation(s).').replace('{n}', String(filled)));
      }
    } catch (err) {
      if (!(err && err.name === 'AbortError')) {
        if (typeof global.showToast === 'function') {
          global.showToast(String(err && err.message || err), true);
        }
      }
    } finally {
      _busy = false;
      _abortCtrl = null;
      if (cancelBtn) cancelBtn.style.display = 'none';
    }
  }

  async function _saveAndApply() {
    const gloss = global.DeWordGloss;
    if (!gloss) return;
    const toSave = _rows.filter(r => r.selected && String(r.translation || '').trim());
    if (!toSave.length) {
      if (typeof global.showToast === 'function') global.showToast(_t('deGlossNothingToSave', 'Enter at least one translation before saving.'), true);
      return;
    }

    let urn = gloss.getActiveWordbankUrn();
    if (!urn) {
      const docName = (typeof global.currentDocName === 'string' && global.currentDocName.trim())
        ? global.currentDocName.replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '-').toLowerCase()
        : 'document-gloss';
      const defaultFile = docName + '-gloss.js';
      const chosen = (typeof global.showPrompt === 'function')
        ? await global.showPrompt(_t('deGlossNewWbPrompt', 'No wordbank linked yet. Enter a filename for the new wordbank:'), defaultFile)
        : defaultFile;
      if (!chosen) return;
      const file = chosen.endsWith('.js') || chosen.endsWith('.json') ? chosen : (chosen + '.js');
      urn = 'cmt:wordbank:' + file;
      await gloss.saveWordbankEntries(urn, []);
      await gloss.linkWordbankToCurrentDoc(urn);
    }

    const cfg = gloss.getConfig();
    const srcField = cfg.sourceField || 'word';
    const tgtField = cfg.targetField || 'french';
    const entries = gloss.getLoadedEntries();

    toSave.forEach(row => {
      const trans = row.translation.trim();
      if (row.entryIndex >= 0 && entries[row.entryIndex]) {
        entries[row.entryIndex][tgtField] = trans;
      } else {
        const rec = {
          id: 'wb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
          word: row.word
        };
        if (srcField !== 'word') rec[srcField] = row.word;
        rec[tgtField] = trans;
        entries.push(rec);
      }
    });

    const res = await gloss.saveWordbankEntries(urn, entries);
    if (!res || !res.ok) {
      if (typeof global.showToast === 'function') {
        global.showToast((res && res.error) || 'Failed to save wordbank.', true);
      }
      return;
    }

    if (_source === 'tagged' && typeof gloss.clearTaggedQueue === 'function') {
      gloss.clearTaggedQueue();
    }
    gloss.enableAndRender();
    close();
    if (typeof global.showToast === 'function') {
      global.showToast(_t('deGlossSavedToast', 'Saved {n} translation(s) and applied to document.').replace('{n}', String(toSave.length)));
    }
  }

  function _ensureModal() {
    if (_backdrop) return _backdrop;
    const bd = document.createElement('div');
    bd.id = 'de-gloss-modal-backdrop';
    bd.hidden = true;
    bd.innerHTML =
      '<div class="de-gloss-modal" role="dialog" aria-modal="true">' +
        '<div class="de-gloss-modal-head">' +
          '<span id="de-gloss-modal-title">' + _esc(_t('deGlossModalTitle', 'Identify & Autofill Word Translations')) + '</span>' +
          '<button type="button" class="de-gloss-close-btn" id="de-gloss-modal-close" aria-label="Close"><img src="../assets/icons/close.svg" alt="" /></button>' +
        '</div>' +
        '<div class="de-gloss-modal-toolbar">' +
          '<select class="de-gloss-select" id="de-gloss-modal-filter" style="width:auto;">' +
            '<option value="untranslated">' + _esc(_t('deGlossFilterUntranslated', 'New & missing')) + '</option>' +
            '<option value="new">' + _esc(_t('deGlossFilterNew', 'New only')) + '</option>' +
            '<option value="missing">' + _esc(_t('deGlossFilterMissing', 'Missing translation')) + '</option>' +
            '<option value="all">' + _esc(_t('deGlossFilterAll', 'All words')) + '</option>' +
          '</select>' +
          '<input type="text" class="de-gloss-input" id="de-gloss-modal-search" style="width:180px;" placeholder="' + _esc(_t('deGlossSearchPlaceholder', 'Filter words…')) + '" />' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-sel-all">' + _esc(_t('deGlossSelectAll', 'Select all')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-sel-none">' + _esc(_t('deGlossSelectNone', 'Select none')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-modal-dict-btn"><img src="../assets/icons/dictionary.svg" alt="" />' + _esc(_t('deGlossAutofillDict', 'Dictionary')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-accent" id="de-gloss-modal-ai-btn"><img src="../assets/icons/sparkles.svg" alt="" />' + _esc(_t('deGlossAutofillAi', 'AI Autofill')) + '</button>' +
          '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-danger" id="de-gloss-modal-cancel-ai" style="display:none;">' + _esc(_t('btnCancel', 'Cancel')) + '</button>' +
        '</div>' +
        '<div class="de-gloss-modal-body">' +
          '<table class="de-gloss-table">' +
            '<thead><tr>' +
              '<th></th>' +
              '<th>' + _esc(_t('deGlossColWord', 'Word')) + '</th>' +
              '<th>' + _esc(_t('deGlossColCount', 'Count')) + '</th>' +
              '<th>' + _esc(_t('deGlossColStatus', 'Status')) + '</th>' +
              '<th>' + _esc(_t('deGlossColTranslation', 'Translation')) + '</th>' +
            '</tr></thead>' +
            '<tbody id="de-gloss-modal-tbody"></tbody>' +
          '</table>' +
        '</div>' +
        '<div class="de-gloss-modal-foot">' +
          '<div class="de-gloss-progress-wrap">' +
            '<div class="de-gloss-progress-bar"><div class="de-gloss-progress-fill" id="de-gloss-modal-progress-fill"></div></div>' +
            '<span id="de-gloss-modal-progress-text"></span>' +
          '</div>' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="de-gloss-btn" id="de-gloss-modal-cancel">' + _esc(_t('btnCancel', 'Cancel')) + '</button>' +
            '<button type="button" class="de-gloss-btn de-gloss-btn-primary" id="de-gloss-modal-save">' + _esc(_t('deGlossSaveApply', 'Save to Wordbank & Apply')) + '</button>' +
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
        minWidth: 360,
        defaultWidth: 560,
        defaultMode: 'modal',
        showSwitchStrip: false,
        panels: [{
          id: SP_PANEL_ID,
          overlayId: 'de-gloss-modal-backdrop',
          panelSelector: '.de-gloss-modal',
          headerSelector: '.de-gloss-modal-head',
          icon: '../assets/icons/dictionary.svg',
          labelKey: 'deGlossModalTitle',
          fallbackLabel: 'Identify & Autofill Word Translations',
          isOpen: function (ov) { return !ov.hidden; },
          openFn: function (ov) { ov.hidden = false; },
          closeFn: function (ov) { ov.hidden = true; }
        }]
      });
    }

    bd.querySelector('#de-gloss-modal-close').addEventListener('click', close);
    bd.querySelector('#de-gloss-modal-cancel').addEventListener('click', close);
    bd.addEventListener('click', (e) => { if (e.target === bd) close(); });

    bd.querySelector('#de-gloss-modal-filter').addEventListener('change', (e) => {
      _filter = e.target.value;
      _renderTable();
    });
    bd.querySelector('#de-gloss-modal-search').addEventListener('input', (e) => {
      _search = e.target.value;
      _renderTable();
    });
    bd.querySelector('#de-gloss-modal-sel-all').addEventListener('click', () => {
      _rows.forEach(r => { r.selected = true; });
      _renderTable();
    });
    bd.querySelector('#de-gloss-modal-sel-none').addEventListener('click', () => {
      _rows.forEach(r => { r.selected = false; });
      _renderTable();
    });
    bd.querySelector('#de-gloss-modal-dict-btn').addEventListener('click', _autofillWithDictionary);
    bd.querySelector('#de-gloss-modal-ai-btn').addEventListener('click', _autofillWithAi);
    bd.querySelector('#de-gloss-modal-cancel-ai').addEventListener('click', () => {
      if (_abortCtrl) _abortCtrl.abort();
    });
    bd.querySelector('#de-gloss-modal-save').addEventListener('click', _saveAndApply);

    const tbody = bd.querySelector('#de-gloss-modal-tbody');
    tbody.addEventListener('change', (e) => {
      const chk = e.target.closest('.de-gloss-row-chk');
      if (chk) {
        const idx = parseInt(chk.getAttribute('data-idx'), 10);
        if (_rows[idx]) _rows[idx].selected = chk.checked;
      }
    });
    tbody.addEventListener('input', (e) => {
      const inp = e.target.closest('.de-gloss-row-trans');
      if (inp) {
        const idx = parseInt(inp.getAttribute('data-idx'), 10);
        if (_rows[idx]) {
          _rows[idx].translation = inp.value;
          if (inp.value.trim()) _rows[idx].selected = true;
        }
      }
    });
    return bd;
  }

  async function open(options) {
    if (!global.DeWordGloss || !global.DeWordGloss.isFeatureEnabled()) return;
    const opts = options && typeof options === 'object' ? options : {};
    _source = opts.source === 'tagged' ? 'tagged' : 'scan';

    const bd = _ensureModal();
    await global.DeWordGloss.refreshLinkedWordbanks();

    _rows = _source === 'tagged' ? _buildTaggedCandidates() : _buildCandidates();
    _filter = _source === 'tagged' ? 'all' : 'untranslated';
    _search = '';

    const titleEl = _getEl('de-gloss-modal-title');
    if (titleEl) {
      titleEl.textContent = _source === 'tagged'
        ? _t('deGlossModalTaggedTitle', 'Autofill Tagged Words')
        : _t('deGlossModalTitle', 'Identify & Autofill Word Translations');
    }

    const filterEl = _getEl('de-gloss-modal-filter');
    const searchEl = _getEl('de-gloss-modal-search');
    const aiBtnEl = _getEl('de-gloss-modal-ai-btn');
    if (filterEl) filterEl.value = _filter;
    if (searchEl) searchEl.value = '';
    if (aiBtnEl) aiBtnEl.style.display = _aiEnabled() ? 'inline-flex' : 'none';
    _setProgress(0, _rows.length + (_source === 'tagged' ? ' tagged words' : ' candidate words'));
    _renderTable();
    bd.hidden = false;
    if (global.SidePanelController && typeof global.SidePanelController.isDetached === 'function' &&
        global.SidePanelController.isDetached(SP_APP_ID + ':' + SP_PANEL_ID)) {
      global.SidePanelController.detach(SP_APP_ID, SP_PANEL_ID);
    }

    if (opts.autoAction === 'dict') {
      _autofillWithDictionary();
    } else if (opts.autoAction === 'ai') {
      _autofillWithAi();
    }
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

  global.DeWordGlossModal = { open, close };
})(typeof window !== 'undefined' ? window : this);
