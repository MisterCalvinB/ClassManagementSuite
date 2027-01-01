/* Grade Sheet — Inline Rapid-Entry Spreadsheet Mode for #test-table
 * Lets teachers type criterion points directly in table cells with keyboard navigation:
 *   Tab / Shift+Tab  -> next / previous criterion across rows
 *   Enter / ArrowDown / ArrowUp -> same column next / previous visible student
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'gs_rapid_entry_enabled';
  var _enabled = false;
  var _saveTimer = null;

  try {
    _enabled = localStorage.getItem(STORAGE_KEY) === '1';
  } catch (_) {
    _enabled = false;
  }

  function _getActiveCtx() {
    var classObj = (typeof getActiveClass === 'function') ? getActiveClass() : null;
    var sem = (typeof state !== 'undefined' && state.activeSem) ? state.activeSem : null;
    var testIndex = (typeof state !== 'undefined' && state.activeTestIndex != null) ? state.activeTestIndex : null;
    if (!classObj || !sem || testIndex == null) return null;
    var config = (typeof getTestConfig === 'function') ? getTestConfig(classObj, sem, testIndex) : null;
    if (!config) return null;
    return { classObj: classObj, sem: sem, testIndex: testIndex, config: config };
  }

  function _scheduleSave() {
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(function () {
      if (typeof saveState === 'function') saveState();
    }, 250);
  }

  function _updateToggleButton() {
    var btn = document.getElementById('gs-test-rapid-entry-btn');
    if (btn) {
      btn.classList.toggle('active', _enabled);
      btn.setAttribute('aria-pressed', _enabled ? 'true' : 'false');
    }
    var table = document.getElementById('test-table');
    if (table) table.classList.toggle('gs-rapid-entry-active', _enabled);
  }

  function _mountInputsInRow(tr, ctx) {
    var sid = tr.dataset.studentId;
    var student = (ctx.classObj.students || []).find(function (s) { return String(s.id) === String(sid); });
    if (!student) return;
    var critMap = (student.criteriaResults && student.criteriaResults[ctx.sem] && student.criteriaResults[ctx.sem][ctx.testIndex]) || {};

    (ctx.config.criteria || []).forEach(function (criterion, i) {
      var cell = tr.cells[10 + i];
      if (!cell) return;
      if (cell.querySelector('input.gs-inline-input')) return;
      var curPts = critMap[criterion.id] ? toNumber(critMap[criterion.id].points) : null;

      cell.textContent = '';
      var wrap = document.createElement('div');
      wrap.className = 'gs-inline-cell-wrap';

      var inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'decimal';
      inp.className = 'gs-inline-input';
      inp.dataset.critId = String(criterion.id);
      inp.dataset.critIdx = String(i);
      inp.dataset.maxPts = String(criterion.maxPoints != null ? criterion.maxPoints : '');
      inp.value = curPts != null ? String(curPts) : '';
      inp.placeholder = '-';

      var maxSpan = document.createElement('span');
      maxSpan.className = 'gs-inline-max';
      maxSpan.textContent = '/ ' + fmtN(criterion.maxPoints);

      var committedValue = inp.value;

      function commitValue() {
        var raw = inp.value.trim().replace(',', '.');
        if (raw === committedValue) return;
        var num = null;
        if (raw !== '') {
          var parsed = Number(raw);
          if (!Number.isFinite(parsed) || parsed < 0) {
            inp.classList.add('is-invalid');
            return;
          }
          var maxAllowed = Number(criterion.maxPoints);
          if (Number.isFinite(maxAllowed) && maxAllowed > 0 && parsed > maxAllowed) {
            inp.classList.add('is-invalid');
            if (typeof showToast === 'function' && typeof tFmt === 'function') {
              showToast(tFmt('gsRapidEntryInvalidMax', { max: fmtN(maxAllowed) }), true);
            }
          } else {
            inp.classList.remove('is-invalid');
          }
          num = parsed;
        } else {
          inp.classList.remove('is-invalid');
        }

        if (window.GsHistory && typeof window.GsHistory.pushStudent === 'function') {
          window.GsHistory.pushStudent(ctx.classObj, ctx.sem, ctx.testIndex, student, criterion.name || 'criterion');
        }
        if (!student.criteriaResults) student.criteriaResults = { sem1: [], sem2: [] };
        if (!Array.isArray(student.criteriaResults[ctx.sem])) student.criteriaResults[ctx.sem] = [];
        if (!student.criteriaResults[ctx.sem][ctx.testIndex]) student.criteriaResults[ctx.sem][ctx.testIndex] = {};
        var map = student.criteriaResults[ctx.sem][ctx.testIndex];
        if (num == null) {
          delete map[criterion.id];
        } else {
          if (!map[criterion.id]) map[criterion.id] = {};
          map[criterion.id].points = num;
        }

        if (typeof recalcStudentGradeFromCriteria === 'function') {
          recalcStudentGradeFromCriteria(student, ctx.sem, ctx.testIndex, ctx.config);
        }
        if (typeof recordStudentCorrectionTimestamp === 'function') {
          recordStudentCorrectionTimestamp(student, ctx.sem, ctx.testIndex);
        }
        committedValue = raw;
        if (window._gsNavDirty) window._gsNavDirty.summary = true;

        // Update non-input cells in-place without destroying focus
        _updateRowDerivedCells(tr, student, ctx);
        _scheduleSave();
      }

      inp.addEventListener('click', function (e) { e.stopPropagation(); });
      inp.addEventListener('focus', function () { inp.select(); });
      inp.addEventListener('change', commitValue);
      inp.addEventListener('blur', commitValue);
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          commitValue();
          var dir = e.key === 'ArrowUp' ? -1 : 1;
          _focusAdjacentStudent(tr, i, dir);
        } else if (e.key === 'Tab') {
          commitValue();
          // Let native Tab move cleanly across inputs inside the table
        } else if (e.key === 'Escape') {
          inp.value = committedValue;
          inp.classList.remove('is-invalid');
          inp.blur();
        }
      });

      wrap.appendChild(inp);
      wrap.appendChild(maxSpan);
      cell.appendChild(wrap);
    });
  }

  function _updateRowDerivedCells(tr, student, ctx) {
    var critMap = (student.criteriaResults && student.criteriaResults[ctx.sem] && student.criteriaResults[ctx.sem][ctx.testIndex]) || {};
    var totals = calcCriteriaTotals(ctx.config, critMap);
    var displayGrade = getTestDisplayGrade(student, ctx.classObj, ctx.sem, ctx.testIndex);
    tr.dataset.hasGrade = (displayGrade != null && !Number.isNaN(Number(displayGrade))) ? '1' : '0';

    if (tr.cells[3]) {
      tr.cells[3].textContent = displayGrade == null ? '-' : String(displayGrade);
      applyGradeColor(tr.cells[3], displayGrade, ctx.config, { classObj: ctx.classObj });
    }
    if (tr.cells[6] && typeof updateNextGradeDeltaCell === 'function') {
      updateNextGradeDeltaCell(tr.cells[6], ctx.config, totals, displayGrade);
    }
    if (tr.cells[8]) {
      if (totals.totalPossible > 0) {
        var displayedScored = fmtN((totals.totalScored || 0) + (totals.totalBonusScored || 0));
        tr.cells[8].textContent = displayedScored + ' / ' + fmtN(totals.totalPossible);
      } else {
        tr.cells[8].textContent = '-';
      }
    }
    // Update ranks/percentiles in-place across visible rows
    var tbody = tr.closest('tbody');
    if (tbody && typeof rankAndPercentileForTest === 'function') {
      var rp = rankAndPercentileForTest(ctx.classObj, ctx.sem, ctx.testIndex);
      Array.from(tbody.querySelectorAll('tr[data-student-id]')).forEach(function (row) {
        var sid = row.dataset.studentId;
        if (row.cells[4]) {
          var rv = rp.rankById.has(sid) ? rp.rankById.get(sid) : rp.rankById.get(Number(sid));
          row.cells[4].textContent = rv != null ? String(rv) : '-';
        }
        if (row.cells[5]) {
          var pv = rp.percentileById.has(sid) ? rp.percentileById.get(sid) : rp.percentileById.get(Number(sid));
          row.cells[5].textContent = pv != null ? pv + '%' : '-';
        }
      });
    }
    if (typeof updateScoringProgressStrip === 'function') {
      updateScoringProgressStrip(ctx.classObj, ctx.sem, ctx.testIndex, ctx.config);
    }
    if (tbody && typeof renderTestSheetStats === 'function') {
      var perCritStats = (ctx.config.criteria || []).map(function (c) {
        var vals = ctx.classObj.students.map(function (s) {
          var m = (s.criteriaResults && s.criteriaResults[ctx.sem] && s.criteriaResults[ctx.sem][ctx.testIndex]) || {};
          return m[c.id] ? toNumber(m[c.id].points) : null;
        }).filter(function (v) { return v != null; });
        return calcStats(vals);
      });
      renderTestSheetStats(tbody, ctx.classObj, ctx.sem, ctx.testIndex, ctx.config, perCritStats);
    }
  }

  function _focusAdjacentStudent(currentTr, critIdx, dir) {
    var tbody = currentTr.closest('tbody');
    if (!tbody) return;
    var visibleRows = Array.from(tbody.querySelectorAll('tr[data-student-id]')).filter(function (r) {
      return r.style.display !== 'none';
    });
    var idx = visibleRows.indexOf(currentTr);
    if (idx === -1) return;
    var nextRow = visibleRows[idx + dir];
    if (!nextRow) return;
    var targetInp = nextRow.querySelector('input.gs-inline-input[data-crit-idx="' + critIdx + '"]');
    if (targetInp) {
      targetInp.focus();
      targetInp.scrollIntoView({ block: 'nearest' });
    }
  }

  function applyMode() {
    _updateToggleButton();
    var ctx = _getActiveCtx();
    var tbody = document.querySelector('#test-table tbody');
    if (!ctx || !tbody) return;
    var rows = tbody.querySelectorAll('tr[data-student-id]');
    if (_enabled) {
      rows.forEach(function (tr) { _mountInputsInRow(tr, ctx); });
    } else {
      // Restore standard display cleanly
      if (typeof renderTestSheet === 'function' && tbody.querySelector('input.gs-inline-input')) {
        renderTestSheet();
      }
    }
  }

  function refreshInputs() {
    if (!_enabled) return;
    var ctx = _getActiveCtx();
    var tbody = document.querySelector('#test-table tbody');
    if (!ctx || !tbody) return;
    tbody.querySelectorAll('tr[data-student-id]').forEach(function (tr) {
      var sid = tr.dataset.studentId;
      var student = (ctx.classObj.students || []).find(function (s) { return String(s.id) === String(sid); });
      if (!student) return;
      var critMap = (student.criteriaResults && student.criteriaResults[ctx.sem] && student.criteriaResults[ctx.sem][ctx.testIndex]) || {};
      tr.querySelectorAll('input.gs-inline-input').forEach(function (inp) {
        if (document.activeElement === inp) return;
        var cid = inp.dataset.critId;
        var val = critMap[cid] ? toNumber(critMap[cid].points) : null;
        inp.value = val != null ? String(val) : '';
        inp.classList.remove('is-invalid');
      });
    });
  }

  function setEnabled(next) {
    _enabled = !!next;
    try {
      localStorage.setItem(STORAGE_KEY, _enabled ? '1' : '0');
    } catch (_) { }
    applyMode();
  }

  function wire() {
    var btn = document.getElementById('gs-test-rapid-entry-btn');
    if (btn && !btn.dataset.gsRapidWired) {
      btn.dataset.gsRapidWired = '1';
      btn.addEventListener('click', function () {
        setEnabled(!_enabled);
      });
    }
    _updateToggleButton();
  }

  window.GsInlineEntry = {
    isEnabled: function () { return _enabled; },
    setEnabled: setEnabled,
    applyMode: applyMode,
    refreshInputs: refreshInputs,
    wire: wire
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
