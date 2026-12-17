/**
 * word-root-merge.js — Merge or connect wordbank entries sharing the same root.
 */
(function (global) {
  'use strict';

  const LONG_ARRAY_FIELDS = new Set(['definition', 'exampleSentence']);
  const DEFAULT_CONNECT_SYNC_FIELDS = new Set(['root', 'etymology', 'theme', 'level']);
  const STANDARD_WORDBANK_ORDER = [
    'id', 'word', 'sense', 'root', 'ipa', 'partOfSpeech', 'level', 'theme', 'register', 'region', 'domain', 'sourceLanguage',
    'english', 'french', 'german', 'italian',
    'etymology', 'definition', 'exampleSentence',
    'otherForms', 'synonyms', 'antonyms', 'hypernym', 'hyponym', 'collocations', 'falseFriends', 'commonMistakes', 'teachingNotes', 'keywords', 'picture'
  ];

  const RM = {
    view: 'editor', // 'scanner' | 'editor'
    mode: 'merge',  // 'merge' | 'connect'
    items: [],      // [{ fi, ri, rec }]
    primaryIndex: 0,
    fieldValues: {},
    syncFields: new Set(DEFAULT_CONNECT_SYNC_FIELDS),
    connectCrossLink: true,
    scannerGroups: [],
    scannerFilter: ''
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function t(key, fallback) {
    if (typeof global.t === 'function') {
      const res = global.t(key);
      if (res && res !== key) return res;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      const res2 = global.i18n.t(key);
      if (res2 && res2 !== key) return res2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function tFmt(key, vars, fallback) {
    if (typeof global.tFmt === 'function') {
      const res = global.tFmt(key, vars);
      if (res && res !== key) return res;
    }
    let out = t(key, fallback || key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(k => {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function getBridge() {
    return global.MdbRootMergeBridge || null;
  }

  function notify(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, Boolean(isError));
    }
  }

  function cap(key) {
    return String(key)
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^./, s => s.toUpperCase())
      .trim();
  }

  function normalizeWord(word) {
    return String(word || '')
      .replace(/\([^)]*\)/g, '')
      .trim()
      .toLowerCase();
  }

  function computeStem(word) {
    let w = normalizeWord(word).replace(/[^a-z0-9\u00c0-\u024f-]/g, '');
    if (w.length < 4) return w;
    const suffixes = [
      'ingly', 'edly', 'ation', 'ition', 'ments', 'ment', 'ness', 'ables', 'ible',
      'able', 'less', 'fully', 'ful', 'ings', 'ing', 'ied', 'ies', 'ed', 'es',
      'ly', 'ers', 'er', 'ors', 'or', 's'
    ];
    for (let i = 0; i < suffixes.length; i++) {
      const suf = suffixes[i];
      if (w.length - suf.length >= 4 && w.endsWith(suf)) {
        w = w.slice(0, w.length - suf.length);
        // Collapse doubled trailing consonant (e.g. runn -> run)
        if (w.length >= 4 && w[w.length - 1] === w[w.length - 2] && !/[aeiou]/.test(w[w.length - 1])) {
          w = w.slice(0, -1);
        }
        break;
      }
    }
    return w;
  }

  function commonPrefixLen(a, b) {
    const len = Math.min(a.length, b.length);
    let i = 0;
    while (i < len && a[i] === b[i]) i++;
    return i;
  }

  function getActiveSourceSet() {
    const bridge = getBridge();
    const srcSet = bridge && bridge.S && bridge.S.filters ? bridge.S.filters['_srcMulti'] : null;
    return (srcSet instanceof Set && srcSet.size > 0) ? srcSet : null;
  }

  function isFileInActiveSelection(file, activeSet) {
    if (!file || file.status !== 'loaded' || !Array.isArray(file.records)) return false;
    if (!activeSet) return true;
    return activeSet.has(file.name);
  }

  function detectRootFamilies(files, options = {}) {
    const bridge = getBridge();
    const activeSet = options.activeSet !== undefined
      ? options.activeSet
      : (bridge && bridge.S && files === bridge.S.files ? getActiveSourceSet() : null);
    const allItems = [];
    (files || []).forEach((file, fi) => {
      if (!isFileInActiveSelection(file, activeSet)) return;
      file.records.forEach((rec, ri) => {
        if (!rec || !rec.word || !String(rec.word).trim()) return;
        allItems.push({
          fi,
          ri,
          rec,
          norm: normalizeWord(rec.word),
          stem: computeStem(rec.word),
          explicitRoot: normalizeWord(rec.root || '')
        });
      });
    });

    const groupsMap = new Map();
    const assigned = new Set();

    // 1. Group by explicit root first
    allItems.forEach((item, idx) => {
      if (!item.explicitRoot) return;
      const key = 'root:' + item.explicitRoot;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, { stem: item.explicitRoot, isExplicit: true, items: [] });
      }
      groupsMap.get(key).items.push(item);
      assigned.add(idx);
    });

    // 2. Group remaining by computed morphological stem
    const stemBuckets = new Map();
    allItems.forEach((item, idx) => {
      if (assigned.has(idx)) return;
      if (!item.stem || item.stem.length < 4) return;
      if (!stemBuckets.has(item.stem)) stemBuckets.set(item.stem, []);
      stemBuckets.get(item.stem).push(item);
    });

    // Merge stem buckets that share a strong >= 5-char prefix (e.g. resilien / resilient)
    const stems = Array.from(stemBuckets.keys()).sort();
    const mergedStems = new Map();
    stems.forEach(stem => {
      let targetKey = null;
      for (const existingKey of mergedStems.keys()) {
        const pref = commonPrefixLen(stem, existingKey);
        const minLen = Math.min(stem.length, existingKey.length);
        if (pref >= 5 && pref >= Math.floor(minLen * 0.75)) {
          targetKey = existingKey;
          break;
        }
      }
      if (!targetKey) {
        mergedStems.set(stem, [...stemBuckets.get(stem)]);
      } else {
        mergedStems.get(targetKey).push(...stemBuckets.get(stem));
      }
    });

    mergedStems.forEach((items, stem) => {
      if (items.length >= 2) {
        groupsMap.set('stem:' + stem, { stem, isExplicit: false, items });
      }
    });

    const result = [];
    groupsMap.forEach(group => {
      if (group.items.length >= 2) {
        result.push(group);
      }
    });

    result.sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.stem.localeCompare(b.stem);
    });
    return result;
  }

  function getSchemaFields() {
    const bridge = getBridge();
    const schema = (bridge && bridge.S && Array.isArray(bridge.S.schema)) ? bridge.S.schema : [];
    const byKey = new Map();
    schema.forEach(f => {
      if (f && f.key && !f.key.startsWith('_')) {
        byKey.set(f.key, f);
      }
    });

    const ordered = [];
    STANDARD_WORDBANK_ORDER.forEach(key => {
      if (byKey.has(key)) {
        ordered.push(byKey.get(key));
        byKey.delete(key);
      } else {
        const isArr = ['definition', 'exampleSentence', 'otherForms', 'synonyms', 'antonyms', 'hypernym', 'hyponym', 'keywords'].includes(key);
        ordered.push({
          key,
          type: isArr ? 'array' : 'string',
          isLong: key === 'etymology',
          longArray: LONG_ARRAY_FIELDS.has(key)
        });
      }
    });

    // Append any custom or extra schema columns
    byKey.forEach(f => ordered.push(f));
    return ordered;
  }

  function toArray(val) {
    if (Array.isArray(val)) {
      return val.map(v => String(v ?? '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
    }
    return [];
  }

  function dedupeStrings(arr) {
    const seen = new Set();
    const out = [];
    arr.forEach(item => {
      const s = String(item ?? '').trim();
      if (!s) return;
      const lower = s.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(s);
      }
    });
    return out;
  }

  function countFilledFields(rec) {
    if (!rec || typeof rec !== 'object') return 0;
    let c = 0;
    Object.keys(rec).forEach(k => {
      if (k.startsWith('_')) return;
      const v = rec[k];
      if (Array.isArray(v) && v.length > 0) c++;
      else if (v !== undefined && v !== null && String(v).trim() !== '') c++;
    });
    return c;
  }

  function pickDefaultPrimaryIndex(items) {
    if (!items.length) return 0;
    let bestIdx = 0;
    let bestLen = Infinity;
    let bestScore = -1;
    items.forEach((item, idx) => {
      const wLen = normalizeWord(item.rec?.word || '').length || 999;
      const score = countFilledFields(item.rec);
      if (wLen < bestLen || (wLen === bestLen && score > bestScore)) {
        bestIdx = idx;
        bestLen = wLen;
        bestScore = score;
      }
    });
    return bestIdx;
  }

  function computeInitialFieldValues(items, primaryIdx, mode) {
    const fields = getSchemaFields();
    const primary = items[primaryIdx] || items[0];
    const primaryWord = String(primary?.rec?.word || '').trim();
    const values = {};

    fields.forEach(field => {
      const key = field.key;
      if (field.type === 'array') {
        const combined = [];
        items.forEach(it => {
          combined.push(...toArray(it.rec?.[key]));
        });
        if (key === 'otherForms' && mode === 'merge') {
          items.forEach((it, idx) => {
            if (idx === primaryIdx) return;
            const w = String(it.rec?.word || '').trim();
            if (w && w.toLowerCase() !== primaryWord.toLowerCase()) {
              combined.push(w);
            }
          });
        }
        values[key] = dedupeStrings(combined).filter(v => {
          if (key === 'otherForms' && mode === 'merge' && primaryWord) {
            return v.toLowerCase() !== primaryWord.toLowerCase();
          }
          return true;
        });
      } else {
        let val = primary?.rec?.[key];
        if (val === undefined || val === null || String(val).trim() === '') {
          for (let i = 0; i < items.length; i++) {
            const candidate = items[i]?.rec?.[key];
            if (candidate !== undefined && candidate !== null && String(candidate).trim() !== '') {
              val = candidate;
              break;
            }
          }
        }
        if (key === 'root' && (!val || !String(val).trim())) {
          val = primaryWord || '';
        }
        values[key] = val !== undefined && val !== null ? String(val) : '';
      }
    });

    return values;
  }

  function getDistinctSourceValues(items, key) {
    const seen = new Set();
    const out = [];
    items.forEach(it => {
      const raw = it.rec?.[key];
      if (raw === undefined || raw === null || Array.isArray(raw) || typeof raw === 'object') return;
      const s = String(raw).trim();
      if (!s) return;
      const lower = s.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(s);
      }
    });
    return out;
  }

  function readFormValuesFromDom() {
    const fields = getSchemaFields();
    fields.forEach(field => {
      const el = $('rm-field-' + field.key);
      if (!el) return;
      if (field.type === 'array') {
        const sep = field.longArray ? /\n+/ : /[,;\n]+/;
        const raw = String(el.value || '');
        RM.fieldValues[field.key] = dedupeStrings(raw.split(sep).map(s => s.trim()).filter(Boolean));
      } else {
        RM.fieldValues[field.key] = String(el.value || '').trim();
      }
    });
  }

  function renderModal() {
    const body = $('root-merge-body');
    const footer = $('root-merge-footer');
    const titleEl = $('root-merge-title');
    if (!body || !footer) return;

    if (RM.view === 'scanner') {
      if (titleEl) titleEl.textContent = t('mdbRmScannerTitle', 'Find Word Root Families');
      renderScannerView(body, footer);
    } else {
      if (titleEl) titleEl.textContent = t('mdbRmModalTitle', 'Merge / Connect Words by Root');
      renderEditorView(body, footer);
    }
  }

  const DISMISSED_STORAGE_KEY = 'cmt_mdb_rm_dismissed_families';

  function loadDismissedFamilies() {
    try {
      const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveDismissedFamilies(set) {
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch (_) {}
  }

  function getFamilyDismissKey(g) {
    const words = (g.items || [])
      .map(it => String(it.rec?.word || '').trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join(',');
    return (g.isExplicit ? 'root:' : 'stem:') + String(g.stem || '').toLowerCase() + '|' + words;
  }

  function buildScannerCardHtml(g, realIdx) {
    const pills = g.items.map((it, itemIdx) => {
      const w = String(it.rec.word || '');
      const tip = tFmt('mdbRmQuickMergeChipHelp', { word: w }, `Click to merge this family directly into "${w}"`);
      return `<button type="button" class="mdb-rm-word-chip mdb-rm-word-chip-btn" data-rm-action="quick-merge-chip" data-rm-idx="${realIdx}" data-rm-item-idx="${itemIdx}" data-hover-help="${esc(tip)}">${esc(w)}</button>`;
    }).join('');
    const badge = g.isExplicit
      ? `<span class="mdb-rm-badge mdb-rm-badge-root">${esc(t('mdbRmBadgeRoot', 'Root'))}: ${esc(g.stem)}</span>`
      : `<span class="mdb-rm-badge mdb-rm-badge-stem">${esc(t('mdbRmBadgeStem', 'Stem'))}: ${esc(g.stem)}</span>`;
    const currentRoot = g.isExplicit ? g.stem : '';
    return `<div class="mdb-rm-family-card">
      <div class="mdb-rm-family-hd">
        <div class="mdb-rm-family-meta">${badge} <span class="mdb-rm-count">${g.items.length} ${esc(t('mdbRmWordsCount', 'words'))}</span></div>
        <div class="mdb-rm-family-actions">
          <button type="button" class="btn btn-primary btn-sm" data-rm-action="pick-family" data-rm-idx="${realIdx}">
            <img src="../assets/icons/merge.svg" class="btn-icon btn-icon-xs" alt="" />
            ${esc(t('mdbRmOpenGroup', 'Merge / Connect'))}
          </button>
          <button type="button" class="mdb-rm-dismiss-btn" data-rm-action="dismiss-family" data-rm-idx="${realIdx}" data-hover-help="${esc(t('mdbRmDismissHelp', 'Dismiss this suggestion (saved in this browser)'))}" aria-label="${esc(t('mdbRmDismiss', 'Dismiss'))}">
            <img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" />
          </button>
        </div>
      </div>
      <div class="mdb-rm-family-words">${pills}</div>
      <div class="mdb-rm-quick-root-row">
        <label class="mdb-rm-quick-root-lbl" for="rm-qroot-${realIdx}">${esc(t('mdbRmBadgeRoot', 'Root'))}:</label>
        <input type="text" id="rm-qroot-${realIdx}" class="mdb-rm-quick-root-input" value="${esc(currentRoot)}" placeholder="${esc(t('mdbRmQuickRootPh', 'Type root...'))}" data-rm-qroot-idx="${realIdx}" />
        <button type="button" class="btn btn-secondary btn-sm mdb-rm-quick-root-btn" data-rm-action="quick-set-root" data-rm-idx="${realIdx}">${esc(t('mdbRmQuickRootApply', 'Apply'))}</button>
      </div>
    </div>`;
  }

  function getFilteredScannerGroups() {
    const q = String(RM.scannerFilter || '').trim().toLowerCase();
    const dismissed = loadDismissedFamilies();
    return RM.scannerGroups.filter(g => {
      if (dismissed.has(getFamilyDismissKey(g))) return false;
      if (!q) return true;
      if (g.stem.toLowerCase().includes(q)) return true;
      return g.items.some(it => String(it.rec.word || '').toLowerCase().includes(q));
    });
  }

  function renderScannerView(body, footer) {
    const dismissedCount = loadDismissedFamilies().size;
    const filtered = getFilteredScannerGroups();

    let listHtml = '';
    if (!filtered.length) {
      listHtml = `<div class="mdb-rm-empty">${esc(t('mdbRmNoFamiliesFound', 'No matching word root families found in the currently loaded wordbank files.'))}</div>`;
    } else {
      listHtml = filtered.map(g => buildScannerCardHtml(g, RM.scannerGroups.indexOf(g))).join('');
    }

    body.innerHTML = `
      <div class="mdb-rm-scanner-top">
        <p class="mdb-rm-hint">${esc(t('mdbRmScannerHint', 'Groups detected by shared root or common word stem across loaded wordbank files.'))}</p>
        <input type="text" id="rm-scanner-search" class="mdb-rm-search" value="${esc(RM.scannerFilter)}" placeholder="${esc(t('mdbRmScannerSearchPlaceholder', 'Filter root families or words...'))}" />
      </div>
      <div class="mdb-rm-family-list">${listHtml}</div>
    `;

    footer.innerHTML = `
      ${dismissedCount > 0 ? `<button type="button" class="btn btn-secondary" style="margin-right:auto;" data-rm-action="restore-dismissed">${esc(tFmt('mdbRmRestoreDismissed', { n: dismissedCount }, `Restore dismissed (${dismissedCount})`))}</button>` : ''}
      <button type="button" class="btn btn-secondary" data-rm-action="close">${esc(t('mdbBtnCancel', 'Cancel'))}</button>
    `;
  }

  function renderEditorView(body, footer) {
    const bridge = getBridge();
    const files = bridge?.S?.files || [];
    const fields = getSchemaFields();

    const modeHtml = `
      <div class="mdb-rm-mode-row" role="radiogroup">
        <button type="button" class="mdb-rm-mode-card ${RM.mode === 'merge' ? 'active' : ''}" data-rm-action="set-mode" data-rm-mode="merge">
          <div class="mdb-rm-mode-title">${esc(t('mdbRmModeMerge', 'Merge into one record'))}</div>
          <div class="mdb-rm-mode-desc">${esc(t('mdbRmModeMergeDesc', 'Combines all fields into the primary record, moves other words into Other Forms, and removes duplicate rows.'))}</div>
        </button>
        <button type="button" class="mdb-rm-mode-card ${RM.mode === 'connect' ? 'active' : ''}" data-rm-action="set-mode" data-rm-mode="connect">
          <div class="mdb-rm-mode-title">${esc(t('mdbRmModeConnect', 'Connect as word family'))}</div>
          <div class="mdb-rm-mode-desc">${esc(t('mdbRmModeConnectDesc', 'Keeps all records separate, links them with a shared Root, and syncs checked fields across the family.'))}</div>
        </button>
      </div>
    `;

    const wordsPills = RM.items.map((it, idx) => {
      const isPrim = idx === RM.primaryIndex;
      const fileName = files[it.fi]?.name || '';
      return `<div class="mdb-rm-selected-pill ${isPrim ? 'primary' : ''}">
        <button type="button" class="mdb-rm-pill-main" data-rm-action="set-primary" data-rm-idx="${idx}" title="${esc(t('mdbRmSetPrimaryHint', 'Click to set as primary headword'))}">
          <span class="mdb-rm-pill-word">${esc(it.rec.word || '(empty)')}</span>
          <span class="mdb-rm-pill-file">${esc(fileName)}</span>
          ${isPrim ? `<span class="mdb-rm-primary-tag">${esc(t('mdbRmPrimaryBadge', 'Primary'))}</span>` : ''}
        </button>
        ${RM.items.length > 1 ? `<button type="button" class="mdb-rm-pill-remove" data-rm-action="remove-item" data-rm-idx="${idx}" aria-label="Remove"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>` : ''}
      </div>`;
    }).join('');

    const addSearchHtml = `
      <div class="mdb-rm-add-wrap">
        <input type="text" id="rm-add-word-input" class="mdb-rm-search" placeholder="${esc(t('mdbRmAddWordPlaceholder', 'Add another word from loaded wordbanks...'))}" autocomplete="off" />
        <div id="rm-add-word-results" class="mdb-rm-add-results hidden"></div>
      </div>
    `;

    const connectOptionsHtml = RM.mode === 'connect' ? `
      <label class="mdb-rm-crosslink-toggle">
        <input type="checkbox" id="rm-connect-crosslink" ${RM.connectCrossLink ? 'checked' : ''} />
        <span>${esc(t('mdbRmCrossLinkOtherForms', 'Also cross-link sibling words in each record\'s Other Forms field'))}</span>
      </label>
    ` : '';

    const visibleFields = RM.mode === 'connect'
      ? [fields.find(f => f.key === 'root') || { key: 'root', type: 'text' }]
      : fields;

    const fieldsHtml = visibleFields.map(field => {
      const key = field.key;
      const id = 'rm-field-' + key;
      const val = RM.fieldValues[key];
      const label = field.customLabel || cap(key);
      const isArr = field.type === 'array';
      const isLong = field.isLong || field.longArray;

      let inputHtml = '';
      if (isArr) {
        const arrStr = Array.isArray(val) ? val.join(field.longArray ? '\n' : ', ') : String(val || '');
        const rows = field.longArray ? 3 : 2;
        inputHtml = `<textarea id="${esc(id)}" rows="${rows}" class="mdb-rm-input">${esc(arrStr)}</textarea>`;
      } else if (isLong) {
        inputHtml = `<textarea id="${esc(id)}" rows="2" class="mdb-rm-input">${esc(val || '')}</textarea>`;
      } else {
        inputHtml = `<input type="text" id="${esc(id)}" class="mdb-rm-input" value="${esc(val || '')}" />`;
      }

      let chipsHtml = '';
      if (!isArr) {
        const distinct = getDistinctSourceValues(RM.items, key);
        if (distinct.length > 0) {
          chipsHtml = `<div class="mdb-rm-source-chips">${distinct.map(sv =>
            `<button type="button" class="mdb-rm-src-chip ${String(val || '').trim() === sv ? 'active' : ''}" data-rm-action="pick-val" data-rm-key="${esc(key)}" data-rm-val="${esc(sv)}">${esc(sv)}</button>`
          ).join('')}</div>`;
        }
      }

      return `<div class="mdb-rm-field">
        <div class="mdb-rm-field-hd">
          <label class="form-lbl" for="${esc(id)}">${esc(label)}</label>
        </div>
        ${inputHtml}
        ${chipsHtml}
      </div>`;
    }).join('');

    body.innerHTML = `
      ${modeHtml}
      <div class="mdb-rm-section">
        <div class="mdb-rm-section-title">${esc(t('mdbRmSelectedWords', 'Words in Group'))} (${RM.items.length})</div>
        <div class="mdb-rm-selected-list">${wordsPills}</div>
        ${addSearchHtml}
        ${connectOptionsHtml}
      </div>
      <div class="mdb-rm-section">
        <div class="mdb-rm-section-title">${esc(t('mdbRmFieldsSection', 'Fields'))}</div>
        <div class="mdb-rm-fields-grid">${fieldsHtml}</div>
      </div>
    `;

    const canSubmit = RM.items.length >= 2;
    const submitLabel = RM.mode === 'merge'
      ? t('mdbBtnMergeSave', 'Merge & Save')
      : t('mdbRmBtnConnectSave', 'Connect & Save');

    footer.innerHTML = `
      ${RM.scannerGroups.length ? `<button type="button" class="btn btn-secondary" style="margin-right:auto;" data-rm-action="back-scanner">${esc(t('mdbRmBackToScanner', 'Back to Families'))}</button>` : ''}
      <button type="button" class="btn btn-secondary" data-rm-action="close">${esc(t('mdbBtnCancel', 'Cancel'))}</button>
      <button type="button" class="btn btn-primary" data-rm-action="apply" ${canSubmit ? '' : 'disabled'}>
        <img src="../assets/icons/merge.svg" class="btn-icon btn-icon-xs" alt="" />
        ${esc(submitLabel)}
      </button>
    `;
  }

  function showModal() {
    const bg = $('root-merge-bg');
    if (bg) bg.classList.remove('hidden');
  }

  function closeModal() {
    const bg = $('root-merge-bg');
    if (bg) bg.classList.add('hidden');
  }

  function openEditorWithItems(items, options) {
    const opts = options || {};
    RM.view = 'editor';
    RM.mode = opts.mode || 'merge';
    RM.items = items.slice();
    RM.primaryIndex = pickDefaultPrimaryIndex(RM.items);
    RM.fieldValues = computeInitialFieldValues(RM.items, RM.primaryIndex, RM.mode);
    RM.syncFields = new Set(DEFAULT_CONNECT_SYNC_FIELDS);
    if (!opts.keepScannerGroups) RM.scannerGroups = [];
    renderModal();
    showModal();
  }

  function openFromBatchSelection() {
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') return;
    const items = [];
    bridge.S.batchSel.forEach(bk => {
      const [fiStr, riStr] = String(bk).split(':');
      const fi = Number(fiStr);
      const ri = Number(riStr);
      const rec = bridge.S.files[fi]?.records?.[ri];
      if (rec) items.push({ fi, ri, rec });
    });
    if (items.length < 2) {
      notify(t('mdbRmSelectAtLeastTwo', 'Select at least 2 word records first.'), true);
      return;
    }
    if (typeof bridge.closeBatchPanel === 'function') bridge.closeBatchPanel();
    openEditorWithItems(items);
  }

  function openRootFamilyScanner() {
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') return;
    RM.scannerGroups = detectRootFamilies(bridge.S.files);
    RM.scannerFilter = '';
    RM.view = 'scanner';
    renderModal();
    showModal();
  }

  function openFromEditModal() {
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') return;
    const fi = bridge.S.editFI;
    const ri = bridge.S.editRI;
    const rec = bridge.S.files[fi]?.records?.[ri];
    if (!rec) return;

    // Close edit modal cleanly first
    const editBg = $('edit-bg');
    if (editBg) editBg.classList.add('hidden');

    // Auto-include any matching stem/root words if found
    const stem = computeStem(rec.word || '');
    const explicitRoot = normalizeWord(rec.root || '');
    const related = [{ fi, ri, rec }];
    const activeSet = getActiveSourceSet();
    bridge.S.files.forEach((file, fIdx) => {
      if (!isFileInActiveSelection(file, activeSet)) return;
      file.records.forEach((cand, rIdx) => {
        if (fIdx === fi && rIdx === ri) return;
        if (!cand || !cand.word) return;
        const candRoot = normalizeWord(cand.root || '');
        const candStem = computeStem(cand.word);
        const matchExplicit = explicitRoot && candRoot && explicitRoot === candRoot;
        const matchStem = stem.length >= 4 && candStem.length >= 4 &&
          (candStem === stem || commonPrefixLen(candStem, stem) >= 5);
        if (matchExplicit || matchStem) {
          related.push({ fi: fIdx, ri: rIdx, rec: cand });
        }
      });
    });

    openEditorWithItems(related);
  }

  function handleAddWordSearch(query) {
    const resultsEl = $('rm-add-word-results');
    if (!resultsEl) return;
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
      resultsEl.classList.add('hidden');
      resultsEl.innerHTML = '';
      return;
    }
    const bridge = getBridge();
    const files = bridge?.S?.files || [];
    const activeSet = getActiveSourceSet();
    const existingSet = new Set(RM.items.map(it => `${it.fi}:${it.ri}`));
    const matches = [];

    for (let fi = 0; fi < files.length && matches.length < 12; fi++) {
      const f = files[fi];
      if (!isFileInActiveSelection(f, activeSet)) continue;
      for (let ri = 0; ri < f.records.length && matches.length < 12; ri++) {
        if (existingSet.has(`${fi}:${ri}`)) continue;
        const rec = f.records[ri];
        if (!rec || !rec.word) continue;
        if (String(rec.word).toLowerCase().includes(q)) {
          matches.push({ fi, ri, rec, fileName: f.name });
        }
      }
    }

    if (!matches.length) {
      resultsEl.innerHTML = `<div class="mdb-rm-add-empty">${esc(t('mdbRmNoMatchingWords', 'No matching words found'))}</div>`;
    } else {
      resultsEl.innerHTML = matches.map(m =>
        `<button type="button" class="mdb-rm-add-item" data-rm-action="add-item" data-rm-fi="${m.fi}" data-rm-ri="${m.ri}">
          <span class="mdb-rm-add-word">${esc(m.rec.word)}</span>
          <span class="mdb-rm-add-file">${esc(m.fileName)}</span>
        </button>`
      ).join('');
    }
    resultsEl.classList.remove('hidden');
  }

  async function applyRootMerge() {
    const bridge = getBridge();
    if (!bridge || !bridge.S) return;
    if (RM.items.length < 2) {
      notify(t('mdbRmSelectAtLeastTwo', 'Select at least 2 word records first.'), true);
      return;
    }

    readFormValuesFromDom();
    const fields = getSchemaFields();
    const affectedFiles = new Set();

    if (RM.mode === 'merge') {
      const wordVal = String(RM.fieldValues.word || '').trim();
      if (!wordVal) {
        notify(t('mdbRmWordRequired', 'Primary word cannot be empty.'), true);
        return;
      }
      const primary = RM.items[RM.primaryIndex] || RM.items[0];
      const baseRec = Object.assign({}, primary.rec);

      // Strip transient UI keys
      ['_fi', '_ri', '_src', '_fKey', '_fSearch'].forEach(k => delete baseRec[k]);

      fields.forEach(f => {
        const val = RM.fieldValues[f.key];
        if (f.type === 'array') {
          if (Array.isArray(val) && val.length > 0) baseRec[f.key] = val.slice();
          else delete baseRec[f.key];
        } else {
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            baseRec[f.key] = String(val).trim();
          } else {
            delete baseRec[f.key];
          }
        }
      });

      bridge.S.files[primary.fi].records[primary.ri] = baseRec;
      affectedFiles.add(primary.fi);

      // Delete secondary records in descending ri order per file
      const toDeleteByFile = new Map();
      RM.items.forEach((it, idx) => {
        if (idx === RM.primaryIndex) return;
        if (!toDeleteByFile.has(it.fi)) toDeleteByFile.set(it.fi, []);
        toDeleteByFile.get(it.fi).push(it.ri);
        affectedFiles.add(it.fi);
      });

      toDeleteByFile.forEach((indices, fi) => {
        indices.sort((a, b) => b - a);
        indices.forEach(ri => {
          bridge.S.files[fi].records.splice(ri, 1);
        });
      });

      for (const fi of affectedFiles) {
        if (!await bridge.saveFile(fi)) return;
      }

      function finishAfterApply() {
        if (RM.scannerGroups && RM.scannerGroups.length > 0) {
          RM.scannerGroups = detectRootFamilies(bridge.S.files);
          if (RM.scannerGroups.length > 0) {
            RM.view = 'scanner';
            renderModal();
            return;
          }
        }
        closeModal();
      }

      bridge.S.batchSel.clear();
      bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
      bridge.renderAll();
      finishAfterApply();
      notify(tFmt('mdbRmSuccessMerged', { n: RM.items.length, word: wordVal }, `Merged ${RM.items.length} words into "${wordVal}".`));
    } else {
      // Connect as word family
      const rootVal = String(RM.fieldValues.root || '').trim();
      const allWords = RM.items.map(it => String(it.rec?.word || '').trim()).filter(Boolean);

      RM.items.forEach(it => {
        const rec = bridge.S.files[it.fi]?.records?.[it.ri];
        if (!rec) return;
        if (rootVal) rec.root = rootVal;

        if (RM.connectCrossLink) {
          const ownLower = String(rec.word || '').trim().toLowerCase();
          const siblings = allWords.filter(w => w.toLowerCase() !== ownLower);
          if (siblings.length > 0) {
            rec.otherForms = dedupeStrings([...toArray(rec.otherForms), ...siblings]);
          }
        }
        affectedFiles.add(it.fi);
      });

      for (const fi of affectedFiles) {
        if (!await bridge.saveFile(fi)) return;
      }

      bridge.S.batchSel.clear();
      bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
      bridge.renderAll();
      if (RM.scannerGroups && RM.scannerGroups.length > 0) {
        RM.scannerGroups = detectRootFamilies(bridge.S.files);
        if (RM.scannerGroups.length > 0) {
          RM.view = 'scanner';
          renderModal();
        } else {
          closeModal();
        }
      } else {
        closeModal();
      }
      notify(tFmt('mdbRmSuccessConnected', { n: RM.items.length, root: rootVal || allWords[0] || '' }, `Connected ${RM.items.length} words in word family "${rootVal || allWords[0] || ''}".`));
    }
  }

  async function applyQuickRoot(realIdx) {
    const bridge = getBridge();
    if (!bridge || !bridge.S) return;
    const group = RM.scannerGroups[realIdx];
    if (!group || !group.items || !group.items.length) return;
    const inp = $('rm-qroot-' + realIdx);
    const rootVal = inp ? String(inp.value || '').trim() : '';
    if (!rootVal) {
      notify(t('mdbRmQuickRootEmpty', 'Please enter a root first.'), true);
      if (inp) inp.focus();
      return;
    }

    const affectedFiles = new Set();
    let updatedCount = 0;
    group.items.forEach(it => {
      const rec = bridge.S.files[it.fi]?.records?.[it.ri];
      if (!rec) return;
      rec.root = rootVal;
      affectedFiles.add(it.fi);
      updatedCount++;
    });

    for (const fi of affectedFiles) {
      if (!await bridge.saveFile(fi)) return;
    }

    bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
    bridge.renderAll();
    RM.scannerGroups = detectRootFamilies(bridge.S.files);
    renderModal();
    notify(tFmt('mdbRmSuccessQuickRoot', { n: updatedCount, root: rootVal }, `Set root "${rootVal}" on ${updatedCount} words.`));
  }

  function handleModalClick(e) {
    const target = e.target.closest('[data-rm-action]');
    if (!target) {
      if (e.target.id === 'root-merge-bg') closeModal();
      return;
    }
    const action = target.getAttribute('data-rm-action');
    if (action === 'close') {
      closeModal();
    } else if (action === 'quick-set-root') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      applyQuickRoot(idx);
    } else if (action === 'dismiss-family') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      const group = RM.scannerGroups[idx];
      if (group) {
        const dismissed = loadDismissedFamilies();
        dismissed.add(getFamilyDismissKey(group));
        saveDismissedFamilies(dismissed);
        renderModal();
      }
    } else if (action === 'restore-dismissed') {
      saveDismissedFamilies(new Set());
      renderModal();
    } else if (action === 'pick-family') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      const group = RM.scannerGroups[idx];
      if (group && group.items.length >= 2) {
        openEditorWithItems(group.items.map(it => ({ fi: it.fi, ri: it.ri, rec: it.rec })), { keepScannerGroups: true });
      }
    } else if (action === 'quick-merge-chip') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      const itemIdx = Number(target.getAttribute('data-rm-item-idx'));
      const group = RM.scannerGroups[idx];
      if (group && group.items.length >= 2 && itemIdx >= 0 && itemIdx < group.items.length) {
        RM.items = group.items.map(it => ({ fi: it.fi, ri: it.ri, rec: it.rec }));
        RM.primaryIndex = itemIdx;
        RM.mode = 'merge';
        RM.fieldValues = computeInitialFieldValues(RM.items, itemIdx, 'merge');
        applyRootMerge();
      }
    } else if (action === 'back-scanner') {
      RM.view = 'scanner';
      renderModal();
    } else if (action === 'set-mode') {
      const newMode = target.getAttribute('data-rm-mode');
      if (newMode && newMode !== RM.mode) {
        readFormValuesFromDom();
        RM.mode = newMode;
        RM.fieldValues = computeInitialFieldValues(RM.items, RM.primaryIndex, RM.mode);
        renderModal();
      }
    } else if (action === 'set-primary') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < RM.items.length) {
        RM.primaryIndex = idx;
        RM.fieldValues = computeInitialFieldValues(RM.items, RM.primaryIndex, RM.mode);
        renderModal();
      }
    } else if (action === 'remove-item') {
      const idx = Number(target.getAttribute('data-rm-idx'));
      if (!Number.isNaN(idx) && RM.items.length > 1) {
        RM.items.splice(idx, 1);
        if (RM.primaryIndex >= RM.items.length) RM.primaryIndex = 0;
        RM.fieldValues = computeInitialFieldValues(RM.items, RM.primaryIndex, RM.mode);
        renderModal();
      }
    } else if (action === 'add-item') {
      const fi = Number(target.getAttribute('data-rm-fi'));
      const ri = Number(target.getAttribute('data-rm-ri'));
      const bridge = getBridge();
      const rec = bridge?.S?.files?.[fi]?.records?.[ri];
      if (rec) {
        RM.items.push({ fi, ri, rec });
        RM.fieldValues = computeInitialFieldValues(RM.items, RM.primaryIndex, RM.mode);
        renderModal();
      }
    } else if (action === 'pick-val') {
      const key = target.getAttribute('data-rm-key');
      const val = target.getAttribute('data-rm-val');
      if (key) {
        RM.fieldValues[key] = val;
        const inp = $('rm-field-' + key);
        if (inp) inp.value = val;
        const wrap = target.parentElement;
        if (wrap) {
          wrap.querySelectorAll('.mdb-rm-src-chip').forEach(ch => {
            ch.classList.toggle('active', ch === target);
          });
        }
      }
    } else if (action === 'apply') {
      applyRootMerge();
    }
  }

  function handleModalInput(e) {
    if (e.target.id === 'rm-scanner-search') {
      RM.scannerFilter = e.target.value || '';
      const listEl = document.querySelector('#root-merge-body .mdb-rm-family-list');
      if (listEl) {
        const filtered = getFilteredScannerGroups();
        if (!filtered.length) {
          listEl.innerHTML = `<div class="mdb-rm-empty">${esc(t('mdbRmNoFamiliesFound', 'No matching word root families found in the currently loaded wordbank files.'))}</div>`;
        } else {
          listEl.innerHTML = filtered.map(g => buildScannerCardHtml(g, RM.scannerGroups.indexOf(g))).join('');
        }
      }
    } else if (e.target.id === 'rm-add-word-input') {
      handleAddWordSearch(e.target.value);
    }
  }

  function handleModalChange(e) {
    const syncKey = e.target.getAttribute('data-rm-sync-key');
    if (syncKey) {
      if (e.target.checked) RM.syncFields.add(syncKey);
      else RM.syncFields.delete(syncKey);
    } else if (e.target.id === 'rm-connect-crosslink') {
      RM.connectCrossLink = Boolean(e.target.checked);
    }
  }

  function bindModalEvents() {
    const bg = $('root-merge-bg');
    if (!bg || bg.dataset.rmBound) return;
    bg.dataset.rmBound = '1';
    bg.addEventListener('click', handleModalClick);
    bg.addEventListener('input', handleModalInput);
    bg.addEventListener('change', handleModalChange);
    bg.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('mdb-rm-quick-root-input')) {
        e.preventDefault();
        const idx = Number(e.target.getAttribute('data-rm-qroot-idx'));
        if (!Number.isNaN(idx)) applyQuickRoot(idx);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindModalEvents);
  } else {
    bindModalEvents();
  }

  global.MdbRootMerge = {
    openFromBatchSelection,
    openRootFamilyScanner,
    openFromEditModal,
    closeModal,
    detectRootFamilies,
    computeStem
  };
})(window);
