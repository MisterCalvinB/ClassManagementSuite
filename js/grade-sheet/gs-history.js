/* Grade Sheet — Bounded Per-Test Undo / Redo History Stack
 * Captures student-level or full-test snapshots prior to mutations so teachers
 * can safely undo/redo grade edits with Ctrl+Z / Ctrl+Y or toolbar buttons.
 */
(function () {
  'use strict';

  var MAX_ENTRIES = 50;
  var _stacks = new Map(); // key -> { undo: [], redo: [] }

  function _clone(val) {
    try {
      return val == null ? val : JSON.parse(JSON.stringify(val));
    } catch (_) {
      return val;
    }
  }

  function _testKey(classObj, sem, testIndex) {
    if (!classObj || !sem || testIndex == null) return null;
    return String(classObj.id) + '::' + String(sem) + '::' + String(testIndex);
  }

  function _getStack(key) {
    if (!key) return null;
    if (!_stacks.has(key)) _stacks.set(key, { undo: [], redo: [] });
    return _stacks.get(key);
  }

  function _activeContext() {
    var classObj = (typeof getActiveClass === 'function') ? getActiveClass() : null;
    var sem = (typeof state !== 'undefined' && state.activeSem) ? state.activeSem : null;
    var testIndex = (typeof state !== 'undefined' && state.activeTestIndex != null) ? state.activeTestIndex : null;
    if (!classObj || !sem || testIndex == null) return null;
    return { classObj: classObj, sem: sem, testIndex: testIndex, key: _testKey(classObj, sem, testIndex) };
  }

  function _snapshotStudent(student, sem, testIndex) {
    var testsArr = sem === 'sem1' ? student.sem1Tests : student.sem2Tests;
    var critArr = student.criteriaResults && student.criteriaResults[sem];
    var notesArr = student.testNotes && student.testNotes[sem];
    var ovArr = student.gradeOverrides && student.gradeOverrides[sem];
    var absArr = student.absent && student.absent[sem];
    var ctArr = student.correctionTime && student.correctionTime[sem];
    return {
      studentId: String(student.id),
      grade: testsArr ? testsArr[testIndex] : null,
      criteriaResults: (critArr && critArr[testIndex]) ? _clone(critArr[testIndex]) : {},
      testNotes: (notesArr && notesArr[testIndex]) ? _clone(notesArr[testIndex]) : [],
      gradeOverride: ovArr ? _clone(ovArr[testIndex]) : null,
      absent: absArr ? !!absArr[testIndex] : false,
      correctionTime: ctArr ? ctArr[testIndex] : null
    };
  }

  function _applyStudentSnapshot(classObj, sem, testIndex, snap) {
    if (!classObj || !snap) return null;
    var student = (classObj.students || []).find(function (s) { return String(s.id) === String(snap.studentId); });
    if (!student) return null;
    if (sem === 'sem1') {
      if (!Array.isArray(student.sem1Tests)) student.sem1Tests = [];
      student.sem1Tests[testIndex] = snap.grade;
    } else {
      if (!Array.isArray(student.sem2Tests)) student.sem2Tests = [];
      student.sem2Tests[testIndex] = snap.grade;
    }
    if (!student.criteriaResults) student.criteriaResults = { sem1: [], sem2: [] };
    if (!Array.isArray(student.criteriaResults[sem])) student.criteriaResults[sem] = [];
    student.criteriaResults[sem][testIndex] = _clone(snap.criteriaResults || {});

    if (!student.testNotes) student.testNotes = { sem1: [], sem2: [] };
    if (!Array.isArray(student.testNotes[sem])) student.testNotes[sem] = [];
    student.testNotes[sem][testIndex] = _clone(snap.testNotes || []);

    if (student.gradeOverrides && Array.isArray(student.gradeOverrides[sem])) {
      student.gradeOverrides[sem][testIndex] = _clone(snap.gradeOverride);
    } else if (snap.gradeOverride != null) {
      if (!student.gradeOverrides) student.gradeOverrides = { sem1: [], sem2: [] };
      if (!Array.isArray(student.gradeOverrides[sem])) student.gradeOverrides[sem] = [];
      student.gradeOverrides[sem][testIndex] = _clone(snap.gradeOverride);
    }

    if (student.absent && Array.isArray(student.absent[sem])) {
      student.absent[sem][testIndex] = !!snap.absent;
    } else if (snap.absent) {
      if (!student.absent) student.absent = { sem1: [], sem2: [] };
      if (!Array.isArray(student.absent[sem])) student.absent[sem] = [];
      student.absent[sem][testIndex] = true;
    }

    if (student.correctionTime && Array.isArray(student.correctionTime[sem])) {
      student.correctionTime[sem][testIndex] = snap.correctionTime;
    }
    return student;
  }

  function _refreshAfterApply(ctx, touchedStudents) {
    var config = (typeof getTestConfig === 'function') ? getTestConfig(ctx.classObj, ctx.sem, ctx.testIndex) : null;
    if (!config) return;
    var tbody = document.querySelector('#test-table tbody');
    if (tbody && touchedStudents.length <= 5 && typeof updateStudentRow === 'function') {
      touchedStudents.forEach(function (st) {
        var tr = tbody.querySelector('tr[data-student-id="' + CSS.escape(String(st.id)) + '"]');
        if (tr) updateStudentRow(tr, st, ctx.sem, ctx.testIndex, config, ctx.classObj);
      });
      if (typeof renderTestSheetStats === 'function') {
        var perCritStats = config.criteria.map(function (criterion) {
          var vals = ctx.classObj.students.map(function (s) {
            var cMap = (s.criteriaResults && s.criteriaResults[ctx.sem] && s.criteriaResults[ctx.sem][ctx.testIndex]) || {};
            return cMap[criterion.id] ? toNumber(cMap[criterion.id].points) : null;
          }).filter(function (v) { return v != null; });
          return calcStats(vals);
        });
        renderTestSheetStats(tbody, ctx.classObj, ctx.sem, ctx.testIndex, config, perCritStats);
      }
      if (typeof updateScoringProgressStrip === 'function') {
        updateScoringProgressStrip(ctx.classObj, ctx.sem, ctx.testIndex, config);
      }
      if (window.GsInlineEntry && typeof window.GsInlineEntry.refreshInputs === 'function') {
        window.GsInlineEntry.refreshInputs();
      }
    } else if (typeof renderTestSheet === 'function') {
      renderTestSheet();
    }
    if (window._gsNavDirty) window._gsNavDirty.summary = true;
    if (typeof saveState === 'function') saveState();
  }

  function _updateButtons() {
    var ctx = _activeContext();
    var stack = ctx ? _stacks.get(ctx.key) : null;
    var undoBtn = document.getElementById('btn-gs-undo');
    var redoBtn = document.getElementById('btn-gs-redo');
    if (undoBtn) undoBtn.disabled = !(stack && stack.undo.length > 0);
    if (redoBtn) redoBtn.disabled = !(stack && stack.redo.length > 0);
  }

  function pushStudent(classObj, sem, testIndex, student, label) {
    if (!classObj || !student) return;
    var key = _testKey(classObj, sem, testIndex);
    var stack = _getStack(key);
    if (!stack) return;
    var beforeSnap = _snapshotStudent(student, sem, testIndex);
    stack.undo.push({
      type: 'student',
      label: label || (typeof t === 'function' ? t('gsUndoDefaultLabel') : 'grade edit'),
      before: [beforeSnap]
    });
    if (stack.undo.length > MAX_ENTRIES) stack.undo.shift();
    stack.redo.length = 0;
    _updateButtons();
  }

  function pushFullTest(classObj, sem, testIndex, label) {
    if (!classObj) return;
    var key = _testKey(classObj, sem, testIndex);
    var stack = _getStack(key);
    if (!stack) return;
    var snaps = (classObj.students || []).map(function (st) { return _snapshotStudent(st, sem, testIndex); });
    stack.undo.push({
      type: 'test',
      label: label || (typeof t === 'function' ? t('gsUndoDefaultLabel') : 'grade edit'),
      before: snaps
    });
    if (stack.undo.length > MAX_ENTRIES) stack.undo.shift();
    stack.redo.length = 0;
    _updateButtons();
  }

  function undo() {
    var ctx = _activeContext();
    if (!ctx) return false;
    var stack = _stacks.get(ctx.key);
    if (!stack || !stack.undo.length) return false;
    var entry = stack.undo.pop();
    var afterSnaps = entry.before.map(function (b) {
      var st = (ctx.classObj.students || []).find(function (s) { return String(s.id) === String(b.studentId); });
      return st ? _snapshotStudent(st, ctx.sem, ctx.testIndex) : null;
    }).filter(Boolean);

    var touched = [];
    entry.before.forEach(function (snap) {
      var st = _applyStudentSnapshot(ctx.classObj, ctx.sem, ctx.testIndex, snap);
      if (st) touched.push(st);
    });
    stack.redo.push({ type: entry.type, label: entry.label, before: afterSnaps });
    _refreshAfterApply(ctx, touched);
    _updateButtons();
    if (typeof showToast === 'function' && typeof tFmt === 'function') {
      showToast(tFmt('gsUndoToast', { label: entry.label }));
    }
    return true;
  }

  function redo() {
    var ctx = _activeContext();
    if (!ctx) return false;
    var stack = _stacks.get(ctx.key);
    if (!stack || !stack.redo.length) return false;
    var entry = stack.redo.pop();
    var prevSnaps = entry.before.map(function (b) {
      var st = (ctx.classObj.students || []).find(function (s) { return String(s.id) === String(b.studentId); });
      return st ? _snapshotStudent(st, ctx.sem, ctx.testIndex) : null;
    }).filter(Boolean);

    var touched = [];
    entry.before.forEach(function (snap) {
      var st = _applyStudentSnapshot(ctx.classObj, ctx.sem, ctx.testIndex, snap);
      if (st) touched.push(st);
    });
    stack.undo.push({ type: entry.type, label: entry.label, before: prevSnaps });
    _refreshAfterApply(ctx, touched);
    _updateButtons();
    if (typeof showToast === 'function' && typeof tFmt === 'function') {
      showToast(tFmt('gsRedoToast', { label: entry.label }));
    }
    return true;
  }

  function _isEditableFocused(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    var tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      var tp = String(el.type || 'text').toLowerCase();
      return tp !== 'button' && tp !== 'checkbox' && tp !== 'radio';
    }
    return false;
  }

  function _isTestScreenVisible() {
    var scr = document.getElementById('screen-test');
    return !!(scr && !scr.classList.contains('hidden'));
  }

  function _isAnyOverlayOpen() {
    var overlays = document.querySelectorAll('.crit-popup-overlay:not(.hidden), .student-modal-overlay:not(.hidden)');
    return overlays.length > 0;
  }

  function wire() {
    var undoBtn = document.getElementById('btn-gs-undo');
    var redoBtn = document.getElementById('btn-gs-redo');
    if (undoBtn && !undoBtn.dataset.gsHistoryWired) {
      undoBtn.dataset.gsHistoryWired = '1';
      undoBtn.addEventListener('click', function () { undo(); });
    }
    if (redoBtn && !redoBtn.dataset.gsHistoryWired) {
      redoBtn.dataset.gsHistoryWired = '1';
      redoBtn.addEventListener('click', function () { redo(); });
    }
    if (!window._gsHistoryKeyWired) {
      window._gsHistoryKeyWired = true;
      document.addEventListener('keydown', function (e) {
        if (!_isTestScreenVisible() || _isAnyOverlayOpen()) return;
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        if (_isEditableFocused(e.target) && !(e.target.classList && e.target.classList.contains('gs-inline-input'))) return;
        var k = String(e.key || '').toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          if (undo()) { e.preventDefault(); e.stopPropagation(); }
        } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
          if (redo()) { e.preventDefault(); e.stopPropagation(); }
        }
      });
    }
    _updateButtons();
  }

  window.GsHistory = {
    pushStudent: pushStudent,
    pushFullTest: pushFullTest,
    undo: undo,
    redo: redo,
    canUndo: function () {
      var ctx = _activeContext();
      var s = ctx ? _stacks.get(ctx.key) : null;
      return !!(s && s.undo.length > 0);
    },
    canRedo: function () {
      var ctx = _activeContext();
      var s = ctx ? _stacks.get(ctx.key) : null;
      return !!(s && s.redo.length > 0);
    },
    updateButtons: _updateButtons,
    wire: wire
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
