/**
 * js/pages/general-config-motivators.js
 * Manages the "Cheerful Correction Words" section in General Config:
 *   - Enable/disable toggle synced to user/app-settings.json + localStorage
 *   - Edit mode (filter by category, inline edit built-in or custom phrases,
 *     revert edited defaults, hide/restore built-ins, delete custom phrases)
 *   - Add mode (choose category, add new cheerful phrases, view custom phrases in category)
 *   - Random preview banner & Reset all defaults
 */
(function (global) {
  'use strict';

  var _mode = 'edit';
  var _filterCat = 'all';
  var _editingId = null;
  var _initialized = false;

  var CATEGORY_FALLBACKS = {
    start: 'Starting out',
    milestone25: '25% milestone',
    milestone50: '50% halfway',
    milestone75: '75% milestone',
    last3: 'Last 3 left',
    last2: 'Last 2 left',
    last1: 'Final copy',
    completed: 'Completed',
    speed: 'Fast pace',
    deadlineOnTrack: 'Deadline on track',
    deadlineBehind: 'Deadline approaching',
    deadlineOverdue: 'Deadline overdue',
    general: 'General'
  };

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var v = global.t(key);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v2 = global.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function trFmt(key, vars, fallback) {
    var str = tr(key, fallback);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return str;
  }

  function flashSaved() {
    var el = document.getElementById('motivatorsSaveStatus');
    if (!el) return;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function getCategoryLabel(catKey) {
    var svc = global.ScoringMotivators;
    if (svc && Array.isArray(svc.CATEGORIES)) {
      var found = svc.CATEGORIES.find(function (c) { return c.key === catKey; });
      if (found) return tr(found.labelKey, CATEGORY_FALLBACKS[catKey] || catKey);
    }
    return CATEGORY_FALLBACKS[catKey] || catKey;
  }

  async function persistPatch(patch) {
    try {
      var lsCfg = JSON.parse(localStorage.getItem('cmt-general-config') || '{}');
      Object.assign(lsCfg, patch);
      localStorage.setItem('cmt-general-config', JSON.stringify(lsCfg));
    } catch (e) {}

    if (typeof global !== 'undefined') {
      if (!global.CMT_APP_SETTINGS || typeof global.CMT_APP_SETTINGS !== 'object') {
        global.CMT_APP_SETTINGS = {};
      }
      Object.assign(global.CMT_APP_SETTINGS, patch);
    }

    if (!global.Desktop || typeof global.Desktop.isElectron !== 'function' || !global.Desktop.isElectron()) {
      return;
    }
    if (typeof global.Desktop.saveJson !== 'function') return;

    try {
      var data = {};
      if (typeof global.Desktop.readJson === 'function') {
        var res = await global.Desktop.readJson('user', 'app-settings.json');
        if (res && res.ok && res.data && typeof res.data === 'object') {
          data = res.data;
        }
      }
      Object.assign(data, patch);
      await global.Desktop.saveJson('user', 'app-settings.json', data);
    } catch (e) {
      console.warn('general-config-motivators: could not persist app-settings.json:', e);
    }
  }

  function saveCustomData(nextData) {
    var svc = global.ScoringMotivators;
    if (!svc) return;
    var normalized = svc.setCustomData(nextData);
    persistPatch({ scoringMotivatorsCustom: normalized });
    flashSaved();
    updateStatsBadge();
  }

  function populateCategorySelects() {
    var svc = global.ScoringMotivators;
    if (!svc || !Array.isArray(svc.CATEGORIES)) return;

    var filterSel = document.getElementById('gcMotivCategoryFilter');
    if (filterSel) {
      var prevFilter = filterSel.value || _filterCat || 'all';
      filterSel.innerHTML = '';
      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = tr('gcMotivCatAll', 'All categories');
      filterSel.appendChild(allOpt);
      svc.CATEGORIES.forEach(function (cat) {
        var opt = document.createElement('option');
        opt.value = cat.key;
        opt.textContent = tr(cat.labelKey, CATEGORY_FALLBACKS[cat.key] || cat.key);
        filterSel.appendChild(opt);
      });
      filterSel.value = prevFilter;
      if (!filterSel.value) filterSel.value = 'all';
      _filterCat = filterSel.value;
    }

    var addSel = document.getElementById('gcMotivAddCategory');
    if (addSel) {
      var prevAdd = addSel.value || 'general';
      addSel.innerHTML = '';
      svc.CATEGORIES.forEach(function (cat) {
        var opt = document.createElement('option');
        opt.value = cat.key;
        opt.textContent = tr(cat.labelKey, CATEGORY_FALLBACKS[cat.key] || cat.key);
        addSel.appendChild(opt);
      });
      addSel.value = prevAdd;
      if (!addSel.value) addSel.value = 'general';
    }
  }

  function updateStatsBadge() {
    var svc = global.ScoringMotivators;
    var badge = document.getElementById('gcMotivStatsBadge');
    if (!svc || !badge) return;
    var totalActive = 0;
    var customCount = 0;
    var editedCount = 0;
    svc.CATEGORIES.forEach(function (cat) {
      var items = svc.getCategoryItems(cat.key);
      items.forEach(function (it) {
        if (!it.isDisabled) totalActive++;
        if (it.isCustom) customCount++;
        if (it.isEdited) editedCount++;
      });
    });
    var modified = customCount + editedCount;
    badge.textContent = modified > 0
      ? trFmt('gcMotivStatsModified', { total: totalActive, custom: modified }, totalActive + ' active (' + modified + ' customized)')
      : trFmt('gcMotivStatsDefault', { total: totalActive }, totalActive + ' active');
  }

  function createIconBtn(iconName, titleText, extraClass, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gc-motiv-icon-btn' + (extraClass ? ' ' + extraClass : '');
    btn.title = titleText;
    btn.setAttribute('aria-label', titleText);
    var img = document.createElement('img');
    img.src = '../assets/icons/' + iconName + '.svg';
    img.className = 'btn-icon';
    img.alt = '';
    btn.appendChild(img);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function buildRowElement(item) {
    var row = document.createElement('div');
    row.className = 'gc-motiv-row';
    row.dataset.id = item.id;
    row.dataset.cat = item.category;
    if (item.isDisabled) row.classList.add('is-disabled');
    if (item.isCustom) row.classList.add('is-custom');
    if (item.isEdited) row.classList.add('is-edited');

    var meta = document.createElement('div');
    meta.className = 'gc-motiv-row-meta';

    var catPill = document.createElement('span');
    catPill.className = 'gc-motiv-cat-pill';
    catPill.textContent = getCategoryLabel(item.category);
    catPill.title = catPill.textContent;
    meta.appendChild(catPill);

    var statusTag = document.createElement('span');
    statusTag.className = 'gc-motiv-status-tag';
    if (item.isDisabled) {
      statusTag.classList.add('tag-disabled');
      statusTag.textContent = tr('gcMotivTagHidden', 'Hidden');
    } else if (item.isCustom) {
      statusTag.classList.add('tag-custom');
      statusTag.textContent = tr('gcMotivTagCustom', 'Custom');
    } else if (item.isEdited) {
      statusTag.classList.add('tag-edited');
      statusTag.textContent = tr('gcMotivTagEdited', 'Edited');
    } else {
      statusTag.textContent = tr('gcMotivTagDefault', 'Default');
    }
    meta.appendChild(statusTag);

    var body = document.createElement('div');
    body.className = 'gc-motiv-row-body';

    var actions = document.createElement('div');
    actions.className = 'gc-motiv-row-actions';

    if (_editingId === item.id) {
      var editWrap = document.createElement('div');
      editWrap.className = 'gc-motiv-edit-wrap';

      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'gc-motiv-input';
      input.value = item.text;
      input.setAttribute('aria-label', tr('gcMotivAddTextLabel', 'Cheerful phrase'));
      editWrap.appendChild(input);

      if (!item.isCustom && item.defaultText) {
        var hint = document.createElement('span');
        hint.className = 'gc-motiv-edit-hint';
        hint.textContent = trFmt('gcMotivDefaultHint', { text: item.defaultText }, 'Default: ' + item.defaultText);
        editWrap.appendChild(hint);
      }

      body.appendChild(editWrap);

      var commitEdit = function () {
        var val = input.value.trim();
        if (!val) {
          toast(tr('gcMotivEmptyError', 'Please enter a phrase.'), true);
          input.focus();
          return;
        }
        applyEditItem(item, val);
      };

      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          _editingId = null;
          replaceRowInPlace(item.id, item.category);
        }
      });

      actions.appendChild(createIconBtn('check', tr('gcMotivSaveBtn', 'Save'), 'btn-save', commitEdit));
      actions.appendChild(createIconBtn('close', tr('gcMotivCancelBtn', 'Cancel'), '', function () {
        _editingId = null;
        replaceRowInPlace(item.id, item.category);
      }));

      setTimeout(function () {
        input.focus();
        input.select();
      }, 0);
    } else {
      var textEl = document.createElement('div');
      textEl.className = 'gc-motiv-row-text';
      textEl.textContent = item.text;
      body.appendChild(textEl);

      actions.appendChild(createIconBtn('edit', tr('gcMotivEditBtn', 'Edit'), '', function () {
        var prevEditingId = _editingId;
        _editingId = item.id;
        if (prevEditingId && prevEditingId !== item.id) {
          var prevRow = document.querySelector('.gc-motiv-row[data-id="' + CSS.escape(prevEditingId) + '"]');
          if (prevRow && prevRow.dataset.cat) {
            replaceRowInPlace(prevEditingId, prevRow.dataset.cat);
          }
        }
        replaceRowInPlace(item.id, item.category);
      }));

      if (!item.isCustom && item.isEdited) {
        actions.appendChild(createIconBtn('undo', tr('gcMotivRevertBtn', 'Revert to default'), '', function () {
          revertBuiltInItem(item);
        }));
      }

      if (item.isCustom) {
        actions.appendChild(createIconBtn('trash', tr('gcMotivDeleteBtn', 'Delete'), 'btn-danger', function () {
          deleteCustomItem(item);
        }));
      } else if (item.isDisabled) {
        actions.appendChild(createIconBtn('refresh', tr('gcMotivRestoreBtn', 'Restore'), '', function () {
          toggleBuiltInDisabled(item, false);
        }));
      } else {
        actions.appendChild(createIconBtn('trash', tr('gcMotivHideBtn', 'Hide default phrase'), 'btn-danger', function () {
          toggleBuiltInDisabled(item, true);
        }));
      }
    }

    row.appendChild(meta);
    row.appendChild(body);
    row.appendChild(actions);
    return row;
  }

  function replaceRowInPlace(itemId, catKey) {
    var svc = global.ScoringMotivators;
    var listEl = document.getElementById('gcMotivList');
    if (!svc || !listEl) return;
    var items = svc.getCategoryItems(catKey);
    var updated = items.find(function (it) { return it.id === itemId; });
    var oldRow = listEl.querySelector('.gc-motiv-row[data-id="' + CSS.escape(itemId) + '"]');
    if (!updated || !oldRow) {
      renderList();
      return;
    }
    var newRow = buildRowElement(updated);
    listEl.replaceChild(newRow, oldRow);
  }

  function renderList() {
    var svc = global.ScoringMotivators;
    var listEl = document.getElementById('gcMotivList');
    if (!svc || !listEl) return;

    listEl.innerHTML = '';
    var cats = _filterCat === 'all'
      ? svc.CATEGORIES.map(function (c) { return c.key; })
      : [_filterCat];

    var count = 0;
    cats.forEach(function (catKey) {
      var items = svc.getCategoryItems(catKey);
      items.forEach(function (item) {
        listEl.appendChild(buildRowElement(item));
        count++;
      });
    });

    if (count === 0) {
      var empty = document.createElement('div');
      empty.className = 'gc-motiv-empty';
      empty.textContent = tr('gcMotivEmptyList', 'No phrases in this category yet. Switch to Add mode to create one.');
      listEl.appendChild(empty);
    }
  }

  function renderAddCategoryInfo() {
    var svc = global.ScoringMotivators;
    var addSel = document.getElementById('gcMotivAddCategory');
    var countEl = document.getElementById('gcMotivAddCatCount');
    var recentWrap = document.getElementById('gcMotivRecentWrap');
    var recentList = document.getElementById('gcMotivRecentList');
    if (!svc || !addSel) return;

    var catKey = addSel.value || 'general';
    var activeCount = svc.getActivePool(catKey).length;
    if (countEl) {
      countEl.textContent = trFmt('gcMotivAddCatCountHint', { n: activeCount }, activeCount + ' active phrase(s) in this category.');
    }

    var customItems = svc.getCategoryItems(catKey).filter(function (it) { return it.isCustom; });
    if (recentWrap && recentList) {
      if (customItems.length === 0) {
        recentWrap.hidden = true;
        recentList.innerHTML = '';
      } else {
        recentWrap.hidden = false;
        recentList.innerHTML = '';
        customItems.forEach(function (item) {
          var row = document.createElement('div');
          row.className = 'gc-motiv-row is-custom';
          var body = document.createElement('div');
          body.className = 'gc-motiv-row-body';
          var textEl = document.createElement('div');
          textEl.className = 'gc-motiv-row-text';
          textEl.textContent = item.text;
          body.appendChild(textEl);
          var actions = document.createElement('div');
          actions.className = 'gc-motiv-row-actions';
          actions.appendChild(createIconBtn('trash', tr('gcMotivDeleteBtn', 'Delete'), 'btn-danger', function () {
            deleteCustomItem(item);
          }));
          row.appendChild(body);
          row.appendChild(actions);
          recentList.appendChild(row);
        });
      }
    }
  }

  function applyEditItem(item, newText) {
    var svc = global.ScoringMotivators;
    if (!svc) return;
    var data = svc.getCustomData();
    if (item.isCustom) {
      var list = data.added[item.category] || [];
      var found = list.find(function (e) { return e.id === item.id; });
      if (found) found.text = newText;
    } else {
      if (newText === item.defaultText) {
        delete data.overrides[item.id];
      } else {
        data.overrides[item.id] = newText;
      }
    }
    _editingId = null;
    saveCustomData(data);
    replaceRowInPlace(item.id, item.category);
    toast(tr('gcMotivSavedToast', 'Phrase updated.'));
  }

  function revertBuiltInItem(item) {
    var svc = global.ScoringMotivators;
    if (!svc) return;
    var data = svc.getCustomData();
    delete data.overrides[item.id];
    _editingId = null;
    saveCustomData(data);
    replaceRowInPlace(item.id, item.category);
    toast(tr('gcMotivRevertedToast', 'Default phrase restored.'));
  }

  function toggleBuiltInDisabled(item, hide) {
    var svc = global.ScoringMotivators;
    if (!svc) return;
    var data = svc.getCustomData();
    var idx = data.disabled.indexOf(item.id);
    if (hide && idx === -1) {
      data.disabled.push(item.id);
    } else if (!hide && idx !== -1) {
      data.disabled.splice(idx, 1);
    }
    _editingId = null;
    saveCustomData(data);
    replaceRowInPlace(item.id, item.category);
    toast(hide ? tr('gcMotivHiddenToast', 'Default phrase hidden.') : tr('gcMotivRestoredToast', 'Default phrase restored.'));
  }

  function deleteCustomItem(item) {
    var svc = global.ScoringMotivators;
    if (!svc) return;
    var data = svc.getCustomData();
    var list = data.added[item.category] || [];
    data.added[item.category] = list.filter(function (e) { return e.id !== item.id; });
    if (data.added[item.category].length === 0) {
      delete data.added[item.category];
    }
    if (_editingId === item.id) _editingId = null;
    saveCustomData(data);

    var oldRow = document.querySelector('#gcMotivList .gc-motiv-row[data-id="' + CSS.escape(item.id) + '"]');
    if (oldRow && oldRow.parentNode) {
      oldRow.parentNode.removeChild(oldRow);
    }
    renderAddCategoryInfo();
    toast(tr('gcMotivDeletedToast', 'Custom phrase deleted.'));
  }

  function handleAddPhrase() {
    var svc = global.ScoringMotivators;
    var catSel = document.getElementById('gcMotivAddCategory');
    var input = document.getElementById('gcMotivAddText');
    if (!svc || !catSel || !input) return;

    var catKey = catSel.value || 'general';
    var text = input.value.trim();
    if (!text) {
      toast(tr('gcMotivEmptyError', 'Please enter a phrase.'), true);
      input.focus();
      return;
    }

    var data = svc.getCustomData();
    if (!Array.isArray(data.added[catKey])) data.added[catKey] = [];
    data.added[catKey].push({ id: svc.generateId(), text: text });
    saveCustomData(data);

    input.value = '';
    input.focus();
    renderAddCategoryInfo();
    if (_filterCat === 'all' || _filterCat === catKey) {
      renderList();
    }
    toast(tr('gcMotivAddedToast', 'Cheerful phrase added.'));
  }

  function setMode(nextMode) {
    _mode = nextMode === 'add' ? 'add' : 'edit';
    var editBtn = document.getElementById('gcMotivModeEditBtn');
    var addBtn = document.getElementById('gcMotivModeAddBtn');
    var editPanel = document.getElementById('gcMotivEditPanel');
    var addPanel = document.getElementById('gcMotivAddPanel');

    if (editBtn) {
      editBtn.classList.toggle('active', _mode === 'edit');
      editBtn.setAttribute('aria-selected', _mode === 'edit' ? 'true' : 'false');
    }
    if (addBtn) {
      addBtn.classList.toggle('active', _mode === 'add');
      addBtn.setAttribute('aria-selected', _mode === 'add' ? 'true' : 'false');
    }
    if (editPanel) editPanel.hidden = (_mode !== 'edit');
    if (addPanel) addPanel.hidden = (_mode !== 'add');

    if (_mode === 'add') {
      var addCat = document.getElementById('gcMotivAddCategory');
      if (addCat && _filterCat !== 'all') {
        addCat.value = _filterCat;
      }
      renderAddCategoryInfo();
      var input = document.getElementById('gcMotivAddText');
      if (input) setTimeout(function () { input.focus(); }, 0);
    } else {
      renderList();
    }
  }

  function handlePreview() {
    var svc = global.ScoringMotivators;
    var banner = document.getElementById('gcMotivPreviewBanner');
    var catEl = document.getElementById('gcMotivPreviewCat');
    var textEl = document.getElementById('gcMotivPreviewText');
    if (!svc || !banner || !catEl || !textEl) return;

    var ctx = {};
    if (_mode === 'add') {
      var addSel = document.getElementById('gcMotivAddCategory');
      if (addSel && addSel.value) ctx.category = addSel.value;
    } else if (_filterCat !== 'all') {
      ctx.category = _filterCat;
    } else {
      var cats = svc.CATEGORIES;
      if (cats.length) {
        ctx.category = cats[Math.floor(Math.random() * cats.length)].key;
      }
    }

    var pool = svc.getActivePool(ctx.category || 'general');
    if (pool.length === 0) {
      banner.hidden = false;
      catEl.textContent = getCategoryLabel(ctx.category || 'general');
      textEl.textContent = tr('gcMotivEmptyList', 'No phrases in this category yet. Switch to Add mode to create one.');
      return;
    }
    var picked = pool[Math.floor(Math.random() * pool.length)];
    banner.hidden = false;
    catEl.textContent = getCategoryLabel(picked.category);
    textEl.textContent = picked.text;
  }

  async function handleResetAll() {
    var confirmMsg = tr('gcMotivResetConfirm', 'Restore all built-in cheerful phrases and remove your custom additions?');
    var ok = true;
    if (typeof global.showConfirm === 'function') {
      ok = await global.showConfirm(confirmMsg);
    }
    if (!ok) return;
    _editingId = null;
    saveCustomData({ overrides: {}, added: {}, disabled: [] });
    renderList();
    renderAddCategoryInfo();
    toast(tr('gcMotivResetDoneToast', 'All cheerful phrases reset to defaults.'));
  }

  function refreshAll() {
    populateCategorySelects();
    updateStatsBadge();
    renderList();
    renderAddCategoryInfo();
  }

  function init() {
    if (_initialized) return;
    var section = document.getElementById('gcSecMotivatorsSection');
    if (!section || !global.ScoringMotivators) return;
    _initialized = true;

    var toggle = document.getElementById('scoringMotivatorsToggle');
    if (toggle) {
      toggle.addEventListener('change', function () {
        persistPatch({ scoringMotivatorsEnabled: !!toggle.checked });
        flashSaved();
      });
    }

    var editBtn = document.getElementById('gcMotivModeEditBtn');
    var addBtn = document.getElementById('gcMotivModeAddBtn');
    if (editBtn) editBtn.addEventListener('click', function () { setMode('edit'); });
    if (addBtn) addBtn.addEventListener('click', function () { setMode('add'); });

    var filterSel = document.getElementById('gcMotivCategoryFilter');
    if (filterSel) {
      filterSel.addEventListener('change', function () {
        _filterCat = filterSel.value || 'all';
        _editingId = null;
        renderList();
      });
    }

    var addCatSel = document.getElementById('gcMotivAddCategory');
    if (addCatSel) {
      addCatSel.addEventListener('change', renderAddCategoryInfo);
    }

    var addSubmitBtn = document.getElementById('gcMotivAddSubmitBtn');
    if (addSubmitBtn) addSubmitBtn.addEventListener('click', handleAddPhrase);

    var addInput = document.getElementById('gcMotivAddText');
    if (addInput) {
      addInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleAddPhrase();
        }
      });
    }

    var switchEditBtn = document.getElementById('gcMotivAddSwitchEditBtn');
    if (switchEditBtn) {
      switchEditBtn.addEventListener('click', function () {
        var catSel = document.getElementById('gcMotivAddCategory');
        if (catSel && catSel.value) {
          _filterCat = catSel.value;
          if (filterSel) filterSel.value = _filterCat;
        }
        setMode('edit');
      });
    }

    var previewBtn = document.getElementById('gcMotivPreviewBtn');
    if (previewBtn) previewBtn.addEventListener('click', handlePreview);

    var resetBtn = document.getElementById('gcMotivResetAllBtn');
    if (resetBtn) resetBtn.addEventListener('click', handleResetAll);

    var langGrid = document.getElementById('langGrid');
    if (langGrid) {
      langGrid.addEventListener('click', function () {
        setTimeout(refreshAll, 80);
      });
    }

    refreshAll();
    global.ScoringMotivators.syncFromAppSettings().then(function () {
      if (toggle) {
        var val = localStorage.getItem(global.ScoringMotivators.STORAGE_KEY_ENABLED);
        toggle.checked = val === null ? true : (val === 'true');
      }
      refreshAll();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.GeneralConfigMotivators = {
    refresh: refreshAll,
    setMode: setMode
  };
})(window);
