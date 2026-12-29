/**
 * db-verifier-modal.js — Exhaustive "Verify Database" workbench modal UI.
 *
 * Allows users to:
 *  - Browse all recorded issues from user/database-verification-report.json
 *  - Filter by status (pending/fixed/ignored/all), severity, category, type, file, and search
 *  - Run full scans on active loaded databases or inspect external .js/.json files
 *  - Apply one-click suggested fixes or inline-edit a field and mark fixed
 *  - Mark issues as Fixed / Ignored / Reopen
 *  - Jump straight to the record in Manage Database
 *  - Export the report with Open File / Open Folder actions
 */
(function (global) {
  'use strict';

  const STATE = {
    tab: 'issues', // 'issues' | 'external'
    filters: {
      status: 'pending',
      severity: 'all',
      category: 'all',
      typeKey: 'all',
      fileName: 'all',
      search: ''
    },
    editingId: null,
    externalFileName: '',
    externalContent: '',
    externalTypeKey: ''
  };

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
      if (global.i18n && typeof global.i18n.t === 'function') {
        const r = global.i18n.t(key);
        if (r && r !== key) return r;
      }
      if (typeof global.t === 'function') {
        const r2 = global.t(key);
        if (r2 && r2 !== key) return r2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function store() { return global.MdbVerifierStore || null; }
  function engine() { return global.MdbDatabaseVerifier || null; }
  function bridge() { return global.MdbSchemaBridge || null; }
  function schemaVerifier() { return global.MdbSchemaVerifier || null; }

  function formatTimestamp(iso) {
    if (!iso) return tr('mdbDbvNever', 'Never');
    try { return new Date(iso).toLocaleString(); } catch (_) { return iso; }
  }

  function formatVal(v) {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (_) { return String(v); }
  }

  function toast(msg, isErr) {
    if (typeof global.showToast === 'function') global.showToast(msg, !!isErr);
  }

  function setTab(tab) {
    STATE.tab = tab;
    const issuesPanel = $('dbv-issues-panel');
    const extPanel = $('dbv-external-panel');
    const tabIssues = $('dbv-tab-issues');
    const tabExt = $('dbv-tab-external');

    if (issuesPanel) issuesPanel.classList.toggle('hidden', tab !== 'issues');
    if (extPanel) extPanel.classList.toggle('hidden', tab !== 'external');
    if (tabIssues) tabIssues.classList.toggle('is-active', tab === 'issues');
    if (tabExt) tabExt.classList.toggle('is-active', tab === 'external');

    if (tab === 'issues') renderIssuesView();
    else renderExternalTypeSelect();
  }

  function populateFilterDropdowns() {
    const s = store();
    if (!s) return;
    const report = s.getCached();

    const typeSel = $('dbv-filter-type');
    const fileSel = $('dbv-filter-file');
    const types = new Set();
    const files = new Set();
    (report.issues || []).forEach(function (it) {
      if (it.typeKey) types.add(it.typeKey);
      if (it.fileName && (STATE.filters.typeKey === 'all' || it.typeKey === STATE.filters.typeKey)) {
        files.add(it.fileName);
      }
    });

    if (typeSel) {
      const prev = STATE.filters.typeKey;
      const opts = ['<option value="all">' + esc(tr('mdbDbvAllTypes', 'All types')) + '</option>'];
      Array.from(types).sort().forEach(function (tk) {
        opts.push('<option value="' + esc(tk) + '">' + esc(tk) + '</option>');
      });
      typeSel.innerHTML = opts.join('');
      typeSel.value = types.has(prev) ? prev : 'all';
      STATE.filters.typeKey = typeSel.value;
    }

    if (fileSel) {
      const prevF = STATE.filters.fileName;
      const opts = ['<option value="all">' + esc(tr('mdbDbvAllFiles', 'All files')) + '</option>'];
      Array.from(files).sort().forEach(function (fn) {
        opts.push('<option value="' + esc(fn) + '">' + esc(fn) + '</option>');
      });
      fileSel.innerHTML = opts.join('');
      fileSel.value = files.has(prevF) ? prevF : 'all';
      STATE.filters.fileName = fileSel.value;
    }
  }

  function renderKpis() {
    const s = store();
    const kpiEl = $('dbv-kpi-strip');
    if (!s || !kpiEl) return;
    const report = s.getCached();
    const c = s.getCounts(report);

    kpiEl.innerHTML = [
      '<div class="dbv-kpi is-pending"><span class="dbv-kpi-num">' + c.pending + '</span><span class="dbv-kpi-lbl">' + esc(tr('mdbDbvPending', 'Pending')) + '</span></div>',
      '<div class="dbv-kpi is-error"><span class="dbv-kpi-num">' + c.errors + '</span><span class="dbv-kpi-lbl">' + esc(tr('mdbDbvErrors', 'Errors')) + '</span></div>',
      '<div class="dbv-kpi is-fixable"><span class="dbv-kpi-num">' + c.fixable + '</span><span class="dbv-kpi-lbl">' + esc(tr('mdbDbvFixable', 'Auto-fixable')) + '</span></div>',
      '<div class="dbv-kpi is-fixed"><span class="dbv-kpi-num">' + c.fixed + '</span><span class="dbv-kpi-lbl">' + esc(tr('mdbDbvFixed', 'Fixed')) + '</span></div>',
      '<div class="dbv-kpi is-ignored"><span class="dbv-kpi-num">' + c.ignored + '</span><span class="dbv-kpi-lbl">' + esc(tr('mdbDbvIgnored', 'Ignored')) + '</span></div>',
      '<div class="dbv-kpi-meta">' + esc(tr('mdbDbvLastScan', 'Last scan')) + ': ' + esc(formatTimestamp(report.lastFullScanAt)) + '</div>'
    ].join('');

    const fixAllBtn = $('dbv-fix-all-btn');
    if (fixAllBtn) {
      fixAllBtn.disabled = c.fixable <= 0;
      fixAllBtn.textContent = tr('mdbDbvFixAllSafe', 'Fix All Safe') + (c.fixable > 0 ? ' (' + c.fixable + ')' : '');
    }
  }

  function renderIssuesView() {
    const s = store();
    const listEl = $('dbv-issues-list');
    if (!s || !listEl) return;

    populateFilterDropdowns();
    renderKpis();

    const items = s.queryIssues(STATE.filters);
    const countEl = $('dbv-filtered-count');
    if (countEl) countEl.textContent = items.length + ' ' + tr('mdbDbvShown', 'shown');

    if (!items.length) {
      listEl.innerHTML = '<div class="dbv-empty">' + esc(tr('mdbDbvNoIssues', 'No issues match the current filters.')) + '</div>';
      return;
    }

    const limit = Math.min(items.length, 200);
    const html = [];
    for (let i = 0; i < limit; i++) {
      const it = items[i];
      const isEditing = STATE.editingId === it.id;
      const curStr = formatVal(it.currentValue);
      const sugStr = it.suggestedValue !== null && it.suggestedValue !== undefined ? formatVal(it.suggestedValue) : '';
      html.push(
        '<div class="dbv-issue-card is-sev-' + esc(it.severity) + ' is-st-' + esc(it.status) + '" data-issue-id="' + esc(it.id) + '">' +
          '<div class="dbv-issue-top">' +
            '<span class="dbv-badge dbv-sev-' + esc(it.severity) + '">' + esc(it.severity) + '</span>' +
            '<span class="dbv-badge dbv-cat">' + esc(it.category) + '</span>' +
            (it.source === 'ai' ? '<span class="dbv-badge dbv-source-ai">AI</span>' : '') +
            '<span class="dbv-badge dbv-status-' + esc(it.status) + '">' + esc(it.status) + '</span>' +
            '<span class="dbv-issue-loc">' + esc(it.typeKey) + ' / ' + esc(it.fileName) + '</span>' +
            '<span class="dbv-issue-rec">' + esc(it.recordLabel || ('#' + (it.recordIndex + 1))) + (it.field ? ' · ' + esc(it.field) : '') + '</span>' +
          '</div>' +
          '<div class="dbv-issue-msg">' + esc(it.message) + '</div>' +
          (curStr || sugStr ? (
            '<div class="dbv-issue-diff">' +
              (curStr ? '<span class="dbv-val-cur">' + esc(curStr.slice(0, 120)) + '</span>' : '') +
              (sugStr ? '<span class="dbv-val-arrow">→</span><span class="dbv-val-sug">' + esc(sugStr.slice(0, 120)) + '</span>' : '') +
            '</div>'
          ) : '') +
          (isEditing ? (
            '<div class="dbv-inline-edit">' +
              '<input type="text" class="dbv-inline-input" id="dbv-edit-input" value="' + esc(sugStr || curStr) + '" />' +
              '<button type="button" class="btn btn-primary btn-xs" data-dbv-action="save-inline" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvSaveFix', 'Save & Fix')) + '</button>' +
              '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="cancel-inline">' + esc(tr('mdbBtnCancel', 'Cancel')) + '</button>' +
            '</div>'
          ) : '') +
          '<div class="dbv-issue-actions">' +
            (it.fixable && it.status === 'pending' ? '<button type="button" class="btn btn-primary btn-xs" data-dbv-action="apply-fix" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvApplyFix', 'Apply Fix')) + '</button>' : '') +
            (it.field && it.status === 'pending' && !isEditing ? '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="edit-inline" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvEdit', 'Edit')) + '</button>' : '') +
            (it.recordIndex >= 0 ? '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="jump" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvJump', 'Jump to Record')) + '</button>' : '') +
            (it.status !== 'fixed' ? '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="mark-fixed" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvMarkFixed', 'Mark Fixed')) + '</button>' : '') +
            (it.status !== 'ignored' ? '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="ignore" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvIgnore', 'Ignore')) + '</button>' : '') +
            (it.status !== 'pending' ? '<button type="button" class="btn btn-secondary btn-xs" data-dbv-action="reopen" data-issue-id="' + esc(it.id) + '">' + esc(tr('mdbDbvReopen', 'Reopen')) + '</button>' : '') +
          '</div>' +
        '</div>'
      );
    }
    if (items.length > limit) {
      html.push('<div class="dbv-more">' + esc(tr('mdbDbvTruncated', 'Showing first 200 issues. Narrow filters to view more.')) + '</div>');
    }
    listEl.innerHTML = html.join('');
  }

  function findIssueById(id) {
    const s = store();
    if (!s) return null;
    return (s.getCached().issues || []).find(x => x.id === id) || null;
  }

  function renderExternalTypeSelect() {
    const sel = $('dbv-ext-type-select');
    const sv = schemaVerifier();
    if (!sel || !sv) return;
    const cat = sv.APP_SCHEMA_CATALOG || {};
    const keys = Object.keys(cat);
    if (!sel.options.length) {
      sel.innerHTML = keys.map(k => '<option value="' + esc(k) + '">' + esc(cat[k].label) + '</option>').join('');
    }
    if (!STATE.externalTypeKey) {
      STATE.externalTypeKey = (bridge() && bridge().S && bridge().S.typeKey) || keys[0] || '';
    }
    if (STATE.externalTypeKey && cat[STATE.externalTypeKey]) sel.value = STATE.externalTypeKey;
  }

  async function scanExternalFile() {
    const sv = schemaVerifier();
    const eng = engine();
    const s = store();
    const out = $('dbv-ext-status');
    if (!sv || !eng || !s || !STATE.externalContent) {
      if (out) out.textContent = tr('mdbDbvPickExtFirst', 'Choose a .js or .json database file first.');
      return;
    }
    const parsed = sv.parseDatabaseFileContent(STATE.externalContent, STATE.externalFileName);
    if (!parsed || !parsed.ok || !Array.isArray(parsed.records)) {
      if (out) out.textContent = (parsed && parsed.error) || tr('mdbDbvParseErr', 'Could not parse file.');
      return;
    }
    const tk = STATE.externalTypeKey || (sv.detectBestType(parsed.records, parsed.varName)[0]?.typeKey) || 'wordbanks';
    const res = await eng.verifyFileImport(parsed.records, tk, STATE.externalFileName, { varName: parsed.varName, source: 'import' });
    if (out && res) {
      out.textContent = tr('mdbDbvScanDone', 'Scan complete') + ': ' + res.found + ' found, ' + res.added + ' new, ' + res.autoFixed + ' auto-fixed.';
    }
    STATE.filters.typeKey = tk;
    STATE.filters.fileName = STATE.externalFileName;
    STATE.filters.status = 'pending';
    setTab('issues');
  }

  async function runActiveScan() {
    const eng = engine();
    if (!eng) return;
    const btn = $('dbv-scan-btn');
    const includeAiCb = $('dbv-include-ai-cb');
    const runAiToo = Boolean(includeAiCb && includeAiCb.checked && eng.isAiCheckEnabled && eng.isAiCheckEnabled());
    if (btn) btn.disabled = true;
    try {
      const res = await eng.scanLoadedFiles({ source: 'scan' });
      if (res && res.ok) {
        toast(tr('mdbDbvScanDone', 'Scan complete') + ': ' + res.found + ' issue(s) (' + res.autoFixed + ' auto-fixed).');
      } else {
        toast((res && res.error) || tr('mdbDbvScanErr', 'Could not scan active database.'), true);
      }
      renderIssuesView();
      if (runAiToo && typeof eng.runAiCheckOnLoadedFiles === 'function') {
        const modelSel = $('dbv-ai-model-select');
        const modelId = (modelSel && modelSel.value)
          || (global.MdbAiPrefs && typeof global.MdbAiPrefs.getModel === 'function' ? global.MdbAiPrefs.getModel('check') : '')
          || undefined;
        const aiRes = await eng.runAiCheckOnLoadedFiles({ modelId });
        if (aiRes && aiRes.ok) {
          toast(tr('mdbDbvAiDone', 'AI Check complete') + ': ' + aiRes.found + ' issue(s) flagged.');
        } else if (aiRes && aiRes.error) {
          toast(aiRes.error, true);
        }
        renderIssuesView();
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function runAiSemanticAudit() {
    const eng = engine();
    if (!eng || typeof eng.runAiSemanticAuditOnLoadedFiles !== 'function') return;
    const btn = $('dbv-ai-audit-btn');
    const modelSel = $('dbv-ai-model-select');
    const modelId = (modelSel && modelSel.value)
      || (global.MdbAiPrefs && typeof global.MdbAiPrefs.getModel === 'function' ? global.MdbAiPrefs.getModel('check') : '')
      || undefined;
    if (btn) btn.disabled = true;
    try {
      const res = await eng.runAiSemanticAuditOnLoadedFiles({ modelId });
      if (res && res.ok) {
        toast(tr('mdbDbvAiAuditDone', 'AI Semantic Audit complete') + ': ' + res.found + ' issue(s) flagged.');
        renderIssuesView();
        openAiDiffReview();
      } else if (res && res.error) {
        toast(res.error, true);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function openAiDiffReview() {
    const s = store();
    const dm = global.MdbAiDiffModal;
    if (!s || !dm || typeof dm.open !== 'function') return;
    const all = (s.getCached().issues || []).filter(function (it) {
      return it && it.status === 'pending' && (it.source === 'ai' || it.source === 'ai_audit');
    });
    if (!all.length) {
      toast(tr('mdbDbvAiDiffEmpty', 'No pending AI suggestions to review.'));
      return;
    }
    dm.open(all, {
      title: tr('mdbAiDiffTitle', 'Review AI Suggestions'),
      onApply: async function (it, editedVal) {
        const eng = engine();
        if (!eng || typeof eng.applyIssueFix !== 'function') return { ok: false };
        const r = await eng.applyIssueFix(it, editedVal);
        if (r && r.ok) renderIssuesView();
        return r;
      }
    });
  }

  async function runAiCheckOnly() {
    const eng = engine();
    if (!eng || typeof eng.runAiCheckOnLoadedFiles !== 'function') return;
    const btn = $('dbv-ai-check-btn');
    const modelSel = $('dbv-ai-model-select');
    const modelId = (modelSel && modelSel.value)
      || (global.MdbAiPrefs && typeof global.MdbAiPrefs.getModel === 'function' ? global.MdbAiPrefs.getModel('check') : '')
      || undefined;
    if (btn) btn.disabled = true;
    try {
      const aiRes = await eng.runAiCheckOnLoadedFiles({ modelId });
      if (aiRes && aiRes.ok) {
        toast(tr('mdbDbvAiDone', 'AI Check complete') + ': ' + aiRes.found + ' issue(s) flagged.');
      } else if (aiRes && aiRes.error) {
        toast(aiRes.error, true);
      }
      renderIssuesView();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function syncAiControlsVisibility() {
    const eng = engine();
    const b = bridge();
    const aiOn = Boolean(eng && typeof eng.isAiCheckEnabled === 'function' && eng.isAiCheckEnabled());
    const isWb = Boolean(b && b.S && b.S.typeKey === 'wordbanks');
    const showAi = aiOn && isWb;
    const aiBtn = $('dbv-ai-check-btn');
    const aiWrap = $('dbv-include-ai-wrap');
    const aiModelSel = $('dbv-ai-model-select');
    if (aiBtn) aiBtn.classList.toggle('hidden', !showAi);
    if (aiWrap) aiWrap.classList.toggle('hidden', !showAi);
    if (aiModelSel) {
      aiModelSel.classList.toggle('hidden', !showAi);
      if (showAi && global.MdbAiPrefs && typeof global.MdbAiPrefs.populateModelSelect === 'function') {
        global.MdbAiPrefs.populateModelSelect(aiModelSel, 'check');
      }
    }
  }

  function restorePersistedOptions() {
    if (!global.MdbAiPrefs || typeof global.MdbAiPrefs.getDbvOptions !== 'function') return;
    const opts = global.MdbAiPrefs.getDbvOptions();
    STATE.filters.status = opts.status || 'pending';
    STATE.filters.severity = opts.severity || 'all';
    STATE.filters.category = opts.category || 'all';
    const fStatus = $('dbv-filter-status');
    const fSev = $('dbv-filter-severity');
    const fCat = $('dbv-filter-category');
    const incAiCb = $('dbv-include-ai-cb');
    if (fStatus) fStatus.value = STATE.filters.status;
    if (fSev) fSev.value = STATE.filters.severity;
    if (fCat) fCat.value = STATE.filters.category;
    if (incAiCb) incAiCb.checked = Boolean(opts.includeAi);
  }

  async function openModal(mode) {
    const bg = $('db-verifier-bg');
    if (!bg) return;
    const s = store();
    if (s) await s.load();
    restorePersistedOptions();
    syncAiControlsVisibility();
    bg.classList.remove('hidden');
    if (mode === 'external') setTab('external');
    else setTab('issues');
  }

  function closeModal() {
    const bg = $('db-verifier-bg');
    if (bg) bg.classList.add('hidden');
    STATE.editingId = null;
  }

  async function handleListClick(ev) {
    const btn = ev.target.closest('[data-dbv-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-dbv-action');
    const id = btn.getAttribute('data-issue-id');
    const it = id ? findIssueById(id) : null;
    const s = store();
    const eng = engine();

    if (action === 'apply-fix' && it && eng) {
      const res = await eng.applyIssueFix(it);
      if (res.ok) { toast(tr('mdbDbvFixedToast', 'Fix applied and saved.')); renderIssuesView(); }
      else toast(res.error || 'Could not apply fix.', true);
    } else if (action === 'edit-inline' && it) {
      STATE.editingId = it.id;
      renderIssuesView();
      const inp = $('dbv-edit-input');
      if (inp) inp.focus();
    } else if (action === 'cancel-inline') {
      STATE.editingId = null;
      renderIssuesView();
    } else if (action === 'save-inline' && it && eng) {
      const inp = $('dbv-edit-input');
      const val = inp ? inp.value : '';
      const res = await eng.applyIssueFix(it, val);
      STATE.editingId = null;
      if (res.ok) { toast(tr('mdbDbvFixedToast', 'Fix applied and saved.')); renderIssuesView(); }
      else toast(res.error || 'Could not save fix.', true);
    } else if (action === 'mark-fixed' && it && s) {
      await s.setIssueStatus(it.id, 'fixed');
      if (eng) eng.updateToolbarBadge();
      renderIssuesView();
    } else if (action === 'ignore' && it && s) {
      await s.setIssueStatus(it.id, 'ignored');
      if (eng) eng.updateToolbarBadge();
      renderIssuesView();
    } else if (action === 'reopen' && it && s) {
      await s.setIssueStatus(it.id, 'pending');
      if (eng) eng.updateToolbarBadge();
      renderIssuesView();
    } else if (action === 'jump' && it && eng) {
      const ok = eng.jumpToRecord(it);
      if (ok) closeModal();
      else toast(tr('mdbDbvJumpErr', 'Open the file in Manage Database first to jump to this record.'), true);
    }
  }

  function bindEvents() {
    const bg = $('db-verifier-bg');
    if (!bg) return;

    bg.addEventListener('click', function (ev) {
      if (ev.target === bg) closeModal();
    });
    const closeX = $('dbv-modal-close');
    const closeBtn = $('dbv-close-btn');
    if (closeX) closeX.addEventListener('click', closeModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const tabIssues = $('dbv-tab-issues');
    const tabExt = $('dbv-tab-external');
    if (tabIssues) tabIssues.addEventListener('click', () => setTab('issues'));
    if (tabExt) tabExt.addEventListener('click', () => setTab('external'));

    const scanBtn = $('dbv-scan-btn');
    if (scanBtn) scanBtn.addEventListener('click', runActiveScan);

    const aiCheckBtn = $('dbv-ai-check-btn');
    if (aiCheckBtn) aiCheckBtn.addEventListener('click', runAiCheckOnly);

    const fixAllBtn = $('dbv-fix-all-btn');
    if (fixAllBtn) fixAllBtn.addEventListener('click', async function () {
      const eng = engine();
      if (!eng) return;
      const res = await eng.applyAllSafeFixes();
      if (res.ok) toast(tr('mdbDbvFixAllDone', 'Applied safe fixes') + ': ' + res.fixedCount);
      renderIssuesView();
    });

    const clearResBtn = $('dbv-clear-resolved-btn');
    if (clearResBtn) clearResBtn.addEventListener('click', async function () {
      const s = store();
      if (!s) return;
      const removed = await s.clearResolved();
      toast(tr('mdbDbvClearedToast', 'Cleared resolved entries') + ': ' + removed);
      renderIssuesView();
    });

    const exportBtn = $('dbv-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', async function () {
      const eng = engine();
      if (!eng) return;
      const res = await eng.exportReportJson();
      if (res && res.ok) {
        if (typeof global.showExportSuccessModal === 'function' && res.path) {
          global.showExportSuccessModal({ filePath: res.path, filename: res.filename });
        } else {
          toast(tr('mdbDbvExported', 'Report exported') + ': ' + (res.filename || ''));
        }
      }
    });

    const listEl = $('dbv-issues-list');
    if (listEl) listEl.addEventListener('click', handleListClick);

    const fStatus = $('dbv-filter-status');
    const fSev = $('dbv-filter-severity');
    const fCat = $('dbv-filter-category');
    const fType = $('dbv-filter-type');
    const fFile = $('dbv-filter-file');
    const fSearch = $('dbv-filter-search');

    if (fStatus) fStatus.addEventListener('change', () => {
      STATE.filters.status = fStatus.value;
      if (global.MdbAiPrefs) global.MdbAiPrefs.saveDbvOptions({ status: fStatus.value });
      renderIssuesView();
    });
    if (fSev) fSev.addEventListener('change', () => {
      STATE.filters.severity = fSev.value;
      if (global.MdbAiPrefs) global.MdbAiPrefs.saveDbvOptions({ severity: fSev.value });
      renderIssuesView();
    });
    if (fCat) fCat.addEventListener('change', () => {
      STATE.filters.category = fCat.value;
      if (global.MdbAiPrefs) global.MdbAiPrefs.saveDbvOptions({ category: fCat.value });
      renderIssuesView();
    });
    const incAiCb = $('dbv-include-ai-cb');
    if (incAiCb) incAiCb.addEventListener('change', () => {
      if (global.MdbAiPrefs) global.MdbAiPrefs.saveDbvOptions({ includeAi: Boolean(incAiCb.checked) });
    });
    const aiAuditBtn = $('dbv-ai-audit-btn');
    if (aiAuditBtn) aiAuditBtn.addEventListener('click', runAiSemanticAudit);
    const aiDiffBtn = $('dbv-ai-diff-btn');
    if (aiDiffBtn) aiDiffBtn.addEventListener('click', openAiDiffReview);
    if (fType) fType.addEventListener('change', () => { STATE.filters.typeKey = fType.value; STATE.filters.fileName = 'all'; renderIssuesView(); });
    if (fFile) fFile.addEventListener('change', () => { STATE.filters.fileName = fFile.value; renderIssuesView(); });
    if (fSearch) {
      let timer = null;
      fSearch.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => { STATE.filters.search = fSearch.value; renderIssuesView(); }, 120);
      });
    }

    const extInput = $('dbv-ext-file-input');
    const extType = $('dbv-ext-type-select');
    const extScan = $('dbv-ext-scan-btn');
    if (extInput) extInput.addEventListener('change', async function () {
      const file = extInput.files && extInput.files[0];
      if (!file) return;
      STATE.externalFileName = file.name;
      STATE.externalContent = await file.text();
      const sv = schemaVerifier();
      if (sv) {
        const parsed = sv.parseDatabaseFileContent(STATE.externalContent, file.name);
        if (parsed && parsed.ok) {
          const det = sv.detectBestType(parsed.records, parsed.varName);
          if (det && det[0] && det[0].typeKey) {
            STATE.externalTypeKey = det[0].typeKey;
            if (extType) extType.value = det[0].typeKey;
          }
        }
      }
      const nm = $('dbv-ext-file-name');
      if (nm) nm.textContent = file.name;
    });
    if (extType) extType.addEventListener('change', () => { STATE.externalTypeKey = extType.value; });
    if (extScan) extScan.addEventListener('click', scanExternalFile);

    // Load store on startup to populate toolbar badge
    const s = store();
    const eng = engine();
    if (s) {
      s.subscribe(function (counts) {
        if (eng) eng.updateToolbarBadge(counts);
      });
      s.load().then(function () {
        if (eng) eng.updateToolbarBadge(s.getCounts());
      }).catch(() => {});
    }
  }

  global.openDatabaseVerifierModal = openModal;
  global.closeDatabaseVerifierModal = closeModal;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
})(window);
