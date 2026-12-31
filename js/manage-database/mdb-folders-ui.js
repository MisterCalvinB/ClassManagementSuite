(function (root) {
  'use strict';

  var LS_UI_KEY = 'mdb_folders_ui_v1';
  var _uiState = {
    barCollapsed: false,
    byType: {} // typeKey -> { currentFolder: '', viewScope: 'folder', search: '', pinnedOnly: false, filterLang: '', filterCefr: '', filterTag: '' }
  };

  var _ctxProvider = null;
  var _draggedRelPath = null;
  var _folderCtxTarget = null;
  var _metaModalState = null; // { relPath, selectedColor }
  var _searchDebounce = null;

  try {
    var raw = localStorage.getItem(LS_UI_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        _uiState.barCollapsed = Boolean(parsed.barCollapsed);
        if (parsed.byType && typeof parsed.byType === 'object') {
          _uiState.byType = parsed.byType;
        }
      }
    }
  } catch (_) {}

  function saveUiState() {
    try {
      localStorage.setItem(LS_UI_KEY, JSON.stringify(_uiState));
    } catch (_) {}
  }

  function tr(key, fallback, vars) {
    var out = fallback !== undefined ? fallback : key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var val = root.i18n.t(key);
        if (val && val !== key) out = val;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function metaApi() {
    return root.MdbCatalogMeta || null;
  }

  function normRel(p) {
    return metaApi() ? metaApi().normRel(p) : String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  }

  function splitRel(p) {
    if (metaApi()) return metaApi().splitRelPath(p);
    var clean = normRel(p);
    var idx = clean.lastIndexOf('/');
    return idx === -1 ? { folder: '', baseName: clean } : { folder: clean.slice(0, idx), baseName: clean.slice(idx + 1) };
  }

  function getTypeState(typeKey) {
    if (!_uiState.byType[typeKey]) {
      _uiState.byType[typeKey] = {
        currentFolder: '', // '' = root level, folderPath = inside folder
        viewScope: 'folder', // 'folder' | 'flat'
        search: '',
        pinnedOnly: false,
        filterLang: '',
        filterCefr: '',
        filterTag: ''
      };
    }
    return _uiState.byType[typeKey];
  }

  function getActiveFolder(typeKey) {
    return normRel(getTypeState(typeKey).currentFolder || '');
  }

  function sanitizeFolderSegment(name) {
    return String(name || '')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/^\.+|\.+$/g, '')
      .trim();
  }

  function collectAllFolders(folders, files) {
    var set = {};
    (folders || []).forEach(function (f) {
      var clean = normRel(f);
      if (!clean) return;
      var parts = clean.split('/');
      var acc = '';
      parts.forEach(function (part) {
        acc = acc ? (acc + '/' + part) : part;
        set[acc] = true;
      });
    });
    (files || []).forEach(function (file) {
      var sp = splitRel(file && file.name);
      if (!sp.folder) return;
      var parts = sp.folder.split('/');
      var acc = '';
      parts.forEach(function (part) {
        acc = acc ? (acc + '/' + part) : part;
        set[acc] = true;
      });
    });
    return Object.keys(set).sort(function (a, b) {
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    });
  }

  function getImmediateChildFolders(allFolders, parentFolder) {
    var prefix = parentFolder ? (parentFolder + '/') : '';
    var seen = {};
    var out = [];
    allFolders.forEach(function (folder) {
      if (parentFolder) {
        if (folder.indexOf(prefix) !== 0) return;
        var rest = folder.slice(prefix.length);
        if (!rest || rest.indexOf('/') !== -1) return;
        if (!seen[folder]) {
          seen[folder] = true;
          out.push(folder);
        }
      } else {
        if (folder.indexOf('/') !== -1) return;
        if (!seen[folder]) {
          seen[folder] = true;
          out.push(folder);
        }
      }
    });
    return out;
  }

  function countFilesInFolderRecursive(files, folderPath) {
    var clean = normRel(folderPath);
    if (!clean) return (files || []).length;
    var prefix = clean + '/';
    var count = 0;
    (files || []).forEach(function (f) {
      var sp = splitRel(f && f.name);
      if (sp.folder === clean || sp.folder.indexOf(prefix) === 0) count++;
    });
    return count;
  }

  function countSelectedInFolderRecursive(files, folderPath, srcSet) {
    if (!srcSet || srcSet.size === 0) return 0;
    var clean = normRel(folderPath);
    var prefix = clean ? (clean + '/') : '';
    var count = 0;
    (files || []).forEach(function (f) {
      if (!f || !srcSet.has(f.name)) return;
      if (!clean) {
        count++;
        return;
      }
      var sp = splitRel(f.name);
      if (sp.folder === clean || sp.folder.indexOf(prefix) === 0) count++;
    });
    return count;
  }

  function matchesFilters(typeKey, file, ts) {
    var m = metaApi() ? metaApi().getFileMeta(typeKey, file.name) : { pinned: false, color: '', category: '', tags: [], language: '', cefr: '' };
    if (ts.pinnedOnly && !m.pinned) return false;
    if (ts.filterLang && String(m.language || '').toLowerCase() !== ts.filterLang.toLowerCase()) return false;
    if (ts.filterCefr && String(m.cefr || '').toUpperCase() !== ts.filterCefr.toUpperCase()) return false;
    if (ts.filterTag) {
      var target = ts.filterTag.toLowerCase();
      var hasCat = String(m.category || '').toLowerCase() === target;
      var hasTag = (m.tags || []).some(function (tg) { return String(tg).toLowerCase() === target; });
      if (!hasCat && !hasTag) return false;
    }
    if (ts.search) {
      var q = ts.search.trim().toLowerCase();
      if (q) {
        var hay = [
          file.name,
          m.category,
          m.language,
          m.cefr,
          (m.tags || []).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
    }
    return true;
  }

  function hasActiveFilters(ts) {
    return Boolean(ts.search.trim() || ts.pinnedOnly || ts.filterLang || ts.filterCefr || ts.filterTag);
  }

  function registerContext(providerFn) {
    _ctxProvider = providerFn;
  }

  function getCtx() {
    if (typeof _ctxProvider !== 'function') return null;
    return _ctxProvider();
  }

  function refreshPills() {
    var ctx = getCtx();
    if (ctx && typeof ctx.renderFilePills === 'function') {
      ctx.renderFilePills();
    }
  }

  function renderCatalogBar(barEl, ctx) {
    if (!barEl) return;
    if (!ctx || !ctx.typeKey || ctx.isFileLibrary) {
      barEl.classList.add('hidden');
      return;
    }
    barEl.classList.remove('hidden');

    var typeKey = ctx.typeKey;
    var ts = getTypeState(typeKey);
    var allFolders = collectAllFolders(ctx.folders, ctx.files);
    if (ts.currentFolder && allFolders.indexOf(ts.currentFolder) === -1) {
      ts.currentFolder = '';
    }

    var facets = metaApi() ? metaApi().collectFacets(typeKey, ctx.files) : { tags: [], categories: [], languages: [], cefrLevels: [], pinnedCount: 0 };
    var allFiles = ctx.files || [];

    function countWithOverride(override) {
      var probe = {
        search: ts.search,
        pinnedOnly: override.pinnedOnly !== undefined ? override.pinnedOnly : ts.pinnedOnly,
        filterLang: override.filterLang !== undefined ? override.filterLang : ts.filterLang,
        filterCefr: override.filterCefr !== undefined ? override.filterCefr : ts.filterCefr,
        filterTag: override.filterTag !== undefined ? override.filterTag : ts.filterTag
      };
      var n = 0;
      for (var i = 0; i < allFiles.length; i++) {
        if (allFiles[i] && matchesFilters(typeKey, allFiles[i], probe)) n++;
      }
      return n;
    }

    var matchingFiles = [];
    for (var mi = 0; mi < allFiles.length; mi++) {
      if (allFiles[mi] && matchesFilters(typeKey, allFiles[mi], ts)) matchingFiles.push(allFiles[mi]);
    }

    var srcSet = ctx.srcSet;
    var curFolderForSum = ts.currentFolder || '';
    var flatModeForSum = ts.viewScope === 'flat' || hasActiveFilters(ts);
    var selectedCount = 0;
    var selectedOutsideCount = 0;
    var selectedNames = [];
    var selectedLoadedRecords = 0;
    var matchingLoadedRecords = 0;
    var matchingLoadedFiles = 0;
    matchingFiles.forEach(function (f) {
      if (f.status === 'loaded' && Array.isArray(f.records)) {
        matchingLoadedFiles++;
        matchingLoadedRecords += f.records.length;
      }
    });
    if (srcSet && srcSet.size > 0) {
      allFiles.forEach(function (f) {
        if (f && srcSet.has(f.name)) {
          selectedCount++;
          selectedNames.push(f.name);
          if (!flatModeForSum && splitRel(f.name).folder !== curFolderForSum) {
            selectedOutsideCount++;
          }
          if (f.status === 'loaded' && Array.isArray(f.records)) {
            selectedLoadedRecords += f.records.length;
          }
        }
      });
    }

    var pinnedRemaining = countWithOverride({ pinnedOnly: true });

    var tagCatOptions = [];
    var seenTc = {};
    facets.categories.concat(facets.tags).forEach(function (v) {
      var low = v.toLowerCase();
      if (!seenTc[low]) {
        seenTc[low] = true;
        tagCatOptions.push(v);
      }
    });
    tagCatOptions.sort(function (a, b) { return a.localeCompare(b, undefined, { sensitivity: 'base' }); });

    var langOptions = facets.languages.slice();
    ['en', 'fr', 'de', 'it', 'es'].forEach(function (code) {
      if (langOptions.indexOf(code) === -1) langOptions.push(code);
    });
    var cefrOptions = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'MIXED'];
    facets.cefrLevels.forEach(function (lv) {
      if (cefrOptions.indexOf(lv) === -1) cefrOptions.push(lv);
    });

    var langCounts = {};
    langOptions.forEach(function (l) { langCounts[l] = countWithOverride({ filterLang: l }); });
    var cefrCounts = {};
    cefrOptions.forEach(function (c) { cefrCounts[c] = countWithOverride({ filterCefr: c }); });
    var tagCounts = {};
    tagCatOptions.forEach(function (tg) { tagCounts[tg] = countWithOverride({ filterTag: tg }); });

    var filtersActive = hasActiveFilters(ts);
    var summaryParts = [];
    if (filtersActive) {
      summaryParts.push(
        '<span class="mdb-sum-pill mdb-sum-match">' +
          esc(tr('mdbSumMatchingLists', '{shown} / {total} lists', { shown: matchingFiles.length, total: allFiles.length })) +
        '</span>'
      );
    } else {
      summaryParts.push(
        '<span class="mdb-sum-pill">' +
          esc(allFiles.length === 1
            ? tr('mdbSumList1', '1 list')
            : tr('mdbSumListN', '{total} lists', { total: allFiles.length })) +
        '</span>'
      );
    }
    if (selectedCount > 0) {
      var selTitle = selectedNames.slice(0, 15).join('\n') + (selectedNames.length > 15 ? '\n…' : '');
      summaryParts.push(
        '<span class="mdb-sum-pill mdb-sum-sel" title="' + esc(selTitle) + '">' +
          esc(tr('mdbSumSelectedLists', '{n} selected', { n: selectedCount })) +
          (selectedLoadedRecords > 0 ? ' (' + esc(tr('mdbSumItemsN', '{n} items', { n: selectedLoadedRecords })) + ')' : '') +
        '</span>'
      );
      if (selectedOutsideCount > 0) {
        summaryParts.push(
          '<button type="button" class="mdb-sum-pill mdb-sum-outside" data-mdbf-action="toggle-scope" title="' + esc(selTitle) + '">' +
            esc(tr('mdbSumSelectedOutside', '{n} in other folders', { n: selectedOutsideCount })) +
          '</button>'
        );
      }
    } else if (matchingLoadedFiles > 0 && filtersActive) {
      summaryParts.push(
        '<span class="mdb-sum-pill mdb-sum-items">' +
          esc(tr('mdbSumItemsLoaded', '{n} items loaded', { n: matchingLoadedRecords })) +
        '</span>'
      );
    }
    var summaryHtml = '<div class="mdb-catalog-summary" aria-live="polite">' + summaryParts.join('') + '</div>';

    // Preserve focus and caret if user is typing in #mdb-pill-search
    var activeEl = document.activeElement;
    var hadSearchFocus = activeEl && activeEl.id === 'mdb-pill-search';
    var selStart = hadSearchFocus ? activeEl.selectionStart : null;
    var selEnd = hadSearchFocus ? activeEl.selectionEnd : null;

    var curFolder = ts.currentFolder || '';
    var crumbs = [];
    crumbs.push(
      '<button type="button" class="mdb-crumb' + (!curFolder ? ' active' : '') + '" data-mdbf-action="open-folder" data-mdbf-folder="" data-mdbf-drop-folder="">' +
        '<img src="../assets/icons/folder.svg" class="btn-icon btn-icon-xs" alt="" />' +
        '<span>' + esc(tr('mdbFolderRoot', 'Root')) + '</span>' +
      '</button>'
    );
    if (curFolder) {
      var parts = curFolder.split('/');
      var acc = '';
      parts.forEach(function (part, idx) {
        acc = acc ? (acc + '/' + part) : part;
        var isLast = idx === parts.length - 1;
        crumbs.push('<span class="mdb-crumb-sep">/</span>');
        crumbs.push(
          '<button type="button" class="mdb-crumb' + (isLast ? ' active' : '') + '" data-mdbf-action="open-folder" data-mdbf-folder="' + esc(acc) + '" data-mdbf-drop-folder="' + esc(acc) + '">' +
            '<span>' + esc(part) + '</span>' +
          '</button>'
        );
      });
    }

    var isCollapsed = Boolean(_uiState.barCollapsed);

    var html =
      '<div class="mdb-catalog-top">' +
        '<button type="button" class="mdb-cat-toggle-btn" data-mdbf-action="toggle-bar" title="' + esc(tr('mdbFolderToggleBar', 'Toggle folder & filter bar')) + '">' +
          '<img src="../assets/icons/chevron-down.svg" class="btn-icon btn-icon-xs mdb-cat-chev' + (isCollapsed ? ' collapsed' : '') + '" alt="" />' +
          '<img src="../assets/icons/folder.svg" class="btn-icon btn-icon-xs" alt="" />' +
        '</button>' +
        '<div class="mdb-breadcrumbs" aria-label="' + esc(tr('mdbFolderBreadcrumbs', 'Folder path')) + '">' + crumbs.join('') + '</div>' +
        summaryHtml +
        '<div class="mdb-catalog-top-actions">' +
          '<button type="button" class="mdb-cat-btn" data-mdbf-action="new-folder" title="' + esc(tr('mdbFolderNewTitle', 'Create subfolder')) + '">' +
            '<img src="../assets/icons/plus.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '<span>' + esc(tr('mdbFolderNew', 'Folder')) + '</span>' +
          '</button>' +
          '<button type="button" class="mdb-cat-btn' + (ts.viewScope === 'flat' ? ' active' : '') + '" data-mdbf-action="toggle-scope" title="' + esc(tr('mdbFolderScopeHint', 'Toggle between folder view and flat list of all databases')) + '">' +
            '<img src="../assets/icons/grid.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '<span>' + esc(ts.viewScope === 'flat' ? tr('mdbFolderFlatView', 'All Flat') : tr('mdbFolderView', 'Folders')) + '</span>' +
          '</button>' +
        '</div>' +
      '</div>';

    if (!isCollapsed) {
      html +=
        '<div class="mdb-catalog-filters">' +
          '<div class="mdb-pill-search-wrap">' +
            '<img src="../assets/icons/search.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '<input type="text" id="mdb-pill-search" class="mdb-pill-search" value="' + esc(ts.search) + '" placeholder="' + esc(tr('mdbPillSearchPh', 'Filter databases, tags…')) + '" />' +
          '</div>' +
          '<button type="button" class="mdb-filter-chip' + (ts.pinnedOnly ? ' active' : '') + '" data-mdbf-action="toggle-pinned">' +
            '<img src="../assets/icons/pin.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '<span>' + esc(tr('mdbFilterPinned', 'Pinned')) + ' (' + pinnedRemaining + ')</span>' +
          '</button>' +
          '<select id="mdb-filter-lang" class="mdb-filter-select" aria-label="' + esc(tr('mdbFilterLang', 'Language')) + '">' +
            '<option value="">' + esc(tr('mdbFilterLangAll', 'Lang: All')) + ' (' + countWithOverride({ filterLang: '' }) + ')</option>' +
            langOptions.map(function (l) {
              return '<option value="' + esc(l) + '"' + (ts.filterLang === l ? ' selected' : '') + '>' + esc(l.toUpperCase()) + ' (' + langCounts[l] + ')</option>';
            }).join('') +
          '</select>' +
          '<select id="mdb-filter-cefr" class="mdb-filter-select" aria-label="' + esc(tr('mdbFilterCefr', 'CEFR')) + '">' +
            '<option value="">' + esc(tr('mdbFilterCefrAll', 'CEFR: All')) + ' (' + countWithOverride({ filterCefr: '' }) + ')</option>' +
            cefrOptions.map(function (c) {
              return '<option value="' + esc(c) + '"' + (ts.filterCefr === c ? ' selected' : '') + '>' + esc(c === 'MIXED' ? tr('mdbAiAnyCefr', 'Mixed') : c) + ' (' + cefrCounts[c] + ')</option>';
            }).join('') +
          '</select>' +
          '<select id="mdb-filter-tag" class="mdb-filter-select" aria-label="' + esc(tr('mdbFilterTag', 'Tag / Category')) + '">' +
            '<option value="">' + esc(tr('mdbFilterTagAll', 'Tag: All')) + ' (' + countWithOverride({ filterTag: '' }) + ')</option>' +
            tagCatOptions.map(function (tg) {
              return '<option value="' + esc(tg) + '"' + (ts.filterTag === tg ? ' selected' : '') + '>' + esc(tg) + ' (' + tagCounts[tg] + ')</option>';
            }).join('') +
          '</select>' +
          (filtersActive
            ? '<button type="button" class="mdb-cat-btn mdb-cat-clear" data-mdbf-action="clear-filters">' +
                '<img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" />' +
                '<span>' + esc(tr('mdbFilterClear', 'Clear')) + '</span>' +
              '</button>'
            : '') +
        '</div>';
    }

    barEl.innerHTML = html;

    if (hadSearchFocus) {
      var input = document.getElementById('mdb-pill-search');
      if (input) {
        input.focus();
        if (selStart !== null && selEnd !== null) {
          try { input.setSelectionRange(selStart, selEnd); } catch (_) {}
        }
      }
    }
  }

  function renderSubfolderAndFilePills(row, ctx) {
    if (!row || !ctx) return;
    var typeKey = ctx.typeKey;
    var files = ctx.files || [];
    var folders = ctx.folders || [];
    var ts = getTypeState(typeKey);
    var srcSet = ctx.srcSet;

    var allFolders = collectAllFolders(folders, files);
    if (ts.currentFolder && allFolders.indexOf(ts.currentFolder) === -1) {
      ts.currentFolder = '';
    }
    var curFolder = ts.currentFolder || '';
    var flatMode = ts.viewScope === 'flat' || hasActiveFilters(ts);

    var childFolders = flatMode ? [] : getImmediateChildFolders(allFolders, curFolder);

    var visibleFiles = [];
    files.forEach(function (f, fi) {
      if (!f) return;
      if (!matchesFilters(typeKey, f, ts)) return;
      if (!flatMode) {
        var sp = splitRel(f.name);
        if (sp.folder !== curFolder) return;
      }
      visibleFiles.push({ file: f, fi: fi });
    });

    // Sort: pinned first, then alphabetical by baseName
    visibleFiles.sort(function (a, b) {
      var ma = metaApi() ? metaApi().getFileMeta(typeKey, a.file.name) : { pinned: false };
      var mb = metaApi() ? metaApi().getFileMeta(typeKey, b.file.name) : { pinned: false };
      if (ma.pinned !== mb.pinned) return ma.pinned ? -1 : 1;
      var sa = splitRel(a.file.name).baseName;
      var sb = splitRel(b.file.name).baseName;
      return sa.localeCompare(sb, undefined, { sensitivity: 'base' });
    });

    var parts = [];

    if (files.length > 1) {
      var anySelected = srcSet && srcSet.size > 0;
      var allLabel = anySelected
        ? tr('mdbClearSrc', 'Clear ({n}/{total})', { n: srcSet.size, total: files.length })
        : tr('mdbSelectAllSrc', 'Select All');
      var allCls = 'mdb-select-all-pill' + (anySelected ? ' active' : '');
      parts.push('<button type="button" class="' + allCls + '" data-mdb-action="toggle-all-sources">' + esc(allLabel) + '</button>');
    }

    // Folder pills
    childFolders.forEach(function (folderPath) {
      var sp = splitRel(folderPath);
      var fMeta = metaApi() ? metaApi().getFolderMeta(typeKey, folderPath) : { color: '' };
      var fCount = countFilesInFolderRecursive(files, folderPath);
      var fSelCount = countSelectedInFolderRecursive(files, folderPath, srcSet);
      var colorStyle = fMeta.color ? (' style="--mdb-accent-color:' + esc(fMeta.color) + ';"') : '';
      var hasColorCls = fMeta.color ? ' has-color' : '';
      var hasSelCls = fSelCount > 0 ? ' has-selected' : '';
      var folderTitle = fSelCount > 0
        ? folderPath + ' — ' + tr('mdbFolderSelectedCount', '{sel} of {total} selected', { sel: fSelCount, total: fCount })
        : folderPath;
      var cntBadge = fSelCount > 0
        ? '<span class="folder-pill-cnt folder-pill-cnt-sel">' + fSelCount + '/' + fCount + '</span>'
        : '<span class="folder-pill-cnt">' + fCount + '</span>';
      parts.push(
        '<div class="folder-pill' + hasColorCls + hasSelCls + '" data-mdbf-action="open-folder" data-mdbf-folder="' + esc(folderPath) + '" data-mdbf-drop-folder="' + esc(folderPath) + '"' + colorStyle + ' title="' + esc(folderTitle) + '">' +
          '<img src="../assets/icons/folder.svg" class="btn-icon btn-icon-xs folder-pill-icon" alt="" />' +
          '<span class="folder-pill-nm">' + esc(sp.baseName) + '</span>' +
          cntBadge +
        '</div>'
      );
    });

    // File pills
    visibleFiles.forEach(function (entry) {
      var f = entry.file;
      var fi = entry.fi;
      var sp = splitRel(f.name);
      var isActive = srcSet ? srcSet.has(f.name) : false;
      var fm = metaApi() ? metaApi().getFileMeta(typeKey, f.name) : { pinned: false, color: '', category: '', tags: [], language: '', cefr: '' };
      var statusBadge = f.status === 'loading' ? '<span class="ld ld-sm"></span>'
        : f.status === 'error' ? '<span class="pill-err" title="Failed to load">x</span>'
          : f.status === 'pending' ? '<span class="pill-pending">...</span>'
            : '<span class="pill-cnt">' + f.records.length + '</span>';
      var canDl = f.status === 'loaded';
      var canDel = f.status !== 'loading';
      var mtimeShort = ctx.formatFileMtime ? ctx.formatFileMtime(f.mtimeMs) : '';
      var mtimeFull = ctx.formatFileMtimeFull ? ctx.formatFileMtimeFull(f.mtimeMs) : '';
      var titleParts = [f.name];
      if (fm.category) titleParts.push(tr('mdbMetaCategory', 'Category') + ': ' + fm.category);
      if (fm.tags && fm.tags.length) titleParts.push(tr('mdbMetaTags', 'Tags') + ': ' + fm.tags.join(', '));
      if (mtimeFull) titleParts.push(tr('mdbLastModified', 'Last modified') + ': ' + mtimeFull);

      var badgesHtml = '';
      if (fm.pinned) {
        badgesHtml += '<img src="../assets/icons/pin.svg" class="btn-icon btn-icon-xs pill-pin-icon" alt="" />';
      }
      if (flatMode && sp.folder) {
        badgesHtml += '<span class="pill-folder-badge"><img src="../assets/icons/folder.svg" class="btn-icon btn-icon-xs" alt="" />' + esc(sp.folder) + '</span>';
      }
      if (fm.language) {
        badgesHtml += '<span class="pill-meta-badge pill-lang-badge">' + esc(fm.language.toUpperCase()) + '</span>';
      }
      if (fm.cefr) {
        badgesHtml += '<span class="pill-meta-badge pill-cefr-badge">' + esc(fm.cefr.toUpperCase()) + '</span>';
      }
      var tagLabels = [];
      if (fm.category) tagLabels.push(fm.category);
      (fm.tags || []).forEach(function (tg) { if (tagLabels.length < 2) tagLabels.push(tg); });
      tagLabels.forEach(function (lbl) {
        badgesHtml += '<span class="pill-meta-badge pill-tag-badge">' + esc(lbl) + '</span>';
      });
      var totalTags = (fm.category ? 1 : 0) + (fm.tags ? fm.tags.length : 0);
      if (totalTags > tagLabels.length) {
        badgesHtml += '<span class="pill-meta-badge pill-tag-more">+' + (totalTags - tagLabels.length) + '</span>';
      }

      var colorStyle = fm.color ? (' style="--mdb-accent-color:' + esc(fm.color) + ';"') : '';
      var hasColorCls = fm.color ? ' has-color' : '';

      parts.push(
        '<div class="file-pill' + (isActive ? ' pill-active' : '') + (f.status === 'loading' ? ' pill-loading' : '') + hasColorCls + '" ' +
          'draggable="true" data-mdb-action="toggle-source" data-mdb-name="' + esc(f.name) + '" data-mdb-fi="' + fi + '" data-mdbf-relpath="' + esc(f.name) + '"' +
          colorStyle + ' title="' + esc(titleParts.join(' | ')) + '">' +
          badgesHtml +
          '<span class="pill-nm">' + esc(flatMode ? sp.baseName : sp.baseName) + '</span>' +
          statusBadge +
          (mtimeShort ? '<span class="pill-mtime">' + esc(mtimeShort) + '</span>' : '') +
          (canDl ? '<button class="pill-dl" data-mdb-action="download-file" data-mdb-fi="' + fi + '" title="' + esc(tr('mdbTitleDownload', 'Download')) + '"><img src="../assets/icons/download.svg" class="btn-icon btn-icon-xs" alt="" /></button>' : '') +
          (canDel ? '<button class="pill-del" data-mdb-action="delete-file" data-mdb-fi="' + fi + '" title="' + esc(tr('mdbTitleDeleteFile', 'Delete file')) + '"><img src="../assets/icons/delete.svg" class="btn-icon btn-icon-xs" alt="" /></button>' : '') +
        '</div>'
      );
    });

    if (!childFolders.length && !visibleFiles.length) {
      if (!files.length && !folders.length) {
        parts.push('<span class="mdb-empty-pills">' + esc(tr('mdbNoFilesFound', 'No files found.')) + '</span>');
      } else if (hasActiveFilters(ts)) {
        parts.push('<span class="mdb-empty-pills">' + esc(tr('mdbNoMatchingDatabases', 'No databases match the current filter.')) + '</span>');
      } else {
        parts.push('<span class="mdb-empty-pills">' + esc(tr('mdbEmptyFolder', 'This folder is empty.')) + '</span>');
      }
    }

    row.innerHTML = parts.join('');
  }

  async function createFolder(parentFolder) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.target) return;
    if (!(root.Desktop && root.Desktop.isElectron && root.Desktop.isElectron())) {
      if (root.showToast) root.showToast(tr('mdbRequiresElectron', 'Desktop app required.'), true);
      return;
    }
    var baseParent = parentFolder !== undefined ? normRel(parentFolder) : getActiveFolder(ctx.typeKey);
    var rawName = await root.showPrompt(tr('mdbFolderPromptNew', 'New folder name:'), '');
    if (rawName === null) return;
    var seg = sanitizeFolderSegment(rawName);
    if (!seg) return;

    var newRel = baseParent ? (baseParent + '/' + seg) : seg;
    var existing = collectAllFolders(ctx.folders, ctx.files);
    if (existing.some(function (f) { return f.toLowerCase() === newRel.toLowerCase(); })) {
      if (root.showToast) root.showToast(tr('mdbFolderErrExists', 'A folder with that name already exists.'), true);
      return;
    }

    try {
      var res = await root.Desktop.createDirectoryByPath(ctx.target, newRel);
      if (res && res.ok === false) {
        if (root.showToast) root.showToast((tr('mdbFolderErrCreate', 'Failed to create folder: ') + (res.error || '')), true);
        return;
      }
      if (Array.isArray(ctx.folders) && ctx.folders.indexOf(newRel) === -1) {
        ctx.folders.push(newRel);
      }
      refreshPills();
      if (root.showToast) root.showToast(tr('mdbFolderCreated', 'Folder created: {name}', { name: newRel }));
    } catch (err) {
      if (root.showToast) root.showToast(tr('mdbFolderErrCreate', 'Failed to create folder: ') + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function renameFolder(folderPath) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.target) return;
    var cleanOld = normRel(folderPath);
    if (!cleanOld) return;
    var sp = splitRel(cleanOld);
    var rawName = await root.showPrompt(tr('mdbFolderPromptRename', 'Rename folder "{name}" to:', { name: sp.baseName }), sp.baseName);
    if (rawName === null) return;
    var seg = sanitizeFolderSegment(rawName);
    if (!seg || seg === sp.baseName) return;

    var newRel = sp.folder ? (sp.folder + '/' + seg) : seg;
    var existing = collectAllFolders(ctx.folders, ctx.files);
    if (existing.some(function (f) { return f.toLowerCase() === newRel.toLowerCase(); })) {
      if (root.showToast) root.showToast(tr('mdbFolderErrExists', 'A folder with that name already exists.'), true);
      return;
    }

    try {
      var res = await root.Desktop.renameByPath(ctx.target, cleanOld, newRel);
      if (res && res.ok === false) {
        if (root.showToast) root.showToast(tr('mdbFolderErrRename', 'Failed to rename folder: ') + (res.error || ''), true);
        return;
      }
      if (metaApi()) metaApi().renameFolderMeta(ctx.typeKey, cleanOld, newRel);
      if (typeof ctx.onFolderRenamed === 'function') {
        ctx.onFolderRenamed(cleanOld, newRel);
      }
      var ts = getTypeState(ctx.typeKey);
      if (ts.currentFolder === cleanOld) ts.currentFolder = newRel;
      else if (ts.currentFolder.indexOf(cleanOld + '/') === 0) ts.currentFolder = newRel + ts.currentFolder.slice(cleanOld.length);
      saveUiState();
      refreshPills();
    } catch (err) {
      if (root.showToast) root.showToast(tr('mdbFolderErrRename', 'Failed to rename folder: ') + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function deleteFolder(folderPath) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.target) return;
    var clean = normRel(folderPath);
    if (!clean) return;
    var insideCount = countFilesInFolderRecursive(ctx.files, clean);
    var msg = insideCount > 0
      ? tr('mdbFolderConfirmDeleteNonEmpty', 'Delete folder "{name}" and {count} database file(s) inside it?', { name: clean, count: insideCount })
      : tr('mdbFolderConfirmDelete', 'Delete empty folder "{name}"?', { name: clean });
    if (!await root.showConfirm(msg)) return;

    try {
      var res = await root.Desktop.deleteByPath(ctx.target, clean, { recursive: true, force: true });
      if (res && res.ok === false) {
        if (root.showToast) root.showToast(tr('mdbFolderErrDelete', 'Failed to delete folder: ') + (res.error || ''), true);
        return;
      }
      if (metaApi()) metaApi().deleteFolderMeta(ctx.typeKey, clean);
      var ts = getTypeState(ctx.typeKey);
      if (ts.currentFolder === clean || ts.currentFolder.indexOf(clean + '/') === 0) {
        ts.currentFolder = splitRel(clean).folder;
        saveUiState();
      }
      if (typeof ctx.onFolderDeleted === 'function') {
        ctx.onFolderDeleted(clean);
      }
      refreshPills();
    } catch (err) {
      if (root.showToast) root.showToast(tr('mdbFolderErrDelete', 'Failed to delete folder: ') + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function moveFileToFolder(relPath, destFolder) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.target) return false;
    var cleanSrc = normRel(relPath);
    var cleanDestFolder = normRel(destFolder);
    var sp = splitRel(cleanSrc);
    if (!sp.baseName) return false;
    if (sp.folder === cleanDestFolder) return false;

    var newRel = cleanDestFolder ? (cleanDestFolder + '/' + sp.baseName) : sp.baseName;
    if ((ctx.files || []).some(function (f) { return f.name.toLowerCase() === newRel.toLowerCase(); })) {
      if (root.showToast) root.showToast(tr('mdbErrRenameExists', 'A file with that name already exists.'), true);
      return false;
    }

    try {
      if (root.Desktop && root.Desktop.isElectron && root.Desktop.isElectron()) {
        var res = await root.Desktop.moveByPath(ctx.target, cleanSrc, ctx.target, newRel, { replace: false });
        if (res && res.ok === false) {
          if (root.showToast) root.showToast(tr('mdbFolderErrMove', 'Move failed: ') + (res.error || ''), true);
          return false;
        }
      }
      if (metaApi()) metaApi().renameFileMeta(ctx.typeKey, cleanSrc, newRel);
      if (typeof ctx.onFileMoved === 'function') {
        ctx.onFileMoved(cleanSrc, newRel);
      }
      if (root.showToast) {
        root.showToast(tr('mdbFolderMoved', 'Moved "{name}" to {dest}', {
          name: sp.baseName,
          dest: cleanDestFolder || tr('mdbFolderRoot', 'Root')
        }));
      }
      refreshPills();
      return true;
    } catch (err) {
      if (root.showToast) root.showToast(tr('mdbFolderErrMove', 'Move failed: ') + (err && err.message ? err.message : String(err)), true);
      return false;
    }
  }

  function togglePin(fi) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.files[fi] || !metaApi()) return;
    var rel = ctx.files[fi].name;
    var cur = metaApi().getFileMeta(ctx.typeKey, rel);
    metaApi().setFileMeta(ctx.typeKey, rel, { pinned: !cur.pinned });
    refreshPills();
  }

  function populateFolderSelect(selectEl, folders, files, selectedFolder) {
    if (!selectEl) return;
    var allFolders = collectAllFolders(folders, files);
    var normSel = normRel(selectedFolder || '');
    var html = '<option value="">' + esc(tr('mdbFolderRoot', 'Root')) + '</option>';
    allFolders.forEach(function (f) {
      html += '<option value="' + esc(f) + '"' + (f === normSel ? ' selected' : '') + '>' + esc(f) + '</option>';
    });
    selectEl.innerHTML = html;
  }

  function renderColorSwatches(container, selectedHex) {
    if (!container || !metaApi()) return;
    var cur = String(selectedHex || '').toLowerCase();
    var html = '<button type="button" class="mdb-swatch mdb-swatch-none' + (!cur ? ' active' : '') + '" data-mdb-swatch="" title="' + esc(tr('mdbColorNone', 'None')) + '"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>';
    metaApi().PALETTE.forEach(function (c) {
      var isAct = cur === c.hex.toLowerCase();
      html += '<button type="button" class="mdb-swatch' + (isAct ? ' active' : '') + '" data-mdb-swatch="' + esc(c.hex) + '" style="background:' + esc(c.hex) + ';" title="' + esc(c.key) + '"></button>';
    });
    container.innerHTML = html;
  }

  function openFileMetaModal(fi) {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !ctx.files[fi] || !metaApi()) return;
    var bg = document.getElementById('mdb-file-meta-bg');
    if (!bg) return;

    var file = ctx.files[fi];
    var sp = splitRel(file.name);
    var fm = metaApi().getFileMeta(ctx.typeKey, file.name);
    var facets = metaApi().collectFacets(ctx.typeKey, ctx.files);

    _metaModalState = { relPath: file.name, selectedColor: fm.color || '' };

    var nameEl = document.getElementById('mdb-fm-filename');
    if (nameEl) nameEl.textContent = sp.baseName;
    var folderSel = document.getElementById('mdb-fm-folder');
    populateFolderSelect(folderSel, ctx.folders, ctx.files, sp.folder);

    var pinCb = document.getElementById('mdb-fm-pinned');
    if (pinCb) pinCb.checked = Boolean(fm.pinned);
    var catInput = document.getElementById('mdb-fm-category');
    if (catInput) catInput.value = fm.category || '';
    var catList = document.getElementById('mdb-fm-category-list');
    if (catList) {
      catList.innerHTML = facets.categories.map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('');
    }
    var tagsInput = document.getElementById('mdb-fm-tags');
    if (tagsInput) tagsInput.value = (fm.tags || []).join(', ');
    var tagChips = document.getElementById('mdb-fm-tag-suggestions');
    if (tagChips) {
      tagChips.innerHTML = facets.tags.slice(0, 12).map(function (tg) {
        return '<button type="button" class="mdb-tag-suggest-btn" data-mdbf-add-tag="' + esc(tg) + '">' + esc(tg) + '</button>';
      }).join('');
    }
    var langSel = document.getElementById('mdb-fm-lang');
    if (langSel) langSel.value = fm.language || '';
    var cefrSel = document.getElementById('mdb-fm-cefr');
    if (cefrSel) cefrSel.value = fm.cefr || '';

    renderColorSwatches(document.getElementById('mdb-fm-swatches'), _metaModalState.selectedColor);
    bg.classList.remove('hidden');
  }

  function closeFileMetaModal() {
    var bg = document.getElementById('mdb-file-meta-bg');
    if (bg) bg.classList.add('hidden');
    _metaModalState = null;
  }

  async function saveFileMetaModal() {
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey || !_metaModalState || !metaApi()) return;
    var oldRel = _metaModalState.relPath;
    var targetFolder = normRel((document.getElementById('mdb-fm-folder') || {}).value || '');
    var patch = {
      pinned: Boolean((document.getElementById('mdb-fm-pinned') || {}).checked),
      color: _metaModalState.selectedColor || '',
      category: String((document.getElementById('mdb-fm-category') || {}).value || '').trim(),
      tags: String((document.getElementById('mdb-fm-tags') || {}).value || ''),
      language: String((document.getElementById('mdb-fm-lang') || {}).value || ''),
      cefr: String((document.getElementById('mdb-fm-cefr') || {}).value || '')
    };

    metaApi().setFileMeta(ctx.typeKey, oldRel, patch);

    var oldFolder = splitRel(oldRel).folder;
    if (targetFolder !== oldFolder) {
      await moveFileToFolder(oldRel, targetFolder);
    } else {
      refreshPills();
    }
    closeFileMetaModal();
  }

  function openFolderContextMenu(x, y, folderPath) {
    var menu = document.getElementById('folder-pill-context-menu');
    if (!menu) return;
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey) return;
    _folderCtxTarget = normRel(folderPath);

    var swWrap = document.getElementById('fldcm-swatches');
    if (swWrap && metaApi()) {
      var fm = metaApi().getFolderMeta(ctx.typeKey, _folderCtxTarget);
      renderColorSwatches(swWrap, fm.color || '');
    }

    menu.classList.remove('hidden');
    menu.style.visibility = 'hidden';
    menu.style.left = '0px';
    menu.style.top = '0px';
    var mw = menu.offsetWidth || 190;
    var mh = menu.offsetHeight || 190;
    var pad = 10;
    var px = (x + mw > window.innerWidth - pad) ? Math.max(pad, window.innerWidth - mw - pad) : x;
    var py = (y + mh > window.innerHeight - pad) ? Math.max(pad, window.innerHeight - mh - pad) : y;
    menu.style.left = px + 'px';
    menu.style.top = py + 'px';
    menu.style.visibility = 'visible';
  }

  function closeFolderContextMenu() {
    var menu = document.getElementById('folder-pill-context-menu');
    if (menu) {
      menu.classList.add('hidden');
      menu.style.visibility = 'hidden';
    }
    _folderCtxTarget = null;
  }

  function handleBarClick(e) {
    var btn = e.target.closest('[data-mdbf-action]');
    if (!btn) return false;
    var ctx = getCtx();
    if (!ctx || !ctx.typeKey) return false;
    var action = btn.getAttribute('data-mdbf-action');
    var ts = getTypeState(ctx.typeKey);

    if (action === 'toggle-bar') {
      _uiState.barCollapsed = !_uiState.barCollapsed;
      saveUiState();
      refreshPills();
      return true;
    }
    if (action === 'open-folder') {
      ts.currentFolder = normRel(btn.getAttribute('data-mdbf-folder') || '');
      ts.viewScope = 'folder';
      saveUiState();
      refreshPills();
      return true;
    }
    if (action === 'new-folder') {
      createFolder(getActiveFolder(ctx.typeKey));
      return true;
    }
    if (action === 'toggle-scope') {
      ts.viewScope = ts.viewScope === 'flat' ? 'folder' : 'flat';
      saveUiState();
      refreshPills();
      return true;
    }
    if (action === 'toggle-pinned') {
      ts.pinnedOnly = !ts.pinnedOnly;
      saveUiState();
      refreshPills();
      return true;
    }
    if (action === 'clear-filters') {
      ts.search = '';
      ts.pinnedOnly = false;
      ts.filterLang = '';
      ts.filterCefr = '';
      ts.filterTag = '';
      saveUiState();
      refreshPills();
      return true;
    }
    return false;
  }

  function initGlobalEvents() {
    if (root.__mdbFoldersEventsBound) return;
    root.__mdbFoldersEventsBound = true;

    document.addEventListener('click', function (e) {
      var fldMenu = document.getElementById('folder-pill-context-menu');
      if (fldMenu && !fldMenu.contains(e.target)) {
        closeFolderContextMenu();
      }

      var sw = e.target.closest('#mdb-fm-swatches .mdb-swatch');
      if (sw && _metaModalState) {
        _metaModalState.selectedColor = sw.getAttribute('data-mdb-swatch') || '';
        renderColorSwatches(document.getElementById('mdb-fm-swatches'), _metaModalState.selectedColor);
        return;
      }

      var fsw = e.target.closest('#fldcm-swatches .mdb-swatch');
      if (fsw && _folderCtxTarget && metaApi()) {
        var ctx = getCtx();
        if (ctx && ctx.typeKey) {
          metaApi().setFolderMeta(ctx.typeKey, _folderCtxTarget, { color: fsw.getAttribute('data-mdb-swatch') || '' });
          refreshPills();
        }
        closeFolderContextMenu();
        return;
      }

      var addTag = e.target.closest('[data-mdbf-add-tag]');
      if (addTag) {
        var inp = document.getElementById('mdb-fm-tags');
        if (inp) {
          var newTag = addTag.getAttribute('data-mdbf-add-tag') || '';
          var cur = inp.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
          if (!cur.some(function (t) { return t.toLowerCase() === newTag.toLowerCase(); })) {
            cur.push(newTag);
            inp.value = cur.join(', ');
          }
        }
        return;
      }

      if (e.target.closest('#mdb-catalog-bar') || e.target.closest('.folder-pill[data-mdbf-action]')) {
        if (handleBarClick(e)) {
          e.stopPropagation();
          return;
        }
      }
    });

    document.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'mdb-pill-search') {
        var ctx = getCtx();
        if (!ctx || !ctx.typeKey) return;
        var val = e.target.value;
        var ts = getTypeState(ctx.typeKey);
        ts.search = val;
        if (_searchDebounce) clearTimeout(_searchDebounce);
        _searchDebounce = setTimeout(function () {
          _searchDebounce = null;
          refreshPills();
        }, 90);
      }
    });

    document.addEventListener('change', function (e) {
      var id = e.target && e.target.id;
      if (id !== 'mdb-filter-lang' && id !== 'mdb-filter-cefr' && id !== 'mdb-filter-tag') return;
      var ctx = getCtx();
      if (!ctx || !ctx.typeKey) return;
      var ts = getTypeState(ctx.typeKey);
      if (id === 'mdb-filter-lang') ts.filterLang = e.target.value || '';
      if (id === 'mdb-filter-cefr') ts.filterCefr = e.target.value || '';
      if (id === 'mdb-filter-tag') ts.filterTag = e.target.value || '';
      saveUiState();
      refreshPills();
    });

    document.addEventListener('contextmenu', function (e) {
      var fp = e.target.closest('.folder-pill[data-mdbf-folder]');
      if (fp) {
        e.preventDefault();
        e.stopPropagation();
        openFolderContextMenu(e.clientX, e.clientY, fp.getAttribute('data-mdbf-folder'));
      }
    });

    // Drag-and-drop file pills onto folder pills or breadcrumbs
    document.addEventListener('dragstart', function (e) {
      var pill = e.target.closest('.file-pill[data-mdbf-relpath]');
      if (!pill) return;
      _draggedRelPath = pill.getAttribute('data-mdbf-relpath');
      pill.classList.add('is-dragging');
      try {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', _draggedRelPath);
      } catch (_) {}
    });

    document.addEventListener('dragend', function (e) {
      var pill = e.target.closest('.file-pill');
      if (pill) pill.classList.remove('is-dragging');
      _draggedRelPath = null;
      document.querySelectorAll('.drop-over').forEach(function (el) { el.classList.remove('drop-over'); });
    });

    document.addEventListener('dragover', function (e) {
      if (!_draggedRelPath) return;
      var target = e.target.closest('[data-mdbf-drop-folder]');
      if (!target) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
      target.classList.add('drop-over');
    });

    document.addEventListener('dragleave', function (e) {
      var target = e.target.closest('[data-mdbf-drop-folder]');
      if (target && !target.contains(e.relatedTarget)) {
        target.classList.remove('drop-over');
      }
    });

    document.addEventListener('drop', function (e) {
      if (!_draggedRelPath) return;
      var target = e.target.closest('[data-mdbf-drop-folder]');
      if (!target) return;
      e.preventDefault();
      target.classList.remove('drop-over');
      var dest = target.getAttribute('data-mdbf-drop-folder') || '';
      var src = _draggedRelPath;
      _draggedRelPath = null;
      moveFileToFolder(src, dest);
    });

    // Folder context menu actions
    document.getElementById('fldcm-open')?.addEventListener('click', function (e) {
      e.stopPropagation();
      var ctx = getCtx();
      if (_folderCtxTarget !== null && ctx && ctx.typeKey) {
        var ts = getTypeState(ctx.typeKey);
        ts.currentFolder = _folderCtxTarget;
        ts.viewScope = 'folder';
        saveUiState();
        refreshPills();
      }
      closeFolderContextMenu();
    });
    document.getElementById('fldcm-new-sub')?.addEventListener('click', function (e) {
      e.stopPropagation();
      var target = _folderCtxTarget;
      closeFolderContextMenu();
      if (target !== null) createFolder(target);
    });
    document.getElementById('fldcm-rename')?.addEventListener('click', function (e) {
      e.stopPropagation();
      var target = _folderCtxTarget;
      closeFolderContextMenu();
      if (target !== null) renameFolder(target);
    });
    document.getElementById('fldcm-delete')?.addEventListener('click', function (e) {
      e.stopPropagation();
      var target = _folderCtxTarget;
      closeFolderContextMenu();
      if (target !== null) deleteFolder(target);
    });

    // File meta modal buttons
    document.getElementById('mdb-fm-close-btn')?.addEventListener('click', closeFileMetaModal);
    document.getElementById('mdb-fm-cancel-btn')?.addEventListener('click', closeFileMetaModal);
    document.getElementById('mdb-fm-save-btn')?.addEventListener('click', saveFileMetaModal);
    document.getElementById('mdb-file-meta-bg')?.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'mdb-file-meta-bg') closeFileMetaModal();
    });
  }

  root.MdbFoldersUI = {
    registerContext: registerContext,
    initGlobalEvents: initGlobalEvents,
    getActiveFolder: getActiveFolder,
    collectAllFolders: collectAllFolders,
    populateFolderSelect: populateFolderSelect,
    renderCatalogBar: renderCatalogBar,
    renderSubfolderAndFilePills: renderSubfolderAndFilePills,
    createFolder: createFolder,
    renameFolder: renameFolder,
    deleteFolder: deleteFolder,
    moveFileToFolder: moveFileToFolder,
    togglePin: togglePin,
    openFileMetaModal: openFileMetaModal,
    closeFileMetaModal: closeFileMetaModal,
    closeFolderContextMenu: closeFolderContextMenu
  };
})(window);
