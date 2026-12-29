/**
 * js/reference-builder/rb-store.js
 * Persistence, search indexing, and data model for Reference Builder.
 * Stores index.js + manuals/<id>.js in user/references/ via electron-bridge.js
 * (with legacy .json read fallback), and localStorage fallback for browser mode.
 */
(function (root) {
  'use strict';

  var INDEX_FILE = 'index.js';
  var LEGACY_INDEX_FILE = 'index.json';
  var INDEX_VAR_NAME = 'customReferenceIndex';
  var MANUAL_VAR_NAME = 'customReferenceBank';
  var LS_INDEX_KEY = 'cmt_references_index_v1';
  var LS_MANUAL_PREFIX = 'cmt_reference_manual_';
  var LS_MEDIA_PREFIX = 'cmt_reference_media_';

  function _parseJsOrJson(rawText) {
    var txt = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!txt) return null;
    try {
      return JSON.parse(txt);
    } catch (_) {}
    var firstObj = txt.indexOf('{');
    var firstArr = txt.indexOf('[');
    var start = -1;
    var end = -1;
    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      start = firstObj;
      end = txt.lastIndexOf('}');
    } else if (firstArr !== -1) {
      start = firstArr;
      end = txt.lastIndexOf(']');
    }
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(txt.slice(start, end + 1));
      } catch (_) {}
    }
    return null;
  }

  function _buildJsContent(varName, data) {
    var iso = new Date().toISOString();
    return '// ' + varName + '\n// lastModified: ' + iso + '\nconst ' + varName + ' = ' + JSON.stringify(data, null, 2) + ';\n';
  }

  async function _deleteTargetFile(target, relPath) {
    if (!_isElectron()) return;
    try {
      if (window.electronApi && typeof window.electronApi.deleteByPath === 'function') {
        await window.electronApi.deleteByPath({ target: target, relativePath: relPath });
      }
    } catch (_) {}
  }

  function uuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'rb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function _isElectron() {
    return !!(typeof window !== 'undefined' && (
      (window.Desktop && window.Desktop.isElectron) ||
      (window.electronApi && window.electronApi.isElectron)
    ));
  }

  async function _readTargetData(target, relPath) {
    if (_isElectron()) {
      try {
        var res = null;
        if (window.Desktop && typeof window.Desktop.readText === 'function') {
          res = await window.Desktop.readText(target, relPath);
        } else if (window.electronApi && typeof window.electronApi.readByPath === 'function') {
          res = await window.electronApi.readByPath({ target: target, relativePath: relPath });
        }
        var txt = typeof res === 'string' ? res : (res && res.content);
        if (txt) return _parseJsOrJson(txt);
      } catch (_) {}
    }
    return null;
  }

  async function _saveTargetJs(target, relPath, varName, data) {
    var content = _buildJsContent(varName, data);
    if (_isElectron()) {
      if (window.Desktop && typeof window.Desktop.saveText === 'function') {
        return await window.Desktop.saveText(target, relPath, content);
      }
      if (window.electronApi && typeof window.electronApi.saveByPath === 'function') {
        return await window.electronApi.saveByPath({
          target: target,
          relativePath: relPath,
          content: content
        });
      }
    }
    return null;
  }

  function _normalizeUnit(rawUnit) {
    var u = (rawUnit && typeof rawUnit === 'object') ? Object.assign({}, rawUnit) : {};
    if (!Array.isArray(u.items)) {
      u.items = Array.isArray(u.modules) ? u.modules : [];
    }
    delete u.modules;
    return u;
  }

  function _normalizeManual(manual) {
    if (!manual || typeof manual !== 'object') return manual;
    var rawUnits = Array.isArray(manual.units)
      ? manual.units
      : (Array.isArray(manual.chapters) ? manual.chapters : []);
    manual.units = rawUnits.map(_normalizeUnit);
    delete manual.chapters;
    manual.tags = Array.isArray(manual.tags) ? manual.tags : [];
    if (manual.exportSettings && typeof manual.exportSettings === 'object') {
      if (manual.exportSettings.pageBreakUnits === undefined && manual.exportSettings.pageBreakChapters !== undefined) {
        manual.exportSettings.pageBreakUnits = !!manual.exportSettings.pageBreakChapters;
      }
      delete manual.exportSettings.pageBreakChapters;
    }
    return manual;
  }

  function _defaultIndex() {
    return {
      version: 2,
      terminology: 'unit_item',
      subjects: [],
      manualSummaries: [],
      manualIds: [],
      customItemTypes: [],
      savedPhrases: [],
      savedUnits: []
    };
  }

  async function loadIndex() {
    var idx = await _readTargetData('references', INDEX_FILE);
    if (!idx) idx = await _readTargetData('references', LEGACY_INDEX_FILE);
    if (!idx && typeof localStorage !== 'undefined') {
      try {
        var raw = localStorage.getItem(LS_INDEX_KEY);
        if (raw) idx = JSON.parse(raw);
      } catch (_) {}
    }
    if (!idx || typeof idx !== 'object') idx = _defaultIndex();
    idx.subjects = Array.isArray(idx.subjects) ? idx.subjects : [];
    idx.manualSummaries = (Array.isArray(idx.manualSummaries) ? idx.manualSummaries : []).map(function (s) {
      if (!s || typeof s !== 'object') return s;
      if (s.unitCount === undefined && s.chapterCount !== undefined) s.unitCount = s.chapterCount;
      if (s.itemCount === undefined && s.moduleCount !== undefined) s.itemCount = s.moduleCount;
      delete s.chapterCount;
      delete s.moduleCount;
      return s;
    });
    idx.manualIds = Array.isArray(idx.manualIds) ? idx.manualIds : [];
    idx.customItemTypes = Array.isArray(idx.customItemTypes)
      ? idx.customItemTypes
      : (Array.isArray(idx.customModuleTypes) ? idx.customModuleTypes : []);
    delete idx.customModuleTypes;
    idx.savedPhrases = Array.isArray(idx.savedPhrases) ? idx.savedPhrases : [];
    var rawSavedUnits = Array.isArray(idx.savedUnits)
      ? idx.savedUnits
      : (Array.isArray(idx.savedTopics) ? idx.savedTopics : []);
    idx.savedUnits = rawSavedUnits.map(_normalizeUnit);
    delete idx.savedTopics;
    if (idx.terminology && root.RbTerminology && typeof root.RbTerminology.setCurrentId === 'function') {
      root.RbTerminology.setCurrentId(idx.terminology);
    } else if (root.RbTerminology && typeof root.RbTerminology.getCurrentId === 'function') {
      idx.terminology = root.RbTerminology.getCurrentId();
    }
    return idx;
  }

  async function saveIndex(idx) {
    var payload = Object.assign(_defaultIndex(), idx || {});
    payload.manualIds = payload.manualSummaries.map(function (m) { return m.id; });
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_INDEX_KEY, JSON.stringify(payload));
      } catch (_) {}
    }
    await _saveTargetJs('references', INDEX_FILE, INDEX_VAR_NAME, payload);
    await _deleteTargetFile('references', LEGACY_INDEX_FILE);
    return payload;
  }

  function createSubjectObj(input) {
    var now = new Date().toISOString();
    return {
      id: (input && input.id) || uuid(),
      name: String((input && input.name) || 'New Subject').trim(),
      description: String((input && input.description) || '').trim(),
      color: (input && input.color) || '#5b8fcc',
      icon: (input && input.icon) || 'reference-builder.svg',
      defaultLevels: Array.isArray(input && input.defaultLevels) ? input.defaultLevels : ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
      defaultYears: Array.isArray(input && input.defaultYears) ? input.defaultYears : [],
      defaultSubDisciplines: Array.isArray(input && input.defaultSubDisciplines) ? input.defaultSubDisciplines : [],
      createdAt: (input && input.createdAt) || now,
      updatedAt: now
    };
  }

  function createManualObj(input) {
    var now = new Date().toISOString();
    var unitId = uuid();
    var unitLabel = (root.RbTerminology && typeof root.RbTerminology.getTerms === 'function')
      ? root.RbTerminology.getTerms().Unit
      : 'Unit';
    var rawUnits = Array.isArray(input && input.units) && input.units.length
      ? input.units
      : (Array.isArray(input && input.chapters) && input.chapters.length ? input.chapters : null);
    return {
      id: (input && input.id) || uuid(),
      subjectId: (input && input.subjectId) || '',
      title: String((input && input.title) || 'Untitled Reference').trim(),
      subtitle: String((input && input.subtitle) || '').trim(),
      author: String((input && input.author) || '').trim(),
      level: String((input && input.level) || '').trim(),
      year: String((input && input.year) || '').trim(),
      subDiscipline: String((input && input.subDiscipline) || '').trim(),
      tags: Array.isArray(input && input.tags) ? input.tags : [],
      coverColor: (input && input.coverColor) || '#e2c96e',
      units: rawUnits ? rawUnits.map(_normalizeUnit) : [
        {
          id: unitId,
          title: unitLabel + ' 1',
          level: String((input && input.level) || '').trim(),
          year: String((input && input.year) || '').trim(),
          subDiscipline: String((input && input.subDiscipline) || '').trim(),
          summary: '',
          items: []
        }
      ],
      createdAt: (input && input.createdAt) || now,
      updatedAt: now
    };
  }

  function summarizeManual(manual) {
    var itemCount = 0;
    var units = Array.isArray(manual.units) ? manual.units : (Array.isArray(manual.chapters) ? manual.chapters : []);
    units.forEach(function (u) {
      var list = u && (Array.isArray(u.items) ? u.items : (Array.isArray(u.modules) ? u.modules : null));
      if (list) itemCount += list.length;
    });
    return {
      id: manual.id,
      subjectId: manual.subjectId || '',
      title: manual.title || 'Untitled Reference',
      subtitle: manual.subtitle || '',
      level: manual.level || '',
      year: manual.year || '',
      subDiscipline: manual.subDiscipline || '',
      tags: Array.isArray(manual.tags) ? manual.tags : [],
      coverColor: manual.coverColor || '#e2c96e',
      unitCount: units.length,
      itemCount: itemCount,
      updatedAt: manual.updatedAt || new Date().toISOString()
    };
  }

  async function loadManual(manualId) {
    if (!manualId) return null;
    var manual = await _readTargetData('references', 'manuals/' + manualId + '.js');
    if (!manual) manual = await _readTargetData('references', 'manuals/' + manualId + '.json');
    if (!manual && typeof localStorage !== 'undefined') {
      try {
        var raw = localStorage.getItem(LS_MANUAL_PREFIX + manualId);
        if (raw) manual = JSON.parse(raw);
      } catch (_) {}
    }
    if (!manual) return null;
    return _normalizeManual(manual);
  }

  async function saveManual(manual, indexObj) {
    if (!manual || !manual.id) throw new Error('Invalid manual');
    manual.updatedAt = new Date().toISOString();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_MANUAL_PREFIX + manual.id, JSON.stringify(manual));
      } catch (_) {}
    }
    await _saveTargetJs('references', 'manuals/' + manual.id + '.js', MANUAL_VAR_NAME, manual);
    await _deleteTargetFile('references', 'manuals/' + manual.id + '.json');

    var idx = indexObj || await loadIndex();
    var summary = summarizeManual(manual);
    var existingPos = idx.manualSummaries.findIndex(function (m) { return m.id === manual.id; });
    if (existingPos >= 0) {
      idx.manualSummaries[existingPos] = summary;
    } else {
      idx.manualSummaries.unshift(summary);
    }
    await saveIndex(idx);
    return { manual: manual, index: idx };
  }

  async function deleteManual(manualId, indexObj) {
    var idx = indexObj || await loadIndex();
    idx.manualSummaries = idx.manualSummaries.filter(function (m) { return m.id !== manualId; });
    if (typeof localStorage !== 'undefined') {
      try { localStorage.removeItem(LS_MANUAL_PREFIX + manualId); } catch (_) {}
    }
    await _deleteTargetFile('references', 'manuals/' + manualId + '.js');
    await _deleteTargetFile('references', 'manuals/' + manualId + '.json');
    return await saveIndex(idx);
  }

  async function saveMediaBlob(manualId, fileName, dataUrlOrBase64, mimeType) {
    var safeName = String(fileName || 'media').replace(/[^a-zA-Z0-9._-]+/g, '_');
    var uniqueName = Date.now().toString(36) + '-' + safeName;
    var relPath = manualId + '/' + uniqueName;
    if (_isElectron() && window.Desktop && typeof window.Desktop.saveBlob === 'function') {
      try {
        await window.Desktop.saveBlob('referenceMedia', relPath, dataUrlOrBase64, mimeType || 'application/octet-stream');
        return { relPath: relPath, storage: 'disk', dataUrl: dataUrlOrBase64 };
      } catch (_) {}
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_MEDIA_PREFIX + relPath, dataUrlOrBase64);
      } catch (_) {}
    }
    return { relPath: relPath, storage: 'local', dataUrl: dataUrlOrBase64 };
  }

  function filterSummaries(summaries, filters) {
    var q = String((filters && filters.query) || '').trim().toLowerCase();
    var subj = (filters && filters.subjectId) || '';
    var level = String((filters && filters.level) || '').trim().toLowerCase();
    var year = String((filters && filters.year) || '').trim().toLowerCase();
    var subDisc = String((filters && filters.subDiscipline) || '').trim().toLowerCase();

    return (summaries || []).filter(function (m) {
      if (subj && m.subjectId !== subj) return false;
      if (level && String(m.level || '').toLowerCase() !== level) return false;
      if (year && String(m.year || '').toLowerCase() !== year) return false;
      if (subDisc && String(m.subDiscipline || '').toLowerCase() !== subDisc) return false;
      if (q) {
        var hay = [
          m.title, m.subtitle, m.level, m.year, m.subDiscipline,
          Array.isArray(m.tags) ? m.tags.join(' ') : ''
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  async function _syncSavedUnitsBankFile(savedUnits) {
    var payload = {
      id: 'saved-units-bank',
      title: 'Saved Units Database',
      units: Array.isArray(savedUnits) ? savedUnits : []
    };
    await _saveTargetJs('references', 'manuals/saved-units-bank.js', MANUAL_VAR_NAME, payload);
    await _deleteTargetFile('references', 'manuals/saved-units-bank.json');
  }

  async function saveUnitToDatabase(unit, manual, indexObj) {
    if (!unit) return indexObj;
    var idx = indexObj || await loadIndex();
    idx.savedUnits = Array.isArray(idx.savedUnits) ? idx.savedUnits : [];
    var clone = _normalizeUnit(JSON.parse(JSON.stringify(unit)));
    clone.id = uuid();
    clone.sourceManualTitle = (manual && manual.title) ? String(manual.title) : '';
    clone.savedAt = new Date().toISOString();
    if (Array.isArray(clone.items)) {
      clone.items = clone.items.map(function (m) {
        var mc = JSON.parse(JSON.stringify(m));
        mc.id = uuid();
        return mc;
      });
    } else {
      clone.items = [];
    }
    var existingIdx = idx.savedUnits.findIndex(function (t) {
      return t && t.title === clone.title && t.sourceManualTitle === clone.sourceManualTitle;
    });
    if (existingIdx >= 0) {
      clone.id = idx.savedUnits[existingIdx].id || clone.id;
      idx.savedUnits[existingIdx] = clone;
    } else {
      idx.savedUnits.unshift(clone);
    }
    var savedIdx = await saveIndex(idx);
    await _syncSavedUnitsBankFile(savedIdx.savedUnits);
    return savedIdx;
  }

  async function deleteSavedUnit(unitId, indexObj) {
    var idx = indexObj || await loadIndex();
    idx.savedUnits = (Array.isArray(idx.savedUnits) ? idx.savedUnits : []).filter(function (t) {
      return t && t.id !== unitId;
    });
    var savedIdx = await saveIndex(idx);
    await _syncSavedUnitsBankFile(savedIdx.savedUnits);
    return savedIdx;
  }

  root.RbStore = {
    uuid: uuid,
    loadIndex: loadIndex,
    saveIndex: saveIndex,
    createSubjectObj: createSubjectObj,
    createManualObj: createManualObj,
    summarizeManual: summarizeManual,
    loadManual: loadManual,
    saveManual: saveManual,
    deleteManual: deleteManual,
    saveMediaBlob: saveMediaBlob,
    filterSummaries: filterSummaries,
    saveUnitToDatabase: saveUnitToDatabase,
    deleteSavedUnit: deleteSavedUnit
  };
})(typeof window !== 'undefined' ? window : globalThis);
