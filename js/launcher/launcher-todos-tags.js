/**
 * js/launcher/launcher-todos-tags.js
 * Sidebar To-Dos (inline quick-add, filters, hover quick-pin) & Unit/Tag Explorer summary.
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

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sbOpenPlanner() {
    if (global.Desktop && global.Desktop.isElectron()) global.Desktop.openTool('planner.html');
  }

  async function sbReadTodosFile() {
    if (!global.Desktop || !global.Desktop.isElectron()) return [];
    try {
      if (typeof global.Desktop.readJson === 'function') {
        var rJson = await global.Desktop.readJson('user', 'todos.json');
        if (rJson && rJson.ok && Array.isArray(rJson.data)) return rJson.data;
      }
      var r = await global.Desktop.readByPath('user', 'todos.js');
      if (r && r.content) {
        var m = r.content.match(/TODOS\s*=\s*(\[[\s\S]*\])\s*;/);
        if (m) return JSON.parse(m[1]);
      }
    } catch (e) {}
    return [];
  }

  async function sbSaveTodosFile(todos) {
    if (!global.Desktop || !global.Desktop.isElectron()) return;
    if (typeof global.Desktop.saveJson === 'function') {
      await global.Desktop.saveJson('user', 'todos.json', todos);
    } else {
      await global.Desktop.saveText('user', 'todos.js', 'window.TODOS = ' + JSON.stringify(todos, null, 2) + ';\n');
    }
    if (global.Desktop.reloadPlannerReminders) global.Desktop.reloadPlannerReminders();
  }

  async function sbMarkTodoDone(todoId) {
    if (!todoId || !global.Desktop || !global.Desktop.isElectron()) return;
    try {
      var todos = await sbReadTodosFile();
      var td = todos.find(function (x) { return x.id === todoId; });
      if (!td) return;
      td.archivedAt = Date.now();
      await sbSaveTodosFile(todos);
      if (typeof global.showToast === 'function') {
        global.showToast(tr('sbTodoMarkedDone', 'To-do marked as done'));
      }
      sbLoadTodos(true);
    } catch (e) {
      if (typeof global.showToast === 'function') global.showToast('Error saving to-do', true);
    }
  }

  async function sbToggleSubtodoDone(todoId, subId) {
    if (!todoId || !subId || !global.Desktop || !global.Desktop.isElectron()) return;
    try {
      var todos = await sbReadTodosFile();
      var td = todos.find(function (x) { return x.id === todoId; });
      if (!td || !Array.isArray(td.subtodos)) return;
      var st = td.subtodos.find(function (s) { return s.id === subId; });
      if (!st) return;
      st.done = !st.done;
      await sbSaveTodosFile(todos);
    } catch (e) {}
  }

  async function sbCreateQuickTodo(text, dueDate, classId) {
    var clean = String(text || '').trim();
    if (!clean) return false;
    if (!global.Desktop || !global.Desktop.isElectron()) return false;
    var todos = await sbReadTodosFile();
    var id = (global.crypto && typeof global.crypto.randomUUID === 'function')
      ? global.crypto.randomUUID()
      : ('td-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    var newTodo = {
      id: id,
      text: clean,
      dueDate: dueDate || '',
      classId: classId || '',
      classIds: classId ? [classId] : [],
      subtodos: [],
      createdAt: Date.now()
    };
    todos.unshift(newTodo);
    await sbSaveTodosFile(todos);
    if (typeof global.showToast === 'function') {
      global.showToast(tr('sbTodoAddedToast', 'To-do added'));
    }
    await sbLoadTodos(true);
    return true;
  }

  async function sbLoadTodos(silent) {
    var list = document.getElementById('sbTodoList');
    if (!list) return;
    var hasItems = !!list.querySelector('.sb-item');
    if (!silent && !hasItems) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbLoading', 'Loading…')) + '</div>';
    }
    if (!global.Desktop || !global.Desktop.isElectron()) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var cfg = (global.LauncherConfig && global.LauncherConfig.get().todos) || { count: 10, filter: 'all' };
    var todos = await sbReadTodosFile();
    var today = new Date().toISOString().slice(0, 10);
    var active = todos.filter(function (td) { return !td.archivedAt; });

    if (cfg.filter === 'urgent') {
      active = active.filter(function (td) { return td.dueDate && td.dueDate <= today; });
    }

    active.sort(function (a, b) {
      var aOver = a.dueDate && a.dueDate < today;
      var bOver = b.dueDate && b.dueDate < today;
      if (aOver !== bOver) return aOver ? -1 : 1;
      if (a.dueDate && b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    if (!active.length) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbTodoEmpty', 'No to-dos yet')) + '</div>';
      return;
    }

    var pinnedKeys = new Set();
    if (global.Pins) {
      try {
        var pins = await global.Pins.getPins();
        pins.forEach(function (p) { if (p.type === 'todo' && p.id) pinnedKeys.add(p.id); });
      } catch (_) {}
    }

    var limit = Math.max(1, Math.min(30, parseInt(cfg.count, 10) || 10));
    var fragment = document.createDocumentFragment();
    active.slice(0, limit).forEach(function (td) {
      var overdue = td.dueDate && td.dueDate < today;
      var item = document.createElement('div');
      item.className = 'sb-item sb-todo-item' + (overdue ? ' sb-todo-overdue' : '');
      var dateLbl = td.dueDate && typeof global.sbFormatDate === 'function' ? global.sbFormatDate(td.dueDate) : (td.dueDate || '');
      var cids = Array.isArray(td.classIds) && td.classIds.length ? td.classIds : (td.classId ? [td.classId] : []);
      var clsNames = cids.map(function (cid) {
        return typeof global.sbResolveClassTitle === 'function' ? global.sbResolveClassTitle(cid) : '';
      }).filter(Boolean);
      var clsName = clsNames.join(', ');
      var subs = Array.isArray(td.subtodos) ? td.subtodos : [];
      var subsHtml = '';
      if (subs.length) {
        subsHtml = '<div class="sb-subtodos">' +
          subs.map(function (st) {
            return '<div class="sb-std-row">' +
              '<span class="sb-std-check' + (st.done ? ' sb-std-checked' : '') + '" data-sub-id="' + escHtml(st.id || '') + '" role="checkbox" aria-checked="' + (st.done ? 'true' : 'false') + '"></span>' +
              '<span class="sb-std-text' + (st.done ? ' sb-std-done' : '') + '">' + escHtml(st.text || '') + '</span>' +
              '</div>';
          }).join('') +
          '</div>';
      }
      var markDoneLbl = tr('sbMarkTodoDone', 'Mark as done');
      var isPinned = pinnedKeys.has(td.id);

      item.innerHTML =
        '<div class="sb-item-top">' +
          (overdue ? '<span class="sb-tag sb-tag-test">' + escHtml(tr('td_overdue', 'Overdue')) + '</span>' : '') +
          (dateLbl ? '<span class="sb-date">' + escHtml(dateLbl) + '</span>' : '') +
          '<button type="button" class="sb-quick-pin-btn' + (isPinned ? ' is-pinned' : '') + '" title="' + escHtml(isPinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar')) + '"><img src="assets/icons/pin.svg" class="btn-icon-xs" alt="" /></button>' +
        '</div>' +
        '<div class="sb-todo-row">' +
          '<span class="sb-check" role="checkbox" aria-checked="false" tabindex="0" title="' + escHtml(markDoneLbl) + '"></span>' +
          '<div class="sb-name" title="' + escHtml(td.text || '') + '">' + escHtml(td.text || '—') + '</div>' +
        '</div>' +
        subsHtml +
        (clsName ? '<div class="sb-meta">' + escHtml(clsName) + '</div>' : '');

      var qPin = item.querySelector('.sb-quick-pin-btn');
      if (qPin && global.Pins) {
        qPin.addEventListener('click', async function (e) {
          e.stopPropagation();
          var pinInfo = { type: 'todo', id: td.id };
          var already = await global.Pins.isPinned(pinInfo);
          if (already) {
            await global.Pins.unpinItem(pinInfo);
            qPin.classList.remove('is-pinned');
          } else {
            var displayTitle = (td.text || 'To-do').trim();
            if (clsName) displayTitle = '[' + clsName + '] ' + displayTitle;
            await global.Pins.pinItem(Object.assign({ title: displayTitle }, pinInfo));
            qPin.classList.add('is-pinned');
          }
          if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
        });
      }

      var checkEl = item.querySelector('.sb-check');
      if (checkEl) {
        var triggerDone = function (e) {
          e.stopPropagation();
          if (checkEl.classList.contains('sb-checked')) return;
          checkEl.classList.add('sb-checked');
          checkEl.setAttribute('aria-checked', 'true');
          sbMarkTodoDone(td.id);
        };
        checkEl.addEventListener('click', triggerDone);
        checkEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerDone(e); }
        });
      }

      item.querySelectorAll('.sb-std-check[data-sub-id]').forEach(function (subChk) {
        subChk.addEventListener('click', function (e) {
          e.stopPropagation();
          var subId = subChk.getAttribute('data-sub-id');
          if (!subId) return;
          var nowDone = !subChk.classList.contains('sb-std-checked');
          subChk.classList.toggle('sb-std-checked', nowDone);
          subChk.setAttribute('aria-checked', nowDone ? 'true' : 'false');
          var txtEl = subChk.nextElementSibling;
          if (txtEl && txtEl.classList.contains('sb-std-text')) {
            txtEl.classList.toggle('sb-std-done', nowDone);
          }
          sbToggleSubtodoDone(td.id, subId);
        });
      });

      item.addEventListener('click', (function (todoId) {
        return function () {
          if (global.Desktop && global.Desktop.isElectron()) {
            try { localStorage.removeItem('cmt-planner-nav'); localStorage.setItem('cmt-planner-todo', todoId); } catch (e) {}
            global.Desktop.openTool('planner.html');
          }
        };
      })(td.id));

      if (typeof global.sbTodoAttachCtx === 'function') global.sbTodoAttachCtx(item, td);
      fragment.appendChild(item);
    });
    list.replaceChildren(fragment);
  }

  async function sbLoadTags(silent) {
    var list = document.getElementById('sbTagList');
    if (!list) return;
    var hasItems = !!list.querySelector('.sb-tag-row');
    if (!silent && !hasItems) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbLoading', 'Loading…')) + '</div>';
    }
    if (!global.LinksService) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var summary = await global.LinksService.getTagSummary();
    if (!summary || !summary.length) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var cfg = (global.LauncherConfig && global.LauncherConfig.get().tags) || { count: 6 };
    var limit = Math.max(1, Math.min(30, parseInt(cfg.count, 10) || 6));

    var frag = document.createDocumentFragment();
    var topTags = summary.slice(0, limit);
    topTags.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'sb-tag-row';
      row.innerHTML =
        '<span class="sb-tag-badge"><img src="assets/icons/links.svg" class="btn-icon" alt="" style="width:10px;height:10px;" /> ' + escHtml(item.tag) + '</span>' +
        '<span class="sb-tag-row-right">' +
          '<button type="button" class="sb-quick-pin-btn" title="' + escHtml(tr('ctxPinItem', 'Pin to sidebar')) + '"><img src="assets/icons/pin.svg" class="btn-icon-xs" alt="" /></button>' +
          '<span class="sb-tag-count">' + item.count + '</span>' +
        '</span>';

      var pinBtn = row.querySelector('.sb-quick-pin-btn');
      if (pinBtn && global.Pins) {
        pinBtn.addEventListener('click', async function (e) {
          e.stopPropagation();
          var pinInfo = { type: 'tag', tag: item.tag, title: item.tag };
          var already = await global.Pins.isPinned(pinInfo);
          if (already) await global.Pins.unpinItem(pinInfo);
          else await global.Pins.pinItem(pinInfo);
          if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
        });
      }

      row.addEventListener('click', function () {
        if (typeof global.openUnitExplorerModal === 'function') global.openUnitExplorerModal(item.tag);
      });
      frag.appendChild(row);
    });

    if (summary.length > limit) {
      var allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'sb-tag-view-all';
      allBtn.textContent = tr('sbViewAllTags', 'View All Tags ({n})').replace('{n}', summary.length);
      allBtn.addEventListener('click', function () {
        if (typeof global.openUnitExplorerModal === 'function') global.openUnitExplorerModal();
      });
      frag.appendChild(allBtn);
    }

    list.replaceChildren(frag);
  }

  function initTodosControls() {
    var addBtn = document.getElementById('sbTodoAddBtn');
    var wrap = document.getElementById('sbTodoQuickAddWrap');
    var input = document.getElementById('sbTodoQuickInput');
    var dueIn = document.getElementById('sbTodoQuickDue');
    var saveBtn = document.getElementById('sbTodoQuickSaveBtn');
    var filterBtn = document.getElementById('sbTodoFilterBtn');

    if (addBtn && wrap) {
      addBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        wrap.hidden = !wrap.hidden;
        if (!wrap.hidden && input) {
          input.focus();
        }
      });
    }

    if (saveBtn && input) {
      var submit = async function () {
        var ok = await sbCreateQuickTodo(input.value, dueIn ? dueIn.value : '', '');
        if (ok) {
          input.value = '';
          if (dueIn) dueIn.value = '';
          if (wrap) wrap.hidden = true;
        }
      };
      saveBtn.addEventListener('click', submit);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
        if (e.key === 'Escape' && wrap) { wrap.hidden = true; }
      });
    }

    if (filterBtn) {
      var syncFilterBtn = function () {
        var cur = (global.LauncherConfig && global.LauncherConfig.get().todos && global.LauncherConfig.get().todos.filter) || 'all';
        filterBtn.classList.toggle('active', cur === 'urgent');
      };
      syncFilterBtn();
      filterBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var cur = (global.LauncherConfig && global.LauncherConfig.get().todos && global.LauncherConfig.get().todos.filter) || 'all';
        var next = cur === 'urgent' ? 'all' : 'urgent';
        if (global.LauncherConfig) global.LauncherConfig.update({ todos: { filter: next } }, false);
        syncFilterBtn();
        sbLoadTodos(true);
      });
    }
  }

  global.sbOpenPlanner = sbOpenPlanner;
  global.sbReadTodosFile = sbReadTodosFile;
  global.sbSaveTodosFile = sbSaveTodosFile;
  global.sbMarkTodoDone = sbMarkTodoDone;
  global.sbToggleSubtodoDone = sbToggleSubtodoDone;
  global.sbLoadTodos = sbLoadTodos;
  global.sbLoadTags = sbLoadTags;
  global.initLauncherTodos = initTodosControls;
})(window);
