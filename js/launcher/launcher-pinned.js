/**
 * js/launcher/launcher-pinned.js
 * Upgraded Sidebar Pinned Items: drag-and-drop reordering, custom alias/group/color,
 * new pin types (class, app, lesson, test, refbook, url, tag), quick-pin modal,
 * and missing-target health indicator.
 */
(function (global) {
  'use strict';

  var _dragKey = null;
  var _missingKeys = new Set();

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getPinCfg() {
    if (global.LauncherConfig) return global.LauncherConfig.get().pinned || {};
    return {};
  }

  function getTagMeta(item) {
    var map = {
      mindmap: { key: 'sbTagConstellation', fb: 'Mindmap', cls: 'sb-tag-mindmap' },
      doc: { key: 'sbTagDocument', fb: 'Document', cls: 'sb-tag-doc' },
      schedule: { key: 'sbTagSchedule', fb: 'Schedule', cls: 'sb-tag-schedule' },
      classplan: { key: 'sbTagClassPlan', fb: 'Class Plan', cls: 'sb-tag-classplan' },
      'planner-entry': { key: 'sbTagPlannerEntry', fb: 'Planner Entry', cls: 'sb-tag-plannerentry' },
      todo: { key: 'sbTagTodo', fb: 'To-do', cls: 'sb-tag-todo' },
      folder: { key: 'sbTagFolder', fb: 'Folder', cls: 'sb-tag-folder' },
      class: { key: 'sbTagClass', fb: 'Class', cls: 'sb-tag-class' },
      app: { key: 'sbTagApp', fb: 'Tool', cls: 'sb-tag-app' },
      lesson: { key: 'sbTagLesson', fb: 'Lesson', cls: 'sb-tag-lesson' },
      test: { key: 'sbTagTest', fb: 'Test', cls: 'sb-tag-test' },
      refbook: { key: 'sbTagRefbook', fb: 'Book', cls: 'sb-tag-refbook' },
      url: { key: 'sbTagLink', fb: 'Link', cls: 'sb-tag-link' },
      tag: { key: 'sbTagUnit', fb: 'Unit / Tag', cls: 'sb-tag-unit' }
    };
    var info = map[item.type] || { key: '', fb: 'Pinned', cls: 'sb-tag-other' };
    return {
      label: info.key ? tr(info.key, info.fb) : info.fb,
      cls: info.cls
    };
  }

  function openPinnedItem(item) {
    if (!item) return;
    if (item.type === 'url' && item.url) {
      if (global.Desktop && typeof global.Desktop.openExternal === 'function') {
        global.Desktop.openExternal(item.url);
      } else if (global.electronApi && typeof global.electronApi.openExternal === 'function') {
        global.electronApi.openExternal(item.url);
      } else {
        global.open(item.url, '_blank', 'noopener');
      }
      return;
    }
    if (item.type === 'tag' && item.tag) {
      if (typeof global.openUnitExplorerModal === 'function') {
        global.openUnitExplorerModal(item.tag);
      }
      return;
    }
    if (!global.Desktop || !global.Desktop.isElectron()) {
      if (item.type === 'app' && item.pageFile) global.location.href = item.pageFile;
      return;
    }
    var Desktop = global.Desktop;
    if (item.type === 'mindmap') {
      var fn = (item.relativePath || '').split('/').pop();
      Desktop.openTool('board.html', global.withBoardCardConfig({
        query: { openSession: '1', openTarget: item.target || 'mindmaps', openFilename: fn, openRelPath: item.relativePath }
      }));
    } else if (item.type === 'doc') {
      Desktop.openTool('document-editor.html', {
        query: { editTarget: item.target || 'docEditorDocs', editRelPath: item.relativePath }
      });
    } else if (item.type === 'schedule') {
      Desktop.openTool('schedule-maker.html', {
        query: { openSchedule: (item.relativePath || '').split('/').pop() }
      });
    } else if (item.type === 'classplan') {
      Desktop.openTool('class-plan.html', { query: { classId: item.classId, planId: item.planId } });
    } else if (item.type === 'planner-entry') {
      Desktop.openTool('planner.html', { query: { navDate: item.date, navClassId: item.classId, navTime: item.time } });
    } else if (item.type === 'todo') {
      Desktop.openTool('planner.html', { query: { openTodo: item.id } });
    } else if (item.type === 'folder') {
      Desktop.openTool('file-manager.html', { query: { openTarget: item.target || 'user', openRelPath: item.relativePath } });
    } else if (item.type === 'class') {
      var tool = item.defaultTool || 'class-management.html';
      Desktop.openTool(tool, { query: { classId: item.classId, className: item.title } });
    } else if (item.type === 'app') {
      if (item.modal && typeof global.openModal === 'function') {
        global.openModal(item.pageFile);
      } else {
        var cfg = typeof global.getCardConfig === 'function' ? global.getCardConfig(item.appId) : {};
        global.openApp(item.pageFile, cfg);
      }
    } else if (item.type === 'lesson') {
      Desktop.openTool('lesson-creator.html', { query: { openLesson: item.relativePath || item.id || '' } });
    } else if (item.type === 'test') {
      Desktop.openTool('test-creator.html', { query: { openTest: item.relativePath || item.id || '' } });
    } else if (item.type === 'refbook') {
      Desktop.openTool('reference-builder.html', { query: { openBook: item.relativePath || item.id || '' } });
    }
  }

  async function verifyMissingTargets(pins) {
    if (!global.Desktop || !global.Desktop.isElectron() || typeof global.Desktop.readByPath !== 'function') return;
    var fileTypes = { mindmap: 'mindmaps', doc: 'docEditorDocs', schedule: 'user', lesson: 'lessons', test: 'tests', refbook: 'user' };
    var nextMissing = new Set();
    var checks = pins.map(async function (item) {
      if (!fileTypes[item.type] || !item.relativePath) return;
      var target = item.target || fileTypes[item.type];
      var rel = item.relativePath;
      if (item.type === 'schedule' && rel.indexOf('schedules/') !== 0) rel = 'schedules/' + rel;
      try {
        var res = await global.Desktop.readByPath(target, rel);
        if (!res || (!res.ok && !res.content && res.error)) {
          nextMissing.add(global.Pins.pinKey(item));
        }
      } catch (_) {}
    });
    await Promise.all(checks);
    _missingKeys = nextMissing;
    var list = document.getElementById('sbPinnedList');
    if (!list) return;
    list.querySelectorAll('.sb-item[data-pin-key]').forEach(function (el) {
      var k = el.dataset.pinKey;
      el.classList.toggle('sb-pin-missing', _missingKeys.has(k));
    });
  }

  function showEditPinDialog(item) {
    var overlay = document.getElementById('sbPinEditModal');
    if (!overlay) return;
    var titleIn = document.getElementById('sbPinEditTitle');
    var groupIn = document.getElementById('sbPinEditGroup');
    var noteIn = document.getElementById('sbPinEditNote');
    var colorIn = document.getElementById('sbPinEditColor');
    if (titleIn) titleIn.value = item.customTitle || item.title || '';
    if (groupIn) groupIn.value = item.group || '';
    if (noteIn) noteIn.value = item.note || '';
    if (colorIn) colorIn.value = item.color || '';

    overlay.classList.add('open');
    if (titleIn) { titleIn.focus(); titleIn.select(); }

    var saveBtn = document.getElementById('sbPinEditSaveBtn');
    if (saveBtn) {
      saveBtn.onclick = async function () {
        var patch = {
          customTitle: titleIn ? titleIn.value.trim() : '',
          group: groupIn ? groupIn.value.trim() : '',
          note: noteIn ? noteIn.value.trim() : '',
          color: colorIn ? colorIn.value : ''
        };
        await global.Pins.updatePin(item, patch);
        overlay.classList.remove('open');
        sbLoadPinned(true);
      };
    }
  }

  async function openQuickPinModal() {
    var overlay = document.getElementById('sbQuickPinModal');
    if (!overlay) return;
    var classSel = document.getElementById('sbQuickPinClassSelect');
    var appSel = document.getElementById('sbQuickPinAppSelect');
    var urlTitle = document.getElementById('sbQuickPinUrlTitle');
    var urlInput = document.getElementById('sbQuickPinUrlInput');

    if (classSel) {
      classSel.innerHTML = '<option value="">' + escHtml(tr('sbQuickPinSelectClass', 'Select a class…')) + '</option>';
      if (global.Desktop && global.Desktop.isElectron()) {
        try {
          var cgr = await global.Desktop.readByPath('user', 'class-groups.js');
          if (cgr && cgr.content && typeof global.rfParseClassGroups === 'function') {
            var meta = global.rfParseClassGroups(cgr.content);
            Object.keys(meta).forEach(function (cid) {
              var m = meta[cid];
              if (m && !m.archived) {
                var opt = document.createElement('option');
                opt.value = cid;
                opt.textContent = m.name || cid;
                classSel.appendChild(opt);
              }
            });
          }
        } catch (_) {}
      }
    }

    if (appSel && Array.isArray(global.APPS)) {
      appSel.innerHTML = '<option value="">' + escHtml(tr('sbQuickPinSelectTool', 'Select a tool…')) + '</option>';
      global.APPS.forEach(function (a) {
        var opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = (typeof global.t === 'function' ? global.t('app_' + a.id + '_title', a.title) : null) || a.title;
        appSel.appendChild(opt);
      });
    }

    if (urlTitle) urlTitle.value = '';
    if (urlInput) urlInput.value = '';
    overlay.classList.add('open');
  }

  function initPinModals() {
    var quickModal = document.getElementById('sbQuickPinModal');
    var quickClose = document.getElementById('sbQuickPinClose');
    if (quickClose && quickModal) {
      quickClose.addEventListener('click', function () { quickModal.classList.remove('open'); });
      quickModal.addEventListener('click', function (e) { if (e.target === quickModal) quickModal.classList.remove('open'); });
    }

    var pinClassBtn = document.getElementById('sbQuickPinClassBtn');
    if (pinClassBtn) {
      pinClassBtn.addEventListener('click', async function () {
        var sel = document.getElementById('sbQuickPinClassSelect');
        var toolSel = document.getElementById('sbQuickPinClassTool');
        if (!sel || !sel.value || !global.Pins) return;
        var label = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : sel.value;
        await global.Pins.pinItem({
          type: 'class',
          classId: sel.value,
          title: label,
          defaultTool: toolSel ? toolSel.value : 'class-management.html'
        });
        if (quickModal) quickModal.classList.remove('open');
        sbLoadPinned(true);
      });
    }

    var pinAppBtn = document.getElementById('sbQuickPinAppBtn');
    if (pinAppBtn) {
      pinAppBtn.addEventListener('click', async function () {
        var sel = document.getElementById('sbQuickPinAppSelect');
        if (!sel || !sel.value || !global.Pins || !Array.isArray(global.APPS)) return;
        var app = global.APPS.find(function (a) { return a.id === sel.value; });
        if (!app) return;
        var title = (typeof global.t === 'function' ? global.t('app_' + app.id + '_title', app.title) : null) || app.title;
        await global.Pins.pinItem({
          type: 'app',
          appId: app.id,
          pageFile: app.pageFile,
          title: title,
          modal: !!app.modal
        });
        if (quickModal) quickModal.classList.remove('open');
        sbLoadPinned(true);
      });
    }

    var pinUrlBtn = document.getElementById('sbQuickPinUrlBtn');
    if (pinUrlBtn) {
      pinUrlBtn.addEventListener('click', async function () {
        var titleIn = document.getElementById('sbQuickPinUrlTitle');
        var urlIn = document.getElementById('sbQuickPinUrlInput');
        var url = urlIn ? urlIn.value.trim() : '';
        if (!url || !global.Pins) return;
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        var title = (titleIn && titleIn.value.trim()) || url.replace(/^https?:\/\//i, '').split('/')[0];
        await global.Pins.pinItem({ type: 'url', url: url, title: title });
        if (quickModal) quickModal.classList.remove('open');
        sbLoadPinned(true);
      });
    }

    var editModal = document.getElementById('sbPinEditModal');
    var editClose = document.getElementById('sbPinEditClose');
    if (editClose && editModal) {
      editClose.addEventListener('click', function () { editModal.classList.remove('open'); });
      editModal.addEventListener('click', function (e) { if (e.target === editModal) editModal.classList.remove('open'); });
    }

    var addBtn = document.getElementById('sbPinnedAddBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        openQuickPinModal();
      });
    }
  }

  function buildPinnedItemEl(item, idx, total) {
    var el = document.createElement('div');
    el.className = 'sb-item sb-pinned-item';
    el.draggable = true;
    updatePinnedItemEl(el, item, idx, total);
    return el;
  }

  function updatePinnedItemEl(el, item, idx, total) {
    var key = global.Pins.pinKey(item);
    el.dataset.pinKey = key;
    el.dataset.pinIndex = String(idx);
    el.classList.toggle('sb-pin-missing', _missingKeys.has(key));
    if (item.color) {
      el.style.borderLeftStyle = 'solid';
      el.style.borderLeftWidth = '4px';
      el.style.borderLeftColor = item.color;
    } else {
      el.style.borderLeftStyle = '';
      el.style.borderLeftWidth = '';
      el.style.borderLeftColor = '';
    }

    var cfg = getPinCfg();
    var showTags = cfg.showTags !== false;
    var tag = getTagMeta(item);
    var displayTitle = (item.customTitle && item.customTitle.trim()) || item.title || '';
    var groupHtml = item.group ? '<span class="sb-pin-group-pill">' + escHtml(item.group) + '</span>' : '';
    var warnHtml = _missingKeys.has(key)
      ? '<span class="sb-pin-warn" title="' + escHtml(tr('sbPinMissingHint', 'Target file not found')) + '"><img src="assets/icons/warning.svg" class="btn-icon-xs" alt="" /></span>'
      : '';
    var noteHtml = item.note ? '<div class="sb-meta">' + escHtml(item.note) + '</div>' : '';

    el.innerHTML =
      '<div class="sb-item-top">' +
        '<span class="sb-pin-drag" title="' + escHtml(tr('sectionDragHandleTitle', 'Drag to reorder')) + '"><img src="assets/icons/grip.svg" class="btn-icon-xs" alt="" /></span>' +
        (showTags ? '<span class="sb-tag ' + tag.cls + '">' + escHtml(tag.label) + '</span>' : '') +
        groupHtml +
        warnHtml +
        '<button class="sb-unpin-btn" title="' + escHtml(tr('ctxUnpinItem', 'Unpin from sidebar')) + '"><img src="assets/icons/close.svg" class="sb-unpin-icon-img" alt="" /></button>' +
      '</div>' +
      '<div class="sb-name" title="' + escHtml(displayTitle) + '">' + escHtml(displayTitle) + '</div>' +
      noteHtml;

    el.ondragstart = function (e) {
      _dragKey = key;
      el.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', key);
      }
    };
    el.ondragend = function () {
      _dragKey = null;
      el.classList.remove('is-dragging');
    };
    el.ondragover = function (e) {
      if (!_dragKey || _dragKey === key) return;
      e.preventDefault();
      el.classList.add('sb-pin-drop-over');
    };
    el.ondragleave = function () {
      el.classList.remove('sb-pin-drop-over');
    };
    el.ondrop = async function (e) {
      e.preventDefault();
      el.classList.remove('sb-pin-drop-over');
      if (!_dragKey || _dragKey === key) return;
      var pins = await global.Pins.getPins();
      var fromIdx = pins.findIndex(function (p) { return global.Pins.pinKey(p) === _dragKey; });
      var toIdx = pins.findIndex(function (p) { return global.Pins.pinKey(p) === key; });
      if (fromIdx !== -1 && toIdx !== -1) {
        await global.Pins.movePin(fromIdx, toIdx);
        sbLoadPinned(true);
      }
    };

    var unpinBtn = el.querySelector('.sb-unpin-btn');
    if (unpinBtn) {
      unpinBtn.onclick = async function (e) {
        e.stopPropagation();
        await global.Pins.unpinItem(item);
        sbLoadPinned(true);
      };
    }

    el.onclick = function () { openPinnedItem(item); };

    el.oncontextmenu = function (e) {
      e.preventDefault();
      e.stopPropagation();
      var showFn = global.showCtx;
      if (!showFn) return;
      var menuItems = [];
      var pTarget = null;
      var pRelPath = null;
      var isDir = false;

      if (item.type === 'mindmap') {
        pTarget = item.target || 'mindmaps';
        pRelPath = item.relativePath;
        menuItems.push({
          label: tr('rfOpenInBoard', 'Open in Board'),
          action: function () { openPinnedItem(item); }
        });
        menuItems.push({
          label: tr('rfOpenInNewWindow', 'Open in New Window'),
          action: function () {
            global.Desktop.openTool('board.html', global.withBoardCardConfig({
              query: { openSession: '1', openTarget: pTarget, openFilename: pRelPath.split('/').pop(), openRelPath: pRelPath },
              forceNewWindow: true
            }));
          }
        });
      } else if (item.type === 'doc') {
        pTarget = item.target || 'docEditorDocs';
        pRelPath = item.relativePath;
        menuItems.push({ label: tr('sbOpenInDocEditor', 'Open in Doc Editor'), action: function () { openPinnedItem(item); } });
      } else if (item.type === 'schedule') {
        pTarget = 'user';
        pRelPath = (item.relativePath || '').startsWith('schedules/') ? item.relativePath : ('schedules/' + item.relativePath);
        menuItems.push({ label: tr('sbOpenInScheduleMaker', 'Open in Schedule Maker'), action: function () { openPinnedItem(item); } });
      } else if (item.type === 'folder') {
        isDir = true;
        pTarget = item.target || 'user';
        pRelPath = item.relativePath;
        menuItems.push({ label: tr('fmOpenInFileManager', 'Open in File Manager'), action: function () { openPinnedItem(item); } });
      } else if (item.type === 'class') {
        [
          { label: tr('app_classManagement_title', 'Class Management'), tool: 'class-management.html' },
          { label: tr('app_gradeSheet_title', 'Grade Sheet'), tool: 'grade-sheet.html' },
          { label: tr('app_participationTracker_title', 'Participation Tracker'), tool: 'participation-tracker.html' },
          { label: tr('app_classPlan_title', 'Class Plan'), tool: 'class-plan.html' }
        ].forEach(function (act) {
          menuItems.push({
            label: act.label,
            action: function () {
              if (global.Desktop && global.Desktop.isElectron()) {
                global.Desktop.openTool(act.tool, { query: { classId: item.classId, className: item.title } });
              }
            }
          });
        });
        menuItems.push('-');
      }

      if (pTarget && pRelPath && global.Desktop && global.Desktop.isElectron()) {
        menuItems.push({
          label: isDir ? tr('fmOpenFolderInSystem', 'Open folder in system') : tr('fmOpenInSystem', 'Open file in system'),
          action: async function () {
            var res = await global.Desktop.openNative(pTarget, pRelPath);
            if (res && !res.ok && typeof global.showToast === 'function') {
              global.showToast(tr('fmOpenNativeFailed', 'Could not open file.'), true);
            }
          }
        });
        menuItems.push({
          label: tr('fmOpenLocation', 'Open location'),
          action: function () { global.Desktop.showInFolder(pTarget, pRelPath); }
        });
        menuItems.push('-');
      }

      menuItems.push({
        label: tr('sbPinEdit', 'Edit pin…'),
        action: function () { showEditPinDialog(item); }
      });
      if (idx > 0) {
        menuItems.push({
          label: tr('sbPinMoveUp', 'Move up'),
          action: async function () { await global.Pins.movePin(idx, idx - 1); sbLoadPinned(true); }
        });
      }
      if (idx < total - 1) {
        menuItems.push({
          label: tr('sbPinMoveDown', 'Move down'),
          action: async function () { await global.Pins.movePin(idx, idx + 1); sbLoadPinned(true); }
        });
      }
      menuItems.push('-');
      menuItems.push({
        label: tr('ctxUnpinItem', 'Unpin from sidebar'),
        danger: true,
        action: async function () {
          await global.Pins.unpinItem(item);
          sbLoadPinned(true);
        }
      });

      showFn(e.clientX, e.clientY, menuItems);
    };
  }

  async function sbLoadPinned(silent) {
    var list = document.getElementById('sbPinnedList');
    if (!list) return;
    var hasItems = !!list.querySelector('.sb-item');
    if (!silent && !hasItems) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbLoading', 'Loading…')) + '</div>';
    }

    var pins = [];
    try {
      if (global.Pins) pins = await global.Pins.getPins();
    } catch (e) { console.error(e); }

    if (!pins.length) {
      list.innerHTML = '<div class="sb-empty" data-i18n="sbNoPinnedItems">' + escHtml(tr('sbNoPinnedItems', 'No pinned items')) + '</div>';
      return;
    }

    var cfg = getPinCfg();
    var filterType = cfg.filterType || 'all';
    var filtered = filterType === 'all' ? pins : pins.filter(function (p) { return p.type === filterType; });

    if (!filtered.length) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbNoPinnedItems', 'No pinned items')) + '</div>';
      return;
    }

    if (global.DomSync && typeof global.DomSync.patchListByKey === 'function') {
      global.DomSync.patchListByKey(
        list,
        filtered,
        function (item) { return global.Pins.pinKey(item); },
        function (item, i) { return buildPinnedItemEl(item, i, filtered.length); },
        function (el, item, i) { updatePinnedItemEl(el, item, i, filtered.length); }
      );
    } else {
      var fragment = document.createDocumentFragment();
      filtered.forEach(function (item, i) { fragment.appendChild(buildPinnedItemEl(item, i, filtered.length)); });
      list.replaceChildren(fragment);
    }

    verifyMissingTargets(pins);
  }

  global.sbLoadPinned = sbLoadPinned;
  global.initLauncherPinned = initPinModals;
  global.openQuickPinModal = openQuickPinModal;
})(window);
