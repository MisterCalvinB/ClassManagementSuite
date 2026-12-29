/**
 * db-verifier-engine.js — Orchestrator for Manage Database "Verify Database".
 *
 * Combines:
 *  - MdbSchemaVerifier (schema checks across all database types)
 *  - MdbContentVerifier (pluggable content/typo/duplicate/cross-ref checks)
 *  - MdbVerifierStore (persistent report + reconciliation in user/database-verification-report.json)
 *
 * Also exposes incremental checks for:
 *  - new file import (verifyFileImport)
 *  - single word creation/edit (verifySingleRecord)
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbDatabaseVerifier = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  function getStore() { return root && root.MdbVerifierStore ? root.MdbVerifierStore : null; }
  function getSchemaVerifier() { return root && root.MdbSchemaVerifier ? root.MdbSchemaVerifier : null; }
  function getContentVerifier() { return root && root.MdbContentVerifier ? root.MdbContentVerifier : null; }
  function getBridge() { return root && root.MdbSchemaBridge ? root.MdbSchemaBridge : null; }

  function recordLabelFor(rec, typeKey, idx) {
    if (!rec || typeof rec !== 'object') return 'Record #' + (idx + 1);
    const primary = rec.word || rec.term || rec.quote || rec.title || rec.topic || rec.question || rec.sentence || rec.correct || rec.name || rec.role || rec.label || '';
    if (primary) {
      const s = String(primary).trim();
      return s.length > 60 ? (s.slice(0, 57) + '...') : s;
    }
    return 'Record #' + (idx + 1);
  }

  function recordKeyFor(rec, idx) {
    if (!rec || typeof rec !== 'object') return 'row_' + idx;
    const primary = rec.word || rec.term || rec.quote || rec.title || rec.topic || rec.question || rec.sentence || rec.correct || rec.name || rec.role || rec.label || '';
    return String(primary).trim().toLowerCase() || ('row_' + idx);
  }

  /**
   * Convert aggregated MdbSchemaVerifier issues into flat, record-linked issue objects
   * compatible with MdbVerifierStore.
   */
  function expandSchemaIssues(schemaReport, records, typeKey, fileName, source) {
    const out = [];
    if (!schemaReport || !Array.isArray(schemaReport.issues)) return out;
    const list = Array.isArray(records) ? records : [];

    for (let i = 0; i < schemaReport.issues.length; i++) {
      const si = schemaReport.issues[i];
      const samples = Array.isArray(si.samples) && si.samples.length ? si.samples : [{ index: -1, detail: '' }];
      const isFileLevel = si.code === 'unexpected_var_name' || si.code === 'parse_error';
      if (isFileLevel) {
        out.push({
          typeKey: typeKey,
          fileName: fileName,
          recordId: '',
          recordKey: 'file',
          recordIndex: -1,
          recordLabel: fileName || 'File',
          category: 'schema',
          severity: si.severity || 'warning',
          ruleCode: si.code,
          field: si.field || '',
          message: si.message,
          currentValue: si.samples && si.samples[0] ? (si.samples[0].detail || '') : '',
          suggestedValue: null,
          fixAction: si.fixAction || null,
          fixable: Boolean(si.fixable),
          source: source || 'scan'
        });
        continue;
      }

      // Limit per-rule expansion for huge databases so the report stays snappy
      const cap = Math.min(samples.length, 50);
      for (let s = 0; s < cap; s++) {
        const smp = samples[s];
        const rIdx = typeof smp.index === 'number' ? smp.index : -1;
        const rec = (rIdx >= 0 && rIdx < list.length) ? list[rIdx] : null;
        out.push({
          typeKey: typeKey,
          fileName: fileName,
          recordId: rec && rec.id ? String(rec.id) : '',
          recordKey: rec ? recordKeyFor(rec, rIdx) : ('row_' + rIdx),
          recordIndex: (rec && typeof rec._ri === 'number') ? rec._ri : rIdx,
          recordLabel: rec ? recordLabelFor(rec, typeKey, rIdx) : (smp.label || ('Record #' + (rIdx + 1))),
          category: 'schema',
          severity: si.severity || 'warning',
          ruleCode: si.code,
          field: si.field || '',
          message: si.message,
          currentValue: rec && si.field ? (rec[si.field] !== undefined ? rec[si.field] : '') : (smp.detail || ''),
          suggestedValue: null,
          fixAction: si.fixAction || null,
          fixable: Boolean(si.fixable),
          source: source || 'scan'
        });
      }
    }
    return out;
  }

  function getCustomColumnKeys(typeKey) {
    const bridge = getBridge();
    if (!bridge || typeof bridge.getCustomColumns !== 'function') return [];
    try {
      return (bridge.getCustomColumns(typeKey) || []).map(c => c.key).filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  function runChecksOnRecords(records, typeKey, fileName, opts) {
    const options = opts || {};
    const source = options.source || 'scan';
    const sv = getSchemaVerifier();
    const cv = getContentVerifier();
    const issues = [];

    if (sv && typeof sv.verifyRecordsAgainstType === 'function') {
      const schemaReport = sv.verifyRecordsAgainstType(records, typeKey, {
        varName: options.varName || null,
        customColumnKeys: getCustomColumnKeys(typeKey)
      });
      issues.push.apply(issues, expandSchemaIssues(schemaReport, records, typeKey, fileName, source));
    }

    if (cv && typeof cv.verifyRecordsContent === 'function') {
      const contentIssues = cv.verifyRecordsContent(records, typeKey, {
        fileName: fileName,
        source: source,
        wordIndex: options.wordIndex || null,
        allRecords: options.allRecords || records,
        existingRecordsForDuplicates: options.existingRecordsForDuplicates || null
      });
      issues.push.apply(issues, contentIssues);
    }

    return issues;
  }

  /**
   * Scan all loaded files for a given typeKey (defaults to active bridge typeKey).
   */
  async function scanLoadedFiles(opts) {
    const bridge = getBridge();
    const store = getStore();
    const cv = getContentVerifier();
    if (!bridge || !bridge.S || !store) {
      return { ok: false, error: 'Verifier unavailable' };
    }

    const options = opts || {};
    const typeKey = options.typeKey || bridge.S.typeKey;
    if (!typeKey) return { ok: false, error: 'No database type selected' };

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const targetFiles = (options.fileIndex != null && files[options.fileIndex])
      ? [files[options.fileIndex]]
      : files.filter(f => f && f.status === 'loaded');

    if (!targetFiles.length) {
      return { ok: true, found: 0, added: 0, reopened: 0, autoFixed: 0, counts: store.getCounts() };
    }

    // Build shared cross-bank vocabulary index once for wordbanks, or collect all records for cross-ID checks
    let allWords = [];
    let wordIndex = null;
    if ((typeKey === 'wordbanks' || typeKey === 'competences') && Array.isArray(files)) {
      for (let i = 0; i < files.length; i++) {
        if (files[i] && files[i].status === 'loaded' && Array.isArray(files[i].records)) {
          allWords.push.apply(allWords, files[i].records);
        }
      }
      if (typeKey === 'wordbanks' && cv && typeof cv.buildWordIndex === 'function') {
        wordIndex = cv.buildWordIndex(allWords);
      }
    }

    const foundIssues = [];
    const fileNames = [];
    for (let i = 0; i < targetFiles.length; i++) {
      const f = targetFiles[i];
      fileNames.push(f.name);
      const recs = Array.isArray(f.records) ? f.records : [];
      const fileIssues = runChecksOnRecords(recs, typeKey, f.name, {
        varName: f.varName || null,
        source: options.source || 'scan',
        wordIndex: wordIndex,
        allRecords: allWords.length ? allWords : recs
      });
      foundIssues.push.apply(foundIssues, fileIssues);
    }

    const result = await store.reconcileIssues(foundIssues, {
      typeKey: typeKey,
      fileNames: fileNames,
      isFullTypeScan: options.fileIndex == null,
      excludeSources: ['ai', 'ai_audit'],
      source: options.source || 'scan'
    });

    updateToolbarBadge(result.counts);
    return Object.assign({ ok: true, typeKey, scannedFiles: fileNames.length }, result);
  }

  /**
   * Incremental non-blocking check after creating or editing a single record.
   */
  async function verifySingleRecord(record, typeKey, fileName, opts) {
    const store = getStore();
    const cv = getContentVerifier();
    if (!store || !record || !typeKey) return null;

    const options = opts || {};
    const existing = Array.isArray(options.existingRecords) ? options.existingRecords : [];
    const recIdx = typeof options.recordIndex === 'number' ? options.recordIndex : -1;
    const recCopy = Object.assign({}, record, { _ri: recIdx });
    const otherRecords = existing.filter((r, idx) => idx !== recIdx && r !== record);

    let wordIndex = null;
    if (typeKey === 'wordbanks' && cv && typeof cv.buildWordIndex === 'function') {
      wordIndex = cv.buildWordIndex(otherRecords.concat([recCopy]));
    }

    const found = runChecksOnRecords([recCopy], typeKey, fileName || '', {
      source: options.source || 'create',
      wordIndex: wordIndex,
      allRecords: otherRecords.concat([recCopy]),
      existingRecordsForDuplicates: otherRecords
    });

    const recId = record.id ? String(record.id) : '';
    const recKey = recordKeyFor(record, recIdx);
    const res = await store.reconcileIssues(found, {
      typeKey: typeKey,
      fileNames: fileName ? [fileName] : undefined,
      recordIds: recId ? [recId] : undefined,
      recordKeys: recKey ? [recKey] : undefined,
      excludeSources: ['ai', 'ai_audit'],
      source: options.source || 'create'
    });

    updateToolbarBadge(res.counts);
    return res;
  }

  /**
   * Incremental non-blocking check after importing/creating a new database file.
   */
  async function verifyFileImport(records, typeKey, fileName, opts) {
    const store = getStore();
    const cv = getContentVerifier();
    if (!store || !typeKey) return null;

    const options = opts || {};
    const recs = Array.isArray(records) ? records : [];
    let wordIndex = null;
    if (typeKey === 'wordbanks' && cv && typeof cv.buildWordIndex === 'function') {
      wordIndex = cv.buildWordIndex(recs);
    }

    const found = runChecksOnRecords(recs, typeKey, fileName || '', {
      varName: options.varName || null,
      source: options.source || 'import',
      wordIndex: wordIndex,
      allRecords: recs
    });

    const res = await store.reconcileIssues(found, {
      typeKey: typeKey,
      fileNames: fileName ? [fileName] : undefined,
      excludeSources: ['ai', 'ai_audit'],
      source: options.source || 'import'
    });

    updateToolbarBadge(res.counts);
    return res;
  }

  /**
   * Apply a single issue fix directly onto the in-memory record and save the file.
   */
  async function applyIssueFix(issueOrId, customValue) {
    const bridge = getBridge();
    const store = getStore();
    if (!bridge || !bridge.S || !store || !issueOrId) return { ok: false, error: 'Unavailable' };
    const issue = typeof issueOrId === 'string'
      ? (store.getCached().issues || []).find(it => it && it.id === issueOrId)
      : issueOrId;
    if (!issue) return { ok: false, error: 'Issue not found.' };

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const fi = files.findIndex(f => f && f.name === issue.fileName);
    if (fi === -1 || !Array.isArray(files[fi].records)) {
      return { ok: false, error: 'Target file is not currently loaded.' };
    }
    const recs = files[fi].records;
    let rec = null;
    if (issue.recordId) {
      rec = recs.find(r => r && String(r.id) === String(issue.recordId));
    }
    if (!rec && issue.recordIndex >= 0 && issue.recordIndex < recs.length) {
      rec = recs[issue.recordIndex];
    }
    if (!rec && issue.recordKey) {
      rec = recs.find((r, idx) => recordKeyFor(r, idx) === issue.recordKey);
    }
    if (!rec) return { ok: false, error: 'Target record could not be located.' };

    const field = issue.field;
    if (!field) return { ok: false, error: 'No target field on issue.' };

    if (customValue !== undefined) {
      rec[field] = customValue;
    } else if (issue.fixAction === 'set_value' && issue.suggestedValue !== null && issue.suggestedValue !== undefined) {
      rec[field] = issue.suggestedValue;
    } else if (issue.fixAction === 'coerce_type') {
      const sv = getSchemaVerifier();
      if (sv && typeof sv.applySafeFixes === 'function') {
        sv.applySafeFixes([rec], issue.typeKey);
      }
    } else {
      return { ok: false, error: 'No automatic fix available for this issue.' };
    }

    const saved = await bridge.saveFile(fi);
    if (!saved) return { ok: false, error: 'Failed to save file.' };

    await store.setIssueStatus(issue.id, 'fixed');
    if (typeof bridge.renderAll === 'function') {
      try { bridge.renderAll(); } catch (_) {}
    }
    updateToolbarBadge(store.getCounts());
    return { ok: true };
  }

  /**
   * Apply all safe automatic fixes across currently loaded files for the active type.
   */
  async function applyAllSafeFixes() {
    const bridge = getBridge();
    const store = getStore();
    const sv = getSchemaVerifier();
    if (!bridge || !bridge.S || !store) return { ok: false, fixedCount: 0 };

    const typeKey = bridge.S.typeKey;
    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const pendingFixable = store.queryIssues({ status: 'pending', typeKey: typeKey }).filter(it => it.fixable);
    const touchedFiles = new Set();
    let fixedCount = 0;

    // 1. Run schema safe fixes on loaded files
    if (sv && typeof sv.applySafeFixes === 'function') {
      for (let fi = 0; fi < files.length; fi++) {
        const f = files[fi];
        if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) continue;
        const res = sv.applySafeFixes(f.records, typeKey);
        if (res && res.fixedCount > 0) {
          fixedCount += res.fixedCount;
          touchedFiles.add(fi);
        }
      }
    }

    // 2. Apply content suggested values
    const fixedIds = [];
    for (let i = 0; i < pendingFixable.length; i++) {
      const it = pendingFixable[i];
      if (it.fixAction !== 'set_value' || it.suggestedValue === null || it.suggestedValue === undefined) continue;
      const fi = files.findIndex(f => f && f.name === it.fileName);
      if (fi === -1 || !Array.isArray(files[fi].records)) continue;
      const recs = files[fi].records;
      let rec = it.recordId ? recs.find(r => r && String(r.id) === String(it.recordId)) : null;
      if (!rec && it.recordIndex >= 0 && it.recordIndex < recs.length) rec = recs[it.recordIndex];
      if (!rec) continue;
      rec[it.field] = it.suggestedValue;
      touchedFiles.add(fi);
      fixedIds.push(it.id);
      fixedCount += 1;
    }

    for (const fi of touchedFiles) {
      await bridge.saveFile(fi);
    }
    if (fixedIds.length) {
      await store.bulkSetStatus(fixedIds, 'fixed');
    }
    if (touchedFiles.size > 0) {
      await scanLoadedFiles({ typeKey: typeKey, source: 'scan' });
      if (typeof bridge.renderAll === 'function') {
        try { bridge.renderAll(); } catch (_) {}
      }
    }
    return { ok: true, fixedCount: fixedCount, filesSaved: touchedFiles.size };
  }

  /**
   * Jump to a record in Manage Database's edit modal.
   */
  function jumpToRecord(issue) {
    const bridge = getBridge();
    if (!bridge || !bridge.S || typeof bridge.openEdit !== 'function' || !issue) return false;
    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const fi = files.findIndex(f => f && f.name === issue.fileName);
    if (fi === -1 || !Array.isArray(files[fi].records)) return false;
    const recs = files[fi].records;
    let ri = -1;
    if (issue.recordId) ri = recs.findIndex(r => r && String(r.id) === String(issue.recordId));
    if (ri === -1 && issue.recordIndex >= 0 && issue.recordIndex < recs.length) ri = issue.recordIndex;
    if (ri === -1 && issue.recordKey) ri = recs.findIndex((r, idx) => recordKeyFor(r, idx) === issue.recordKey);
    if (ri === -1) return false;
    bridge.openEdit(fi, ri);
    return true;
  }

  /**
   * Export verification report as JSON to user/database-verification-report.json
   * (already persisted there) or downloadable JSON snapshot.
   */
  async function exportReportJson() {
    const store = getStore();
    if (!store) return { ok: false };
    const report = await store.load();
    const res = await store.save(report);
    const filename = 'database-verification-report-' + new Date().toISOString().slice(0, 10) + '.json';
    const api = (root && root.Desktop && root.Desktop.isElectron && root.Desktop.isElectron()) ? root.Desktop : null;
    if (api && typeof api.saveText === 'function') {
      const saveRes = await api.saveText('user', filename, JSON.stringify(report, null, 2));
      return { ok: !!(saveRes && saveRes.ok), path: saveRes && saveRes.path ? saveRes.path : filename, filename: filename };
    }
    try {
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) {}
    return { ok: res.ok, filename: filename };
  }

  /**
   * Update the live pending-issue badge on the Verify Database menu items.
   */
  function updateToolbarBadge(counts) {
    if (typeof document === 'undefined') return;
    const store = getStore();
    const c = counts || (store ? store.getCounts() : { pending: 0 });
    const pending = Number(c.pending) || 0;
    const ids = ['verify-schema-btn'];
    ids.forEach(function (id) {
      const btn = document.getElementById(id);
      if (!btn) return;
      let badge = btn.querySelector('.dbv-nav-badge');
      if (pending > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'dbv-nav-badge';
          btn.appendChild(badge);
        }
        badge.textContent = String(pending > 999 ? '999+' : pending);
        badge.classList.toggle('is-err', (Number(c.errors) || 0) > 0);
      } else if (badge) {
        badge.remove();
      }
    });
  }

  function isAiCheckEnabled() {
    if (root && root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function') {
      return Boolean(root.DevFeatures.isEnabled('aiDocumentWordbank'));
    }
    return false;
  }

  /**
   * Persist DocumentWordbankAi.checkWordsSpelling results into the unified verification report.
   * Only reconciles source: 'ai' issues so deterministic schema/content findings are preserved.
   */
  async function recordAiSpellIssues(targets, issuesByWord, opts) {
    const store = getStore();
    const bridge = getBridge();
    if (!store || !Array.isArray(targets)) return null;

    const files = (bridge && bridge.S && Array.isArray(bridge.S.files)) ? bridge.S.files : [];
    const found = [];
    const fileNames = new Set();
    const recIds = [];
    const recKeys = [];
    const map = issuesByWord || {};

    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      if (!tgt || !tgt.word) continue;
      const f = files[tgt.fi];
      const fname = tgt.fileName || (f && f.name) || '';
      const rec = (f && Array.isArray(f.records)) ? f.records[tgt.ri] : null;
      const wStr = String(tgt.word).trim();
      const wLow = wStr.toLowerCase();
      if (fname) fileNames.add(fname);
      if (rec && rec.id) recIds.push(String(rec.id));
      recKeys.push(wLow);

      const iss = map[wLow];
      if (!iss) continue;
      const suggestions = Array.isArray(iss.suggestions) ? iss.suggestions.filter(Boolean) : [];
      const firstSug = suggestions.length ? String(suggestions[0]) : null;
      const reason = String(iss.reason || 'Possible spelling or word issue flagged by local AI.');
      found.push({
        typeKey: 'wordbanks',
        fileName: fname,
        recordId: rec && rec.id ? String(rec.id) : '',
        recordKey: wLow,
        recordIndex: typeof tgt.ri === 'number' ? tgt.ri : -1,
        recordLabel: rec ? recordLabelFor(rec, 'wordbanks', tgt.ri) : wStr,
        category: 'typo',
        severity: 'warning',
        ruleCode: 'ai_spelling',
        field: 'word',
        message: '[AI] ' + reason + (suggestions.length ? (' (suggestions: ' + suggestions.join(', ') + ')') : ''),
        currentValue: wStr,
        suggestedValue: firstSug,
        fixAction: firstSug ? 'set_value' : null,
        fixable: Boolean(firstSug),
        source: 'ai'
      });
    }

    const options = opts || {};
    const res = await store.reconcileIssues(found, {
      typeKey: 'wordbanks',
      fileNames: fileNames.size ? Array.from(fileNames) : undefined,
      recordIds: options.isFullScan ? undefined : (recIds.length ? recIds : undefined),
      recordKeys: options.isFullScan ? undefined : (recKeys.length ? recKeys : undefined),
      sources: ['ai'],
      source: 'ai'
    });

    updateToolbarBadge(res.counts);
    return res;
  }

  /**
   * Run local AI spelling/typo check on all loaded wordbank files and record into the report.
   */
  async function runAiCheckOnLoadedFiles(opts) {
    if (!isAiCheckEnabled()) {
      return { ok: false, error: 'Enable the AI Document Wordbank dev feature first.' };
    }
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') {
      return { ok: false, error: 'AI Check is currently available for Word Banks.' };
    }
    if (!root || !root.DocumentWordbankAi || typeof root.DocumentWordbankAi.checkWordsSpelling !== 'function') {
      return { ok: false, error: 'Local AI service unavailable.' };
    }

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const targets = [];
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi];
      if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) continue;
      for (let ri = 0; ri < f.records.length; ri++) {
        const rec = f.records[ri];
        if (rec && rec.word) {
          const lang = (root.MdbCatalogMeta && typeof root.MdbCatalogMeta.resolveRecordLanguage === 'function')
            ? root.MdbCatalogMeta.resolveRecordLanguage(bridge.S.typeKey || 'wordbanks', f.name, rec, 'en')
            : (rec.sourceLanguage || 'en');
          targets.push({
            fi: fi,
            ri: ri,
            fileName: f.name,
            word: String(rec.word).trim(),
            sourceLanguage: lang
          });
        }
      }
    }

    if (!targets.length) {
      return { ok: true, found: 0, added: 0, autoFixed: 0, checked: 0 };
    }

    const hasLimit = Boolean(opts && typeof opts.limit === 'number' && opts.limit > 0);
    const batchTargets = hasLimit ? targets.slice(0, opts.limit) : targets;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const aiPop = root.MdbAi || {};
    if (typeof aiPop.openProgressPopover === 'function') {
      aiPop.openProgressPopover({
        title: 'Verify Database — AI Check',
        status: 'Preparing local AI...',
        meta: batchTargets.length + ' words',
        indeterminate: true,
        onCancel: function () {
          if (ac) ac.abort();
          if (root.SlmService && typeof root.SlmService.abort === 'function') {
            try { root.SlmService.abort(); } catch (_) {}
          }
        }
      });
    }

    const selectedModelId = (opts && opts.modelId)
      || (root.MdbAiPrefs && typeof root.MdbAiPrefs.getModel === 'function' ? root.MdbAiPrefs.getModel('check') : '')
      || '';
    let unsubSlmStatus = null;
    if (root.SlmService && typeof root.SlmService.onStatusChange === 'function') {
      unsubSlmStatus = root.SlmService.onStatusChange(function (st) {
        if (!st || typeof aiPop.updateProgressPopover !== 'function') return;
        if (st.state === 'loading') {
          const pct = typeof st.progress === 'number' ? Math.round(st.progress) : null;
          aiPop.updateProgressPopover({
            status: 'Loading local AI model...' + (pct !== null ? (' ' + pct + '%') : ''),
            indeterminate: pct === null,
            percent: pct !== null ? pct : undefined
          });
        } else if (st.state === 'error' && st.error) {
          aiPop.updateProgressPopover({ status: st.error });
        }
      });
    }
    try {
      const aiRes = await root.DocumentWordbankAi.checkWordsSpelling(batchTargets, {
        modelId: selectedModelId || undefined,
        sourceLanguage: batchTargets[0].sourceLanguage || 'en',
        promptDownloadIfMissing: true,
        signal: ac ? ac.signal : undefined,
        onToken: function (_tok, partialText) {
          if (typeof aiPop.updateProgressPopover === 'function') {
            aiPop.updateProgressPopover({ incrementToken: true, partialText: partialText || '' });
          }
        },
        onBatchProgress: function (p) {
          if (typeof aiPop.updateProgressPopover === 'function') {
            const pct = p.total ? Math.round((p.evaluated / p.total) * 100) : 0;
            aiPop.updateProgressPopover({
              status: 'Batch ' + p.batchIndex + '/' + p.totalBatches,
              meta: (selectedModelId ? (selectedModelId + ' · ') : '') + p.evaluated + '/' + p.total + ' · ' + p.matched + ' flagged',
              percent: pct
            });
          }
        }
      });

      if (!aiRes || !aiRes.ok) {
        const errMsg = (aiRes && aiRes.error) || 'AI check failed.';
        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({ isError: true, status: errMsg });
        }
        return { ok: false, error: errMsg };
      }

      const recRes = await recordAiSpellIssues(batchTargets, aiRes.issuesByWord || {}, { isFullScan: batchTargets.length === targets.length });
      if (typeof aiPop.finishProgressPopover === 'function') {
        aiPop.finishProgressPopover({
          status: recRes.found > 0 ? (recRes.found + ' AI issue(s) recorded.') : 'No AI spelling issues found.',
          meta: batchTargets.length + ' words',
          autoHideMs: 2500
        });
      }
      return Object.assign({ ok: true, checked: batchTargets.length }, recRes);
    } catch (err) {
      const errMsg = (err && err.message) ? err.message : String(err);
      if (typeof aiPop.finishProgressPopover === 'function') {
        aiPop.finishProgressPopover({ isError: true, status: errMsg });
      }
      return { ok: false, error: errMsg };
    } finally {
      if (typeof unsubSlmStatus === 'function') unsubSlmStatus();
    }
  }

  function isAiDatabaseAuditEnabled() {
    if (root && root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function') {
      return Boolean(root.DevFeatures.isEnabled('aiDatabaseAudit'));
    }
    return false;
  }

  /**
   * Run semantic AI audit on loaded wordbank files (gated by aiDatabaseAudit).
   */
  async function runAiSemanticAuditOnLoadedFiles(opts) {
    if (!isAiDatabaseAuditEnabled()) {
      return { ok: false, error: 'Enable the AI Database Audit dev feature first.' };
    }
    const bridge = getBridge();
    if (!bridge || !bridge.S || bridge.S.typeKey !== 'wordbanks') {
      return { ok: false, error: 'Semantic AI Audit is currently available for Word Banks.' };
    }
    const auditEngine = root && root.MdbAiAuditEngine;
    const store = getStore();
    if (!auditEngine || typeof auditEngine.auditWordbankTargets !== 'function' || !store) {
      return { ok: false, error: 'AI Semantic Audit engine unavailable.' };
    }

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const targets = [];
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi];
      if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) continue;
      for (let ri = 0; ri < f.records.length; ri++) {
        const rec = f.records[ri];
        if (rec && rec.word) {
          const lang = (root.MdbCatalogMeta && typeof root.MdbCatalogMeta.resolveRecordLanguage === 'function')
            ? root.MdbCatalogMeta.resolveRecordLanguage('wordbanks', f.name, rec, 'en')
            : (rec.sourceLanguage || 'en');
          targets.push({ fi: fi, ri: ri, fileName: f.name, rec: rec, sourceLanguage: lang });
        }
      }
    }
    if (!targets.length) {
      return { ok: true, found: 0, checked: 0, issues: [] };
    }

    const hasLimit = Boolean(opts && typeof opts.limit === 'number' && opts.limit > 0);
    const batchTargets = hasLimit ? targets.slice(0, opts.limit) : targets;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const aiPop = root.MdbAi || {};
    if (typeof aiPop.openProgressPopover === 'function') {
      aiPop.openProgressPopover({
        title: 'AI Semantic Audit',
        status: 'Preparing local AI...',
        meta: batchTargets.length + ' words',
        indeterminate: true,
        onCancel: function () {
          if (ac) ac.abort();
          if (root.SlmService && typeof root.SlmService.abort === 'function') {
            try { root.SlmService.abort(); } catch (_) {}
          }
        }
      });
    }

    const selectedModelId = (opts && opts.modelId)
      || (root.MdbAiPrefs && typeof root.MdbAiPrefs.getModel === 'function' ? root.MdbAiPrefs.getModel('check') : '')
      || '';
    let unsubSlmStatus = null;
    if (root.SlmService && typeof root.SlmService.onStatusChange === 'function') {
      unsubSlmStatus = root.SlmService.onStatusChange(function (st) {
        if (!st || typeof aiPop.updateProgressPopover !== 'function') return;
        if (st.state === 'loading') {
          const pct = typeof st.progress === 'number' ? Math.round(st.progress) : null;
          aiPop.updateProgressPopover({
            status: 'Loading local AI model...' + (pct !== null ? (' ' + pct + '%') : ''),
            indeterminate: pct === null,
            percent: pct !== null ? pct : undefined
          });
        } else if (st.state === 'error' && st.error) {
          aiPop.updateProgressPopover({ status: st.error });
        }
      });
    }

    try {
      const auditRes = await auditEngine.auditWordbankTargets(batchTargets, {
        modelId: selectedModelId || undefined,
        checks: (opts && Array.isArray(opts.checks) && opts.checks.length) ? opts.checks : undefined,
        sourceLanguage: batchTargets[0].sourceLanguage || 'en',
        signal: ac ? ac.signal : undefined,
        onToken: function (_tok, partialText) {
          if (typeof aiPop.updateProgressPopover === 'function') {
            aiPop.updateProgressPopover({ incrementToken: true, partialText: partialText || '' });
          }
        },
        onBatchProgress: function (p) {
          if (typeof aiPop.updateProgressPopover === 'function') {
            const pct = p.total ? Math.round((p.evaluated / p.total) * 100) : 0;
            aiPop.updateProgressPopover({
              status: 'Batch ' + p.batchIndex + '/' + p.totalBatches,
              meta: (selectedModelId ? (selectedModelId + ' · ') : '') + p.evaluated + '/' + p.total + ' · ' + p.flagged + ' flagged',
              percent: pct
            });
          }
        }
      });

      if (!auditRes || !auditRes.ok) {
        const errMsg = (auditRes && auditRes.error) || 'AI semantic audit failed.';
        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({ isError: true, status: errMsg });
        }
        return { ok: false, error: errMsg };
      }

      const fileNames = Array.from(new Set(batchTargets.map(t => t.fileName).filter(Boolean)));
      const recRes = await store.reconcileIssues(auditRes.issues || [], {
        typeKey: 'wordbanks',
        fileNames: fileNames.length ? fileNames : undefined,
        sources: ['ai_audit'],
        source: 'ai_audit'
      });
      updateToolbarBadge(recRes.counts);

      if (typeof aiPop.finishProgressPopover === 'function') {
        aiPop.finishProgressPopover({
          status: recRes.found > 0 ? (recRes.found + ' semantic issue(s) found.') : 'No semantic issues found.',
          meta: batchTargets.length + ' words',
          autoHideMs: 2500
        });
      }
      return Object.assign({ ok: true, checked: batchTargets.length, issues: auditRes.issues || [] }, recRes);
    } catch (err) {
      const errMsg = (err && err.message) ? err.message : String(err);
      if (typeof aiPop.finishProgressPopover === 'function') {
        aiPop.finishProgressPopover({ isError: true, status: errMsg });
      }
      return { ok: false, error: errMsg };
    } finally {
      if (typeof unsubSlmStatus === 'function') unsubSlmStatus();
    }
  }

  return {
    scanLoadedFiles,
    verifySingleRecord,
    verifyFileImport,
    recordAiSpellIssues,
    runAiCheckOnLoadedFiles,
    isAiCheckEnabled,
    isAiDatabaseAuditEnabled,
    runAiSemanticAuditOnLoadedFiles,
    applyIssueFix,
    applyAllSafeFixes,
    jumpToRecord,
    exportReportJson,
    updateToolbarBadge,
    runChecksOnRecords
  };
});
