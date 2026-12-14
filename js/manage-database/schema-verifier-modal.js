/**
 * schema-verifier-modal.js — Modal UI for verifying database files against app schemas.
 */
(function (global) {
  'use strict';

  const SV = {
    mode: 'loaded', // 'loaded' | 'external'
    externalFileName: '',
    externalContent: '',
    externalParsed: null,
    selectedTypeKey: '',
    lastReport: null,
    lastDetections: []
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

  function tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const res = global.i18n.t(key);
        if (res && res !== key) return res;
      }
      if (typeof global.t === 'function') {
        const res2 = global.t(key);
        if (res2 && res2 !== key) return res2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function getBridge() {
    return global.MdbSchemaBridge || null;
  }

  function getVerifier() {
    return global.MdbSchemaVerifier || null;
  }

  function populateTypeSelect() {
    const sel = $('sv-type-select');
    const verifier = getVerifier();
    if (!sel || !verifier) return;

    const catalog = verifier.APP_SCHEMA_CATALOG || {};
    const keys = Object.keys(catalog);
    const current = SV.selectedTypeKey || (global.S && global.S.typeKey) || keys[0] || '';

    sel.innerHTML = keys.map(function (k) {
      const spec = catalog[k];
      const apps = (spec.apps || []).join(', ');
      return '<option value="' + esc(k) + '">' + esc(spec.label) + ' (' + esc(apps) + ')</option>';
    }).join('');

    if (current && catalog[current]) {
      sel.value = current;
      SV.selectedTypeKey = current;
    }
  }

  function populateLoadedFileSelect() {
    const sel = $('sv-loaded-file-select');
    const bridge = getBridge();
    if (!sel || !bridge || !bridge.S) return;

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const options = ['<option value="all">' + esc(tr('mdbSvAllLoadedFiles', 'All loaded files')) + ' (' + files.length + ')</option>'];
    files.forEach(function (f, idx) {
      const count = Array.isArray(f.records) ? f.records.length : 0;
      options.push('<option value="' + idx + '">' + esc(f.name || ('File ' + (idx + 1))) + ' (' + count + ')</option>');
    });
    sel.innerHTML = options.join('');
    sel.value = 'all';
  }

  function setMode(mode) {
    SV.mode = mode;
    const loadedPanel = $('sv-loaded-panel');
    const extPanel = $('sv-external-panel');
    const tabLoaded = $('sv-tab-loaded');
    const tabExt = $('sv-tab-external');

    if (loadedPanel) loadedPanel.classList.toggle('hidden', mode !== 'loaded');
    if (extPanel) extPanel.classList.toggle('hidden', mode !== 'external');
    if (tabLoaded) tabLoaded.classList.toggle('is-active', mode === 'loaded');
    if (tabExt) tabExt.classList.toggle('is-active', mode === 'external');

    if (mode === 'loaded') {
      runLoadedVerification();
    } else {
      renderExternalStatus();
    }
  }

  function runLoadedVerification() {
    const bridge = getBridge();
    const verifier = getVerifier();
    if (!bridge || !verifier || !bridge.S || !bridge.S.typeKey) {
      SV.lastReport = null;
      renderEmptyReport(tr('mdbSvNoActiveType', 'Select a database type first, or switch to External File to check any .js / .json file.'));
      return;
    }

    const typeKey = bridge.S.typeKey;
    SV.selectedTypeKey = typeKey;
    const fileSel = $('sv-loaded-file-select');
    const picked = fileSel ? fileSel.value : 'all';
    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];

    let records = [];
    let varName = null;
    if (picked === 'all') {
      files.forEach(function (f, fi) {
        (f.records || []).forEach(function (r, ri) {
          records.push(Object.assign({}, r, { _fi: fi, _ri: ri }));
        });
      });
    } else {
      const fi = Number(picked);
      const f = files[fi];
      if (f) {
        varName = f.varName || null;
        records = (f.records || []).map(function (r, ri) {
          return Object.assign({}, r, { _fi: fi, _ri: ri });
        });
      }
    }

    const customCols = (typeof bridge.getCustomColumns === 'function')
      ? bridge.getCustomColumns(typeKey).map(function (c) { return c.key; })
      : [];

    SV.lastDetections = [];
    SV.lastReport = verifier.verifyRecordsAgainstType(records, typeKey, {
      varName: varName,
      customColumnKeys: customCols
    });
    renderReport(SV.lastReport);
  }

  function runExternalVerification(autoDetect) {
    const verifier = getVerifier();
    if (!verifier) return;
    if (!SV.externalContent) {
      SV.lastReport = null;
      renderEmptyReport(tr('mdbSvPickFilePrompt', 'Choose a .js or .json database file to verify its schema.'));
      return;
    }

    const parsed = verifier.parseDatabaseFileContent(SV.externalContent, SV.selectedTypeKey);
    SV.externalParsed = parsed;

    if (!parsed.ok) {
      SV.lastReport = {
        status: 'invalid',
        typeKey: SV.selectedTypeKey || '',
        label: (verifier.APP_SCHEMA_CATALOG[SV.selectedTypeKey] || {}).label || SV.selectedTypeKey || 'File',
        apps: (verifier.APP_SCHEMA_CATALOG[SV.selectedTypeKey] || {}).apps || [],
        recordCount: 0,
        errorCount: 1,
        warningCount: 0,
        fixableCount: 0,
        issues: [{
          severity: 'error',
          code: 'parse_error',
          field: '',
          message: parsed.parseError || tr('mdbSvParseError', 'Failed to parse file.'),
          count: 1,
          sampleRecords: [],
          fixable: false
        }]
      };
      renderReport(SV.lastReport);
      return;
    }

    SV.lastDetections = verifier.detectBestType(parsed.records, SV.externalFileName, parsed.varName);
    if (autoDetect && SV.lastDetections.length > 0 && SV.lastDetections[0].score > 0) {
      SV.selectedTypeKey = SV.lastDetections[0].typeKey;
      const sel = $('sv-type-select');
      if (sel) sel.value = SV.selectedTypeKey;
    }

    const targetType = SV.selectedTypeKey || (SV.lastDetections[0] && SV.lastDetections[0].typeKey) || 'wordbanks';
    SV.lastReport = verifier.verifyRecordsAgainstType(parsed.records, targetType, {
      varName: parsed.varName
    });
    renderReport(SV.lastReport);
  }

  function renderExternalStatus() {
    if (!SV.externalContent) {
      renderEmptyReport(tr('mdbSvPickFilePrompt', 'Choose a .js or .json database file to verify its schema.'));
    } else {
      runExternalVerification(false);
    }
  }

  function renderEmptyReport(msg) {
    const body = $('sv-report-area');
    if (body) {
      body.innerHTML = '<div class="sv-empty">' + esc(msg) + '</div>';
    }
    updateFooterButtons(null);
  }

  function renderReport(report) {
    const body = $('sv-report-area');
    if (!body || !report) return;

    const statusMap = {
      valid: { cls: 'sv-badge-valid', text: tr('mdbSvStatusValid', 'Valid Schema') },
      warnings: { cls: 'sv-badge-warn', text: tr('mdbSvStatusWarn', 'Valid with Warnings') },
      invalid: { cls: 'sv-badge-err', text: tr('mdbSvStatusInvalid', 'Schema Mismatch') }
    };
    const st = statusMap[report.status] || statusMap.invalid;

    const appChips = (report.apps || []).map(function (a) {
      return '<span class="sv-app-chip">' + esc(a) + '</span>';
    }).join('');

    let detectHtml = '';
    if (SV.mode === 'external' && SV.lastDetections && SV.lastDetections.length > 0) {
      const top = SV.lastDetections.slice(0, 3).filter(function (d) { return d.score > 0; });
      if (top.length > 0) {
        detectHtml = '<div class="sv-detect-bar">' +
          '<span class="sv-detect-lbl">' + esc(tr('mdbSvDetectedMatches', 'Best schema matches:')) + '</span> ' +
          top.map(function (d) {
            const activeCls = d.typeKey === report.typeKey ? ' is-current' : '';
            return '<button type="button" class="sv-detect-btn' + activeCls + '" data-sv-pick-type="' + esc(d.typeKey) + '">' +
              esc(d.label) + ' (' + esc(d.apps.join('/')) + ')' +
              '</button>';
          }).join('') +
        '</div>';
      }
    }

    let issuesHtml = '';
    if (!report.issues || report.issues.length === 0) {
      issuesHtml = '<div class="sv-all-clear">' +
        '<img src="../assets/icons/check-circle.svg" class="btn-icon btn-icon-sm" alt="" /> ' +
        '<span>' + esc(tr('mdbSvAllClear', 'All records match the expected schema for this app.')) + '</span>' +
      '</div>';
    } else {
      issuesHtml = '<div class="sv-issues-list">' + report.issues.map(function (iss) {
        const sevCls = iss.severity === 'error' ? 'sv-issue-err' : 'sv-issue-warn';
        const sevLbl = iss.severity === 'error' ? tr('mdbSvSeverityError', 'ERROR') : tr('mdbSvSeverityWarn', 'WARN');
        const samples = (iss.sampleRecords || []).map(function (sr) {
          const canJump = SV.mode === 'loaded';
          const tag = canJump ? 'button' : 'span';
          const attrs = canJump
            ? 'type="button" class="sv-sample-chip is-clickable" data-sv-jump-fi="' + sr.fi + '" data-sv-jump-ri="' + sr.ri + '" title="' + esc(tr('mdbSvJumpToRecord', 'Open record in editor')) + '"'
            : 'class="sv-sample-chip"';
          return '<' + tag + ' ' + attrs + '>#' + (sr.index + 1) + ' ' + esc(sr.preview) + (sr.detail ? ' (' + esc(sr.detail) + ')' : '') + '</' + tag + '>';
        }).join('');

        return '<div class="sv-issue-card ' + sevCls + '">' +
          '<div class="sv-issue-head">' +
            '<span class="sv-sev-pill">' + esc(sevLbl) + '</span>' +
            (iss.field ? '<code class="sv-field-code">' + esc(iss.field) + '</code>' : '') +
            '<span class="sv-issue-msg">' + esc(iss.message) + '</span>' +
            '<span class="sv-issue-count">' + iss.count + 'x</span>' +
          '</div>' +
          (samples ? '<div class="sv-sample-row">' + samples + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    body.innerHTML =
      '<div class="sv-summary-card">' +
        '<div class="sv-summary-top">' +
          '<span class="sv-status-badge ' + st.cls + '">' + esc(st.text) + '</span>' +
          '<div class="sv-apps-wrap"><span class="sv-apps-lbl">' + esc(tr('mdbSvUsedByApps', 'Used by:')) + '</span> ' + (appChips || '-') + '</div>' +
        '</div>' +
        '<div class="sv-stats-row">' +
          '<span><strong>' + report.recordCount + '</strong> ' + esc(tr('mdbSvRecords', 'records')) + '</span>' +
          '<span class="sv-stat-err"><strong>' + report.errorCount + '</strong> ' + esc(tr('mdbSvErrors', 'errors')) + '</span>' +
          '<span class="sv-stat-warn"><strong>' + report.warningCount + '</strong> ' + esc(tr('mdbSvWarnings', 'warnings')) + '</span>' +
        '</div>' +
      '</div>' +
      detectHtml +
      issuesHtml;

    updateFooterButtons(report);
  }

  function updateFooterButtons(report) {
    const fixBtn = $('sv-apply-fixes-btn');
    const copyBtn = $('sv-copy-report-btn');
    if (fixBtn) {
      const showFix = Boolean(report && SV.mode === 'loaded' && report.fixableCount > 0);
      fixBtn.classList.toggle('hidden', !showFix);
      if (showFix) {
        fixBtn.textContent = tr('mdbSvApplyFixes', 'Apply Safe Fixes') + ' (' + report.fixableCount + ')';
      }
    }
    if (copyBtn) {
      copyBtn.disabled = !report;
    }
  }

  async function handleApplySafeFixes() {
    const bridge = getBridge();
    const verifier = getVerifier();
    if (!bridge || !verifier || !bridge.S || !bridge.S.typeKey) return;

    const files = Array.isArray(bridge.S.files) ? bridge.S.files : [];
    const fileSel = $('sv-loaded-file-select');
    const picked = fileSel ? fileSel.value : 'all';
    const indices = picked === 'all' ? files.map(function (_, idx) { return idx; }) : [Number(picked)];

    let totalFixed = 0;
    for (let i = 0; i < indices.length; i++) {
      const fi = indices[i];
      const f = files[fi];
      if (!f || !Array.isArray(f.records)) continue;
      const res = verifier.applySafeFixes(f.records, bridge.S.typeKey);
      if (res.fixedCount > 0) {
        totalFixed += res.fixedCount;
        if (typeof bridge.saveFile === 'function') {
          await bridge.saveFile(fi);
        }
      }
    }

    if (totalFixed > 0) {
      if (typeof bridge.buildSchema === 'function' && typeof bridge.getAllRecords === 'function') {
        bridge.S.schema = bridge.buildSchema(bridge.getAllRecords());
      }
      if (typeof bridge.renderAll === 'function') {
        bridge.renderAll();
      }
      if (typeof global.showToast === 'function') {
        global.showToast(tr('mdbSvFixesApplied', 'Applied safe schema fixes') + ': ' + totalFixed);
      }
    }
    runLoadedVerification();
  }

  function copyReportToClipboard() {
    const r = SV.lastReport;
    if (!r) return;
    const lines = [
      'Schema Verification: ' + r.label + ' (' + r.typeKey + ')',
      'Used by: ' + (r.apps || []).join(', '),
      'Status: ' + r.status.toUpperCase() + ' | Records: ' + r.recordCount + ' | Errors: ' + r.errorCount + ' | Warnings: ' + r.warningCount,
      ''
    ];
    (r.issues || []).forEach(function (iss) {
      lines.push('[' + iss.severity.toUpperCase() + '] ' + (iss.field ? iss.field + ': ' : '') + iss.message + ' (' + iss.count + 'x)');
    });
    const text = lines.join('\n');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        if (typeof global.showToast === 'function') {
          global.showToast(tr('mdbSvReportCopied', 'Verification report copied.'));
        }
      }).catch(function () {});
    }
  }

  function openSchemaVerifierModal(preferredMode) {
    const bg = $('schema-verifier-bg');
    if (!bg) return;

    populateTypeSelect();
    populateLoadedFileSelect();

    const bridge = getBridge();
    const hasLoaded = Boolean(bridge && bridge.S && bridge.S.typeKey);
    const startMode = preferredMode || (hasLoaded ? 'loaded' : 'external');
    setMode(startMode);
    bg.classList.remove('hidden');
  }

  function closeSchemaVerifierModal() {
    const bg = $('schema-verifier-bg');
    if (bg) bg.classList.add('hidden');
  }

  function bindModalEvents() {
    const bg = $('schema-verifier-bg');
    if (!bg) return;

    bg.addEventListener('click', function (ev) {
      if (ev.target === bg) closeSchemaVerifierModal();
    });

    const closeBtn = $('sv-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSchemaVerifierModal);

    const doneBtn = $('sv-close-btn');
    if (doneBtn) doneBtn.addEventListener('click', closeSchemaVerifierModal);

    const tabLoaded = $('sv-tab-loaded');
    if (tabLoaded) tabLoaded.addEventListener('click', function () { setMode('loaded'); });

    const tabExt = $('sv-tab-external');
    if (tabExt) tabExt.addEventListener('click', function () { setMode('external'); });

    const loadedSel = $('sv-loaded-file-select');
    if (loadedSel) loadedSel.addEventListener('change', runLoadedVerification);

    const typeSel = $('sv-type-select');
    if (typeSel) {
      typeSel.addEventListener('change', function () {
        SV.selectedTypeKey = typeSel.value;
        if (SV.mode === 'external' && SV.externalContent) {
          runExternalVerification(false);
        }
      });
    }

    const fileInput = $('sv-external-file-input');
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        SV.externalFileName = file.name;
        const nameEl = $('sv-external-file-name');
        if (nameEl) nameEl.textContent = file.name;
        const reader = new FileReader();
        reader.onload = function (e) {
          SV.externalContent = String((e.target && e.target.result) || '');
          runExternalVerification(true);
        };
        reader.readAsText(file);
      });
    }

    const autoBtn = $('sv-autodetect-btn');
    if (autoBtn) {
      autoBtn.addEventListener('click', function () {
        runExternalVerification(true);
      });
    }

    const fixBtn = $('sv-apply-fixes-btn');
    if (fixBtn) fixBtn.addEventListener('click', handleApplySafeFixes);

    const copyBtn = $('sv-copy-report-btn');
    if (copyBtn) copyBtn.addEventListener('click', copyReportToClipboard);

    const reportArea = $('sv-report-area');
    if (reportArea) {
      reportArea.addEventListener('click', function (ev) {
        const pickBtn = ev.target.closest('[data-sv-pick-type]');
        if (pickBtn) {
          const tk = pickBtn.getAttribute('data-sv-pick-type');
          SV.selectedTypeKey = tk;
          const sel = $('sv-type-select');
          if (sel) sel.value = tk;
          runExternalVerification(false);
          return;
        }
        const jumpBtn = ev.target.closest('[data-sv-jump-fi]');
        if (jumpBtn) {
          const fi = Number(jumpBtn.getAttribute('data-sv-jump-fi'));
          const ri = Number(jumpBtn.getAttribute('data-sv-jump-ri'));
          const bridge = getBridge();
          closeSchemaVerifierModal();
          if (bridge && typeof bridge.openEdit === 'function') {
            bridge.openEdit(fi, ri);
          }
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', bindModalEvents);

  global.openSchemaVerifierModal = openSchemaVerifierModal;
  global.closeSchemaVerifierModal = closeSchemaVerifierModal;
})(window);
