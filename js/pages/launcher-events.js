/**
 * js/pages/launcher-events.js
 * Delegated & global event wiring, IPC listeners, and context menus for Launcher.
 */
(function (global) {
  'use strict';

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function initContextMenus() {
    if (!global.Desktop || !global.Desktop.isElectron()) return;
    var menu = document.getElementById('rfCtxMenu');
    if (!menu) return;

    function hideCtx() {
      menu.classList.remove('open');
      menu.innerHTML = '';
    }

    document.addEventListener('pointerdown', function (e) {
      if (menu.classList.contains('open') && !menu.contains(e.target)) hideCtx();
    });
    document.addEventListener('contextmenu', function (e) {
      if (menu.classList.contains('open') && !menu.contains(e.target)) hideCtx();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideCtx(); });

    function showCtx(x, y, items) {
      hideCtx();
      items.forEach(function (item) {
        if (item === '-') {
          var sep = document.createElement('div');
          sep.className = 'rf-ctx-sep';
          menu.appendChild(sep);
        } else {
          var btn = document.createElement('button');
          btn.className = 'rf-ctx-item' + (item.danger ? ' danger' : '');
          btn.textContent = item.label;
          btn.addEventListener('click', function (e) {
            e.stopPropagation();
            hideCtx();
            item.action();
          });
          menu.appendChild(btn);
        }
      });
      menu.classList.add('open');
      var vw = global.innerWidth, vh = global.innerHeight;
      var mw = menu.offsetWidth || 200, mh = menu.offsetHeight || 180;
      menu.style.left = (x + mw > vw ? Math.max(0, vw - mw - 4) : x) + 'px';
      menu.style.top = (y + mh > vh ? Math.max(0, vh - mh - 4) : y) + 'px';
    }

    global.showCtx = showCtx;
    global.hideCtx = hideCtx;

    global.rfAttachCtx = function (row, fileObj) {
      row.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();

        var target = fileObj.target || 'mindmaps';
        var relPath = fileObj.relativePath || fileObj.filename;
        var isMm = target === 'mindmaps' || target === 'data';
        var isDoc = target === 'docEditorDocs' || (target === 'user' && relPath.startsWith('document-editor/docs/')) || /\.(md|html)$/i.test(fileObj.filename || '');
        var isPdf = /\.pdf$/i.test(fileObj.filename || '');
        var pinType = fileObj._type || null;
        if (!pinType) {
          if (isMm) pinType = 'mindmap';
          else if (isDoc) pinType = 'doc';
          else if (target === 'user' && relPath.startsWith('schedules/')) pinType = 'schedule';
        }

        if (!global.Pins) return;
        global.Pins.isPinned({ type: pinType, relativePath: relPath, target: target }).then(function (pinned) {
          var items = [];
          if (pinType) {
            items.push({
              label: pinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar'),
              action: async function () {
                var itemInfo = { type: pinType, relativePath: relPath, target: target };
                if (pinned) {
                  await global.Pins.unpinItem(itemInfo);
                } else {
                  var name = isMm ? global.rfDisplaySessionName(fileObj) : fileObj.filename;
                  if (pinType === 'doc') name = name.replace(/\.(md|html)$/i, '');
                  else if (pinType === 'schedule') name = name.replace(/^schedule-/, '').replace(/\.(js|json)$/, '');
                  await global.Pins.pinItem(Object.assign({ title: name }, itemInfo));
                }
                if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
              }
            });
            items.push('-');
          }

          if (isMm) {
            items.push({ label: tr('rfOpenInBoard', 'Open in Board'), action: function () {
              global.Desktop.openTool('board.html', global.withBoardCardConfig({
                query: { openSession: '1', openTarget: target, openFilename: fileObj.filename, openRelPath: relPath }
              }));
            }});
            items.push({ label: tr('rfOpenInNewWindow', 'Open in New Window'), action: function () {
              global.Desktop.openTool('board.html', global.withBoardCardConfig({
                query: { openSession: '1', openTarget: target, openFilename: fileObj.filename, openRelPath: relPath },
                forceNewWindow: true
              }));
            }});
          } else if (isDoc) {
            items.push({ label: tr('sbOpenInDocEditor', 'Open in Doc Editor'), action: function () {
              global.Desktop.openTool('document-editor.html', { query: { editTarget: target, editRelPath: relPath } });
            }});
          } else if (isPdf || /\.(png|jpe?g|gif|webp|svg|bmp|avif|epub)$/i.test(fileObj.filename || '')) {
            items.push({ label: tr('fmOpenInPdfStudio', 'Open in Viewer'), action: function () {
              global.Desktop.openTool('viewer.html', { query: { openTarget: target, openRelPath: relPath } });
            }});
          }

          items.push({ label: tr('fmOpenInSystem', 'Open file in system'), action: async function () {
            var res = await global.Desktop.openNative(target, relPath);
            if (res && !res.ok && typeof global.showToast === 'function') global.showToast(tr('fmOpenNativeFailed', 'Could not open file.'), true);
          }});
          items.push({ label: tr('fmOpenLocation', 'Open location'), action: function () { global.Desktop.showInFolder(target, relPath); } });
          items.push('-');

          items.push({ label: tr('fmRename', 'Rename'), action: async function () {
            var base = (fileObj.filename || '').replace(/\.(js|json|cstz|zip|md|html)$/i, '');
            var ext = fileObj.filename.slice(base.length);
            var newBase = await global.showPrompt(tr('fmRename', 'Rename'), base);
            if (!newBase || newBase.trim() === '' || newBase.trim() === base) return;
            newBase = newBase.trim();
            if (/[\\/:*?"<>|]/.test(newBase)) { global.showToast(tr('fmRenameInvalidChars', 'Name contains invalid characters.'), true); return; }
            var newFilename = newBase + ext;
            var dir = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/') + 1) : '';
            var newRelPath = dir + newFilename;
            try {
              var r = await global.Desktop.renameByPath(target, relPath, newRelPath);
              if (r && r.ok) {
                fileObj.filename = newFilename;
                fileObj.relativePath = newRelPath;
                if (typeof global.rfApplyFilters === 'function') global.rfApplyFilters();
              } else {
                global.showToast(tr('fmRenameFailed', 'Rename failed.'), true);
              }
            } catch (ex) { global.showToast(tr('fmRenameFailed', 'Rename failed.'), true); }
          }});

          items.push({ label: tr('fmDelete', 'Delete'), danger: true, action: async function () {
            if (!await global.showConfirm(tr('fmDeleteConfirm', 'Delete this file? This cannot be undone.'))) return;
            try {
              var r = await global.Desktop.deleteByPath(target, relPath, { trash: true });
              if (r && r.ok) {
                var st = global.getRfFilesState();
                global.setRfFilesState({
                  files: st.files.filter(function (x) { return x !== fileObj; }),
                  archivedFiles: st.archivedFiles.filter(function (x) { return x !== fileObj; }),
                  docs: st.docs.filter(function (x) { return x !== fileObj; })
                });
                global.rfApplyFilters();
              } else {
                global.showToast(tr('fmDeleteFailed', 'Delete failed.'), true);
              }
            } catch (ex) { global.showToast(tr('fmDeleteFailed', 'Delete failed.'), true); }
          }});

          showCtx(e.clientX, e.clientY, items);
        });
      });
    };

    global.sbDocAttachCtx = function (item, fileData) {
      item.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();

        var fType = fileData._type || 'doc';
        var targetMap = { mindmap: 'mindmaps', doc: 'docEditorDocs', lesson: 'lessons', test: 'tests', schedule: 'user', refbook: 'user', grade: 'grades' };
        var target = targetMap[fType] || 'docEditorDocs';
        var relPath = fileData.relativePath || fileData.filename;
        var pinType = fType === 'grade' ? null : fType;

        if (!global.Pins) return;
        var pinPromise = pinType
          ? global.Pins.isPinned({ type: pinType, relativePath: relPath, target: target })
          : Promise.resolve(false);

        pinPromise.then(function (pinned) {
          var items = [];
          if (pinType) {
            items.push({
              label: pinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar'),
              action: async function () {
                var itemInfo = { type: pinType, relativePath: relPath, target: target };
                if (pinned) await global.Pins.unpinItem(itemInfo);
                else {
                  var name = fType === 'mindmap' ? global.rfPrettyName(fileData.filename) : (fileData.filename || '').replace(/\.(md|html|js|json)$/i, '');
                  await global.Pins.pinItem(Object.assign({ title: name }, itemInfo));
                }
                if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
              }
            });
            items.push('-');
          }

          if (fType === 'mindmap') {
            items.push({ label: tr('rfOpenInBoard', 'Open in Board'), action: function () {
              global.Desktop.openTool('board.html', global.withBoardCardConfig({ query: { openSession: '1', openTarget: 'mindmaps', openFilename: fileData.filename, openRelPath: relPath } }));
            }});
            items.push({ label: tr('rfOpenInNewWindow', 'Open in New Window'), action: function () {
              global.Desktop.openTool('board.html', global.withBoardCardConfig({ query: { openSession: '1', openTarget: 'mindmaps', openFilename: fileData.filename, openRelPath: relPath }, forceNewWindow: true }));
            }});
          } else if (fType === 'doc') {
            items.push({ label: tr('sbOpenInDocEditor', 'Open in Doc Editor'), action: function () {
              global.Desktop.openTool('document-editor.html', { query: { editTarget: 'docEditorDocs', editRelPath: relPath } });
            }});
          }

          items.push({ label: tr('fmOpenInSystem', 'Open file in system'), action: async function () {
            var res = await global.Desktop.openNative(target, relPath);
            if (res && !res.ok) global.showToast(tr('fmOpenNativeFailed', 'Could not open file.'), true);
          }});
          items.push({ label: tr('fmOpenLocation', 'Open location'), action: function () { global.Desktop.showInFolder(target, relPath); } });
          showCtx(e.clientX, e.clientY, items);
        });
      });
    };

    global.sbEventAttachCtx = function (item, slot) {
      item.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof global.sbShowEventCtx === 'function') global.sbShowEventCtx(e.clientX, e.clientY, slot);
      });
    };

    global.sbTodoAttachCtx = function (item, td) {
      item.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var doneItem = { label: tr('sbMarkTodoDone', 'Mark as done'), action: function () { global.sbMarkTodoDone(td.id); } };
        if (!global.Pins) { showCtx(e.clientX, e.clientY, [doneItem]); return; }
        var pinInfo = { type: 'todo', id: td.id };
        global.Pins.isPinned(pinInfo).then(function (pinned) {
          showCtx(e.clientX, e.clientY, [
            doneItem,
            {
              label: pinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar'),
              action: async function () {
                if (pinned) await global.Pins.unpinItem(pinInfo);
                else {
                  var displayTitle = (td.text || 'To-do').trim();
                  var className = td.classId && typeof global.sbResolveClassTitle === 'function' ? global.sbResolveClassTitle(td.classId) : '';
                  if (className) displayTitle = '[' + className + '] ' + displayTitle;
                  await global.Pins.pinItem(Object.assign({ title: displayTitle }, pinInfo));
                }
                if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
              }
            }
          ]);
        });
      });
    };
  }

  function initDataSyncListeners() {
    if (!global.Desktop || typeof global.Desktop.onDataChanged !== 'function') return;
    global.Desktop.onDataChanged(function (data) {
      if (!data || !global._launcherBootDone) return;
      var norm = function (v) { return String(v || '').replace(/\\/g, '/').replace(/^\/+/, ''); };
      var sub = norm(data.subdir), rel = norm(data.relativePath), oldRel = norm(data.oldRelativePath), newRel = norm(data.newRelativePath);
      var isPlanner = data.filename === 'planner-config.js' || data.filename === 'todos.js' || data.filename === 'todos.json' || data.filename === 'class-groups.js' || sub === 'planner' || rel.indexOf('planner/') === 0 || oldRel.indexOf('planner/') === 0 || newRel.indexOf('planner/') === 0;
      var isDocs = data.target === 'mindmaps' || data.target === 'docEditorDocs' || data.target === 'lessons' || data.target === 'tests' || (data.target === 'user' && (sub === 'custom-data' || rel.indexOf('custom-data/') === 0));

      if (data.action === 'sync' || data.action === 'sync-complete') {
        if (typeof global.refreshLauncherAfterSync === 'function') global.refreshLauncherAfterSync({ showToast: !data.auto });
        return;
      }
      if (data.filename === 'config.js') {
        if (typeof global.showDataChangedBanner === 'function') global.showDataChangedBanner(data);
        return;
      }
      if (data.filename === 'pinned-items.json') {
        global.sbScheduleSync({ pinned: true });
        return;
      }
      if (isPlanner) global.sbScheduleSync({ planner: true }, true, 200);
      if (data.target === 'grades' || data.target === 'gradeSheet' || sub === 'grades' || rel.indexOf('grades/') === 0) {
        global.sbScheduleSync({ deadlines: true }, true, 100);
        return;
      }
      if (isDocs) {
        if (data.target === 'mindmaps' && global.LauncherEventCtx && typeof global.LauncherEventCtx.invalidateBoardCache === 'function') {
          global.LauncherEventCtx.invalidateBoardCache();
        }
        if (typeof global.launcherScheduleDocsRefresh === 'function') global.launcherScheduleDocsRefresh();
      }
      if (data.target === 'lessons' || sub === 'lessons' || rel.indexOf('lessons/') === 0) {
        if (global.LauncherEventCtx && typeof global.LauncherEventCtx.invalidateLessonPlanCache === 'function') {
          global.LauncherEventCtx.invalidateLessonPlanCache();
        }
      }
    });

    if (typeof BroadcastChannel !== 'undefined') {
      var _gradesBc = new BroadcastChannel('cmt-grades');
      _gradesBc.onmessage = function () {
        if (!global._launcherBootDone) return;
        global.sbScheduleSync({ deadlines: true }, true, 100);
      };
      var _syncBc = new BroadcastChannel('cmt-sync');
      _syncBc.onmessage = function (e) {
        if (!global._launcherBootDone) return;
        if (e && e.data && e.data.type === 'sync-complete' && typeof global.refreshLauncherAfterSync === 'function') {
          global.refreshLauncherAfterSync({ showToast: !(e.data.info && e.data.info.auto) });
        }
      };
      var _closeLauncherBcs = function () {
        try { _gradesBc.close(); } catch (_) {}
        try { _syncBc.close(); } catch (_) {}
      };
      window.addEventListener('beforeunload', _closeLauncherBcs);
      window.addEventListener('pagehide', _closeLauncherBcs);
    }
  }

  function initFirstRunModalEvents() {
    var langGrid = document.getElementById('frLangGrid');
    if (langGrid) {
      langGrid.addEventListener('click', function (e) {
        var chip = e.target.closest('.fr-lang-chip');
        if (!chip) return;
        var lang = chip.dataset.lang;
        document.querySelectorAll('#frLangGrid .fr-lang-chip').forEach(function (c) {
          c.classList.toggle('active', c === chip);
        });
        var cfg = {};
        try { cfg = JSON.parse(localStorage.getItem('cmt-general-config') || '{}'); } catch (_) {}
        cfg.language = lang;
        localStorage.setItem('cmt-general-config', JSON.stringify(cfg));
        localStorage.setItem('cmt-lang-launcher', lang);
        if (typeof global.applyTranslations === 'function') global.applyTranslations();
        if (typeof global.applyTitle === 'function') global.applyTitle();
        if (typeof global.sbUpdateHeaderDate === 'function') global.sbUpdateHeaderDate();
      });
    }

    var pickBtn = document.getElementById('frPickBtn');
    if (pickBtn) {
      pickBtn.addEventListener('click', async function () {
        if (!global.electronApi || !global.electronApi.pickDataLocation) return;
        var btn = this;
        var statusEl = document.getElementById('frLocationStatus');
        var pathEl = document.getElementById('frPathDisplay');
        btn.disabled = true;
        if (statusEl) { statusEl.textContent = tr('gcPickingFolder', 'Opening folder picker…'); statusEl.className = 'fr-status'; }
        try {
          var res = await global.electronApi.pickDataLocation();
          if (res && res.ok && res.selected) {
            if (typeof global.setFrCompleted === 'function') global.setFrCompleted(true);
            if (pathEl) pathEl.textContent = res.selected;
            if (statusEl) { statusEl.textContent = tr('frFolderSet', 'Data folder configured successfully!'); statusEl.className = 'fr-status ok'; }
            var btnSpan = btn.querySelector('span');
            if (btnSpan) btnSpan.textContent = tr('frChangeFolderBtn', 'Change Folder…');
          } else if (res && res.canceled) {
            if (statusEl) statusEl.textContent = '';
          } else if (res && !res.ok && statusEl) {
            statusEl.textContent = res.error || 'Could not set folder.';
            statusEl.className = 'fr-status err';
          }
        } catch (err) {
          if (statusEl) { statusEl.textContent = String((err && err.message) || err); statusEl.className = 'fr-status err'; }
        } finally { btn.disabled = false; }
      });
    }

    var defaultBtn = document.getElementById('frDefaultBtn');
    if (defaultBtn) {
      defaultBtn.addEventListener('click', async function () {
        if (!global.electronApi || !global.electronApi.confirmDefaultDataLocation) return;
        var btn = this;
        var statusEl = document.getElementById('frLocationStatus');
        var pathEl = document.getElementById('frPathDisplay');
        btn.disabled = true;
        try {
          var res = await global.electronApi.confirmDefaultDataLocation();
          if (res && res.ok) {
            if (typeof global.setFrCompleted === 'function') global.setFrCompleted(true);
            if (pathEl && res.resolvedWritableRoot) pathEl.textContent = res.resolvedWritableRoot;
            if (statusEl) { statusEl.textContent = tr('frDefaultSet', 'Default data folder configured!'); statusEl.className = 'fr-status ok'; }
          } else if (res && !res.ok && statusEl) {
            statusEl.textContent = res.error || 'Could not configure default folder.';
            statusEl.className = 'fr-status err';
          }
        } catch (err) {
          if (statusEl) { statusEl.textContent = String((err && err.message) || err); statusEl.className = 'fr-status err'; }
        } finally { btn.disabled = false; }
      });
    }

    var tourBtn = document.getElementById('frTourBtn');
    if (tourBtn) {
      tourBtn.addEventListener('click', async function () {
        await global.closeFirstRunModal(true);
        if (typeof global.startLauncherTutorial === 'function') setTimeout(global.startLauncherTutorial, 200);
      });
    }
    var howToBtn = document.getElementById('frHowToBtn');
    if (howToBtn) {
      howToBtn.addEventListener('click', async function () {
        await global.closeFirstRunModal(true);
        if (typeof global.openApp === 'function') global.openApp('how-to.html');
      });
    }
    var doneBtn = document.getElementById('frDoneBtn');
    if (doneBtn) doneBtn.addEventListener('click', function () { global.closeFirstRunModal(true); });
    var closeBtn = document.getElementById('firstRunModalClose');
    if (closeBtn) closeBtn.addEventListener('click', function () { global.closeFirstRunModal(true); });
    var modalOverlay = document.getElementById('firstRunModal');
    if (modalOverlay) modalOverlay.addEventListener('click', function (e) { if (e.target === modalOverlay) global.closeFirstRunModal(true); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof global.applyTranslations === 'function') global.applyTranslations();
    if (typeof global.initLauncher === 'function') global.initLauncher();
    initFirstRunModalEvents();
    initContextMenus();
    initDataSyncListeners();

    var on = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('launcherAiStatusBtn', function () { global.openApp('ai-studio.html'); });
    (function _bindLauncherAiStatus() {
      var btn = document.getElementById('launcherAiStatusBtn');
      if (!btn || !global.SlmService) return;
      var lblEl = btn.querySelector('span:last-child');
      var loadTimer = null;
      var curStartedAt = 0;
      var curState = '';
      var curPct = null;

      function stopLoadTimer() {
        if (loadTimer) { clearInterval(loadTimer); loadTimer = null; }
      }

      function setStateClass(cls) {
        if (btn.classList.contains(cls)) return;
        btn.classList.remove('is-idle', 'is-loading', 'is-ready');
        btn.classList.add(cls);
      }

      function paintLoadingText() {
        var s = Math.max(0, Math.floor((Date.now() - curStartedAt) / 1000));
        var nextLbl = 'AI ' + s + 's';
        if (lblEl && lblEl.textContent !== nextLbl) lblEl.textContent = nextLbl;
        var pctStr = typeof curPct === 'number' ? (' ' + Math.round(curPct) + '%') : '';
        var help = tr('slmStatusWarmingUp', 'Warming up AI model…') + pctStr + ' (' + s + 's)';
        if (btn.getAttribute('data-hover-help') !== help) {
          btn.setAttribute('data-hover-help', help);
          btn.setAttribute('aria-label', help);
        }
      }

      function paint(state, progress, meta) {
        if (state === 'generating' && curState === 'ready') return;
        var help = '';
        if (state === 'loading') {
          curState = 'loading';
          setStateClass('is-loading');
          if (typeof progress === 'number') curPct = progress;
          var timing = (global.SlmService.getLoadTiming && global.SlmService.getLoadTiming()) || {};
          curStartedAt = (meta && meta.loadStartedAt) || timing.loadStartedAt || curStartedAt || Date.now();
          paintLoadingText();
          if (!loadTimer) {
            loadTimer = setInterval(function () {
              if (curState !== 'loading') { stopLoadTimer(); return; }
              paintLoadingText();
            }, 500);
          }
          return;
        }
        stopLoadTimer();
        curStartedAt = 0;
        curPct = null;
        if (state === 'ready' || state === 'generating') {
          curState = 'ready';
          setStateClass('is-ready');
          if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
          var t2 = (global.SlmService.getLoadTiming && global.SlmService.getLoadTiming()) || {};
          var durMs = (meta && meta.loadDurationMs) || t2.lastLoadDurationMs || 0;
          help = tr('slmStatusReady', 'AI Ready') + (durMs > 0 ? (' (' + (durMs / 1000).toFixed(1) + 's)') : '');
        } else {
          curState = 'idle';
          setStateClass('is-idle');
          if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
          help = tr('aisStatusIdle', 'AI Not Loaded');
        }
        if (btn.getAttribute('data-hover-help') !== help) {
          btn.setAttribute('data-hover-help', help);
          btn.setAttribute('aria-label', help);
        }
      }
      if (global.SlmService.isReady && global.SlmService.isReady()) paint('ready');
      else if (global.SlmService.isLoading && global.SlmService.isLoading()) paint('loading');
      else paint('idle');
      if (typeof global.SlmService.onStatusChange === 'function') {
        global.SlmService.onStatusChange(function (evt) {
          if (!evt) return;
          var st = evt.state || evt.status;
          if (st === 'loading') paint('loading', evt.progress, evt);
          else if (st === 'ready' || st === 'generating') paint(st, null, evt);
          else if (st === 'idle' || st === 'error') paint('idle');
        });
      }
    })();
    on('headerSyncBtn', function () { global.openModalAndSync(); });
    on('headerWindowHelperBtn', function () { if (global.WindowHelper) global.WindowHelper.open(); });
    on('headerUnitExplorerBtn', function () { if (typeof global.openUnitExplorerModal === 'function') global.openUnitExplorerModal(); });
    on('headerMoreBtn', function (e) { e.stopPropagation(); global.toggleHeaderMoreMenu(e); });
    on('headerSetupWizardBtn', function () { global.closeHeaderMoreMenu(); global.openModal('pages/setup-wizard.html'); });
    on('headerConfigBtn', function () { global.closeHeaderMoreMenu(); global.openApp('pages/general-config.html'); });
    on('headerShortcutsBtn', function () {
      global.closeHeaderMoreMenu();
      if (typeof global.ShortcutsModal !== 'undefined') global.ShortcutsModal.open({ title: tr('skmTitle', 'Shortcuts'), rows: [], noShortcutsText: tr('skmNone', 'None') });
    });
    on('headerHowToBtn', function () { global.closeHeaderMoreMenu(); global.openApp('how-to.html'); });
    on('launcherTutBtn', function () { global.closeHeaderMoreMenu(); global.startLauncherTutorial(); });
    on('headerAboutBtn', function () { global.closeHeaderMoreMenu(); global.openModal('pages/about.html'); });
    on('sbTagOpenModalBtn', function (e) { e.stopPropagation(); if (typeof global.openUnitExplorerModal === 'function') global.openUnitExplorerModal(); });
    on('unitExplorerModalClose', function () { if (typeof global.closeUnitExplorerModal === 'function') global.closeUnitExplorerModal(); });
    on('launcherModalClose', function () { global.closeModal(); });

    var lm = document.getElementById('launcherModal');
    if (lm) lm.addEventListener('click', function (e) { if (e.target === lm) global.closeModal(); });

    on('addSectionBtn', function () {
      var groups = global.resolveGroups();
      groups.push({ id: global.genGroupId(), label: tr('sectionNewLabel', 'New Section'), cardIds: [], collapsed: false });
      global.saveGroups(groups);
      global.renderSections();
      requestAnimationFrame(function () {
        var sections = document.querySelectorAll('.app-section');
        var last = sections[sections.length - 1];
        var titleEl = last && last.querySelector('.section-title');
        if (titleEl) {
          titleEl.focus();
          var range = document.createRange();
          range.selectNodeContents(titleEl);
          var sel = global.getSelection();
          if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        }
      });
    });

    var countInput = document.getElementById('sbCountInput');
    if (countInput) {
      countInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); global.sbApplyCount(this.value); }
        if (e.key === 'Escape') global.sbHideCountPopup();
      });
      countInput.addEventListener('blur', function () {
        var cp = document.getElementById('sbCountPopup');
        if (cp && !cp.hidden) global.sbApplyCount(this.value);
      });
    }

    document.addEventListener('mousedown', function (e) {
      var popup = document.getElementById('cfgPopup');
      if (popup && !popup.hidden && !popup.contains(e.target) && !e.target.closest('.card-gear-btn')) {
        global.closePopup();
      }
      var sbPopup = document.getElementById('sbCountPopup');
      var sbBtn = typeof global.getSbCountBtn === 'function' ? global.getSbCountBtn() : null;
      if (sbPopup && !sbPopup.hidden && !sbPopup.contains(e.target) && e.target !== sbBtn) {
        global.sbApplyCount(document.getElementById('sbCountInput').value);
      }
      var moreWrap = document.getElementById('headerMoreWrap');
      if (moreWrap && !moreWrap.contains(e.target)) global.closeHeaderMoreMenu();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        global.closePopup();
        global.closeModal();
        if (typeof global.closeRecentFilesModal === 'function') global.closeRecentFilesModal();
        global.sbHideCountPopup();
        global.closeFirstRunModal(true);
        global.closeHeaderMoreMenu();
        if (global.LauncherCustomize) global.LauncherCustomize.close();
      }
    });

    global.addEventListener('message', function (e) {
      if (e.data === 'cmt-close-modal') global.closeModal();
      if (e.data && e.data.type === 'cmt-open-app' && e.data.pageFile) global.openApp(e.data.pageFile);
      if (e.data && e.data.type === 'cmt-setup-progress-changed') global.updateLauncherWizardBadge(e.data.done, e.data.total);
      if (e.data && e.data.type === 'cmt-lang-changed') {
        if (typeof global.applyTranslations === 'function') global.applyTranslations();
        global.applyTitle();
        global.sbUpdateHeaderDate();
      }
      if (e.data && e.data.type === 'cmt-sync-complete') global.refreshLauncherAfterSync({ showToast: true });
    });

    global.addEventListener('storage', function (e) {
      if (e.key === 'cmt-general-config' || e.key === 'cmt-lang-launcher') {
        global.applyTitle();
        if (typeof global.applyTranslations === 'function') global.applyTranslations();
        if (global.LauncherCalendar) global.LauncherCalendar.render();
      }
      if (e.key === 'cmt-launcher-groups') global.renderSections();
    });

    global.addEventListener('focus', function () { global.flushInactiveTasks(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) global.flushInactiveTasks();
    });
  });
})(window);
