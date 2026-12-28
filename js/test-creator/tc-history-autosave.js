/**
 * Test Creator — Automatic Save, Revert & Undo/Redo (js/test-creator/tc-history-autosave.js)
 * - Debounced automatic save after every edit via tcSaveCurrentTest(false)
 * - Session baseline Revert button (exact same semantics as ModalAutosave)
 * - Undo / Redo snapshot stack with Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z shortcuts
 *   (respects native text undo inside inputs, textareas, and contenteditable).
 */
(function (global) {
  'use strict';

  var MAX_HISTORY = 50;
  var AUTOSAVE_DELAY_MS = 500;
  var HISTORY_DEBOUNCE_MS = 450;

  var _undoStack = [];
  var _redoStack = [];
  var _baselineSnap = null;
  var _baselineTestId = null;
  var _lastSnap = null;
  var _autosaveTimer = null;
  var _historyTimer = null;
  var _isRestoring = false;
  var _isSaving = false;
  var _initialized = false;

  function _t(key, fallback) {
    if (typeof global.i18n !== 'undefined' && global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _snapshot() {
    if (!global.currentTest) return null;
    try {
      return JSON.stringify(global.currentTest);
    } catch (_) {
      return null;
    }
  }

  function _setStatus(state, label) {
    var pill = document.getElementById('tc-main-autosave-status');
    if (!pill) return;
    pill.classList.remove('is-saved', 'is-saving', 'is-dirty', 'is-error');
    if (state === 'saving') {
      pill.classList.add('is-saving');
    } else if (state === 'dirty') {
      pill.classList.add('is-dirty');
    } else if (state === 'error') {
      pill.classList.add('is-error');
    } else {
      pill.classList.add('is-saved');
    }
    var txt = pill.querySelector('span');
    if (txt) txt.textContent = label;
  }

  function _updateButtons() {
    var undoBtn = document.getElementById('btnTcUndo');
    var redoBtn = document.getElementById('btnTcRedo');
    var revBtn = document.getElementById('btnTcRevert');
    if (undoBtn) undoBtn.disabled = _undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = _redoStack.length === 0;
    if (revBtn) {
      var cur = _snapshot();
      revBtn.disabled = !_baselineSnap || !cur || cur === _baselineSnap;
    }
  }

  function _pushHistoryNow() {
    if (_isRestoring || _isSaving || !global.currentTest) return;
    var snap = _snapshot();
    if (!snap) return;
    if (_baselineSnap === null || _baselineTestId !== global.currentTest.id) {
      _baselineSnap = snap;
      _baselineTestId = global.currentTest.id;
      _lastSnap = snap;
      _undoStack = [];
      _redoStack = [];
      _updateButtons();
      return;
    }
    if (snap === _lastSnap) return;
    if (_lastSnap !== null) {
      _undoStack.push(_lastSnap);
      if (_undoStack.length > MAX_HISTORY) _undoStack.shift();
    }
    _lastSnap = snap;
    _redoStack = [];
    _updateButtons();
  }

  function _scheduleHistoryPush() {
    if (_historyTimer) clearTimeout(_historyTimer);
    _historyTimer = setTimeout(function () {
      _historyTimer = null;
      _pushHistoryNow();
    }, HISTORY_DEBOUNCE_MS);
  }

  function _scheduleAutosave() {
    if (_isRestoring || _isSaving || !global.currentTest) return;
    var t = global.currentTest;
    var hasContent = !!(t._filename || (t.title && String(t.title).trim()) || (Array.isArray(t.exercises) && t.exercises.length > 0));
    if (!hasContent) return;

    _setStatus('dirty', _t('tcAutosaveUnsaved', 'Saving…'));
    if (_autosaveTimer) clearTimeout(_autosaveTimer);
    _autosaveTimer = setTimeout(async function () {
      _autosaveTimer = null;
      if (_isSaving || typeof global.tcSaveCurrentTest !== 'function') return;
      _isSaving = true;
      _setStatus('saving', _t('tcAutosaveSaving', 'Saving…'));
      try {
        var ok = await global.tcSaveCurrentTest(false);
        if (ok === false) {
          _setStatus('error', _t('tcAutosaveError', 'Save failed'));
        } else {
          _setStatus('saved', _t('modalAutosaveSaved', 'Saved'));
        }
      } catch (_) {
        _setStatus('error', _t('tcAutosaveError', 'Save failed'));
      } finally {
        _isSaving = false;
        _updateButtons();
      }
    }, AUTOSAVE_DELAY_MS);
  }

  function _applySnapshot(snap) {
    if (!snap) return;
    var parsed = null;
    try {
      parsed = JSON.parse(snap);
    } catch (_) {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;
    _isRestoring = true;
    try {
      if (_autosaveTimer) { clearTimeout(_autosaveTimer); _autosaveTimer = null; }
      if (_historyTimer) { clearTimeout(_historyTimer); _historyTimer = null; }
      global.currentTest = parsed;
      _lastSnap = snap;
      if (typeof global.renderTestMeta === 'function') global.renderTestMeta();
      if (typeof global.renderExerciseCards === 'function') global.renderExerciseCards();
      if (typeof global.updatePointsBadge === 'function') global.updatePointsBadge();
      if (typeof global.tcUpdateBlockBadges === 'function') global.tcUpdateBlockBadges();
      if (typeof global.tcRenderTestGradingScaleBar === 'function') global.tcRenderTestGradingScaleBar();
      if (typeof global.tcScheduleLivePreviewUpdate === 'function') global.tcScheduleLivePreviewUpdate();
    } finally {
      _isRestoring = false;
    }
    _updateButtons();
    _scheduleAutosave();
  }

  function tcHistoryResetBaseline() {
    if (!global.currentTest) return;
    if (_historyTimer) { clearTimeout(_historyTimer); _historyTimer = null; }
    var snap = _snapshot();
    _baselineSnap = snap;
    _baselineTestId = global.currentTest.id;
    _lastSnap = snap;
    _undoStack = [];
    _redoStack = [];
    _setStatus('saved', _t('modalAutosaveSaved', 'Saved'));
    _updateButtons();
  }

  function tcUndoTest() {
    if (_historyTimer) {
      clearTimeout(_historyTimer);
      _historyTimer = null;
      _pushHistoryNow();
    }
    if (!_undoStack.length) return;
    var prev = _undoStack.pop();
    var cur = _snapshot();
    if (cur) _redoStack.push(cur);
    _applySnapshot(prev);
    if (typeof global.showToast === 'function') {
      global.showToast(_t('tcUndoDone', 'Undone'));
    }
  }

  function tcRedoTest() {
    if (!_redoStack.length) return;
    var next = _redoStack.pop();
    var cur = _snapshot();
    if (cur) _undoStack.push(cur);
    _applySnapshot(next);
    if (typeof global.showToast === 'function') {
      global.showToast(_t('tcRedoDone', 'Redone'));
    }
  }

  async function tcRevertTest() {
    if (!_baselineSnap) return;
    var cur = _snapshot();
    if (!cur || cur === _baselineSnap) return;
    var msg = _t('tcRevertConfirm', 'Revert all changes made since opening this test?');
    var ok = (typeof global.showConfirm === 'function') ? await global.showConfirm(msg) : true;
    if (!ok) return;
    _undoStack.push(cur);
    if (_undoStack.length > MAX_HISTORY) _undoStack.shift();
    _redoStack = [];
    _applySnapshot(_baselineSnap);
    if (typeof global.showToast === 'function') {
      global.showToast(_t('tcRevertDone', 'Reverted to last opened state'));
    }
  }

  function _init() {
    if (_initialized) return;
    _initialized = true;

    // Wrap tcOnDirty so every edit records history & schedules silent autosave
    var origOnDirty = global.tcOnDirty;
    if (typeof origOnDirty === 'function') {
      global.tcOnDirty = function () {
        var res = origOnDirty.apply(this, arguments);
        if (!_isRestoring && !_isSaving) {
          _scheduleHistoryPush();
          _scheduleAutosave();
        }
        return res;
      };
    }

    // Wrap renderTestMeta so loading/creating a different test resets baseline
    var origRenderMeta = global.renderTestMeta;
    if (typeof origRenderMeta === 'function') {
      global.renderTestMeta = function () {
        var res = origRenderMeta.apply(this, arguments);
        if (!_isRestoring && global.currentTest && global.currentTest.id !== _baselineTestId) {
          tcHistoryResetBaseline();
        }
        return res;
      };
    }

    // Wire toolbar buttons
    var undoBtn = document.getElementById('btnTcUndo');
    var redoBtn = document.getElementById('btnTcRedo');
    var revBtn = document.getElementById('btnTcRevert');
    if (undoBtn) undoBtn.addEventListener('click', tcUndoTest);
    if (redoBtn) redoBtn.addEventListener('click', tcRedoTest);
    if (revBtn) revBtn.addEventListener('click', tcRevertTest);

    // Keyboard shortcuts (skip inside text inputs so native text undo works)
    document.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      var isEditable = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);
      if (isEditable) return;
      var key = (e.key || '').toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (_undoStack.length > 0) {
          e.preventDefault();
          tcUndoTest();
        }
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (_redoStack.length > 0) {
          e.preventDefault();
          tcRedoTest();
        }
      }
    });

    // Capture initial baseline once page finishes booting
    var _captureBaseline = function () {
      if (global.currentTest && _baselineSnap === null) {
        tcHistoryResetBaseline();
      }
    };
    if (global.__tcBootPromise && typeof global.__tcBootPromise.then === 'function') {
      global.__tcBootPromise.then(_captureBaseline);
    } else {
      _captureBaseline();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }

  global.tcHistoryResetBaseline = tcHistoryResetBaseline;
  global.tcUndoTest = tcUndoTest;
  global.tcRedoTest = tcRedoTest;
  global.tcRevertTest = tcRevertTest;
})(window);
