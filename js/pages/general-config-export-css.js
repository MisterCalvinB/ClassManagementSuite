/**
 * js/pages/general-config-export-css.js
 * Manages Global Default Export CSS, "Apply to All Exports", and Per-App Export CSS overrides
 * inside General Config (pages/general-config.html).
 */
(function (global) {
  'use strict';

  var _styles = [];
  var _initialized = false;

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

  function flashSaved() {
    var el = document.getElementById('exportCssSaveStatus');
    if (!el) return;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function getStyleDisplayName(styleId) {
    var found = _styles.find(function (s) { return s.id === styleId; });
    if (found) return found.name;
    return String(styleId || '').replace(/^user:/, '').replace(/\.css$/i, '') || 'Light Neobrutalist';
  }

  function populateStyleOptions(selectEl, includeUseDefaultOption, defaultStyleName) {
    if (!selectEl) return;
    selectEl.innerHTML = '';

    if (includeUseDefaultOption) {
      var defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.dataset.useDefault = '1';
      defOpt.textContent = tr('gcUseDefaultCssOption', 'Use Default ({name})').replace('{name}', defaultStyleName);
      selectEl.appendChild(defOpt);
    }

    var builtin = _styles.filter(function (s) { return !s.isCustom; });
    var custom = _styles.filter(function (s) { return s.isCustom; });

    function addGroup(label, items) {
      if (!items.length) return;
      var og = document.createElement('optgroup');
      og.label = label;
      items.forEach(function (st) {
        var opt = document.createElement('option');
        opt.value = st.id;
        opt.textContent = st.name;
        og.appendChild(opt);
      });
      selectEl.appendChild(og);
    }

    addGroup(tr('exportStyleBuiltInHeader', 'Standard Models'), builtin);
    addGroup(tr('exportStyleUserCustomHeader', 'Custom Styles (user/)'), custom);
  }

  function buildPerAppGrid() {
    var grid = document.getElementById('gcPerAppExportCssGrid');
    var svc = global.ExportStylesService;
    if (!grid || !svc) return;

    var tools = typeof svc.getExportTools === 'function' ? svc.getExportTools() : [];
    var defId = svc.getDefaultStyle();
    var defName = getStyleDisplayName(defId);

    grid.innerHTML = '';
    tools.forEach(function (tool) {
      var row = document.createElement('div');
      row.className = 'gc-app-css-row';
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 10px;background:#fafaf7;border:1.5px solid #333333;border-radius:6px;';

      var label = document.createElement('label');
      label.className = 'gc-app-css-label';
      label.htmlFor = 'gcAppCssSelect_' + tool.key;
      label.style.cssText = 'font-weight:700;font-size:0.84rem;color:#222222;flex:0 0 auto;';
      label.setAttribute('data-i18n', tool.i18nKey);
      label.textContent = tr(tool.i18nKey, tool.fallback);

      var sel = document.createElement('select');
      sel.id = 'gcAppCssSelect_' + tool.key;
      sel.className = 'gc-app-css-select';
      sel.dataset.toolKey = tool.key;
      sel.style.cssText = 'flex:1;max-width:280px;padding:6px 10px;border-radius:6px;border:1.5px solid var(--border-color,#333333);font-family:inherit;font-size:0.83rem;background:#ffffff;color:#222222;';

      populateStyleOptions(sel, true, defName);
      var overrideId = svc.getAppStyleOverride(tool.key);
      sel.value = overrideId || '';

      sel.addEventListener('change', function () {
        var val = sel.value;
        if (val) {
          svc.setSelectedStyle(tool.key, val);
        } else {
          svc.clearSelectedStyle(tool.key);
        }
        flashSaved();
      });

      row.appendChild(label);
      row.appendChild(sel);
      grid.appendChild(row);
    });
  }

  function syncValuesInPlace() {
    var svc = global.ExportStylesService;
    if (!svc) return;
    var defId = svc.getDefaultStyle();
    var defName = getStyleDisplayName(defId);

    var defSel = document.getElementById('gcDefaultExportCssSelect');
    if (defSel && defSel.value !== defId) {
      defSel.value = defId;
    }

    var appSelects = document.querySelectorAll('.gc-app-css-select');
    for (var i = 0; i < appSelects.length; i++) {
      var sel = appSelects[i];
      var toolKey = sel.dataset.toolKey;
      var defOpt = sel.querySelector('option[data-use-default="1"]');
      if (defOpt) {
        defOpt.textContent = tr('gcUseDefaultCssOption', 'Use Default ({name})').replace('{name}', defName);
      }
      var overrideId = svc.getAppStyleOverride(toolKey);
      if (sel.value !== (overrideId || '')) {
        sel.value = overrideId || '';
      }
    }
  }

  async function refreshStylesList(forceRefresh) {
    var svc = global.ExportStylesService;
    if (!svc) return;
    _styles = await svc.loadAvailableStyles(!!forceRefresh);

    var defSel = document.getElementById('gcDefaultExportCssSelect');
    if (defSel) {
      populateStyleOptions(defSel, false, '');
      defSel.value = svc.getDefaultStyle();
    }

    buildPerAppGrid();
  }

  async function init() {
    if (_initialized) return;
    var section = document.getElementById('gcExportCssSection');
    var svc = global.ExportStylesService;
    if (!section || !svc) return;
    _initialized = true;

    if (typeof svc.hydrateFromExportConfig === 'function') {
      await svc.hydrateFromExportConfig();
    }
    await refreshStylesList(true);

    var defSel = document.getElementById('gcDefaultExportCssSelect');
    if (defSel) {
      defSel.addEventListener('change', function () {
        if (!defSel.value) return;
        svc.setDefaultStyle(defSel.value);
        syncValuesInPlace();
        flashSaved();
      });
    }

    var applyAllBtn = document.getElementById('gcApplyCssAllBtn');
    if (applyAllBtn) {
      applyAllBtn.addEventListener('click', function () {
        var styleId = (defSel && defSel.value) ? defSel.value : svc.getDefaultStyle();
        svc.applyStyleToAllExports(styleId);
        syncValuesInPlace();
        flashSaved();
        if (typeof global.showToast === 'function') {
          global.showToast(tr('gcToastCssAppliedAll', 'Export style applied to all apps'));
        }
      });
    }

    var resetBtn = document.getElementById('gcResetPerAppCssBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        svc.clearAllAppOverrides();
        syncValuesInPlace();
        flashSaved();
        if (typeof global.showToast === 'function') {
          global.showToast(tr('gcToastPerAppCssReset', 'All apps reset to use the default export CSS'));
        }
      });
    }

    var openStudioBtn = document.getElementById('gcOpenCssStudioBtn');
    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', function () {
        var styleId = (defSel && defSel.value) ? defSel.value : svc.getDefaultStyle();
        if (global.Desktop && typeof global.Desktop.openTool === 'function') {
          global.Desktop.openTool('css-studio.html', { query: { style: styleId || '' } });
        } else {
          global.open('css-studio.html?style=' + encodeURIComponent(styleId || ''), '_blank');
        }
      });
    }

    if (typeof svc.onChange === 'function') {
      svc.onChange(function (ev) {
        if (ev && ev.type === 'styles-updated') {
          refreshStylesList(true);
        } else {
          syncValuesInPlace();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
