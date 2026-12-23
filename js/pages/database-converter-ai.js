/**
 * js/pages/database-converter-ai.js
 * Wires ImportAI / ImportAiUI controls into Data Studio Converter (pages/database-converter.html).
 * All controls are gated behind DevFeatures key `aiImportStudio`.
 */
(function () {
  'use strict';

  function _tt(key, fallback, vars) {
    var txt = fallback || key;
    try {
      if (typeof t === 'function') {
        var v = t(key);
        if (v && v !== key) txt = v;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        txt = txt.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return txt;
  }

  function _getTargetFields() {
    if (typeof state !== 'undefined' && state.activeModel && typeof APP_SCHEMAS !== 'undefined' && APP_SCHEMAS[state.activeModel]) {
      return APP_SCHEMAS[state.activeModel].fields;
    }
    if (typeof state !== 'undefined' && Array.isArray(state.headers) && state.headers.length) {
      return state.headers.map(function (h) {
        return { key: h, label: h, type: 'string' };
      });
    }
    return [
      { key: 'name', label: 'Name', type: 'string' },
      { key: 'value', label: 'Value', type: 'string' },
      { key: 'notes', label: 'Notes', type: 'string' }
    ];
  }

  function openExtract() {
    if (!window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var pasteEl = document.getElementById('pasteInput');
    var initialText = pasteEl ? pasteEl.value : '';
    window.ImportAiUI.openExtractModal({
      fields: _getTargetFields(),
      initialText: initialText,
      onExtracted: function (res) {
        if (typeof state === 'undefined') return;
        state.rawRows = res.rawRows || [res.headers].concat(res.rows);
        state.headerRowIdx = 0;
        state.detectedFormat = 'AI-TEXT';
        state.fileSize = JSON.stringify(res.rows).length;
        var maxCols = (res.headers && res.headers.length) || 0;
        if (typeof applyHeaderRow === 'function') applyHeaderRow(0, maxCols);
        var metaBar = document.getElementById('metaBar');
        var statsBar = document.getElementById('statsBar');
        var btnNext1 = document.getElementById('btnStep1Next');
        if (metaBar) metaBar.style.display = 'flex';
        if (statsBar) statsBar.style.display = 'flex';
        if (btnNext1) btnNext1.disabled = false;
        if (typeof updateStatsBadges === 'function') updateStatsBadges();
        if (typeof renderSchemaEditor === 'function') renderSchemaEditor();
        if (typeof renderModelMatrix === 'function') renderModelMatrix();
        if (typeof applyFiltersAndPagination === 'function') applyFiltersAndPagination();
        if (typeof updateOutput === 'function') updateOutput();
      }
    });
  }

  async function runSmartMap() {
    if (!window.ImportAI || !window.ImportAI.isAvailable() || typeof state === 'undefined') return;
    if (!Array.isArray(state.rawRows) || !state.rawRows.length) {
      if (typeof showToast === 'function') showToast(_tt('importAiErrNoRows', 'No rows available to process.'), true);
      return;
    }
    var fields = _getTargetFields();
    var btn = document.getElementById('btnDcAiSmartMap');
    if (btn) btn.disabled = true;
    if (typeof showToast === 'function') showToast(_tt('importAiMapRunning', 'Analyzing headers with AI...'));
    try {
      var res = await window.ImportAI.detectHeaderAndMap(state.rawRows, state.headers, fields);
      if (!res || !res.ok) {
        if (typeof showToast === 'function' && res && res.error) showToast(res.error, true);
        return;
      }
      if (res.headerRowIdx !== state.headerRowIdx && typeof applyHeaderRow === 'function') {
        var maxCols = 0;
        state.rawRows.forEach(function (r) { if (r && r.length > maxCols) maxCols = r.length; });
        state.headerRowIdx = res.headerRowIdx;
        applyHeaderRow(res.headerRowIdx, maxCols);
      }
      var count = 0;
      var mapping = res.mapping || {};
      Object.keys(mapping).forEach(function (fk) {
        var entry = mapping[fk];
        var col = state.columns && state.columns[entry.colIndex];
        if (col) {
          col.name = fk;
          col.included = true;
          count++;
        }
      });
      if (typeof renderSchemaEditor === 'function') renderSchemaEditor();
      if (typeof renderModelMatrix === 'function') renderModelMatrix();
      if (typeof applyFiltersAndPagination === 'function') applyFiltersAndPagination();
      if (typeof updateOutput === 'function') updateOutput();
      if (typeof showToast === 'function') {
        showToast(
          count
            ? _tt('importAiMapApplied', 'AI mapped {count} field(s).', { count: count })
            : _tt('importAiMapNoMatch', 'AI could not find additional column matches.')
        );
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function openCleanEnrich() {
    if (!window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable() || typeof state === 'undefined') return;
    if (!Array.isArray(state.dataRows) || !state.dataRows.length) {
      if (typeof showToast === 'function') showToast(_tt('importAiErrNoRows', 'No rows available to process.'), true);
      return;
    }
    var fields = (state.columns || []).map(function (c) {
      return { key: c.name, label: c.name, type: c.type || 'string' };
    });
    var rowObjs = state.dataRows.map(function (r) {
      var o = {};
      (state.columns || []).forEach(function (c, i) {
        o[c.name] = r[i] !== undefined && r[i] !== null ? String(r[i]) : '';
      });
      return o;
    });
    window.ImportAiUI.openCleanEnrichModal({
      rows: rowObjs,
      fields: fields,
      onApply: function (changes) {
        var colIdxByName = {};
        (state.columns || []).forEach(function (c, i) { colIdxByName[c.name] = i; });
        changes.forEach(function (ch) {
          var ci = colIdxByName[ch.fieldKey];
          if (ci !== undefined && state.dataRows[ch.rowIdx]) {
            state.dataRows[ch.rowIdx][ci] = ch.after;
          }
        });
        if (typeof applyFiltersAndPagination === 'function') applyFiltersAndPagination();
        if (typeof updateOutput === 'function') updateOutput();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var bExtract = document.getElementById('btnDcAiExtract');
    var bMap = document.getElementById('btnDcAiSmartMap');
    var bClean = document.getElementById('btnDcAiCleanEnrich');
    if (bExtract) bExtract.addEventListener('click', openExtract);
    if (bMap) bMap.addEventListener('click', runSmartMap);
    if (bClean) bClean.addEventListener('click', openCleanEnrich);
  });
})();
