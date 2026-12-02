/**
 * js/launcher/launcher-customize.js
 * Customize Launcher modal, sidebar resizing, section ordering & visibility,
 * and config export/import/reset.
 */
(function (global) {
  'use strict';

  var SECTION_LABELS = {
    sbPinnedSection: { key: 'sbPinnedTitle', fb: 'Pinned Items' },
    sbUpcomingSection: { key: 'sbUpcomingTitle', fb: 'Upcoming Events' },
    sbTodoSection: { key: 'sbTodoTitle', fb: 'To-do' },
    sbRecentSection: { key: 'sbRecentTitle', fb: 'Recent Docs' },
    sbTagSection: { key: 'sbTagTitle', fb: 'Unit / Tag Explorer' }
  };

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function applySidebarLayout() {
    if (!global.LauncherConfig) return;
    var cfg = global.LauncherConfig.get();
    var sb = cfg.sidebar || {};
    var layout = document.getElementById('launcherLayout');
    if (layout) {
      layout.classList.toggle('sb-left', sb.position === 'left');
      layout.style.setProperty('--sb-width', (sb.width || 340) + 'px');
    }

    var panel = document.querySelector('#launcherSidebar .sb-panel');
    if (panel && Array.isArray(sb.sectionOrder)) {
      sb.sectionOrder.forEach(function (secId) {
        var el = document.getElementById(secId);
        if (el && el.parentNode === panel) {
          panel.appendChild(el);
        }
      });
    }

    var hiddenSet = new Set(Array.isArray(sb.hiddenSections) ? sb.hiddenSections : []);
    Object.keys(SECTION_LABELS).forEach(function (secId) {
      var el = document.getElementById(secId);
      if (el) el.hidden = hiddenSet.has(secId);
    });
  }

  function initSidebarResizer() {
    var handle = document.getElementById('sbResizeHandle');
    var layout = document.getElementById('launcherLayout');
    if (!handle || !layout) return;

    var dragging = false;
    var rafId = null;
    var lastWidth = 340;

    handle.addEventListener('mousedown', function (e) {
      if (layout.classList.contains('sb-collapsed')) return;
      e.preventDefault();
      dragging = true;
      document.body.classList.add('sb-resizing');
    });

    global.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var isLeft = layout.classList.contains('sb-left');
      var raw = isLeft ? e.clientX : (global.innerWidth - e.clientX);
      lastWidth = Math.max(260, Math.min(540, Math.round(raw)));
      if (!rafId) {
        rafId = requestAnimationFrame(function () {
          rafId = null;
          layout.style.setProperty('--sb-width', lastWidth + 'px');
        });
      }
    });

    global.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('sb-resizing');
      if (global.LauncherConfig) {
        global.LauncherConfig.update({ sidebar: { width: lastWidth } }, false);
      }
    });
  }

  function renderSectionOrderList() {
    var wrap = document.getElementById('custSectionOrderList');
    if (!wrap || !global.LauncherConfig) return;
    var sb = global.LauncherConfig.get().sidebar;
    var order = sb.sectionOrder.slice();
    var hiddenSet = new Set(sb.hiddenSections || []);
    wrap.innerHTML = '';

    order.forEach(function (secId, idx) {
      var meta = SECTION_LABELS[secId] || { key: '', fb: secId };
      var row = document.createElement('div');
      row.className = 'cust-order-row';

      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = !hiddenSet.has(secId);
      chk.addEventListener('change', function () {
        var nextHidden = (global.LauncherConfig.get().sidebar.hiddenSections || []).filter(function (x) { return x !== secId; });
        if (!chk.checked) nextHidden.push(secId);
        global.LauncherConfig.update({ sidebar: { hiddenSections: nextHidden } }, false);
        applySidebarLayout();
      });

      var lbl = document.createElement('span');
      lbl.className = 'cust-order-label';
      lbl.textContent = tr(meta.key, meta.fb);

      var btns = document.createElement('span');
      btns.className = 'cust-order-btns';

      var upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'cust-mini-btn';
      upBtn.disabled = idx === 0;
      upBtn.innerHTML = '<img src="assets/icons/arrow-up.svg" class="btn-icon-xs" alt="" />';
      upBtn.addEventListener('click', function () {
        if (idx <= 0) return;
        var next = order.slice();
        var tmp = next[idx - 1];
        next[idx - 1] = next[idx];
        next[idx] = tmp;
        global.LauncherConfig.update({ sidebar: { sectionOrder: next } }, false);
        applySidebarLayout();
        renderSectionOrderList();
      });

      var dnBtn = document.createElement('button');
      dnBtn.type = 'button';
      dnBtn.className = 'cust-mini-btn';
      dnBtn.disabled = idx === order.length - 1;
      dnBtn.innerHTML = '<img src="assets/icons/arrow-down.svg" class="btn-icon-xs" alt="" />';
      dnBtn.addEventListener('click', function () {
        if (idx >= order.length - 1) return;
        var next = order.slice();
        var tmp = next[idx + 1];
        next[idx + 1] = next[idx];
        next[idx] = tmp;
        global.LauncherConfig.update({ sidebar: { sectionOrder: next } }, false);
        applySidebarLayout();
        renderSectionOrderList();
      });

      btns.appendChild(upBtn);
      btns.appendChild(dnBtn);
      row.appendChild(chk);
      row.appendChild(lbl);
      row.appendChild(btns);
      wrap.appendChild(row);
    });
  }

  function populateCustomizeModal() {
    if (!global.LauncherConfig) return;
    var cfg = global.LauncherConfig.get();

    var sbPos = document.getElementById('custSidebarPos');
    if (sbPos) sbPos.value = cfg.sidebar.position || 'right';

    var cardSize = document.getElementById('custCardSize');
    if (cardSize) cardSize.value = cfg.view.cardSize || 'md';

    var pinTags = document.getElementById('custPinShowTags');
    if (pinTags) pinTags.checked = cfg.pinned.showTags !== false;

    var calDefView = document.getElementById('custCalDefaultView');
    if (calDefView) calDefView.value = cfg.calendar.defaultView || 'month';

    var calWeekStart = document.getElementById('custCalWeekStart');
    if (calWeekStart) calWeekStart.value = String(cfg.calendar.weekStart === 0 ? 0 : 1);

    var calWeekends = document.getElementById('custCalShowWeekends');
    if (calWeekends) calWeekends.checked = cfg.calendar.showWeekends !== false;

    var calHidePast = document.getElementById('custCalHidePast');
    if (calHidePast) calHidePast.checked = !!cfg.calendar.hidePastToday;

    var calLookahead = document.getElementById('custCalLookahead');
    if (calLookahead) calLookahead.value = String(cfg.calendar.lookaheadDays || 7);

    var recGroup = document.getElementById('custRecentGroupBy');
    if (recGroup) recGroup.value = cfg.recent.groupBy || 'none';

    var recInlinePin = document.getElementById('custRecentInlinePin');
    if (recInlinePin) recInlinePin.checked = cfg.recent.showInlinePin !== false;

    var recRemember = document.getElementById('custRecentRememberModal');
    if (recRemember) recRemember.checked = !!cfg.recent.rememberModalFilters;

    var srcSet = new Set(cfg.recent.sources || ['mindmaps', 'docEditorDocs']);
    document.querySelectorAll('#custRecentSources input[data-source]').forEach(function (chk) {
      chk.checked = srcSet.has(chk.dataset.source);
    });

    renderSectionOrderList();
  }

  function openCustomizeModal() {
    var modal = document.getElementById('customizeLauncherModal');
    if (!modal) return;
    populateCustomizeModal();
    modal.classList.add('open');
  }

  function closeCustomizeModal() {
    var modal = document.getElementById('customizeLauncherModal');
    if (modal) modal.classList.remove('open');
    if (global.LauncherConfig) global.LauncherConfig.save(true);
  }

  function initCustomizeModal() {
    applySidebarLayout();
    initSidebarResizer();

    var openBtn = document.getElementById('headerCustomizeBtn');
    if (openBtn) {
      openBtn.addEventListener('click', function () {
        if (typeof global.closeHeaderMoreMenu === 'function') global.closeHeaderMoreMenu();
        openCustomizeModal();
      });
    }
    var closeBtn = document.getElementById('customizeLauncherClose');
    var modal = document.getElementById('customizeLauncherModal');
    if (closeBtn) closeBtn.addEventListener('click', closeCustomizeModal);
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeCustomizeModal(); });

    var sbPos = document.getElementById('custSidebarPos');
    if (sbPos) {
      sbPos.addEventListener('change', function () {
        global.LauncherConfig.update({ sidebar: { position: sbPos.value } }, false);
        applySidebarLayout();
      });
    }

    var cardSize = document.getElementById('custCardSize');
    if (cardSize) {
      cardSize.addEventListener('change', function () {
        if (typeof global.setLauncherCardSize === 'function') global.setLauncherCardSize(cardSize.value);
      });
    }

    var pinTags = document.getElementById('custPinShowTags');
    if (pinTags) {
      pinTags.addEventListener('change', function () {
        global.LauncherConfig.update({ pinned: { showTags: !!pinTags.checked } }, false);
        if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
      });
    }

    function updateCalPref(patch) {
      global.LauncherConfig.update({ calendar: patch }, false);
      if (global.LauncherCalendar && typeof global.LauncherCalendar.applyPrefs === 'function') {
        global.LauncherCalendar.applyPrefs();
      } else if (global.LauncherCalendar && typeof global.LauncherCalendar.render === 'function') {
        global.LauncherCalendar.render();
      }
    }

    var calDefView = document.getElementById('custCalDefaultView');
    if (calDefView) calDefView.addEventListener('change', function () { updateCalPref({ defaultView: calDefView.value }); });
    var calWeekStart = document.getElementById('custCalWeekStart');
    if (calWeekStart) calWeekStart.addEventListener('change', function () { updateCalPref({ weekStart: parseInt(calWeekStart.value, 10) }); });
    var calWeekends = document.getElementById('custCalShowWeekends');
    if (calWeekends) calWeekends.addEventListener('change', function () { updateCalPref({ showWeekends: !!calWeekends.checked }); });
    var calHidePast = document.getElementById('custCalHidePast');
    if (calHidePast) calHidePast.addEventListener('change', function () { updateCalPref({ hidePastToday: !!calHidePast.checked }); });
    var calLookahead = document.getElementById('custCalLookahead');
    if (calLookahead) calLookahead.addEventListener('change', function () { updateCalPref({ lookaheadDays: parseInt(calLookahead.value, 10) || 7 }); });

    var recGroup = document.getElementById('custRecentGroupBy');
    if (recGroup) {
      recGroup.addEventListener('change', function () {
        global.LauncherConfig.update({ recent: { groupBy: recGroup.value } }, false);
        if (typeof global.sbLoadDocs === 'function') global.sbLoadDocs(true);
      });
    }
    var recInlinePin = document.getElementById('custRecentInlinePin');
    if (recInlinePin) {
      recInlinePin.addEventListener('change', function () {
        global.LauncherConfig.update({ recent: { showInlinePin: !!recInlinePin.checked } }, false);
        if (typeof global.sbLoadDocs === 'function') global.sbLoadDocs(true);
      });
    }
    var recRemember = document.getElementById('custRecentRememberModal');
    if (recRemember) {
      recRemember.addEventListener('change', function () {
        global.LauncherConfig.update({ recent: { rememberModalFilters: !!recRemember.checked } }, false);
      });
    }

    document.querySelectorAll('#custRecentSources input[data-source]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var next = [];
        document.querySelectorAll('#custRecentSources input[data-source]:checked').forEach(function (c) {
          next.push(c.dataset.source);
        });
        if (!next.length) {
          chk.checked = true;
          return;
        }
        global.LauncherConfig.update({ recent: { sources: next } }, false);
        if (typeof global.sbLoadDocs === 'function') global.sbLoadDocs(true);
      });
    });

    var exportBtn = document.getElementById('custExportBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var blob = new Blob([global.LauncherConfig.exportJson()], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'launcher-config.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
    }

    var importInput = document.getElementById('custImportInput');
    var importBtn = document.getElementById('custImportBtn');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', function () { importInput.click(); });
      importInput.addEventListener('change', function () {
        var file = importInput.files && importInput.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = async function () {
          try {
            await global.LauncherConfig.importJson(reader.result);
            applySidebarLayout();
            if (typeof global.renderSections === 'function') global.renderSections();
            if (typeof global.initViewMode === 'function') global.initViewMode();
            populateCustomizeModal();
            if (typeof global.sbLoadAll === 'function') global.sbLoadAll(true);
            if (typeof global.showToast === 'function') global.showToast(tr('custImportSuccess', 'Launcher layout imported'));
          } catch (err) {
            if (typeof global.showToast === 'function') global.showToast(tr('custImportError', 'Invalid configuration file'), true);
          }
          importInput.value = '';
        };
        reader.readAsText(file);
      });
    }

    var resetBtn = document.getElementById('custResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', async function () {
        if (typeof global.showConfirm === 'function') {
          var ok = await global.showConfirm(tr('custResetConfirm', 'Reset launcher sections and sidebar layout to defaults?'));
          if (!ok) return;
        }
        await global.LauncherConfig.reset(true);
        applySidebarLayout();
        if (typeof global.renderSections === 'function') global.renderSections();
        if (typeof global.initViewMode === 'function') global.initViewMode();
        populateCustomizeModal();
        if (typeof global.sbLoadAll === 'function') global.sbLoadAll(true);
        if (typeof global.showToast === 'function') global.showToast(tr('custResetSuccess', 'Launcher layout reset'));
      });
    }
  }

  global.LauncherCustomize = {
    init: initCustomizeModal,
    applySidebarLayout: applySidebarLayout,
    open: openCustomizeModal,
    close: closeCustomizeModal
  };
})(window);
