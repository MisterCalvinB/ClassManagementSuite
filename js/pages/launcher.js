/**
 * js/pages/launcher.js
 * Main Launcher orchestrator: general config, modals, startup sync, first-run,
 * sidebar calendar/event loading, coalesced sync, IPC listeners, and context menus.
 */
(function (global) {
  'use strict';

  var _frCompleted = false;
  var sbGradeClassNames = {};
  var sbPlannerCfg = null;
  var _refreshSyncTimer = null;
  var _sbSyncTimer = null;
  var _sbPendingTasks = { pinned: false, planner: false, docs: false, tags: false, deadlines: false };
  var _sbSyncRunning = false;
  var _sbDirtyTasksWhileInactive = { pinned: false, planner: false, docs: false, tags: false, deadlines: false };
  var _sbCountTarget = null;
  var _sbCountBtn = null;

  var MODAL_WIDE = { 'pages/about.html': true, 'pages/setup-wizard.html': true };
  var MODAL_HEIGHT = { 'pages/about.html': '80vh', 'pages/credits.html': '80vh', 'pages/setup-wizard.html': '88vh' };

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function getGeneralConfig() {
    try { return JSON.parse(localStorage.getItem('cmt-general-config') || '{}'); } catch (e) { return {}; }
  }

  function applyTitle() {
    var cfg = getGeneralConfig();
    var title = (cfg.appTitle && cfg.appTitle.trim()) || 'Class Management Tools';
    var titleEl = document.getElementById('appTitle');
    if (titleEl) titleEl.textContent = title;
    document.title = title;
  }

  // ── Header More Menu ────────────────────────────────────
  var _lastToggleHeaderMoreTime = 0;
  function toggleHeaderMoreMenu(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    var now = Date.now();
    if (now - _lastToggleHeaderMoreTime < 150) return;
    _lastToggleHeaderMoreTime = now;

    var menu = document.getElementById('headerMoreMenu');
    var btn = document.getElementById('headerMoreBtn');
    if (!menu || !btn) return;
    var isHidden = menu.hidden || menu.hasAttribute('hidden');
    if (isHidden) {
      menu.hidden = false;
      menu.removeAttribute('hidden');
      btn.setAttribute('aria-expanded', 'true');
      btn.classList.add('active');
    } else {
      menu.hidden = true;
      menu.setAttribute('hidden', '');
      btn.setAttribute('aria-expanded', 'false');
      btn.classList.remove('active');
    }
  }

  function closeHeaderMoreMenu() {
    var menu = document.getElementById('headerMoreMenu');
    var btn = document.getElementById('headerMoreBtn');
    if (menu) { menu.hidden = true; menu.setAttribute('hidden', ''); }
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('active'); }
  }

  // ── iframe Modal ────────────────────────────────────────
  function openSyncConfigWindow() {
    if (typeof global.openApp === 'function') {
      global.openApp('pages/general-config.html?tab=sync&section=sync');
    } else if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('pages/general-config.html', { query: { tab: 'sync', section: 'sync' } });
    } else {
      global.location.href = 'pages/general-config.html?tab=sync&section=sync';
    }
  }

  async function runSyncFromLauncher(syncLocation, runningMsg, successMsg) {
    var sb = global.SyncBackupModal;
    var msg = runningMsg || tr('gcSyncing', 'Syncing...');
    if (sb) sb.start({ kind: 'sync', detail: syncLocation || '', message: msg });
    else if (typeof global.showToast === 'function') global.showToast(msg, 3000);
    try {
      var syncRes = await global.electronApi.runSync({ mode: 'both' });
      if (!syncRes || !syncRes.ok) {
        var failMsg = (syncRes && syncRes.error) || tr('gcSyncFailed', 'Sync failed.');
        if (sb) sb.finish({ status: 'error', message: failMsg });
        else if (typeof global.showToast === 'function') global.showToast(failMsg, true);
        return { ok: false, error: failMsg };
      }
      var hasConflicts = (syncRes.conflicts && syncRes.conflicts.length > 0) || (syncRes.newFiles && syncRes.newFiles.length > 0);
      if (hasConflicts) {
        if (sb) {
          sb.finish({
            status: 'conflicts',
            message: tr('usbSyncConflicts', 'Sync paused: conflicts need review in General Config.'),
            onReviewConflicts: function () { openModalWithConflicts(syncRes.conflicts, syncRes.newFiles); }
          });
        } else {
          openModalWithConflicts(syncRes.conflicts, syncRes.newFiles);
        }
        return { ok: true, conflicts: true };
      }
      refreshLauncherAfterSync({ showToast: false });
      var okMsg = successMsg || tr('gcSyncComplete', 'Sync complete.');
      if (sb) sb.finish({ status: 'success', message: okMsg });
      else if (typeof global.showToast === 'function') global.showToast(okMsg, 3500);
      return { ok: true, conflicts: false };
    } catch (err) {
      var errText = String(err && err.message ? err.message : err);
      if (sb) sb.finish({ status: 'error', message: errText });
      else if (typeof global.showToast === 'function') global.showToast(errText, true);
      return { ok: false, error: errText };
    }
  }

  async function openModalAndSync() {
    if (global.electronApi && typeof global.electronApi.getSyncLocation === 'function' && typeof global.electronApi.runSync === 'function') {
      try {
        var res = await global.electronApi.getSyncLocation();
        if (res && res.ok && res.syncLocation && res.accessible) {
          await runSyncFromLauncher(res.syncLocation, tr('gcSyncing', 'Syncing...'), tr('gcSyncComplete', 'Sync complete.'));
          return;
        }
      } catch (_) {}
    }
    openSyncConfigWindow();
  }

  function openModal(src) {
    var overlay = document.getElementById('launcherModal');
    var box = document.getElementById('launcherModalBox');
    var frame = document.getElementById('launcherModalFrame');
    if (!overlay || !box || !frame) return;
    box.classList.toggle('lm-wide', !!MODAL_WIDE[src]);
    frame.style.height = MODAL_HEIGHT[src] || '75vh';
    frame.src = src;
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    var overlay = document.getElementById('launcherModal');
    var frame = document.getElementById('launcherModalFrame');
    if (!overlay || !overlay.classList.contains('open')) return;
    var hadConfig = frame && frame.src && frame.src.indexOf('general-config.html') !== -1;
    overlay.classList.remove('open');
    if (frame) frame.src = '';
    document.body.style.overflow = '';
    if (hadConfig) refreshLauncherAfterSync({ showToast: false });
  }

  function updateLauncherWizardBadge(done, total) {
    var badge = document.getElementById('launcherWizardBadge');
    if (!badge) return;
    if (typeof done === 'undefined' || typeof total === 'undefined') {
      try {
        var saved = JSON.parse(localStorage.getItem('cmt-setup-progress') || '{}');
        done = typeof saved.done === 'number' ? saved.done : 0;
        total = typeof saved.total === 'number' ? saved.total : 7;
      } catch (_) { done = 0; total = 7; }
    }
    badge.textContent = done + '/' + total;
    badge.classList.toggle('all-done', done >= total);
  }

  function openModalWithConflicts(conflicts, newFiles) {
    try {
      localStorage.setItem('cmt-pending-sync-conflicts', JSON.stringify({
        conflicts: conflicts || [],
        newFiles: newFiles || []
      }));
    } catch (_) {}
    openSyncConfigWindow();
  }

  async function checkStartupSync() {
    if (!global.electronApi || !global.electronApi.getSyncLocation) return;
    try {
      if (sessionStorage.getItem('cmt-startup-sync-checked')) return;
      var res = await global.electronApi.getSyncLocation();
      if (!res || !res.ok || !res.syncLocation || !res.accessible || !res.startupSync) return;
      sessionStorage.setItem('cmt-startup-sync-checked', '1');

      if (res.startupSyncMode === 'auto') {
        await runSyncFromLauncher(
          res.syncLocation,
          tr('launcherStartupSyncing', 'Syncing data with target location...'),
          tr('launcherStartupSyncSuccess', 'Startup sync completed successfully.')
        );
        return;
      }

      var banner = document.getElementById('startupSyncBanner');
      var pathEl = document.getElementById('startupSyncPathText');
      var actBtn = document.getElementById('startupSyncActionBtn');
      var dsmBtn = document.getElementById('startupSyncDismissBtn');
      if (!banner) return;
      if (pathEl) pathEl.textContent = res.syncLocation;
      banner.style.display = 'block';

      if (actBtn) {
        actBtn.onclick = async function () {
          actBtn.disabled = true;
          if (dsmBtn) dsmBtn.disabled = true;
          var originalText = actBtn.textContent;
          actBtn.textContent = tr('gcSyncing', 'Syncing...');
          var result = await runSyncFromLauncher(
            res.syncLocation,
            tr('gcSyncing', 'Syncing...'),
            tr('launcherStartupSyncSuccess', 'Startup sync completed successfully.')
          );
          if (result && result.ok) {
            banner.style.display = 'none';
          } else {
            actBtn.disabled = false;
            if (dsmBtn) dsmBtn.disabled = false;
            actBtn.textContent = originalText;
          }
        };
      }
      if (dsmBtn) dsmBtn.onclick = function () { banner.style.display = 'none'; };
    } catch (e) {
      console.warn('[Launcher] Startup sync check error:', e);
    }
  }

  function checkSetupWizardFirstRun() {
    var isDone = localStorage.getItem('cmt-setup-completed') === 'true';
    var isDeferred = sessionStorage.getItem('cmt-setup-deferred') === 'true';
    if (!isDone && !isDeferred) {
      openModal('pages/setup-wizard.html');
    }
  }

  async function checkFirstRunWelcome() {
    if (!global.electronApi || !global.electronApi.getDataLocation) {
      checkSetupWizardFirstRun();
      return;
    }
    try {
      var res = await global.electronApi.getDataLocation();
      if (res && res.ok && res.isFirstRun) {
        openFirstRunModal(res.resolvedWritableRoot, res.folderMissingReason, res.lastConfiguredPath);
      } else {
        checkSetupWizardFirstRun();
      }
    } catch (err) {
      console.warn('[FirstRun] Could not check data location:', err);
      checkSetupWizardFirstRun();
    }
  }

  function openFirstRunModal(currentPath, reason, lastConfiguredPath) {
    var overlay = document.getElementById('firstRunModal');
    if (!overlay) return;
    var pathEl = document.getElementById('frPathDisplay');
    var titleEl = document.querySelector('#firstRunModal .fr-title');
    var subEl = document.querySelector('#firstRunModal .fr-subtitle');
    var pickSpan = document.querySelector('#frPickBtn span');

    if (reason === 'configured_missing') {
      if (titleEl) { titleEl.textContent = tr('frMissingTitle', 'User Data Folder Not Found'); titleEl.setAttribute('data-i18n', 'frMissingTitle'); }
      if (subEl) { subEl.textContent = tr('frMissingSubtitle', 'Your data folder could not be found at its configured location.'); subEl.setAttribute('data-i18n', 'frMissingSubtitle'); }
      if (pathEl) pathEl.textContent = lastConfiguredPath ? (tr('frLastKnownPath', 'Previous location (missing):') + ' ' + lastConfiguredPath) : (currentPath || '…');
      if (pickSpan) { pickSpan.textContent = tr('frLocateFolderBtn', 'Locate / Choose Folder…'); pickSpan.setAttribute('data-i18n', 'frLocateFolderBtn'); }
    } else {
      if (titleEl) { titleEl.textContent = tr('frWelcomeTitle', 'Welcome to Class Management Tools'); titleEl.setAttribute('data-i18n', 'frWelcomeTitle'); }
      if (subEl) { subEl.textContent = tr('frWelcomeSubtitle', 'Configure your preferences and data storage to get started.'); subEl.setAttribute('data-i18n', 'frWelcomeSubtitle'); }
      if (pathEl) pathEl.textContent = currentPath || '…';
      if (pickSpan) { pickSpan.textContent = tr('frPickBtn', 'Choose Folder…'); pickSpan.setAttribute('data-i18n', 'frPickBtn'); }
    }

    var currentLang = (typeof global.getLang === 'function') ? global.getLang() : 'fr';
    document.querySelectorAll('#frLangGrid .fr-lang-chip').forEach(function (chip) {
      chip.classList.toggle('active', chip.dataset.lang === currentLang);
    });
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  async function closeFirstRunModal(autoConfirm) {
    var overlay = document.getElementById('firstRunModal');
    if (!overlay || !overlay.classList.contains('open')) return;
    overlay.classList.remove('open');
    document.body.style.overflow = '';
    if (!_frCompleted && autoConfirm !== false && global.electronApi && global.electronApi.confirmDefaultDataLocation) {
      _frCompleted = true;
      try { await global.electronApi.confirmDefaultDataLocation(); } catch (e) {}
    }
    checkSetupWizardFirstRun();
  }

  // ── Sidebar helpers ─────────────────────────────────────
  function sbGetPrefs() {
    if (global.LauncherConfig) {
      var cfg = global.LauncherConfig.get();
      return { open: cfg.sidebar.open, docsCount: cfg.recent.count };
    }
    try { return JSON.parse(localStorage.getItem('cmt-launcher-sidebar') || '{}'); } catch (e) { return {}; }
  }

  function sbSavePrefs(data) {
    if (global.LauncherConfig && data) {
      var patch = {};
      if (typeof data.open === 'boolean') patch.sidebar = { open: data.open };
      if (data.docsCount !== undefined) patch.recent = { count: data.docsCount };
      global.LauncherConfig.update(patch, false);
      return;
    }
    var p = sbGetPrefs();
    try { localStorage.setItem('cmt-launcher-sidebar', JSON.stringify(Object.assign(p, data))); } catch (_) {}
  }

  function sbIsOpen() { return sbGetPrefs().open !== false; }

  function sbToggle() {
    var open = !sbIsOpen();
    sbSavePrefs({ open: open });
    var layout = document.getElementById('launcherLayout');
    var btn = document.getElementById('sbToggleBtn');
    if (layout) layout.classList.toggle('sb-collapsed', !open);
    if (btn) btn.classList.toggle('active', open);
    if (open) sbLoadAll();
  }

  function sbTodayStr() { return new Date().toISOString().slice(0, 10); }
  function sbTomorrowStr() { var d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }

  function sbFormatDate(dateStr) {
    if (!dateStr) return '';
    if (dateStr === sbTodayStr()) return tr('sbToday', 'Today');
    if (dateStr === sbTomorrowStr()) return tr('sbTomorrow', 'Tomorrow');
    var loc = typeof global.getLocale === 'function' ? global.getLocale() : 'fr-FR';
    return new Date(dateStr + 'T12:00:00').toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function sbTypeLabel(type) {
    var map = { lesson: 'sbTypeLesson', test: 'sbTypeTest', assignment: 'sbTypeAssignment', 'correction-deadline': 'sbTagDeadline' };
    return map[type] ? tr(map[type], 'Event') : tr('sbTypeOther', 'Event');
  }

  function sbTypeClass(type) {
    return { lesson: 'sb-tag-lesson', test: 'sb-tag-test', assignment: 'sb-tag-assignment', 'correction-deadline': 'sb-tag-deadline' }[type] || 'sb-tag-other';
  }

  function initSidebarCollapse() {
    var collapsedList = (global.LauncherConfig && global.LauncherConfig.get().sidebar.collapsedSections) || [];
    document.querySelectorAll('.sb-section').forEach(function (section) {
      var header = section.querySelector('.sb-section-hd');
      var id = section.id;
      if (!header || !id) return;
      var isCollapsed = collapsedList.indexOf(id) !== -1 || localStorage.getItem('sb-collapsed-' + id) === 'true';
      if (isCollapsed) section.classList.add('collapsed');

      header.addEventListener('click', function (e) {
        if (e.target.closest('button, input, select, a')) return;
        var collapsedNow = section.classList.toggle('collapsed');
        localStorage.setItem('sb-collapsed-' + id, collapsedNow ? 'true' : 'false');
        if (global.LauncherConfig) {
          var cur = (global.LauncherConfig.get().sidebar.collapsedSections || []).filter(function (x) { return x !== id; });
          if (collapsedNow) cur.push(id);
          global.LauncherConfig.update({ sidebar: { collapsedSections: cur } }, false);
        }
      });
    });
  }

  function sbApplyFilterTab(tab) {
    var validTabs = ['all', 'agenda', 'library'];
    var activeTab = validTabs.indexOf(tab) !== -1 ? tab : 'all';
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ sidebar: { activeTab: activeTab } }, false);
    } else {
      try { localStorage.setItem('cmt-launcher-sb-tab', activeTab); } catch (_) {}
    }

    var sidebar = document.getElementById('launcherSidebar');
    if (sidebar) {
      sidebar.classList.toggle('sb-filter-agenda', activeTab === 'agenda');
      sidebar.classList.toggle('sb-filter-library', activeTab === 'library');
    }
    document.querySelectorAll('#sbTabToggles .sb-tab-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
  }

  function sbUpdateHeaderDate() {
    var dateEl = document.getElementById('sbHeaderDate');
    if (!dateEl) return;
    var d = new Date();
    var lang = (typeof global.getLang === 'function') ? global.getLang() : 'en';
    try {
      var locale = lang === 'fr' ? 'fr-FR' : (lang === 'de' ? 'de-DE' : (lang === 'it' ? 'it-IT' : 'en-US'));
      dateEl.textContent = d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
    } catch (e) {
      dateEl.textContent = d.toISOString().slice(5, 10);
    }
  }

  function sbInitFilterTabs() {
    sbUpdateHeaderDate();
    var savedTab = (global.LauncherConfig && global.LauncherConfig.get().sidebar.activeTab) || localStorage.getItem('cmt-launcher-sb-tab') || 'all';
    sbApplyFilterTab(savedTab);
    var toggleContainer = document.getElementById('sbTabToggles');
    if (toggleContainer) {
      toggleContainer.addEventListener('click', function (e) {
        var btn = e.target.closest('.sb-tab-btn');
        if (!btn || !btn.dataset.tab) return;
        sbApplyFilterTab(btn.dataset.tab);
      });
    }
  }

  async function sbLoadEvents() {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      if (global.LauncherCalendar && typeof global.LauncherCalendar.setData === 'function') {
        global.LauncherCalendar.setData({ cfg: null, classMeta: {}, entries: [], deadlines: [], gradeClassNames: {} });
      }
      return;
    }

    var cfg = null;
    var classMeta = {};
    var entries = [];
    var deadlines = [];
    var gradeTests = [];
    var subCache = null;

    function evalWindowScript(content, initKeys) {
      var sandbox = Object.assign({}, initKeys || {});
      try {
        (new Function('window', content))(sandbox);
      } catch (e) {}
      return sandbox;
    }

    await Promise.all([
      (async function () {
        try {
          var rc = await global.Desktop.readByPath('user', 'planner-config.js');
          if (rc && rc.content) {
            var sb = evalWindowScript(rc.content);
            if (sb.PLANNER_CONFIG) {
              cfg = sb.PLANNER_CONFIG;
            } else {
              var mc = rc.content.match(/PLANNER_CONFIG\s*=\s*(\{[\s\S]*\})\s*;/);
              if (mc) cfg = JSON.parse(mc[1]);
            }
            if (cfg) { sbPlannerCfg = cfg; global.sbPlannerCfg = cfg; }
          }
        } catch (e) {}
      })(),
      (async function () {
        try {
          var rg = await global.Desktop.readByPath('user', 'class-groups.js');
          if (rg && rg.content && typeof global.rfParseClassGroups === 'function') {
            classMeta = global.rfParseClassGroups(rg.content);
            if (global.rfGroupMeta) Object.assign(global.rfGroupMeta, classMeta);
          }
        } catch (e) {}
      })(),
      (async function () {
        var seenIds = Object.create(null);
        function pushUniqueEntries(arr) {
          if (!Array.isArray(arr)) return;
          arr.forEach(function (ent) {
            if (!ent) return;
            if (ent.id) {
              if (seenIds[ent.id]) return;
              seenIds[ent.id] = true;
            }
            entries.push(ent);
          });
        }

        try {
          var r = await global.Desktop.listByPath('user', 'planner', { extensions: ['.js'] });
          if (r && r.ok && r.files && r.files.length) {
            var results = await Promise.all(r.files.map(async function (f) {
              try {
                var rr = await global.Desktop.readByPath('user', f.relativePath || ('planner/' + f.filename));
                if (rr && rr.content) {
                  var sb = evalWindowScript(rr.content, { PLANNER_ENTRIES_BY_CLASS: {} });
                  var byCls = sb.PLANNER_ENTRIES_BY_CLASS;
                  if (byCls && typeof byCls === 'object') {
                    var out = [];
                    Object.keys(byCls).forEach(function (k) {
                      if (Array.isArray(byCls[k])) out = out.concat(byCls[k]);
                    });
                    if (out.length) return out;
                  }
                  var m = rr.content.match(/PLANNER_ENTRIES_BY_CLASS\[[^\]]+\]\s*=\s*(\[[\s\S]*\])\s*;/);
                  if (m) return JSON.parse(m[1]);
                }
              } catch (e) {}
              return [];
            }));
            results.forEach(pushUniqueEntries);
          }
        } catch (e) {}

        try {
          var r2 = await global.Desktop.readByPath('user', 'planner-entries.js');
          if (r2 && r2.content) {
            var sb2 = evalWindowScript(r2.content);
            if (Array.isArray(sb2.PLANNER_ENTRIES)) {
              pushUniqueEntries(sb2.PLANNER_ENTRIES);
            } else {
              var m2 = r2.content.match(/PLANNER_ENTRIES\s*=\s*(\[[\s\S]*\])\s*;/);
              if (m2) pushUniqueEntries(JSON.parse(m2[1]));
            }
          }
        } catch (e) {}
      })(),
      (async function () {
        try {
          var rs = await global.Desktop.readByPath('user', 'planner/subscription-cache.json');
          if (rs && rs.content) subCache = JSON.parse(rs.content);
        } catch (e) {}
      })(),
      (async function () {
        try {
          if (typeof global.Desktop.listByPath !== 'function') return;
          var gr = await global.Desktop.listByPath('grades', '', { extensions: ['.js'], recursive: true });
          if (gr && gr.ok && Array.isArray(gr.files)) {
            var gradeFolderMeta = Object.create(null);
            var classFiles = gr.files.filter(function (f) { return (f.filename || f.relativePath || '').endsWith('_class.js'); });
            var classDatas = await Promise.all(classFiles.map(async function (f) {
              try {
                var rel = f.relativePath || f.filename || '';
                var folderSlug = rel.indexOf('/') !== -1 ? rel.split('/')[0] : (rel.indexOf('\\') !== -1 ? rel.split('\\')[0] : '');
                var res = await global.Desktop.readByPath('grades', rel);
                if (!res || !res.content) return null;
                var sandbox = {};
                (new Function('window', res.content))(sandbox);
                if (!sandbox.GRADE_CLASS) return null;
                return { gc: sandbox.GRADE_CLASS, folderSlug: folderSlug };
              } catch (e) { return null; }
            }));
            classDatas.forEach(function (item) {
              if (!item || !item.gc) return;
              var gc = item.gc;
              var folderSlug = item.folderSlug || '';
              if (gc.classId && gc.className) sbGradeClassNames[gc.classId] = gc.className;
              if (gc.groupId && gc.className) sbGradeClassNames[gc.groupId] = gc.className;
              var metaEntry = {
                classId: gc.classId || '',
                groupId: gc.groupId || '',
                classSlug: folderSlug,
                className: gc.className || ''
              };
              if (folderSlug) gradeFolderMeta[folderSlug] = metaEntry;
              if (gc.classId) gradeFolderMeta[gc.classId] = metaEntry;
              if (gc.groupId) gradeFolderMeta[gc.groupId] = metaEntry;
            });

            var testFiles = gr.files.filter(function (f) { return /-test-\d+\.js$/i.test(f.filename || f.relativePath || ''); });
            var testDatas = await Promise.all(testFiles.map(async function (f) {
              try {
                var rel = f.relativePath || f.filename || '';
                var folderSlug = rel.indexOf('/') !== -1 ? rel.split('/')[0] : (rel.indexOf('\\') !== -1 ? rel.split('\\')[0] : '');
                var res = await global.Desktop.readByPath('grades', rel);
                if (!res || !res.content) return null;
                var sandbox = {};
                (new Function('window', res.content))(sandbox);
                var td = sandbox.GRADE_TEST_DATA;
                if (!td || !td.testConfig) return null;
                var hasDate = !!(td.testConfig.testDate && /^\d{4}-\d{2}-\d{2}$/.test(td.testConfig.testDate));
                var hasDeadline = !!(td.testConfig.correctionDeadline && td.testConfig.deadlineReminders !== false);
                if (!hasDate && !hasDeadline) return null;
                return { td: td, folderSlug: folderSlug };
              } catch (err) { return null; }
            }));

            testDatas.forEach(function (item) {
              if (!item || !item.td) return;
              var td = item.td;
              var folderSlug = item.folderSlug || '';
              var tcfg = td.testConfig || {};
              var cid = td.classId || td.groupId || '';
              var fMeta = gradeFolderMeta[folderSlug] || gradeFolderMeta[cid] || null;
              var gid = td.groupId || (fMeta && fMeta.groupId) || '';
              var cSlug = folderSlug || (fMeta && fMeta.classSlug) || '';
              var sem = td.semester || 'sem1';
              var tidx = typeof td.testIndex === 'number' ? td.testIndex : 0;
              var testTitle = tcfg.testName || tcfg.title || ('Test ' + (tidx + 1));

              if (tcfg.testDate && /^\d{4}-\d{2}-\d{2}$/.test(tcfg.testDate)) {
                gradeTests.push({
                  classId: cid,
                  groupId: gid,
                  classSlug: cSlug,
                  className: td.className || sbGradeClassNames[cid] || (fMeta && fMeta.className) || '',
                  semester: sem,
                  testIndex: tidx,
                  testTitle: testTitle,
                  testDate: tcfg.testDate,
                  testTime: tcfg.testTime || ''
                });
              }

              if (!tcfg.correctionDeadline || tcfg.deadlineReminders === false || tcfg.markingCompleted) return;
              var excludedIds = new Set((Array.isArray(tcfg.excludedStudentIds) ? tcfg.excludedStudentIds : []).filter(Boolean).map(String));
              var absentIds = new Set((Array.isArray(tcfg.absentStudentIds) ? tcfg.absentStudentIds : []).filter(Boolean).map(String));
              var total = 0, scored = 0;
              (Array.isArray(td.results) ? td.results : []).forEach(function (r) {
                if (r.studentId && (excludedIds.has(String(r.studentId)) || absentIds.has(String(r.studentId)))) return;
                total++;
                var hasScore = r.score !== null && r.score !== undefined && r.score !== '' && !isNaN(Number(r.score));
                var hasCrit = Array.isArray(tcfg.criteria) && tcfg.criteria.length > 0 && tcfg.criteria.every(function (cr) {
                  var c = r.criteriaResults && r.criteriaResults[cr.id];
                  return c && c.points !== null && c.points !== undefined && c.points !== '' && !isNaN(Number(c.points));
                });
                if (hasScore || hasCrit) scored++;
              });
              var remaining = Math.max(0, total - scored);
              if (remaining === 0) return;
              deadlines.push({
                classId: cid,
                className: td.className || sbGradeClassNames[cid] || '',
                semester: sem,
                testIndex: tidx,
                testTitle: testTitle,
                deadline: tcfg.correctionDeadline,
                time: tcfg.correctionDeadlineTime || '18:00',
                total: total,
                scored: scored,
                remaining: remaining
              });
            });
          }
        } catch (e) {}
      })()
    ]);

    // Merge active subscribed calendar feed events (if cached)
    if (cfg && Array.isArray(cfg.subscriptions) && subCache && typeof subCache === 'object') {
      var todaySubStr = sbTodayStr();
      var globalFutureOnly = cfg.subFutureOnly !== false;
      cfg.subscriptions.forEach(function (sub) {
        if (!sub || sub.enabled === false) return;
        var cache = subCache[sub.id];
        if (!cache || !Array.isArray(cache.events)) return;
        var isSubFutureOnly = sub.futureOnly !== undefined ? (sub.futureOnly !== false) : globalFutureOnly;
        cache.events.forEach(function (ev) {
          if (!ev || !ev.date) return;
          if (isSubFutureOnly && ev.date < todaySubStr) return;
          var cid = sub.assignMode === 'fixed' ? (sub.classId || '') : (ev.classId || '');
          entries.push(Object.assign({}, ev, {
            classId: cid,
            subName: sub.name || cache.calName || '',
            type: ev.type || sub.defaultType || 'lesson',
            _isSubscribed: true
          }));
        });
      });
    }

    function normCalendarText(s) {
      return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    }

    function topicsMatch(a, b) {
      var na = normCalendarText(a);
      var nb = normCalendarText(b);
      if (!na || !nb) return false;
      return na === nb || na.indexOf(nb) !== -1 || nb.indexOf(na) !== -1;
    }

    function entryHasTime(ent) {
      return !!(ent && String(ent.time || '').trim());
    }

    function sameEntryGsLink(a, b) {
      if (!a || !b) return false;
      if ((a.semester || 'sem1') !== (b.semester || 'sem1')) return false;
      if (Number(a.testIndex) !== Number(b.testIndex)) return false;
      var aCid = a.classId || a.classSlug || '';
      var bCid = b.classId || b.classSlug || '';
      return !!(aCid && bCid && (aCid === bCid || a.classSlug === b.classSlug || a.classId === b.classSlug || a.classSlug === b.classId));
    }

    // Deduplicate redundant test/schedule entries on the same date, always keeping the one with times
    if (entries.length > 1) {
      var dropIdx = Object.create(null);
      for (var eiA = 0; eiA < entries.length; eiA++) {
        if (dropIdx[eiA]) continue;
        var entA = entries[eiA];
        if (!entA || !entA.date) continue;
        var aIsTestLike = entA.type === 'test' || !!entA.scheduleLink || entA.testSubType === 'oral' || !!entA.gsLink;
        if (!aIsTestLike) continue;
        for (var eiB = eiA + 1; eiB < entries.length; eiB++) {
          if (dropIdx[eiB]) continue;
          var entB = entries[eiB];
          if (!entB || entB.date !== entA.date) continue;
          var bIsTestLike = entB.type === 'test' || !!entB.scheduleLink || entB.testSubType === 'oral' || !!entB.gsLink;
          if (!bIsTestLike) continue;
          var aTimed = entryHasTime(entA);
          var bTimed = entryHasTime(entB);
          if (aTimed === bTimed) continue; // Keep distinct timed slots (e.g., two sessions on the same day)
          var sameTest = (entA.gsLink && entB.gsLink && sameEntryGsLink(entA.gsLink, entB.gsLink)) ||
            ((!entA.classId || !entB.classId || entA.classId === entB.classId) && topicsMatch(entA.topic, entB.topic));
          if (sameTest) {
            if (aTimed && !bTimed) {
              if (!entA.gsLink && entB.gsLink) entA.gsLink = entB.gsLink;
              dropIdx[eiB] = true;
            } else if (bTimed && !aTimed) {
              if (!entB.gsLink && entA.gsLink) entB.gsLink = entA.gsLink;
              dropIdx[eiA] = true;
              break;
            }
          }
        }
      }
      if (Object.keys(dropIdx).length) {
        entries = entries.filter(function (_, idx) { return !dropIdx[idx]; });
      }
    }

    // Merge Grade Sheet tests that have a testDate not already represented in Planner entries,
    // preferring any existing Planner/Schedule-Maker entry (especially those with times)
    if (gradeTests.length) {
      var classMetaKeys = Object.keys(classMeta || {});
      gradeTests.forEach(function (gt) {
        var aliases = Object.create(null);
        if (gt.classId) aliases[gt.classId] = true;
        if (gt.groupId) aliases[gt.groupId] = true;
        if (gt.classSlug) aliases[gt.classSlug] = true;
        var normGtClass = normCalendarText(gt.className);
        if (normGtClass) {
          classMetaKeys.forEach(function (mk) {
            var m = classMeta[mk];
            if (m && normCalendarText(m.name) === normGtClass) aliases[mk] = true;
          });
        }

        function entMatchesClass(ent) {
          if (ent.classId && aliases[ent.classId]) return true;
          if (Array.isArray(ent.classIds)) {
            for (var ci = 0; ci < ent.classIds.length; ci++) {
              if (aliases[ent.classIds[ci]]) return true;
            }
          }
          if (ent.gsLink && ((ent.gsLink.classId && aliases[ent.gsLink.classId]) || (ent.gsLink.classSlug && aliases[ent.gsLink.classSlug]))) {
            return true;
          }
          if (normGtClass && ent.classId && classMeta[ent.classId] && normCalendarText(classMeta[ent.classId].name) === normGtClass) {
            return true;
          }
          return false;
        }

        var matchedEntries = entries.filter(function (ent) {
          if (!ent) return false;
          if (ent.gsLink) {
            var sameSemAndIdx = (!ent.gsLink.semester || ent.gsLink.semester === gt.semester) && Number(ent.gsLink.testIndex) === gt.testIndex;
            if (sameSemAndIdx && entMatchesClass(ent)) return true;
            // Explicitly linked to a different Grade Sheet test
            if (ent.gsLink.semester !== gt.semester || Number(ent.gsLink.testIndex) !== gt.testIndex) return false;
          }
          if (ent.date === gt.testDate && (ent.type === 'test' || !!ent.scheduleLink || ent.testSubType === 'oral')) {
            if (entMatchesClass(ent)) return true;
            var hasNoClass = !ent.classId && (!Array.isArray(ent.classIds) || !ent.classIds.length);
            if (hasNoClass && topicsMatch(ent.topic, gt.testTitle)) return true;
          }
          return false;
        });

        if (matchedEntries.length) {
          matchedEntries.forEach(function (ent) {
            if (!entryHasTime(ent) && gt.testTime) ent.time = gt.testTime;
            if (!ent.gsLink && !ent._gradeRef) {
              ent._gradeRef = {
                classId: gt.classId,
                semester: gt.semester,
                testIndex: gt.testIndex
              };
            }
          });
          return;
        }

        var preferredClassId = (gt.groupId && classMeta[gt.groupId]) ? gt.groupId
          : ((gt.classId && classMeta[gt.classId]) ? gt.classId : (gt.classId || gt.groupId || ''));
        entries.push({
          id: 'gs-test-' + gt.classId + '-' + gt.semester + '-' + gt.testIndex,
          date: gt.testDate,
          time: gt.testTime || '',
          classId: preferredClassId,
          type: 'test',
          topic: gt.testTitle,
          gsLink: {
            classId: gt.classId,
            semester: gt.semester,
            testIndex: gt.testIndex
          },
          _gradeRef: {
            classId: gt.classId,
            semester: gt.semester,
            testIndex: gt.testIndex
          }
        });
      });
    }

    if (global.LauncherCalendar && typeof global.LauncherCalendar.setData === 'function') {
      global.LauncherCalendar.setData({
        cfg: cfg,
        classMeta: classMeta,
        entries: entries,
        deadlines: deadlines,
        gradeClassNames: sbGradeClassNames
      });
    }

    var todayStr = sbTodayStr();
    var dlSnoozes = {};
    try { dlSnoozes = JSON.parse(localStorage.getItem('cmt-deadline-snoozes') || '{}'); } catch (e) {}
    var hasOverdue = false, hasToday = false;
    deadlines.forEach(function (dl) {
      if (dl.classId && (classMeta[dl.classId] || {}).archived) return;
      var snoozedUntil = dlSnoozes[dl.classId + '|' + dl.semester + '|' + dl.testIndex] || null;
      if (!(snoozedUntil && snoozedUntil >= todayStr)) {
        if (dl.deadline < todayStr) hasOverdue = true;
        if (dl.deadline === todayStr) hasToday = true;
      }
    });
    if (!global._cmtDeadlineToastFired && (hasOverdue || hasToday)) {
      global._cmtDeadlineToastFired = true;
      if (typeof global.showToast === 'function') {
        if (hasOverdue) global.showToast(tr('sbDeadlineOverdueToast', 'Correction deadline overdue!'), true);
        else if (hasToday) global.showToast(tr('sbDeadlineTodayToast', 'Correction deadline due today!'), false);
      }
    }
  }

  async function sbLoadAll(silent) {
    var classGroupsPromise = (global.Desktop && global.Desktop.isElectron())
      ? global.Desktop.readByPath('user', 'class-groups.js').then(function (cgr) {
          if (cgr && cgr.content && typeof global.rfParseClassGroups === 'function') {
            var meta = global.rfParseClassGroups(cgr.content);
            if (global.rfGroupMeta) Object.assign(global.rfGroupMeta, meta);
          }
        }).catch(function () {})
      : Promise.resolve();
    await Promise.all([
      classGroupsPromise,
      typeof global.sbLoadPinned === 'function' ? global.sbLoadPinned(silent) : Promise.resolve(),
      sbLoadEvents(silent),
      typeof global.sbLoadTodos === 'function' ? global.sbLoadTodos(silent) : Promise.resolve(),
      typeof global.sbLoadDocs === 'function' ? global.sbLoadDocs(silent) : Promise.resolve(),
      typeof global.sbLoadTags === 'function' ? global.sbLoadTags(silent) : Promise.resolve()
    ]);
  }

  function isLauncherActive() { return !document.hidden; }

  function flushInactiveTasks(force) {
    if (_sbDirtyTasksWhileInactive.pinned || _sbDirtyTasksWhileInactive.planner || _sbDirtyTasksWhileInactive.docs || _sbDirtyTasksWhileInactive.tags || _sbDirtyTasksWhileInactive.deadlines) {
      var tasksToRun = Object.assign({}, _sbDirtyTasksWhileInactive);
      _sbDirtyTasksWhileInactive = { pinned: false, planner: false, docs: false, tags: false, deadlines: false };
      sbScheduleSync(tasksToRun, force, 50);
    }
  }

  function sbScheduleSync(tasks, force, delayMs) {
    if (!tasks) tasks = {};
    if (tasks.pinned) _sbPendingTasks.pinned = true;
    if (tasks.planner) _sbPendingTasks.planner = true;
    if (tasks.docs) _sbPendingTasks.docs = true;
    if (tasks.tags) _sbPendingTasks.tags = true;
    if (tasks.deadlines) _sbPendingTasks.deadlines = true;

    if (!isLauncherActive() && !force) {
      Object.keys(tasks).forEach(function (k) { if (tasks[k] && k in _sbDirtyTasksWhileInactive) _sbDirtyTasksWhileInactive[k] = true; });
      return;
    }
    var wait = (typeof delayMs === 'number') ? delayMs : 1200;
    if (_sbSyncTimer) clearTimeout(_sbSyncTimer);
    _sbSyncTimer = setTimeout(async function () {
      _sbSyncTimer = null;
      if (!isLauncherActive() && !force) {
        Object.keys(_sbPendingTasks).forEach(function (k) { if (_sbPendingTasks[k]) _sbDirtyTasksWhileInactive[k] = true; });
        _sbPendingTasks = { pinned: false, planner: false, docs: false, tags: false, deadlines: false };
        return;
      }
      if (_sbSyncRunning) { sbScheduleSync({}, force, wait); return; }
      _sbSyncRunning = true;
      var run = Object.assign({}, _sbPendingTasks);
      _sbPendingTasks = { pinned: false, planner: false, docs: false, tags: false, deadlines: false };

      try {
        var promises = [];
        if (sbIsOpen()) {
          if (run.pinned && typeof global.sbLoadPinned === 'function') promises.push(global.sbLoadPinned(true));
          if (run.planner || run.deadlines) promises.push(sbLoadEvents(true));
          if (run.planner && typeof global.sbLoadTodos === 'function') promises.push(global.sbLoadTodos(true));
          if (run.docs && typeof global.sbLoadDocs === 'function') promises.push(global.sbLoadDocs(true));
          if (run.tags && typeof global.sbLoadTags === 'function') promises.push(global.sbLoadTags(true));
        }
        var rfModal = document.getElementById('rfModal');
        if (run.docs && rfModal && rfModal.classList.contains('open') && global.Desktop && global.Desktop.isElectron()) {
          promises.push(global.rfLoadRecentSources().then(function () { global.rfApplyFilters(); }));
        }
        var ueModal = document.getElementById('unitExplorerModal');
        if (run.tags && ueModal && ueModal.classList.contains('open') && typeof global.ueLoadTagsList === 'function') {
          promises.push(global.ueLoadTagsList(typeof global.getUeActiveTag === 'function' ? global.getUeActiveTag() : undefined));
        }
        await Promise.all(promises);
      } catch (e) {} finally {
        _sbSyncRunning = false;
      }
    }, wait);
  }

  function sbShowCountPopup(btn, target) {
    _sbCountTarget = target;
    _sbCountBtn = btn;
    var prefs = sbGetPrefs();
    var n = target === 'events' ? (prefs.eventsCount || 5) : (prefs.docsCount || 5);
    var popup = document.getElementById('sbCountPopup');
    var input = document.getElementById('sbCountInput');
    if (!popup || !input) return;
    input.value = n;
    popup.style.visibility = 'hidden';
    popup.hidden = false;
    var rect = btn.getBoundingClientRect();
    var pw = popup.offsetWidth, ph = popup.offsetHeight;
    var top = rect.bottom + 6;
    if (top + ph > global.innerHeight - 8) top = rect.top - ph - 6;
    var left = rect.left;
    if (left + pw > global.innerWidth - 8) left = global.innerWidth - pw - 8;
    if (left < 8) left = 8;
    popup.style.top = top + 'px';
    popup.style.left = left + 'px';
    popup.style.visibility = '';
    input.focus();
    input.select();
  }

  function sbHideCountPopup() {
    var popup = document.getElementById('sbCountPopup');
    if (popup) popup.hidden = true;
    _sbCountTarget = null;
    _sbCountBtn = null;
  }

  function sbApplyCount(val) {
    var n = Math.max(1, Math.min(20, parseInt(val, 10) || 5));
    if (_sbCountTarget === 'docs') {
      sbSavePrefs({ docsCount: n });
      var btn = document.getElementById('sbDocsCountBtn');
      if (btn) btn.textContent = String(n);
      if (typeof global.sbLoadDocs === 'function') global.sbLoadDocs();
    }
    sbHideCountPopup();
  }

  async function refreshLauncherAfterSync(options) {
    options = options || {};
    if (_refreshSyncTimer) clearTimeout(_refreshSyncTimer);
    _refreshSyncTimer = setTimeout(async function () {
      _refreshSyncTimer = null;
      try {
        if (global.Desktop && global.Desktop.isElectron && global.Desktop.isElectron() && typeof global.Desktop.readJson === 'function') {
          try {
            var appRes = await global.Desktop.readJson('user', 'app-settings.json');
            var settings = (appRes && appRes.ok && appRes.data && typeof appRes.data === 'object') ? appRes.data : null;
            if (!settings) {
              var cfgResult = await global.Desktop.readJson('user', 'config.js');
              if (cfgResult && cfgResult.ok && cfgResult.data && cfgResult.data.launcherSettings) settings = cfgResult.data.launcherSettings;
            }
            if (settings) {
              var merged = Object.assign({}, getGeneralConfig() || {}, settings);
              localStorage.setItem('cmt-general-config', JSON.stringify(merged));
              applyTitle();
              var curLang = typeof global.getLang === 'function' ? global.getLang() : null;
              if (settings.language && curLang && settings.language !== curLang) {
                if (typeof global.setLang === 'function') global.setLang(settings.language);
                localStorage.setItem('cmt-lang-launcher', settings.language);
                if (typeof global.applyTranslations === 'function') global.applyTranslations();
                applyTitle();
                sbUpdateHeaderDate();
              }
            }
          } catch (e) {}
        }

        if (typeof global.loadLauncherConfigFile === 'function') await global.loadLauncherConfigFile();
        if (global.LauncherCustomize) global.LauncherCustomize.applySidebarLayout();
        if (typeof global.renderSections === 'function') global.renderSections();
        updateLauncherWizardBadge();
        await sbLoadAll(true);

        var rfModal = document.getElementById('rfModal');
        if (rfModal && rfModal.classList.contains('open') && global.Desktop && global.Desktop.isElectron()) {
          await global.rfLoadRecentSources();
          global.rfApplyFilters();
        }
        var ueModal = document.getElementById('unitExplorerModal');
        if (ueModal && ueModal.classList.contains('open') && typeof global.ueLoadTagsList === 'function') {
          await global.ueLoadTagsList(typeof global.getUeActiveTag === 'function' ? global.getUeActiveTag() : undefined);
        }
        if (options.showToast !== false && typeof global.showToast === 'function') {
          global.showToast(tr('launcherSyncUpdated', 'Launcher updated with latest synced data.'));
        }
      } catch (err) {
        console.warn('[Launcher] Error refreshing after sync:', err);
      }
    }, 150);
  }

  function startLauncherTutorial() {
    if (!sbIsOpen()) sbToggle();
    var firstCard = document.querySelector('.app-card');
    var firstGear = document.querySelector('.card-gear-btn');
    var firstHandle = document.querySelector('.card-drag-handle');
    var moreBtn = document.getElementById('headerMoreBtn');
    if (!global.Tutorial || typeof global.Tutorial.start !== 'function') return;
    var steps = [
      { selector: '#sectionsContainer', title: tr('tutLn1Title'), text: tr('tutLn1Text') },
      firstCard ? { selector: '.app-card', title: tr('tutLn2Title'), text: tr('tutLn2Text') } : null,
      firstGear ? { selector: '.card-gear-btn', title: tr('tutLn3Title'), text: tr('tutLn3Text') } : null,
      firstHandle ? { selector: '.card-drag-handle', title: tr('tutLn4Title'), text: tr('tutLn4Text') } : null,
      { selector: '#addSectionBtn', title: tr('tutLn5Title'), text: tr('tutLn5Text') },
      moreBtn ? { selector: '#headerMoreBtn', title: tr('tutLn6Title'), text: tr('tutLn6Text') } : null,
      { selector: '#sbToggleBtn', title: tr('tutLn7Title'), text: tr('tutLn7Text') },
      { selector: '#sbCal', title: tr('tutLn8Title'), text: tr('tutLn8Text') },
      { selector: '#sbTodoList', title: tr('tutLn9Title'), text: tr('tutLn9Text') },
      { selector: '#sbDocsList', title: tr('tutLn10Title'), text: tr('tutLn10Text') }
    ].filter(function (s) {
      if (!s || !s.selector) return false;
      var el = null;
      try { el = document.querySelector(s.selector); } catch (e) {}
      if (!el) return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    if (!steps.length) return;
    global.Tutorial.start(steps, {
      next: tr('tutNext', 'Next'),
      prev: tr('tutPrev', 'Previous'),
      skip: tr('tutSkip', 'Skip'),
      done: tr('tutDone', 'Done')
    });
  }

  async function init() {
    global._launcherBootDone = false;
    var popup = document.getElementById('cfgPopup');
    if (popup && typeof global.initPopupControls === 'function') {
      global.initPopupControls();
    }

    applyTitle();
    if (typeof global.initViewMode === 'function') global.initViewMode();
    if (typeof global.renderSections === 'function') global.renderSections();
    if (typeof global.loadLauncherConfigFile === 'function') global.loadLauncherConfigFile();
    initSidebarCollapse();
    sbInitFilterTabs();
    if (typeof global.initLauncherPinned === 'function') global.initLauncherPinned();
    if (typeof global.initLauncherRecent === 'function') global.initLauncherRecent();
    if (typeof global.initLauncherTodos === 'function') global.initLauncherTodos();
    if (global.LauncherCustomize) global.LauncherCustomize.init();
    updateLauncherWizardBadge();

    var _sbPrefs = sbGetPrefs();
    var _sbOpen = _sbPrefs.open !== false;
    var layoutEl = document.getElementById('launcherLayout');
    if (layoutEl) layoutEl.classList.toggle('sb-collapsed', !_sbOpen);
    var toggleBtn = document.getElementById('sbToggleBtn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', _sbOpen);
      toggleBtn.addEventListener('click', sbToggle);
    }
    var docBtn = document.getElementById('sbDocsCountBtn');
    if (docBtn) {
      docBtn.textContent = String(_sbPrefs.docsCount || 5);
      docBtn.addEventListener('click', function (e) { e.stopPropagation(); sbShowCountPopup(this, 'docs'); });
    }

    if (global.LauncherCalendar && typeof global.LauncherCalendar.init === 'function') {
      global.LauncherCalendar.init();
    }

    // Sync app-settings.json (reusing shared promise from launcher.html startup script)
    var settingsPromise = Promise.resolve();
    if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.readJson === 'function') {
      settingsPromise = (async function () {
        try {
          var settings = null;
          if (typeof global.getLauncherAppSettingsPromise === 'function') {
            settings = await global.getLauncherAppSettingsPromise();
          } else {
            var appRes = await global.Desktop.readJson('user', 'app-settings.json');
            if (appRes && appRes.ok && appRes.data && typeof appRes.data === 'object') settings = appRes.data;
          }
          if (settings) {
            var merged = Object.assign({}, getGeneralConfig() || {}, settings);
            localStorage.setItem('cmt-general-config', JSON.stringify(merged));
            applyTitle();
          }
        } catch (e) {}
      })();
    }

    var sbPromise = _sbOpen ? sbLoadAll() : Promise.resolve();
    await Promise.all([settingsPromise, sbPromise]);
    global._launcherBootDone = true;

    await checkFirstRunWelcome();
    checkStartupSync();
  }

  global.sbGradeClassNames = sbGradeClassNames;
  global.sbPlannerCfg = sbPlannerCfg;
  global.applyTitle = applyTitle;
  global.toggleHeaderMoreMenu = toggleHeaderMoreMenu;
  global.closeHeaderMoreMenu = closeHeaderMoreMenu;
  global.openModalAndSync = openModalAndSync;
  global.openModal = openModal;
  global.closeModal = closeModal;
  global.updateLauncherWizardBadge = updateLauncherWizardBadge;
  global.closeFirstRunModal = closeFirstRunModal;
  global.sbGetPrefs = sbGetPrefs;
  global.sbSavePrefs = sbSavePrefs;
  global.sbIsOpen = sbIsOpen;
  global.sbToggle = sbToggle;
  global.sbTodayStr = sbTodayStr;
  global.sbTomorrowStr = sbTomorrowStr;
  global.sbFormatDate = sbFormatDate;
  global.sbTypeLabel = sbTypeLabel;
  global.sbTypeClass = sbTypeClass;
  global.sbLoadEvents = sbLoadEvents;
  global.sbLoadAll = sbLoadAll;
  global.sbScheduleSync = sbScheduleSync;
  global.flushInactiveTasks = flushInactiveTasks;
  global.sbShowCountPopup = sbShowCountPopup;
  global.sbHideCountPopup = sbHideCountPopup;
  global.sbApplyCount = sbApplyCount;
  global.getSbCountBtn = function () { return _sbCountBtn; };
  global.refreshLauncherAfterSync = refreshLauncherAfterSync;
  global.startLauncherTutorial = startLauncherTutorial;
  global.sbUpdateHeaderDate = sbUpdateHeaderDate;
  global.initLauncher = init;
  global.setFrCompleted = function (v) { _frCompleted = !!v; };
})(window);
