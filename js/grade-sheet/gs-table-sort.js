/**
 * Grade Sheet Table Column Sorting (in-memory, in-place DOM reordering)
 * Supports #summary-table and #test-table with 3-state cycle: asc -> desc -> none.
 * Missing/empty values always sort last. Stats rows remain pinned at the bottom.
 */
(function (global) {
  'use strict';

  const summaryState = {
    classId: null,
    colKey: null,
    dir: null
  };

  const testState = {
    testKey: null,
    colKey: null,
    dir: null
  };

  function trLabel(key, fallback) {
    if (typeof global.t === 'function') {
      const v = global.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function isMissingValue(val, type) {
    if (val === null || val === undefined) return true;
    if (type === 'num') {
      const n = Number(val);
      return !Number.isFinite(n);
    }
    return String(val).trim() === '';
  }

  function compareValues(a, b, type, dir) {
    const aMissing = isMissingValue(a, type);
    const bMissing = isMissingValue(b, type);
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;

    let cmp = 0;
    if (type === 'num') {
      cmp = Number(a) - Number(b);
    } else {
      cmp = String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
    }
    return dir === 'desc' ? -cmp : cmp;
  }

  function nextSortState(state, colKey) {
    if (state.colKey !== colKey) {
      state.colKey = colKey;
      state.dir = 'asc';
    } else if (state.dir === 'asc') {
      state.dir = 'desc';
    } else {
      state.colKey = null;
      state.dir = null;
    }
  }

  function getHintForDir(dir) {
    if (dir === 'asc') return trLabel('gsSortAscHint', 'Sorted ascending - click for descending');
    if (dir === 'desc') return trLabel('gsSortDescHint', 'Sorted descending - click to reset order');
    return trLabel('gsSortColHint', 'Click to sort by this column');
  }

  function updateHeaderIndicators(thead, state) {
    if (!thead) return;
    const ths = thead.querySelectorAll('th.gs-sortable');
    ths.forEach(th => {
      const colKey = th.dataset.sortKey;
      const isActive = state.colKey === colKey && (state.dir === 'asc' || state.dir === 'desc');
      const dir = isActive ? state.dir : null;

      th.classList.toggle('gs-sort-active', isActive);
      th.classList.toggle('gs-sort-asc', dir === 'asc');
      th.classList.toggle('gs-sort-desc', dir === 'desc');
      th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : (dir === 'desc' ? 'descending' : 'none'));

      const hint = getHintForDir(dir);
      const btn = th.querySelector('.gs-sort-btn');
      if (btn) {
        btn.title = hint;
        btn.setAttribute('aria-label', hint);
        const img = btn.querySelector('.gs-sort-icon');
        if (img) {
          img.src = dir === 'desc' ? '../assets/icons/arrow-down.svg' : '../assets/icons/arrow-up.svg';
        }
      }
      if (th.dataset.sortLinkCol !== '1') {
        th.title = hint;
      }
    });
  }

  function reorderStudentRows(tbody, rowSelector, idAttr, getValue, type, dir) {
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll(rowSelector));
    if (rows.length <= 1) return;

    // Anchor is the first non-student row (stats separator / Mean / Median / Min / Max)
    let anchor = null;
    for (let i = 0; i < tbody.children.length; i++) {
      const child = tbody.children[i];
      if (!child.matches(rowSelector)) {
        anchor = child;
        break;
      }
    }

    const active = dir === 'asc' || dir === 'desc';
    rows.sort((ra, rb) => {
      const oa = Number(ra.dataset.origOrder) || 0;
      const ob = Number(rb.dataset.origOrder) || 0;
      if (!active) return oa - ob;
      const ida = ra.getAttribute(idAttr);
      const idb = rb.getAttribute(idAttr);
      const cmp = compareValues(getValue(ida, ra), getValue(idb, rb), type, dir);
      return cmp !== 0 ? cmp : (oa - ob);
    });

    const frag = document.createDocumentFragment();
    rows.forEach(r => frag.appendChild(r));
    if (anchor) {
      tbody.insertBefore(frag, anchor);
    } else {
      tbody.appendChild(frag);
    }
  }

  function decorateHeaderCell(th, colMeta, onToggle) {
    th.classList.add('gs-sortable');
    th.dataset.sortKey = colMeta.key;
    th.dataset.sortType = colMeta.type;
    th.dataset.sortLinkCol = colMeta.isLinkCol ? '1' : '0';
    th.setAttribute('aria-sort', 'none');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gs-sort-btn';
    const hint = getHintForDir(null);
    btn.title = hint;
    btn.setAttribute('aria-label', hint);

    const img = document.createElement('img');
    img.src = '../assets/icons/arrow-up.svg';
    img.className = 'gs-sort-icon';
    img.alt = '';
    btn.appendChild(img);

    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      onToggle(colMeta.key);
    });

    // Place sort button cleanly inside .th-label if present, otherwise inside th
    const thLabel = th.querySelector('.th-label');
    if (colMeta.isLinkCol) {
      // Keep criterion .th-label / .test-link clickable for edit/open without accidental sort
      th.appendChild(btn);
    } else if (thLabel) {
      thLabel.appendChild(btn);
    } else {
      th.appendChild(btn);
    }

    th.addEventListener('click', (ev) => {
      if (ev.target.closest('.gs-sort-btn, .test-link, a, input, select, textarea')) return;
      if (colMeta.isLinkCol && ev.target.closest('.th-label')) return;
      onToggle(colMeta.key);
    });

    if (!colMeta.isLinkCol) {
      th.title = hint;
    }
  }

  let _lastSummaryMeta = null;
  let _lastTestMeta = null;

  function applySummarySort() {
    if (!_lastSummaryMeta) return;
    const { thead, tbody, cols, getValue } = _lastSummaryMeta;
    const activeCol = cols.find(c => c && c.key === summaryState.colKey);
    const type = activeCol ? activeCol.type : 'text';
    const dir = activeCol ? summaryState.dir : null;

    reorderStudentRows(
      tbody,
      'tr[data-summary-student-id]',
      'data-summary-student-id',
      (sid, tr) => getValue(sid, summaryState.colKey, tr),
      type,
      dir
    );
    updateHeaderIndicators(thead, summaryState);
  }

  function attachSummaryTableSort(thead, tbody, classObj, cols, getValue) {
    if (!thead || !tbody || !classObj) return;
    const classId = String(classObj.id);
    if (summaryState.classId !== classId) {
      summaryState.classId = classId;
      summaryState.colKey = null;
      summaryState.dir = null;
    }

    _lastSummaryMeta = { thead, tbody, cols, getValue };
    const ths = thead.querySelectorAll('tr th');
    cols.forEach((colMeta, idx) => {
      const th = ths[idx];
      if (!th || !colMeta || !colMeta.key) return;
      decorateHeaderCell(th, colMeta, (key) => {
        nextSortState(summaryState, key);
        applySummarySort();
      });
    });

    applySummarySort();
  }

  function applyTestSort() {
    if (!_lastTestMeta) return;
    const { thead, tbody, cols, getValue } = _lastTestMeta;
    const activeCol = cols.find(c => c && c.key === testState.colKey);
    const type = activeCol ? activeCol.type : 'text';
    const dir = activeCol ? testState.dir : null;

    reorderStudentRows(
      tbody,
      'tr[data-student-id]',
      'data-student-id',
      (sid, tr) => getValue(sid, testState.colKey, tr),
      type,
      dir
    );
    updateHeaderIndicators(thead, testState);
  }

  function attachTestTableSort(thead, tbody, testKey, cols, getValue) {
    if (!thead || !tbody) return;
    const normalizedKey = String(testKey || '');
    if (testState.testKey !== normalizedKey) {
      testState.testKey = normalizedKey;
      testState.colKey = null;
      testState.dir = null;
    }

    _lastTestMeta = { thead, tbody, cols, getValue };
    const ths = thead.querySelectorAll('tr th');
    cols.forEach((colMeta, idx) => {
      const th = ths[idx];
      if (!th || !colMeta || !colMeta.key) return;
      decorateHeaderCell(th, colMeta, (key) => {
        nextSortState(testState, key);
        applyTestSort();
      });
    });

    applyTestSort();
  }

  function resetSummarySort() {
    summaryState.colKey = null;
    summaryState.dir = null;
    applySummarySort();
  }

  function resetTestSort() {
    testState.colKey = null;
    testState.dir = null;
    applyTestSort();
  }

  global.GsTableSort = {
    attachSummaryTableSort,
    applySummarySort,
    resetSummarySort,
    attachTestTableSort,
    applyTestSort,
    resetTestSort
  };
})(window);
