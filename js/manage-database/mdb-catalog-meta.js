(function (root) {
  'use strict';

  var META_FILENAME = 'mdb-catalog-meta.json';
  var LS_KEY = 'mdb_catalog_meta_v1';

  var PALETTE = [
    { key: 'gold', hex: '#e2c96e' },
    { key: 'sage', hex: '#6abf8e' },
    { key: 'blue', hex: '#5b8fcc' },
    { key: 'plum', hex: '#8b7cc2' },
    { key: 'rose', hex: '#c96b6b' },
    { key: 'amber', hex: '#d99b66' },
    { key: 'teal', hex: '#5fa8a8' },
    { key: 'slate', hex: '#8a94a0' }
  ];

  var _data = { version: 1, files: {}, folders: {} };
  var _loaded = false;
  var _loadPromise = null;
  var _saveTimer = null;

  function normRel(p) {
    return String(p || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\/+$/, '')
      .replace(/\/{2,}/g, '/');
  }

  function splitRelPath(relPath) {
    var clean = normRel(relPath);
    if (!clean) return { folder: '', baseName: '' };
    var idx = clean.lastIndexOf('/');
    if (idx === -1) return { folder: '', baseName: clean };
    return {
      folder: clean.slice(0, idx),
      baseName: clean.slice(idx + 1)
    };
  }

  function fileKey(typeKey, relPath) {
    return String(typeKey || '') + '::' + normRel(relPath);
  }

  function folderKey(typeKey, folderPath) {
    return String(typeKey || '') + '::' + normRel(folderPath);
  }

  function normalizeData(raw) {
    var out = { version: 1, files: {}, folders: {} };
    if (raw && typeof raw === 'object') {
      if (raw.files && typeof raw.files === 'object') {
        Object.keys(raw.files).forEach(function (k) {
          var v = raw.files[k];
          if (v && typeof v === 'object') out.files[k] = Object.assign({}, v);
        });
      }
      if (raw.folders && typeof raw.folders === 'object') {
        Object.keys(raw.folders).forEach(function (k) {
          var v = raw.folders[k];
          if (v && typeof v === 'object') out.folders[k] = Object.assign({}, v);
        });
      }
    }
    return out;
  }

  function isEmptyEntry(obj) {
    if (!obj || typeof obj !== 'object') return true;
    var hasPinned = Boolean(obj.pinned);
    var hasColor = Boolean(obj.color && String(obj.color).trim());
    var hasCategory = Boolean(obj.category && String(obj.category).trim());
    var hasLang = Boolean(obj.language && String(obj.language).trim());
    var hasCefr = Boolean(obj.cefr && String(obj.cefr).trim());
    var hasTags = Array.isArray(obj.tags) && obj.tags.length > 0;
    return !(hasPinned || hasColor || hasCategory || hasLang || hasCefr || hasTags);
  }

  async function load() {
    if (_loaded) return _data;
    if (_loadPromise) return _loadPromise;

    _loadPromise = (async function () {
      var parsed = null;
      try {
        if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
          if (typeof root.Desktop.readJson === 'function') {
            var res = await root.Desktop.readJson('user', META_FILENAME);
            if (res && res.ok && res.data && typeof res.data === 'object') {
              parsed = res.data;
            }
          }
          if (!parsed && typeof root.Desktop.readText === 'function') {
            var tr = await root.Desktop.readText('user', META_FILENAME);
            if (tr && tr.ok && tr.content) {
              parsed = JSON.parse(tr.content);
            }
          }
        }
      } catch (_) {}

      if (!parsed) {
        try {
          var ls = localStorage.getItem(LS_KEY);
          if (ls) parsed = JSON.parse(ls);
        } catch (_) {}
      }

      _data = normalizeData(parsed);
      _loaded = true;
      return _data;
    })();

    return _loadPromise;
  }

  function persistNow() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(_data));
    } catch (_) {}

    if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
      if (typeof root.Desktop.saveJson === 'function') {
        return root.Desktop.saveJson('user', META_FILENAME, _data).catch(function () {});
      }
      if (typeof root.Desktop.saveText === 'function') {
        return root.Desktop.saveText('user', META_FILENAME, JSON.stringify(_data, null, 2)).catch(function () {});
      }
    }
    return Promise.resolve();
  }

  function scheduleSave() {
    if (_saveTimer) clearTimeout(_saveTimer);
    _saveTimer = setTimeout(function () {
      _saveTimer = null;
      persistNow();
    }, 120);
  }

  function getFileMeta(typeKey, relPath) {
    var entry = _data.files[fileKey(typeKey, relPath)];
    if (!entry) return { pinned: false, color: '', category: '', tags: [], language: '', cefr: '' };
    return {
      pinned: Boolean(entry.pinned),
      color: String(entry.color || ''),
      category: String(entry.category || ''),
      tags: Array.isArray(entry.tags) ? entry.tags.slice() : [],
      language: String(entry.language || ''),
      cefr: String(entry.cefr || '')
    };
  }

  function setFileMeta(typeKey, relPath, patch) {
    var k = fileKey(typeKey, relPath);
    var cur = getFileMeta(typeKey, relPath);
    var next = Object.assign({}, cur, patch || {});
    if (typeof next.tags === 'string') {
      next.tags = next.tags.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    } else if (Array.isArray(next.tags)) {
      var seen = {};
      var dedup = [];
      next.tags.forEach(function (tag) {
        var clean = String(tag || '').trim();
        var low = clean.toLowerCase();
        if (clean && !seen[low]) {
          seen[low] = true;
          dedup.push(clean);
        }
      });
      next.tags = dedup;
    } else {
      next.tags = [];
    }
    next.pinned = Boolean(next.pinned);
    next.color = String(next.color || '').trim();
    next.category = String(next.category || '').trim();
    next.language = String(next.language || '').trim().toLowerCase();
    next.cefr = String(next.cefr || '').trim().toUpperCase();

    if (isEmptyEntry(next)) {
      delete _data.files[k];
    } else {
      _data.files[k] = next;
    }
    scheduleSave();
    return next;
  }

  function deleteFileMeta(typeKey, relPath) {
    var k = fileKey(typeKey, relPath);
    if (Object.prototype.hasOwnProperty.call(_data.files, k)) {
      delete _data.files[k];
      scheduleSave();
    }
  }

  function renameFileMeta(typeKey, oldRelPath, newRelPath) {
    var oldK = fileKey(typeKey, oldRelPath);
    var newK = fileKey(typeKey, newRelPath);
    if (oldK === newK) return;
    if (Object.prototype.hasOwnProperty.call(_data.files, oldK)) {
      _data.files[newK] = _data.files[oldK];
      delete _data.files[oldK];
      scheduleSave();
    }
  }

  function getFolderMeta(typeKey, folderPath) {
    var entry = _data.folders[folderKey(typeKey, folderPath)];
    return {
      color: entry && entry.color ? String(entry.color) : ''
    };
  }

  function setFolderMeta(typeKey, folderPath, patch) {
    var k = folderKey(typeKey, folderPath);
    var cur = getFolderMeta(typeKey, folderPath);
    var next = Object.assign({}, cur, patch || {});
    next.color = String(next.color || '').trim();
    if (!next.color) {
      delete _data.folders[k];
    } else {
      _data.folders[k] = next;
    }
    scheduleSave();
    return next;
  }

  function deleteFolderMeta(typeKey, folderPath) {
    var prefix = String(typeKey || '') + '::' + normRel(folderPath);
    var slashPrefix = prefix + '/';
    var changed = false;
    Object.keys(_data.folders).forEach(function (k) {
      if (k === prefix || k.indexOf(slashPrefix) === 0) {
        delete _data.folders[k];
        changed = true;
      }
    });
    Object.keys(_data.files).forEach(function (k) {
      if (k.indexOf(slashPrefix) === 0) {
        delete _data.files[k];
        changed = true;
      }
    });
    if (changed) scheduleSave();
  }

  function renameFolderMeta(typeKey, oldFolderPath, newFolderPath) {
    var tPrefix = String(typeKey || '') + '::';
    var oldClean = normRel(oldFolderPath);
    var newClean = normRel(newFolderPath);
    if (!oldClean || !newClean || oldClean === newClean) return;

    var oldExact = tPrefix + oldClean;
    var oldSlash = oldExact + '/';
    var newExact = tPrefix + newClean;
    var newSlash = newExact + '/';
    var changed = false;

    var nextFolders = {};
    Object.keys(_data.folders).forEach(function (k) {
      if (k === oldExact) {
        nextFolders[newExact] = _data.folders[k];
        changed = true;
      } else if (k.indexOf(oldSlash) === 0) {
        nextFolders[newSlash + k.slice(oldSlash.length)] = _data.folders[k];
        changed = true;
      } else {
        nextFolders[k] = _data.folders[k];
      }
    });

    var nextFiles = {};
    Object.keys(_data.files).forEach(function (k) {
      if (k.indexOf(oldSlash) === 0) {
        nextFiles[newSlash + k.slice(oldSlash.length)] = _data.files[k];
        changed = true;
      } else {
        nextFiles[k] = _data.files[k];
      }
    });

    if (changed) {
      _data.folders = nextFolders;
      _data.files = nextFiles;
      scheduleSave();
    }
  }

  function collectFacets(typeKey, files) {
    var tagsSet = {};
    var catSet = {};
    var langSet = {};
    var cefrSet = {};
    var pinnedCount = 0;

    (files || []).forEach(function (f) {
      if (!f || !f.name) return;
      var m = getFileMeta(typeKey, f.name);
      if (m.pinned) pinnedCount++;
      if (m.category) catSet[m.category] = true;
      if (m.language) langSet[m.language] = true;
      if (m.cefr) cefrSet[m.cefr] = true;
      m.tags.forEach(function (tag) {
        if (tag) tagsSet[tag] = true;
      });
    });

    function sortedKeys(map) {
      return Object.keys(map).sort(function (a, b) {
        return a.localeCompare(b, undefined, { sensitivity: 'base' });
      });
    }

    return {
      tags: sortedKeys(tagsSet),
      categories: sortedKeys(catSet),
      languages: sortedKeys(langSet),
      cefrLevels: sortedKeys(cefrSet),
      pinnedCount: pinnedCount
    };
  }

  function normalizeLangCode(val) {
    var s = String(val || '').trim().toLowerCase();
    return s;
  }

  function resolveRecordLanguage(typeKey, relPath, rec, fallback) {
    if (rec && typeof rec === 'object') {
      var direct = normalizeLangCode(rec.sourceLanguage || rec.language || rec.lang);
      if (direct) return direct;
    }
    if (typeKey && relPath) {
      var fm = getFileMeta(typeKey, relPath);
      var fileLang = normalizeLangCode(fm && fm.language);
      if (fileLang) return fileLang;
    }
    return normalizeLangCode(fallback || '');
  }

  root.MdbCatalogMeta = {
    PALETTE: PALETTE,
    normRel: normRel,
    splitRelPath: splitRelPath,
    load: load,
    save: persistNow,
    getFileMeta: getFileMeta,
    setFileMeta: setFileMeta,
    deleteFileMeta: deleteFileMeta,
    renameFileMeta: renameFileMeta,
    getFolderMeta: getFolderMeta,
    setFolderMeta: setFolderMeta,
    deleteFolderMeta: deleteFolderMeta,
    renameFolderMeta: renameFolderMeta,
    collectFacets: collectFacets,
    resolveRecordLanguage: resolveRecordLanguage
  };
})(window);
