/**
 * mdb-consolidate-modal.js — Consolidate Database studio modal for Manage Database wordbanks.
 *
 * Supports 4-mode SidePanelController (docked / floating / modal / detached),
 * instant offline scan, optional local AI deep scan, category filter chips,
 * cross-file owner & level reconciliation, per-cluster Merge/Connect/Rename/
 * Disambiguate/Clean/Skip actions, Field Editor handoff to MdbRootMerge,
 * dismissed cluster persistence, and 1-click Undo snapshot restore.
 */
(function (global) {
  'use strict';

  const DISMISSED_KEY = 'cmt_mdb_consolidate_dismissed';

  const FILTER_DEFS = [
    { id: 'all', key: 'mdbConFilterAll', fallback: 'All' },
    { id: 'duplicate', key: 'mdbConKindDuplicate', fallback: 'Duplicates' },
    { id: 'homograph', key: 'mdbConKindHomograph', fallback: 'Homographs' },
    { id: 'spelling_variant', key: 'mdbConKindVariant', fallback: 'Variants' },
    { id: 'inflection', key: 'mdbConKindInflection', fallback: 'Inflections' },
    { id: 'morphology_pair', key: 'mdbConKindMorph', fallback: 'Plurals/Forms' },
    { id: 'contraction_abbr', key: 'mdbConKindContraction', fallback: 'Contractions' },
    { id: 'derivation', key: 'mdbConKindDerivation', fallback: 'Derivations' },
    { id: 'antonym_prefix', key: 'mdbConKindAntonym', fallback: 'Antonyms' },
    { id: 'phrasal_verb', key: 'mdbConKindPhrasal', fallback: 'Phrasal' },
    { id: 'translation_match', key: 'mdbConKindTrans', fallback: 'Translations' },
    { id: 'root', key: 'mdbConKindRoot', fallback: 'Roots' },
    { id: 'infinitive_rename', key: 'mdbConKindInfinitive', fallback: 'Infinitives' },
    { id: 'def_tense', key: 'mdbConKindDefTense', fallback: 'Def. Tense' },
    { id: 'hygiene', key: 'mdbConKindHygiene', fallback: 'Hygiene' }
  ];

  const STATE = {
    scope: 'all', // 'all' | 'selected'
    filter: 'all',
    clusters: [],
    selected: new Set(),
    preserveOtherForms: true,
    autoSetRoot: true,
    symmetricBackLinks: true,
    lastSnapshot: null,
    lastSnapshotSig: '',
    aiRunning: false,
    abortCtrl: null,
    scanId: 0,
    contextSig: '',
    itemsCache: [],
    bound: false
  };

  function getContextSignature(scope) {
    const bridge = getBridge();
    if (!bridge || !bridge.S) return '';
    const S = bridge.S;
    const loadedFiles = (Array.isArray(S.files) ? S.files : [])
      .map(function (f, fi) { return (f && f.status === 'loaded') ? (fi + ':' + (f.name || '') + ':' + ((f.records && f.records.length) || 0)) : ''; })
      .filter(Boolean)
      .join('|');
    const effScope = scope || STATE.scope || 'all';
    const selKeys = (effScope === 'selected' && S.batchSel && S.batchSel.size > 0)
      ? Array.from(S.batchSel).sort().join(',')
      : '';
    return (S.typeKey || '') + '::' + loadedFiles + '::' + effScope + '::' + selKeys;
  }

  function abortActiveAiScan() {
    if (STATE.abortCtrl) {
      try { STATE.abortCtrl.abort(); } catch (_) {}
      STATE.abortCtrl = null;
    }
    if (STATE.aiRunning && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }
    STATE.aiRunning = false;
    const aiBtn = $('mdb-con-ai-scan-btn');
    if (aiBtn) aiBtn.disabled = false;
    setProgress(false);
  }

  function clearStaleResults(nextSig) {
    abortActiveAiScan();
    STATE.scanId++;
    STATE.clusters = [];
    STATE.selected.clear();
    STATE.itemsCache = [];
    if (STATE.lastSnapshot && STATE.lastSnapshotSig && nextSig && STATE.lastSnapshotSig !== nextSig) {
      STATE.lastSnapshot = null;
      STATE.lastSnapshotSig = '';
    }
    if (nextSig !== undefined) STATE.contextSig = nextSig;
  }

  function $(id) { return document.getElementById(id); }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function tr(key, fallback) {
    try {
      if (typeof global.t === 'function') {
        const r = global.t(key);
        if (r && r !== key) return r;
      }
      if (global.i18n && typeof global.i18n.t === 'function') {
        const r2 = global.i18n.t(key);
        if (r2 && r2 !== key) return r2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function trFmt(key, vars, fallback) {
    let s = tr(key, fallback || key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return s;
  }

  function getBridge() { return global.MdbConsolidateBridge || null; }
  function getEngine() { return global.MdbConsolidateEngine || null; }
  function getAi() { return global.MdbConsolidateAi || null; }

  function notify(msg, isError) {
    if (typeof global.showToast === 'function') global.showToast(msg, Boolean(isError));
  }

  function loadDismissed() {
    try {
      const raw = localStorage.getItem(DISMISSED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveDismissed(set) {
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(set)));
    } catch (_) {}
  }

  function clusterDismissKey(c) {
    const words = (c.items || []).map(function (it) { return String(it.word || '').toLowerCase(); }).sort().join(',');
    return c.kind + '|' + words;
  }

  function gatherItems(scope) {
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') return [];
    const S = bridge.S;
    const files = Array.isArray(S.files) ? S.files : [];
    const out = [];

    function push(fi, ri) {
      const file = files[fi];
      const rec = file && file.records && file.records[ri];
      if (!rec || !rec.word || !String(rec.word).trim()) return;
      const fName = file.name || '';
      const lang = (global.MdbCatalogMeta && typeof global.MdbCatalogMeta.resolveRecordLanguage === 'function')
        ? global.MdbCatalogMeta.resolveRecordLanguage('wordbanks', fName, rec, 'en')
        : (rec.sourceLanguage || 'en');
      out.push({ fi, ri, fileName: fName, rec, word: String(rec.word).trim(), pos: rec.partOfSpeech || '', sourceLanguage: lang });
    }

    if (scope === 'selected' && S.batchSel && S.batchSel.size > 0) {
      S.batchSel.forEach(function (k) {
        const parts = String(k).split(':');
        push(Number(parts[0]), Number(parts[1]));
      });
    } else {
      files.forEach(function (f, fi) {
        if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) return;
        f.records.forEach(function (_r, ri) { push(fi, ri); });
      });
    }
    return out;
  }

  function runOfflineScan() {
    const engine = getEngine();
    if (!engine) return;
    const nextSig = getContextSignature(STATE.scope);
    const sigChanged = STATE.contextSig !== nextSig;
    clearStaleResults(nextSig);
    if (sigChanged && STATE.filter !== 'all') STATE.filter = 'all';

    STATE.itemsCache = gatherItems(STATE.scope);
    const dismissed = loadDismissed();
    const raw = engine.scanOfflineClusters(STATE.itemsCache, {
      sourceLanguage: (STATE.itemsCache[0] && STATE.itemsCache[0].sourceLanguage) || 'en',
      includeHygiene: true
    });
    STATE.clusters = raw.filter(function (c) { return !dismissed.has(clusterDismissKey(c)); });
    STATE.selected.clear();
    STATE.clusters.forEach(function (c) {
      if (c.recommendedAction !== 'skip' && c.kind !== 'homograph' && c.kind !== 'translation_match') {
        STATE.selected.add(c.id);
      }
    });
    renderFilters();
    renderList();
    updateFooter();
  }

  function setProgress(show, text, pct) {
    const barWrap = $('mdb-con-progress');
    if (!barWrap) return;
    barWrap.classList.toggle('hidden', !show);
    const lbl = $('mdb-con-progress-lbl');
    if (lbl && text !== undefined) lbl.textContent = text;
    const bar = $('mdb-con-progress-bar');
    if (bar && typeof pct === 'number') {
      const clamped = Math.max(0.03, Math.min(1, pct / 100));
      bar.style.transform = 'scaleX(' + clamped + ')';
    }
  }

  async function runAiDeepScan() {
    if (STATE.aiRunning) return;
    const ai = getAi();
    const eng = getEngine();
    if (!ai || !eng) {
      notify(tr('docWbAiUnavailable', 'Local AI service unavailable.'), true);
      return;
    }
    const currentSig = getContextSignature(STATE.scope);
    if (STATE.contextSig !== currentSig) {
      runOfflineScan();
    }
    if (!STATE.itemsCache.length) STATE.itemsCache = gatherItems(STATE.scope);
    if (!STATE.itemsCache.length) {
      notify(tr('mdbAiInfNoWords', 'No words selected or visible to convert.'), true);
      return;
    }

    const myScanId = ++STATE.scanId;
    const mySig = currentSig;
    const scanItems = STATE.itemsCache.slice();
    STATE.aiRunning = true;
    STATE.abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const aiBtn = $('mdb-con-ai-scan-btn');
    if (aiBtn) aiBtn.disabled = true;
    setProgress(true, tr('docWbAiStarting', 'Preparing local AI...'), 5);

    try {
      const modelId = (global.MdbAiPrefs && typeof global.MdbAiPrefs.getModel === 'function')
        ? global.MdbAiPrefs.getModel('check')
        : '';
      const res = await ai.runDeepScan(scanItems, {
        modelId: modelId || undefined,
        sourceLanguage: (scanItems[0] && scanItems[0].sourceLanguage) || 'en',
        promptDownloadIfMissing: true,
        signal: STATE.abortCtrl ? STATE.abortCtrl.signal : undefined,
        onBatchProgress: function (p) {
          if (myScanId !== STATE.scanId || mySig !== getContextSignature(STATE.scope)) return;
          const pct = p.total ? Math.round((p.evaluated / p.total) * 100) : 0;
          setProgress(true, tr('docWbAiBatchLabel', 'Batch') + ' ' + p.batchIndex + '/' + p.totalBatches + ' · ' + p.found + ' ' + tr('mdbAiInfFoundCount', 'suggested'), pct);
        }
      });

      // Discard stale results if database/selection changed or a newer scan started
      if (myScanId !== STATE.scanId || mySig !== getContextSignature(STATE.scope)) return;

      if (!res || !res.ok) {
        notify((res && res.error) || tr('docWbAiErrFailed', 'AI analysis failed.'), true);
      } else {
        const dismissed = loadDismissed();
        const merged = eng.mergeClusterLists(STATE.clusters, res.clusters || [], scanItems)
          .filter(function (c) { return !dismissed.has(clusterDismissKey(c)); });
        const added = merged.length - STATE.clusters.length;
        STATE.clusters = merged;
        merged.forEach(function (c) {
          if (c.source === 'ai' || c.source === 'hybrid') {
            if (c.recommendedAction !== 'skip' && c.kind !== 'homograph') STATE.selected.add(c.id);
          }
        });
        renderFilters();
        renderList();
        updateFooter();
        notify(trFmt('mdbConAiDone', { n: Math.max(0, added) }, 'AI Deep Scan complete: ' + Math.max(0, added) + ' new suggestion(s).'));
      }
    } catch (err) {
      if (myScanId === STATE.scanId) {
        notify((err && err.message) || String(err), true);
      }
    } finally {
      if (myScanId === STATE.scanId) {
        STATE.aiRunning = false;
        STATE.abortCtrl = null;
        if (aiBtn) aiBtn.disabled = false;
        setProgress(false);
      }
    }
  }

  function renderFilters() {
    const el = $('mdb-con-filters');
    if (!el) return;
    const counts = { all: STATE.clusters.length };
    STATE.clusters.forEach(function (c) {
      counts[c.kind] = (counts[c.kind] || 0) + 1;
    });
    el.innerHTML = FILTER_DEFS.map(function (f) {
      const n = counts[f.id] || 0;
      const cls = 'mdb-con-chip' + (STATE.filter === f.id ? ' is-active' : '') + (n === 0 && f.id !== 'all' ? ' is-empty' : '');
      return '<button type="button" class="' + cls + '" data-con-filter="' + esc(f.id) + '">' + esc(tr(f.key, f.fallback)) + ' (' + n + ')</button>';
    }).join('');
  }

  function kindLabel(kind) {
    const def = FILTER_DEFS.find(function (d) { return d.id === kind; });
    return def ? tr(def.key, def.fallback) : kind;
  }

  function buildPreviewText(c) {
    const act = c.selectedAction;
    const prim = c.items[c.primaryIndex] || c.items[0];
    if (act === 'skip') return tr('mdbConPreviewSkip', 'No changes will be applied.');
    if (act === 'merge') {
      const others = c.items.filter(function (_it, i) { return i !== c.primaryIndex; }).map(function (it) { return it.word; });
      const parts = [tr('mdbConPrimLabel', 'Primary') + ': "' + prim.word + '"'];
      if (STATE.preserveOtherForms && others.length) parts.push('otherForms: +' + others.join(', '));
      if (STATE.autoSetRoot || c.suggestedRoot) parts.push('root: "' + (c.suggestedRoot || prim.word) + '"');
      return parts.join(' · ');
    }
    if (act === 'connect') {
      return tr('mdbConPreviewConnect', 'Keep separate · shared root') + ': "' + (c.suggestedRoot || prim.word) + '"' + (c.crossLinkAntonyms ? ' · +antonyms' : '');
    }
    if (act === 'rename') {
      return '"' + prim.word + '" -> "' + (c.targetInfinitive || prim.word) + '"' + (STATE.preserveOtherForms ? ' (otherForms: +' + prim.word + ')' : '');
    }
    if (act === 'disambiguate') {
      return tr('mdbConPreviewDisambig', 'Keep separate · add sense labels to distinguish meanings.');
    }
    if (act === 'clean') {
      return (c.hygieneOps && c.hygieneOps.summary) || tr('mdbConPreviewClean', 'Clean self-references and duplicates.');
    }
    if (act === 'fix_def') {
      return '"' + (c.currentDefinition || '') + '" -> "' + (c.suggestedDefinition || '') + '"';
    }
    return '';
  }

  function renderCard(c) {
    const checked = STATE.selected.has(c.id) && c.selectedAction !== 'skip' ? ' checked' : '';
    const isHom = c.kind === 'homograph';
    const isSkip = c.selectedAction === 'skip';
    const cls = 'mdb-con-card' + (isHom ? ' is-homograph' : '') + (isSkip ? ' is-skipped' : '');

    const pillsHtml = c.items.map(function (it, idx) {
      const isPrim = idx === c.primaryIndex && c.items.length > 1;
      const meta = [it.pos, it.fileName].filter(Boolean).join(' · ');
      return '<button type="button" class="mdb-con-word-pill' + (isPrim ? ' is-primary' : '') + '" data-con-act="set-primary" data-con-id="' + esc(c.id) + '" data-con-idx="' + idx + '">'
        + '<span>' + esc(it.word) + '</span>'
        + (meta ? '<span class="mdb-con-word-meta">[' + esc(meta) + ']</span>' : '')
        + '</button>';
    }).join('');

    const actionOptions = [
      { id: 'merge', label: tr('mdbConActMerge', 'Merge into Primary'), show: c.items.length > 1 },
      { id: 'connect', label: tr('mdbConActConnect', 'Connect as Family'), show: c.items.length > 1 },
      { id: 'rename', label: tr('mdbConActRename', 'Rename to Infinitive'), show: c.items.length === 1 && c.kind !== 'hygiene' },
      { id: 'disambiguate', label: tr('mdbConActDisambig', 'Disambiguate (Sense)'), show: isHom },
      { id: 'fix_def', label: tr('mdbConActFixDef', 'Update Definition Tense'), show: c.kind === 'def_tense' },
      { id: 'clean', label: tr('mdbConActClean', 'Clean Hygiene'), show: c.kind === 'hygiene' },
      { id: 'skip', label: tr('mdbConActSkip', 'Skip'), show: true }
    ].filter(function (o) { return o.show; });

    const actionSelect = '<select class="mdb-con-select" data-con-action-sel="' + esc(c.id) + '">'
      + actionOptions.map(function (o) {
        return '<option value="' + esc(o.id) + '"' + (c.selectedAction === o.id ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';

    let extraInputs = '';
    if (c.selectedAction === 'merge' || c.selectedAction === 'connect') {
      extraInputs += '<label class="mdb-con-field-lbl">' + esc(tr('mdbRmBadgeRoot', 'Root'))
        + ' <input type="text" class="mdb-con-input" data-con-root="' + esc(c.id) + '" value="' + esc(c.suggestedRoot || '') + '" /></label>';
    }
    if (c.selectedAction === 'rename') {
      extraInputs += '<label class="mdb-con-field-lbl">' + esc(tr('mdbBtnToInfinitive', 'Infinitive'))
        + ' <input type="text" class="mdb-con-input" data-con-inf="' + esc(c.id) + '" value="' + esc(c.targetInfinitive || '') + '" /></label>';
    }
    if (c.selectedAction === 'fix_def') {
      extraInputs += '<label class="mdb-con-field-lbl" style="flex:1 1 100%;">' + esc(tr('mdbConDefLabel', 'Definition'))
        + ' <input type="text" class="mdb-con-input" style="flex:1 1 auto;min-width:220px;" data-con-def="' + esc(c.id) + '" value="' + esc(c.suggestedDefinition || '') + '" /></label>';
    }
    if (c.selectedAction === 'merge' && c.meta && c.meta.levels && c.meta.levels.length > 1) {
      extraInputs += '<label class="mdb-con-field-lbl">' + esc(tr('mdbConLevelLabel', 'Level'))
        + ' <select class="mdb-con-select" data-con-lvl="' + esc(c.id) + '">'
        + '<option value="primary"' + (c.levelStrategy === 'primary' ? ' selected' : '') + '>' + esc(tr('mdbConLvlPrimary', 'Primary')) + '</option>'
        + '<option value="lowest"' + (c.levelStrategy === 'lowest' ? ' selected' : '') + '>' + esc(tr('mdbConLvlLowest', 'Lowest')) + ' (' + esc(c.meta.levels[0]) + ')</option>'
        + '<option value="highest"' + (c.levelStrategy === 'highest' ? ' selected' : '') + '>' + esc(tr('mdbConLvlHighest', 'Highest')) + ' (' + esc(c.meta.levels[c.meta.levels.length - 1]) + ')</option>'
        + '</select></label>';
    }
    if (c.selectedAction === 'disambiguate') {
      extraInputs += c.items.map(function (it, idx) {
        const val = (c.senseSuggestions && c.senseSuggestions[idx]) || '';
        return '<label class="mdb-con-field-lbl">' + esc(it.word) + ' #' + (idx + 1)
          + ' <input type="text" class="mdb-con-input" data-con-sense="' + esc(c.id) + '" data-con-sense-idx="' + idx + '" value="' + esc(val) + '" placeholder="sense..." /></label>';
      }).join('');
    }

    const srcBadge = '<span class="mdb-con-src-badge' + (c.source === 'ai' || c.source === 'hybrid' ? ' is-ai' : '') + '">' + esc(c.source) + '</span>';
    const editorBtn = c.items.length > 1
      ? '<button type="button" class="btn btn-secondary btn-sm" data-con-act="open-root-merge" data-con-id="' + esc(c.id) + '">' + esc(tr('mdbConFieldEditor', 'Field Editor')) + '</button>'
      : '';

    return '<div class="' + cls + '" data-con-card="' + esc(c.id) + '">'
      + '<div class="mdb-con-card-hd">'
      + '  <label class="mdb-con-card-chk"><input type="checkbox" data-con-chk="' + esc(c.id) + '"' + checked + ' />'
      + '    <span class="mdb-con-badge mdb-con-badge-' + esc(c.kind) + '">' + esc(kindLabel(c.kind)) + '</span></label>'
      + srcBadge
      + (c.meta && c.meta.isCrossFile ? '<span class="mdb-con-src-badge">' + esc(tr('mdbConCrossFile', 'Cross-file')) + '</span>' : '')
      + '  <span class="mdb-con-hd-spacer"></span>'
      + editorBtn
      + '  <button type="button" class="mdb-con-icon-btn" data-con-act="dismiss" data-con-id="' + esc(c.id) + '" aria-label="' + esc(tr('mdbRmDismiss', 'Dismiss')) + '">'
      + '    <img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>'
      + '</div>'
      + '<div class="mdb-con-reason">' + esc(c.reason) + '</div>'
      + '<div class="mdb-con-words">' + pillsHtml + '</div>'
      + '<div class="mdb-con-controls">' + actionSelect + extraInputs + '</div>'
      + '<div class="mdb-con-preview" data-con-preview="' + esc(c.id) + '">' + esc(buildPreviewText(c)) + '</div>'
      + '</div>';
  }

  function renderList() {
    const body = $('mdb-con-body');
    if (!body) return;
    const visible = STATE.clusters.filter(function (c) {
      return STATE.filter === 'all' || c.kind === STATE.filter;
    });
    if (!visible.length) {
      body.innerHTML = '<div class="mdb-con-empty">' + esc(tr('mdbConEmpty', 'No consolidation suggestions for this filter. Try running Deep Scan (+ Local AI).')) + '</div>';
      return;
    }
    body.innerHTML = visible.map(renderCard).join('');
  }

  function updateFooter() {
    const count = Array.from(STATE.selected).filter(function (id) {
      const c = STATE.clusters.find(function (x) { return x.id === id; });
      return c && c.selectedAction !== 'skip';
    }).length;
    const applyBtn = $('mdb-con-apply-btn');
    if (applyBtn) {
      applyBtn.disabled = count === 0;
      applyBtn.textContent = tr('mdbConApplySelected', 'Apply Selected') + ' (' + count + ')';
    }
    const undoBtn = $('mdb-con-undo-btn');
    if (undoBtn) undoBtn.disabled = !STATE.lastSnapshot;
    const restoreBtn = $('mdb-con-restore-dismissed');
    if (restoreBtn) {
      const n = loadDismissed().size;
      restoreBtn.classList.toggle('hidden', n === 0);
      restoreBtn.textContent = trFmt('mdbRmRestoreDismissed', { n: n }, 'Restore dismissed (' + n + ')');
    }
  }

  function updateCardPreview(c) {
    const el = document.querySelector('[data-con-preview="' + CSS.escape(c.id) + '"]');
    if (el) el.textContent = buildPreviewText(c);
  }

  async function applySelected() {
    const bridge = getBridge();
    const eng = getEngine();
    if (!bridge || !bridge.S || !eng) return;

    const chosen = STATE.clusters.filter(function (c) {
      return STATE.selected.has(c.id) && c.selectedAction !== 'skip';
    });
    if (!chosen.length) return;

    const files = bridge.S.files;
    const touchedFiles = new Set();
    chosen.forEach(function (c) {
      c.items.forEach(function (it) { touchedFiles.add(it.fi); });
      if (c.hygieneOps && Array.isArray(c.hygieneOps.backLinks)) {
        c.hygieneOps.backLinks.forEach(function (bl) {
          const p = String(bl.targetKey || '').split(':');
          if (!Number.isNaN(Number(p[0]))) touchedFiles.add(Number(p[0]));
        });
      }
    });

    STATE.lastSnapshot = eng.createSnapshot(files, Array.from(touchedFiles));
    STATE.lastSnapshotSig = getContextSignature(STATE.scope);
    const deleteByFile = new Map();
    let mergedCount = 0;
    let connectedCount = 0;
    let renamedCount = 0;
    let disambigCount = 0;
    let cleanedCount = 0;

    chosen.forEach(function (c) {
      if (c.selectedAction === 'merge' && c.items.length > 1) {
        const res = eng.mergeClusterRecords(c.items, c.primaryIndex, {
          preserveOtherForms: STATE.preserveOtherForms,
          autoSetRoot: STATE.autoSetRoot,
          rootVal: c.suggestedRoot,
          levelStrategy: c.levelStrategy
        });
        if (files[res.targetFi] && files[res.targetFi].records[res.targetRi]) {
          files[res.targetFi].records[res.targetRi] = res.mergedRecord;
        }
        res.deleteTargets.forEach(function (dt) {
          if (!deleteByFile.has(dt.fi)) deleteByFile.set(dt.fi, new Set());
          deleteByFile.get(dt.fi).add(dt.ri);
        });
        mergedCount++;
      } else if (c.selectedAction === 'connect' && c.items.length > 1) {
        const updates = eng.connectClusterRecords(c.items, c.suggestedRoot || (c.items[c.primaryIndex] && c.items[c.primaryIndex].word), {
          crossLinkOtherForms: STATE.preserveOtherForms,
          crossLinkAntonyms: c.crossLinkAntonyms
        });
        updates.forEach(function (u) {
          if (files[u.fi] && files[u.fi].records[u.ri]) {
            files[u.fi].records[u.ri] = u.record;
          }
        });
        connectedCount++;
      } else if (c.selectedAction === 'rename' && c.items[0] && c.targetInfinitive) {
        const it = c.items[0];
        if (files[it.fi] && files[it.fi].records[it.ri]) {
          files[it.fi].records[it.ri] = eng.renameRecordToInfinitive(files[it.fi].records[it.ri], c.targetInfinitive, {
            preserveOtherForms: STATE.preserveOtherForms,
            autoSetRoot: STATE.autoSetRoot
          });
          renamedCount++;
        }
      } else if (c.selectedAction === 'disambiguate') {
        c.items.forEach(function (it, idx) {
          const sense = c.senseSuggestions && c.senseSuggestions[idx];
          if (sense && files[it.fi] && files[it.fi].records[it.ri]) {
            files[it.fi].records[it.ri] = eng.disambiguateRecord(files[it.fi].records[it.ri], sense);
          }
        });
        disambigCount++;
      } else if (c.selectedAction === 'fix_def' && c.items[0] && c.suggestedDefinition) {
        const it = c.items[0];
        if (files[it.fi] && files[it.fi].records[it.ri]) {
          files[it.fi].records[it.ri] = eng.applyDefinitionTenseFix(files[it.fi].records[it.ri], c.suggestedDefinition);
          cleanedCount++;
        }
      } else if (c.selectedAction === 'clean' && c.items[0]) {
        const it = c.items[0];
        if (files[it.fi] && files[it.fi].records[it.ri]) {
          files[it.fi].records[it.ri] = eng.cleanRecordHygiene(files[it.fi].records[it.ri]);
        }
        if (STATE.symmetricBackLinks && c.hygieneOps && Array.isArray(c.hygieneOps.backLinks)) {
          c.hygieneOps.backLinks.forEach(function (bl) {
            const p = String(bl.targetKey || '').split(':');
            const tfi = Number(p[0]);
            const tri = Number(p[1]);
            const tRec = files[tfi] && files[tfi].records && files[tfi].records[tri];
            if (!tRec) return;
            const arr = Array.isArray(tRec[bl.field]) ? tRec[bl.field].slice() : [];
            const exists = arr.some(function (w) { return String(w).toLowerCase() === String(bl.addWord).toLowerCase(); });
            if (!exists) {
              arr.push(bl.addWord);
              tRec[bl.field] = arr;
            }
          });
        }
        cleanedCount++;
      }
    });

    // Delete merged secondary records in descending index order per file
    deleteByFile.forEach(function (riSet, fi) {
      if (!files[fi] || !Array.isArray(files[fi].records)) return;
      Array.from(riSet).sort(function (a, b) { return b - a; }).forEach(function (ri) {
        files[fi].records.splice(ri, 1);
      });
    });

    for (const fi of touchedFiles) {
      await bridge.saveFile(fi);
    }
    if (bridge.S.batchSel) bridge.S.batchSel.clear();
    bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
    bridge.renderAll();

    const parts = [];
    if (mergedCount) parts.push('Merged ' + mergedCount);
    if (connectedCount) parts.push('Connected ' + connectedCount);
    if (renamedCount) parts.push('Renamed ' + renamedCount);
    if (disambigCount) parts.push('Disambiguated ' + disambigCount);
    if (cleanedCount) parts.push('Cleaned ' + cleanedCount);
    notify(tr('mdbConAppliedPrefix', 'Consolidation applied') + ': ' + parts.join(' · '));

    runOfflineScan();
  }

  async function undoLastApply() {
    const bridge = getBridge();
    const eng = getEngine();
    if (!bridge || !eng || !STATE.lastSnapshot) return;
    const restored = eng.restoreSnapshot(bridge.S.files, STATE.lastSnapshot);
    STATE.lastSnapshot = null;
    STATE.lastSnapshotSig = '';
    for (let i = 0; i < restored.length; i++) {
      await bridge.saveFile(restored[i]);
    }
    bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
    bridge.renderAll();
    notify(tr('mdbConUndone', 'Last consolidation reverted.'));
    runOfflineScan();
  }

  function bindEvents() {
    if (STATE.bound) return;
    const bg = $('mdb-consolidate-bg');
    if (!bg) return;
    STATE.bound = true;

    bg.addEventListener('click', function (ev) {
      const filterBtn = ev.target.closest('[data-con-filter]');
      if (filterBtn) {
        STATE.filter = filterBtn.getAttribute('data-con-filter') || 'all';
        renderFilters();
        renderList();
        return;
      }
      const actBtn = ev.target.closest('[data-con-act]');
      if (!actBtn) return;
      const act = actBtn.getAttribute('data-con-act');
      const id = actBtn.getAttribute('data-con-id');
      if (act === 'close') { close(); return; }
      if (act === 'offline-scan') { runOfflineScan(); return; }
      if (act === 'ai-scan') { runAiDeepScan(); return; }
      if (act === 'ai-cancel') {
        if (STATE.abortCtrl) STATE.abortCtrl.abort();
        if (global.SlmService && typeof global.SlmService.abort === 'function') global.SlmService.abort();
        return;
      }
      if (act === 'sel-rec') {
        STATE.selected.clear();
        STATE.clusters.forEach(function (c) {
          if (c.recommendedAction !== 'skip' && c.kind !== 'homograph' && c.kind !== 'translation_match') {
            STATE.selected.add(c.id);
          }
        });
        renderList();
        updateFooter();
        return;
      }
      if (act === 'sel-none') {
        STATE.selected.clear();
        renderList();
        updateFooter();
        return;
      }
      if (act === 'restore-dismissed') {
        saveDismissed(new Set());
        runOfflineScan();
        return;
      }
      if (act === 'apply') { applySelected(); return; }
      if (act === 'undo') { undoLastApply(); return; }

      const cluster = STATE.clusters.find(function (x) { return x.id === id; });
      if (!cluster) return;
      if (act === 'set-primary') {
        cluster.primaryIndex = Number(actBtn.getAttribute('data-con-idx')) || 0;
        const p = cluster.items[cluster.primaryIndex];
        if (p) cluster.suggestedRoot = p.rec.root || p.word;
        renderList();
      } else if (act === 'dismiss') {
        const d = loadDismissed();
        d.add(clusterDismissKey(cluster));
        saveDismissed(d);
        STATE.clusters = STATE.clusters.filter(function (x) { return x.id !== id; });
        STATE.selected.delete(id);
        renderFilters();
        renderList();
        updateFooter();
      } else if (act === 'open-root-merge') {
        const bridge = getBridge();
        if (bridge && typeof bridge.openInRootMerge === 'function') {
          bridge.openInRootMerge(cluster.items);
        }
      }
    });

    bg.addEventListener('change', function (ev) {
      const t = ev.target;
      if (t.id === 'mdb-con-scope-sel') {
        STATE.scope = t.value === 'selected' ? 'selected' : 'all';
        runOfflineScan();
        return;
      }
      if (t.id === 'mdb-con-opt-other') { STATE.preserveOtherForms = t.checked; renderList(); return; }
      if (t.id === 'mdb-con-opt-root') { STATE.autoSetRoot = t.checked; renderList(); return; }
      if (t.id === 'mdb-con-opt-sym') { STATE.symmetricBackLinks = t.checked; return; }

      const chkId = t.getAttribute('data-con-chk');
      if (chkId) {
        if (t.checked) STATE.selected.add(chkId);
        else STATE.selected.delete(chkId);
        updateFooter();
        return;
      }
      const actSelId = t.getAttribute('data-con-action-sel');
      if (actSelId) {
        const c = STATE.clusters.find(function (x) { return x.id === actSelId; });
        if (c) {
          c.selectedAction = t.value;
          if (c.selectedAction === 'skip') STATE.selected.delete(c.id);
          else STATE.selected.add(c.id);
          renderList();
          updateFooter();
        }
        return;
      }
      const lvlId = t.getAttribute('data-con-lvl');
      if (lvlId) {
        const c = STATE.clusters.find(function (x) { return x.id === lvlId; });
        if (c) c.levelStrategy = t.value;
      }
    });

    bg.addEventListener('input', function (ev) {
      const t = ev.target;
      const rootId = t.getAttribute('data-con-root');
      if (rootId) {
        const c = STATE.clusters.find(function (x) { return x.id === rootId; });
        if (c) { c.suggestedRoot = t.value; updateCardPreview(c); }
        return;
      }
      const infId = t.getAttribute('data-con-inf');
      if (infId) {
        const c = STATE.clusters.find(function (x) { return x.id === infId; });
        if (c) { c.targetInfinitive = t.value; updateCardPreview(c); }
        return;
      }
      const defId = t.getAttribute('data-con-def');
      if (defId) {
        const c = STATE.clusters.find(function (x) { return x.id === defId; });
        if (c) { c.suggestedDefinition = t.value; updateCardPreview(c); }
        return;
      }
      const senseId = t.getAttribute('data-con-sense');
      if (senseId) {
        const c = STATE.clusters.find(function (x) { return x.id === senseId; });
        const idx = Number(t.getAttribute('data-con-sense-idx')) || 0;
        if (c) {
          if (!Array.isArray(c.senseSuggestions)) c.senseSuggestions = [];
          c.senseSuggestions[idx] = t.value;
        }
      }
    });
  }

  function open(options) {
    const opts = options || {};
    bindEvents();
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') return;
    const hasSel = bridge.S.batchSel && bridge.S.batchSel.size > 0;
    STATE.scope = opts.scope || (hasSel ? 'selected' : 'all');
    STATE.filter = opts.initialFilter || 'all';
    const scopeEl = $('mdb-con-scope-sel');
    if (scopeEl) scopeEl.value = STATE.scope;

    clearStaleResults(getContextSignature(STATE.scope));

    const bg = $('mdb-consolidate-bg');
    if (bg) bg.classList.remove('hidden');
    if (global.ManageDatabaseConsolidatePanel && typeof global.ManageDatabaseConsolidatePanel.syncOpen === 'function') {
      global.ManageDatabaseConsolidatePanel.syncOpen('consolidate-db');
    }

    runOfflineScan();
    if (opts.autoRunAi) runAiDeepScan();
  }

  function close() {
    abortActiveAiScan();
    const bg = $('mdb-consolidate-bg');
    if (bg) bg.classList.add('hidden');
  }

  global.MdbConsolidateModal = {
    open,
    close,
    runOfflineScan,
    runAiDeepScan,
    resetContext: function () { clearStaleResults(''); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
