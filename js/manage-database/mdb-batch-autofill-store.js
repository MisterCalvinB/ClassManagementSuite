/**
 * js/manage-database/mdb-batch-autofill-store.js
 * Persistent state store for paused Batch AI Autofill jobs in Manage Database.
 * Stores job options & queue progress in user/mdb-batch-autofill-state.json
 * (with localStorage fallback when running outside Electron).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbBatchAutofillStore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  var STATE_TARGET = 'user';
  var STATE_FILENAME = 'mdb-batch-autofill-state.json';
  var LS_KEY = 'cmt-mdb-batch-autofill-state.v1';
  var SCHEMA_VERSION = 1;

  var _cache = null;
  var _loadPromise = null;

  function nowIso() {
    return new Date().toISOString();
  }

  function getDesktopApi() {
    if (root && root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
      return root.Desktop;
    }
    if (root && root.electronApi && root.electronApi.isElectron) {
      return root.electronApi;
    }
    return null;
  }

  function getPrimaryValue(rec, primaryKey) {
    if (!rec || typeof rec !== 'object') return '';
    var candidates = [
      primaryKey ? rec[primaryKey] : undefined,
      rec.word,
      rec.title,
      rec.english,
      rec.name,
      rec.sentence,
      rec.quote,
      rec.rule,
      rec.question,
      rec.code,
      rec.label,
      rec.topic,
      rec.role
    ];
    for (var i = 0; i < candidates.length; i++) {
      var val = candidates[i];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
    return '';
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.status !== 'paused' && raw.status !== 'running') return null;
    if (!Array.isArray(raw.items) || raw.items.length === 0) return null;
    if (!Array.isArray(raw.requestedFields) || raw.requestedFields.length === 0) return null;

    var engineMode = (raw.engineMode === 'ai_only' || raw.engineMode === 'hybrid') ? raw.engineMode : 'hybrid';
    var nextIndex = Number.isFinite(Number(raw.nextIndex)) ? Math.max(0, Math.min(raw.items.length, Math.floor(Number(raw.nextIndex)))) : 0;

    return {
      version: SCHEMA_VERSION,
      status: raw.status === 'running' ? 'paused' : 'paused',
      typeKey: typeof raw.typeKey === 'string' && raw.typeKey.trim() ? raw.typeKey.trim() : 'wordbanks',
      engineMode: engineMode,
      scope: raw.scope === 'all' ? 'all' : 'selected',
      overwriteMode: raw.overwriteMode === 'all' ? 'all' : 'empty',
      arrayStrategy: (raw.arrayStrategy === 'replace' || raw.arrayStrategy === 'empty_only') ? raw.arrayStrategy : 'merge',
      requestedFields: raw.requestedFields.filter(function (f) { return typeof f === 'string' && f.trim(); }),
      fieldFormatModes: (raw.fieldFormatModes && typeof raw.fieldFormatModes === 'object') ? Object.assign({}, raw.fieldFormatModes) : {},
      modelId: typeof raw.modelId === 'string' ? raw.modelId : '',
      items: raw.items.map(function (it) {
        if (!it || typeof it !== 'object') return null;
        return {
          fileName: typeof it.fileName === 'string' ? it.fileName : '',
          recordId: it.recordId !== undefined && it.recordId !== null ? String(it.recordId) : '',
          primaryVal: it.primaryVal !== undefined && it.primaryVal !== null ? String(it.primaryVal) : '',
          ri: Number.isFinite(Number(it.ri)) ? Math.floor(Number(it.ri)) : -1
        };
      }).filter(function (it) { return it && it.fileName; }),
      nextIndex: nextIndex,
      updatedCount: Math.max(0, Math.floor(Number(raw.updatedCount) || 0)),
      skippedCount: Math.max(0, Math.floor(Number(raw.skippedCount) || 0)),
      failedCount: Math.max(0, Math.floor(Number(raw.failedCount) || 0)),
      elapsedMs: Math.max(0, Math.floor(Number(raw.elapsedMs) || 0)),
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso(),
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso()
    };
  }

  function serializeTargetItems(targetItems, primaryKey) {
    if (!Array.isArray(targetItems)) return [];
    var out = [];
    for (var i = 0; i < targetItems.length; i++) {
      var item = targetItems[i];
      if (!item || !item.rec || !item.file || !item.file.name) continue;
      var rec = item.rec;
      var recId = rec.id !== undefined && rec.id !== null ? String(rec.id) : (rec.uuid !== undefined && rec.uuid !== null ? String(rec.uuid) : '');
      out.push({
        fileName: String(item.file.name),
        recordId: recId,
        primaryVal: getPrimaryValue(rec, primaryKey),
        ri: Number.isFinite(Number(item.ri)) ? Math.floor(Number(item.ri)) : -1
      });
    }
    return out;
  }

  function resolveTargetItems(savedItems, files, primaryKey) {
    var items = [];
    var missingCount = 0;
    if (!Array.isArray(savedItems) || !Array.isArray(files)) {
      return { items: items, missingCount: Array.isArray(savedItems) ? savedItems.length : 0 };
    }

    var fileIndexByName = {};
    for (var f = 0; f < files.length; f++) {
      if (files[f] && files[f].name) {
        fileIndexByName[String(files[f].name).replace(/\\/g, '/')] = f;
      }
    }

    for (var i = 0; i < savedItems.length; i++) {
      var desc = savedItems[i];
      if (!desc || !desc.fileName) {
        items.push(null);
        missingCount++;
        continue;
      }
      var fi = fileIndexByName[String(desc.fileName).replace(/\\/g, '/')];
      if (fi === undefined) {
        items.push(null);
        missingCount++;
        continue;
      }
      var file = files[fi];
      var records = Array.isArray(file.records) ? file.records : [];
      var foundRi = -1;

      // 1. Exact ID / UUID match
      if (desc.recordId) {
        for (var r1 = 0; r1 < records.length; r1++) {
          var rec1 = records[r1];
          if (!rec1) continue;
          var rId = rec1.id !== undefined && rec1.id !== null ? String(rec1.id) : (rec1.uuid !== undefined && rec1.uuid !== null ? String(rec1.uuid) : '');
          if (rId && rId === desc.recordId) {
            foundRi = r1;
            break;
          }
        }
      }

      // 2. Exact normalized primary value match
      if (foundRi === -1 && desc.primaryVal) {
        var targetLower = desc.primaryVal.trim().toLowerCase();
        for (var r2 = 0; r2 < records.length; r2++) {
          var pv = getPrimaryValue(records[r2], primaryKey).trim().toLowerCase();
          if (pv && pv === targetLower) {
            foundRi = r2;
            break;
          }
        }
      }

      // 3. Original index fallback
      if (foundRi === -1 && desc.ri >= 0 && desc.ri < records.length && records[desc.ri]) {
        foundRi = desc.ri;
      }

      if (foundRi === -1) {
        items.push(null);
        missingCount++;
        continue;
      }

      items.push({
        fi: fi,
        ri: foundRi,
        rec: records[foundRi],
        file: file
      });
    }

    return { items: items, missingCount: missingCount };
  }

  async function load(forceReload) {
    if (_cache !== null && !forceReload) return _cache;
    if (_loadPromise && !forceReload) return _loadPromise;

    _loadPromise = (async function () {
      var data = null;
      var api = getDesktopApi();
      if (api && typeof api.readText === 'function') {
        try {
          var res = await api.readText(STATE_TARGET, STATE_FILENAME);
          if (res && res.ok && res.content) {
            data = JSON.parse(res.content);
          }
        } catch (_) {
          data = null;
        }
      }
      if (!data && root && root.localStorage) {
        try {
          var ls = root.localStorage.getItem(LS_KEY);
          if (ls) data = JSON.parse(ls);
        } catch (_) {
          data = null;
        }
      }
      _cache = sanitizeState(data);
      _loadPromise = null;
      return _cache;
    })();

    return _loadPromise;
  }

  function getCached() {
    return _cache;
  }

  async function save(state) {
    var next = sanitizeState(state);
    if (!next) {
      await clear();
      return null;
    }
    next.updatedAt = nowIso();
    _cache = next;

    var json = JSON.stringify(next, null, 2);
    var api = getDesktopApi();
    if (api && typeof api.saveText === 'function') {
      try {
        await api.saveText(STATE_TARGET, STATE_FILENAME, json);
      } catch (_) {}
    }
    if (root && root.localStorage) {
      try {
        root.localStorage.setItem(LS_KEY, json);
      } catch (_) {}
    }
    return _cache;
  }

  async function clear() {
    _cache = null;
    var emptyJson = JSON.stringify({ version: SCHEMA_VERSION, status: 'cleared', updatedAt: nowIso() }, null, 2);
    var api = getDesktopApi();
    if (api && typeof api.saveText === 'function') {
      try {
        await api.saveText(STATE_TARGET, STATE_FILENAME, emptyJson);
      } catch (_) {}
    }
    if (root && root.localStorage) {
      try {
        root.localStorage.removeItem(LS_KEY);
      } catch (_) {}
    }
    return true;
  }

  return {
    STATE_TARGET: STATE_TARGET,
    STATE_FILENAME: STATE_FILENAME,
    LS_KEY: LS_KEY,
    load: load,
    getCached: getCached,
    save: save,
    clear: clear,
    getPrimaryValue: getPrimaryValue,
    serializeTargetItems: serializeTargetItems,
    resolveTargetItems: resolveTargetItems
  };
});
