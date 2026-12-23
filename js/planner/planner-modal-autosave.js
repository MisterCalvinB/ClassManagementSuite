/* Planner — 450ms debounced autosave + Revert for entryModal, td-modal, and semModal. */
(function () {
  'use strict';

  function _clone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
  }

  function _isOverlayOpen(id) {
    var el = document.getElementById(id);
    if (!el) return false;
    if (el.classList.contains('active') || el.classList.contains('open')) return true;
    return !!(el.style.display && el.style.display !== 'none');
  }

  function _observeModal(id, onOpen, onClose) {
    var el = document.getElementById(id);
    if (!el || typeof MutationObserver === 'undefined') return;
    var wasOpen = _isOverlayOpen(id);
    var obs = new MutationObserver(function () {
      var nowOpen = _isOverlayOpen(id);
      if (nowOpen && !wasOpen) setTimeout(onOpen, 25);
      else if (!nowOpen && wasOpen) onClose();
      wasOpen = nowOpen;
    });
    obs.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  }

  function _init() {
    if (!window.ModalAutosave) return;

    // ── To-do Modal ──
    var todoLazyId = null;
    var todoCtrl = window.ModalAutosave.create({
      modalEl: 'td-modal',
      statusEl: 'pl-todo-autosave-status',
      revertBtn: 'pl-todo-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isOverlayOpen('td-modal'); },
      validateFn: function () {
        var el = document.getElementById('td-text');
        return !!(el && el.value.trim());
      },
      getSnapshot: function () {
        return {
          text: (document.getElementById('td-text') || {}).value || '',
          due: (document.getElementById('td-due') || {}).value || '',
          remType: (document.getElementById('td-reminder-type') || {}).value || 'none',
          remDt: (document.getElementById('td-reminder-dt') || {}).value || '',
          linkEntry: (document.getElementById('td-link-entry') || {}).value || '',
          linkMm: (document.getElementById('td-link-mm') || {}).value || '',
          linkGs: (document.getElementById('td-link-gs') || {}).value || ''
        };
      },
      restoreSnapshot: function (snap) {
        if (!snap) return;
        var setV = function (id, v) { var e = document.getElementById(id); if (e) e.value = v || ''; };
        setV('td-text', snap.text);
        setV('td-due', snap.due);
        setV('td-reminder-type', snap.remType);
        setV('td-reminder-dt', snap.remDt);
        setV('td-link-entry', snap.linkEntry);
        setV('td-link-mm', snap.linkMm);
        setV('td-link-gs', snap.linkGs);
        if (typeof tdToggleReminderFields === 'function') tdToggleReminderFields();
      },
      saveFn: function (ctx) {
        var ok = typeof saveTodo === 'function' ? saveTodo({ silent: true, keepOpen: true }) : false;
        if (ok !== false && ctx && ctx.isInitialCreate && typeof _editingTodoId !== 'undefined') {
          todoLazyId = _editingTodoId;
        }
        return ok !== false;
      },
      onDiscardCreated: function () {
        if (todoLazyId && Array.isArray(todos)) {
          todos = todos.filter(function (t) { return t && t.id !== todoLazyId; });
          todoLazyId = null;
          if (typeof _editingTodoId !== 'undefined') _editingTodoId = null;
          if (typeof persistTodos === 'function') persistTodos();
          if (typeof renderTodos === 'function') renderTodos();
        }
        if (typeof closeTodoModal === 'function') closeTodoModal();
      }
    });
    _observeModal('td-modal', function () {
      todoLazyId = null;
      var isCreate = typeof _editingTodoId === 'undefined' || !_editingTodoId;
      todoCtrl.beginSession({ isCreate: isCreate });
    }, function () {
      todoCtrl.flush('close');
    });

    // ── Semester Modal ──
    var semLazyId = null;
    var semCtrl = window.ModalAutosave.create({
      modalEl: 'semModal',
      statusEl: 'pl-sem-autosave-status',
      revertBtn: 'pl-sem-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isOverlayOpen('semModal'); },
      validateFn: function () {
        var y = ((document.getElementById('sem-year') || {}).value || '').trim();
        return /^20\d{2}-20\d{2}$/.test(y);
      },
      getSnapshot: function () {
        return {
          label: (document.getElementById('sem-label') || {}).value || '',
          year: (document.getElementById('sem-year') || {}).value || '',
          start: (document.getElementById('sem-start') || {}).value || '',
          end: (document.getElementById('sem-end') || {}).value || ''
        };
      },
      restoreSnapshot: function (snap) {
        if (!snap) return;
        var setV = function (id, v) { var e = document.getElementById(id); if (e) e.value = v || ''; };
        setV('sem-label', snap.label);
        setV('sem-year', snap.year);
        setV('sem-start', snap.start);
        setV('sem-end', snap.end);
      },
      saveFn: function (ctx) {
        var ok = typeof saveSemModal === 'function' ? saveSemModal({ silent: true, keepOpen: true }) : false;
        if (ok !== false && ctx && ctx.isInitialCreate && typeof editingSemId !== 'undefined') {
          semLazyId = editingSemId;
        }
        return ok !== false;
      },
      onDiscardCreated: function () {
        if (semLazyId && typeof cfg !== 'undefined' && Array.isArray(cfg.semesters)) {
          cfg.semesters = cfg.semesters.filter(function (s) { return s && s.id !== semLazyId; });
          semLazyId = null;
          if (typeof editingSemId !== 'undefined') editingSemId = null;
          if (typeof persistCfg === 'function') persistCfg();
          if (typeof updateSemToolbar === 'function') updateSemToolbar();
          if (typeof render === 'function') render();
        }
        if (typeof closeModal === 'function') closeModal('semModal');
      }
    });
    _observeModal('semModal', function () {
      semLazyId = null;
      var isCreate = typeof editingSemId === 'undefined' || !editingSemId;
      semCtrl.beginSession({ isCreate: isCreate });
    }, function () {
      semCtrl.flush('close');
    });

    // ── Entry Modal ──
    var entryLazyId = null;
    var entryCtrl = window.ModalAutosave.create({
      modalEl: 'entryModal',
      statusEl: 'pl-entry-autosave-status',
      revertBtn: 'pl-entry-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isOverlayOpen('entryModal'); },
      validateFn: function () {
        var d = ((document.getElementById('e-date') || {}).value || '').trim();
        return !!d;
      },
      getSnapshot: function () {
        return {
          date: (document.getElementById('e-date') || {}).value || '',
          dateTo: (document.getElementById('e-date-to') || {}).value || '',
          time: (document.getElementById('e-time') || {}).value || '',
          timeEnd: (document.getElementById('e-time-end') || {}).value || '',
          type: (document.getElementById('e-type') || {}).value || '',
          topic: (document.getElementById('e-topic') || {}).value || '',
          objSel: (document.getElementById('e-obj-sel') || {}).value || '',
          objCustom: (document.getElementById('e-obj-custom') || {}).value || '',
          notes: (document.getElementById('e-notes') || {}).value || ''
        };
      },
      restoreSnapshot: function (snap) {
        if (!snap) return;
        var setV = function (id, v) { var e = document.getElementById(id); if (e) e.value = v || ''; };
        setV('e-date', snap.date);
        setV('e-date-to', snap.dateTo);
        setV('e-time', snap.time);
        setV('e-time-end', snap.timeEnd);
        setV('e-type', snap.type);
        setV('e-topic', snap.topic);
        setV('e-obj-sel', snap.objSel);
        setV('e-obj-custom', snap.objCustom);
        setV('e-notes', snap.notes);
      },
      saveFn: function (ctx) {
        var ok = typeof commitEntry === 'function' ? commitEntry({ keepOpen: true, silent: true }) : false;
        if (ok !== false && ctx && ctx.isInitialCreate && typeof editingId !== 'undefined') {
          entryLazyId = editingId;
        }
        return ok !== false;
      },
      onDiscardCreated: function () {
        if (entryLazyId && Array.isArray(entries)) {
          entries = entries.filter(function (e) { return e && e.id !== entryLazyId; });
          entryLazyId = null;
          if (typeof editingId !== 'undefined') editingId = null;
          if (typeof persistEntries === 'function') persistEntries();
          if (typeof render === 'function') render();
        }
        if (typeof closeModal === 'function') closeModal('entryModal');
      }
    });
    _observeModal('entryModal', function () {
      entryLazyId = null;
      var isCreate = typeof editingId === 'undefined' || !editingId;
      entryCtrl.beginSession({ isCreate: isCreate });
    }, function () {
      entryCtrl.flush('close');
    });

    window.plannerModalAutosave = {
      todo: todoCtrl,
      sem: semCtrl,
      entry: entryCtrl
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})();
