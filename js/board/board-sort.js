// =========================================================================
// SPATIAL SORTING SYSTEM (Nodes, Notes, Media)
// =========================================================================
(function (global) {
  'use strict';

  function _conSortT(key, fallback) {
    if (typeof i18n !== 'undefined' && typeof i18n.t === 'function') {
      const val = i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _conGetSortTargets() {
    let targets = (typeof window.conGetMultiSelectedTargets === 'function')
      ? window.conGetMultiSelectedTargets()
      : [];

    // Also include single selected node if conMultiSelected was empty
    if (targets.length === 1 || targets.length === 0) {
      const sid = window.conSelected;
      if (sid && !targets.some(t => t.type === 'node' && String(t.id) === String(sid))) {
        const nodesList = (typeof window.conGetNodes === 'function')
          ? window.conGetNodes()
          : (window.conNodes || []);
        const n = nodesList.find(x => x && String(x.id) === String(sid));
        const isLocked = n && typeof window.conIsNodeLocked === 'function' ? window.conIsNodeLocked(n) : !!(n && n.locked);
        if (n && !isLocked) {
          const el = n.el || document.querySelector(`.con-node[data-id="${n.id}"]`);
          targets = targets.concat([{
            type: 'node',
            id: n.id,
            item: n,
            el: el,
            x: typeof n.x === 'number' ? n.x : 0,
            y: typeof n.y === 'number' ? n.y : 0,
            width: (el && el.offsetWidth) ? el.offsetWidth : 80,
            height: (el && el.offsetHeight) ? el.offsetHeight : 32
          }]);
        }
      }
    }

    return targets;
  }

  function _conExtractTargetText(t) {
    if (!t) return '';
    const item = t.item || {};
    if (t.type === 'node') {
      if (typeof item.text === 'string' && item.text.trim()) return item.text.trim();
      if (typeof item.word === 'string' && item.word.trim()) return item.word.trim();
      if (typeof item.linkTitle === 'string' && item.linkTitle.trim()) return item.linkTitle.trim();
      if (typeof item.soundName === 'string' && item.soundName.trim()) return item.soundName.trim();
      if (typeof item.videoName === 'string' && item.videoName.trim()) return item.videoName.trim();
      if (t.el) {
        const txtEl = t.el.querySelector('.con-node-text, .con-word-text');
        if (txtEl && txtEl.textContent) return txtEl.textContent.trim();
        return (t.el.textContent || '').trim();
      }
      return '';
    }
    if (t.type === 'note') {
      if (typeof item.text === 'string' && item.text.trim()) return item.text.trim();
      if (t.el) {
        const body = t.el.querySelector('.wn-note-body, .con-note-body, [contenteditable]');
        if (body && body.textContent) return body.textContent.trim();
        return (t.el.textContent || '').trim();
      }
      return '';
    }
    if (t.type === 'media') {
      return String(item.title || item.name || item.fileName || item.soundName || item.videoName || item.linkTitle || '').trim();
    }
    return '';
  }

  function _conCountOnlyLetters(text) {
    if (!text) return 0;
    const matches = text.match(/\p{L}/gu);
    return matches ? matches.length : 0;
  }

  function _conExtractTargetNumber(t) {
    if (!t || !t.item) return null;
    if (t.type === 'node' && typeof t.item.nodeNumber === 'number') return t.item.nodeNumber;
    if (t.type === 'note' && typeof t.item.noteNumber === 'number') return t.item.noteNumber;
    if (t.type === 'media' && typeof t.item.mediaNumber === 'number') return t.item.mediaNumber;
    return null;
  }

  function _conExtractTargetColorKey(t) {
    if (!t || !t.item) return '';
    const item = t.item;
    if (item.presetKey) return String(item.presetKey).toLowerCase();
    if (item.color) return String(item.color).toLowerCase();
    if (item.bgColor) return String(item.bgColor).toLowerCase();
    if (t.el && t.el.style && t.el.style.backgroundColor) return String(t.el.style.backgroundColor).toLowerCase();
    return '';
  }

  const _CON_SORT_CRITERIA = [
    { id: 'alpha-asc', labelKey: 'conSortCritAlphaAsc', fallback: 'A -> Z' },
    { id: 'alpha-desc', labelKey: 'conSortCritAlphaDesc', fallback: 'Z -> A' },
    { id: 'letters-asc', labelKey: 'conSortCritLettersAsc', fallback: 'Shortest' },
    { id: 'letters-desc', labelKey: 'conSortCritLettersDesc', fallback: 'Longest' },
    { id: 'number-asc', labelKey: 'conSortCritNumber', fallback: '1 -> 9' },
    { id: 'color', labelKey: 'conSortCritColor', fallback: 'Color' },
    { id: 'random', labelKey: 'conSortCritRandom', fallback: 'Shuffle' },
    { id: 'reverse', labelKey: 'conSortCritReverse', fallback: 'Reverse' }
  ];

  const _CON_SORT_DIRECTIONS = [
    {
      id: 'tl-br',
      key: 'conNumberDirTlBr',
      fallback: 'Row by row from top-left to bottom-right',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4L12 12"/><path d="M7.5 12H12V7.5"/></svg>'
    },
    {
      id: 'tr-bl',
      key: 'conNumberDirTrBl',
      fallback: 'Row by row from top-right to bottom-left',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4L4 12"/><path d="M8.5 12H4V7.5"/></svg>'
    },
    {
      id: 'bl-tr',
      key: 'conNumberDirBlTr',
      fallback: 'Row by row from bottom-left to top-right',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12L12 4"/><path d="M7.5 4H12V8.5"/></svg>'
    },
    {
      id: 'br-tl',
      key: 'conNumberDirBrTl',
      fallback: 'Row by row from bottom-right to top-left',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12L4 4"/><path d="M8.5 4H4V8.5"/></svg>'
    },
    {
      id: 'col-lr',
      key: 'conNumberDirColLr',
      fallback: 'Column by column from left to right, top to bottom',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3V13"/><path d="M2 11L4 13L6 11"/><path d="M8.5 8H14"/><path d="M12 6L14 8L12 10"/></svg>'
    },
    {
      id: 'col-rl',
      key: 'conNumberDirColRl',
      fallback: 'Column by column from right to left, top to bottom',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3V13"/><path d="M10 11L12 13L14 11"/><path d="M7.5 8H2"/><path d="M4 6L2 8L4 10"/></svg>'
    },
    {
      id: 'strict-lr',
      key: 'conNumberDirStrictLr',
      fallback: 'Strictly left to right by horizontal position',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8H13.5"/><path d="M10 4.5L13.5 8L10 11.5"/></svg>'
    },
    {
      id: 'strict-tb',
      key: 'conNumberDirStrictTb',
      fallback: 'Strictly top to bottom by vertical position',
      svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5V13.5"/><path d="M4.5 10L8 13.5L11.5 10"/></svg>'
    }
  ];

  const _CON_SORT_LAYOUTS = [
    { id: 'slots', labelKey: 'conSortLayoutSlots', fallback: 'Keep Positions' },
    { id: 'grid', labelKey: 'conSortLayoutGrid', fallback: 'Tidy Grid' },
    { id: 'line', labelKey: 'conSortLayoutLine', fallback: 'Row / Column' }
  ];

  const _CON_SORT_GAPS = [
    { id: 10, labelKey: 'conSortGapCompact', fallback: 'Compact' },
    { id: 20, labelKey: 'conSortGapNormal', fallback: 'Normal' },
    { id: 34, labelKey: 'conSortGapWide', fallback: 'Wide' }
  ];

  function _conSortSpatialSlots(items, direction) {
    const dir = direction || 'tl-br';
    const TOL = 30;
    return items.slice().sort((a, b) => {
      const ax = a.cx, ay = a.cy;
      const bx = b.cx, by = b.cy;
      if (dir === 'tl-br') {
        const dy = ay - by;
        return (Math.abs(dy) > TOL) ? dy : (ax - bx);
      }
      if (dir === 'tr-bl') {
        const dy = ay - by;
        return (Math.abs(dy) > TOL) ? dy : (bx - ax);
      }
      if (dir === 'bl-tr') {
        const dy = by - ay;
        return (Math.abs(dy) > TOL) ? dy : (ax - bx);
      }
      if (dir === 'br-tl') {
        const dy = by - ay;
        return (Math.abs(dy) > TOL) ? dy : (bx - ax);
      }
      if (dir === 'col-lr') {
        const dx = ax - bx;
        return (Math.abs(dx) > TOL) ? dx : (ay - by);
      }
      if (dir === 'col-rl') {
        const dx = bx - ax;
        return (Math.abs(dx) > TOL) ? dx : (ay - by);
      }
      if (dir === 'strict-lr') {
        return (ax !== bx) ? (ax - bx) : (ay - by);
      }
      if (dir === 'strict-tb') {
        return (ay !== by) ? (ay - by) : (ax - bx);
      }
      return 0;
    });
  }

  function _conSortTargetsByCriterion(targets, criterion, direction) {
    const enriched = targets.map(t => {
      const text = _conExtractTargetText(t);
      return {
        target: t,
        text: text,
        letterCount: _conCountOnlyLetters(text),
        num: _conExtractTargetNumber(t),
        colorKey: _conExtractTargetColorKey(t),
        cx: t.x + (t.width || 80) / 2,
        cy: t.y + (t.height || 32) / 2
      };
    });

    if (criterion === 'reverse') {
      return _conSortSpatialSlots(enriched, direction).reverse().map(e => e.target);
    }

    if (criterion === 'random') {
      const arr = enriched.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr.map(e => e.target);
    }

    const cmpAlpha = (a, b) => a.text.localeCompare(b.text, undefined, { numeric: true, sensitivity: 'base' });

    enriched.sort((a, b) => {
      if (criterion === 'alpha-asc') {
        const c = cmpAlpha(a, b);
        return c !== 0 ? c : (a.cy - b.cy || a.cx - b.cx);
      }
      if (criterion === 'alpha-desc') {
        const c = cmpAlpha(b, a);
        return c !== 0 ? c : (a.cy - b.cy || a.cx - b.cx);
      }
      if (criterion === 'letters-asc') {
        const diff = a.letterCount - b.letterCount;
        return diff !== 0 ? diff : cmpAlpha(a, b);
      }
      if (criterion === 'letters-desc') {
        const diff = b.letterCount - a.letterCount;
        return diff !== 0 ? diff : cmpAlpha(a, b);
      }
      if (criterion === 'number-asc') {
        const aHas = a.num !== null;
        const bHas = b.num !== null;
        if (aHas && bHas) return a.num - b.num;
        if (aHas) return -1;
        if (bHas) return 1;
        return cmpAlpha(a, b);
      }
      if (criterion === 'color') {
        const c = a.colorKey.localeCompare(b.colorKey);
        return c !== 0 ? c : cmpAlpha(a, b);
      }
      return 0;
    });

    return enriched.map(e => e.target);
  }

  function _conApplyGridLayout(sortedTargets, direction, gap) {
    const n = sortedTargets.length;
    const bounds = (typeof window.conGetSelectionBounds === 'function')
      ? window.conGetSelectionBounds(sortedTargets)
      : { left: sortedTargets[0].x, top: sortedTargets[0].y, width: 400, height: 300 };

    const isColMajor = (direction === 'col-lr' || direction === 'col-rl' || direction === 'strict-tb');
    const ratio = Math.max(0.35, Math.min(3, (bounds.width || 400) / Math.max(1, bounds.height || 300)));
    let cols = isColMajor
      ? Math.max(1, Math.round(Math.sqrt(n / ratio)))
      : Math.max(1, Math.round(Math.sqrt(n * ratio)));
    cols = Math.max(1, Math.min(n, cols));
    const rows = Math.ceil(n / cols);

    const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
    for (let i = 0; i < n; i++) {
      let r, c;
      if (direction === 'col-lr' || direction === 'strict-tb') {
        c = Math.floor(i / rows);
        r = i % rows;
      } else if (direction === 'col-rl') {
        c = (cols - 1) - Math.floor(i / rows);
        r = i % rows;
      } else if (direction === 'tr-bl') {
        r = Math.floor(i / cols);
        c = (cols - 1) - (i % cols);
      } else if (direction === 'bl-tr') {
        r = (rows - 1) - Math.floor(i / cols);
        c = i % cols;
      } else if (direction === 'br-tl') {
        r = (rows - 1) - Math.floor(i / cols);
        c = (cols - 1) - (i % cols);
      } else {
        // tl-br / strict-lr
        r = Math.floor(i / cols);
        c = i % cols;
      }
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        grid[r][c] = sortedTargets[i];
      }
    }

    const colWidths = Array(cols).fill(0);
    const rowHeights = Array(rows).fill(0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = grid[r][c];
        if (!t) continue;
        colWidths[c] = Math.max(colWidths[c], t.width || 80);
        rowHeights[r] = Math.max(rowHeights[r], t.height || 32);
      }
    }

    const colX = [];
    let curX = Math.max(8, bounds.left);
    for (let c = 0; c < cols; c++) {
      colX[c] = curX;
      curX += colWidths[c] + gap;
    }

    const rowY = [];
    let curY = Math.max(8, bounds.top);
    for (let r = 0; r < rows; r++) {
      rowY[r] = curY;
      curY += rowHeights[r] + gap;
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = grid[r][c];
        if (!t) continue;
        t.x = colX[c] + (colWidths[c] - (t.width || 80)) / 2;
        t.y = rowY[r] + (rowHeights[r] - (t.height || 32)) / 2;
      }
    }
  }

  function _conApplyLineLayout(sortedTargets, direction, gap) {
    const bounds = (typeof window.conGetSelectionBounds === 'function')
      ? window.conGetSelectionBounds(sortedTargets)
      : { left: sortedTargets[0].x, top: sortedTargets[0].y, centerX: sortedTargets[0].x + 40, centerY: sortedTargets[0].y + 16 };

    const isVertical = (direction === 'col-lr' || direction === 'col-rl' || direction === 'strict-tb');
    const isReverseAxis = (direction === 'tr-bl' || direction === 'br-tl' || direction === 'bl-tr');

    if (isVertical) {
      const ordered = (direction === 'bl-tr' || direction === 'br-tl') ? sortedTargets.slice().reverse() : sortedTargets;
      let curY = Math.max(8, bounds.top);
      ordered.forEach(t => {
        t.x = Math.max(8, bounds.centerX - (t.width || 80) / 2);
        t.y = curY;
        curY += (t.height || 32) + gap;
      });
    } else {
      const ordered = (direction === 'tr-bl' || direction === 'br-tl') ? sortedTargets.slice().reverse() : sortedTargets;
      let curX = Math.max(8, bounds.left);
      ordered.forEach(t => {
        t.x = curX;
        t.y = Math.max(8, bounds.centerY - (t.height || 32) / 2);
        curX += (t.width || 80) + gap;
      });
      if (isReverseAxis && direction === 'bl-tr') {
        // Already left-to-right
      }
    }
  }

  function conApplySpatialSort(opts) {
    const targets = _conGetSortTargets();
    if (targets.length < 2) {
      if (typeof showToast === 'function') {
        showToast(_conSortT('conSortNeedSelection', 'Select at least 2 elements to sort'), true);
      }
      return false;
    }

    const criterion = (opts && opts.criterion) || 'alpha-asc';
    const direction = (opts && opts.direction) || 'tl-br';
    const layout = (opts && opts.layout) || 'slots';
    const gap = (opts && typeof opts.gap === 'number') ? opts.gap : 20;

    if (typeof window.conPushUndo === 'function') window.conPushUndo();

    const sorted = _conSortTargetsByCriterion(targets, criterion, direction);

    if (layout === 'slots') {
      const slots = _conSortSpatialSlots(
        targets.map(t => ({
          cx: t.x + (t.width || 80) / 2,
          cy: t.y + (t.height || 32) / 2
        })),
        direction
      );
      sorted.forEach((t, idx) => {
        const slot = slots[idx];
        t.x = Math.max(8, slot.cx - (t.width || 80) / 2);
        t.y = Math.max(8, slot.cy - (t.height || 32) / 2);
      });
    } else if (layout === 'grid') {
      _conApplyGridLayout(sorted, direction, gap);
    } else if (layout === 'line') {
      _conApplyLineLayout(sorted, direction, gap);
    }

    if (typeof window.conCommitSelectedLayout === 'function') {
      window.conCommitSelectedLayout(sorted);
    }
    if (typeof window.wnStyleRefreshPosition === 'function') {
      window.wnStyleRefreshPosition();
    }
    return true;
  }

  function conCloseSortPopover() {
    const pop = document.getElementById('con-sort-popover');
    if (pop) {
      if (pop._onDocClick) {
        document.removeEventListener('pointerdown', pop._onDocClick, true);
      }
      pop.remove();
    }
  }

  function _conGetSortAnchorRect() {
    const btn = document.getElementById('con-sort-btn');
    if (btn) {
      const r = btn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) {
        return r;
      }
    }
    return null;
  }

  function _conPositionSortPopover(popover, anchorRect) {
    popover.style.visibility = 'hidden';
    document.body.appendChild(popover);
    const popRect = popover.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;

    let left;
    let top;
    if (anchorRect && anchorRect.width > 0 && anchorRect.height > 0) {
      left = anchorRect.left + (anchorRect.width / 2) - (popRect.width / 2);
      top = anchorRect.bottom + 8;
      if (top + popRect.height > vh - 10) {
        top = anchorRect.top - popRect.height - 8;
      }
    } else {
      left = (vw - popRect.width) / 2;
      top = 70;
    }

    left = Math.max(8, Math.min(left, vw - popRect.width - 8));
    top = Math.max(8, Math.min(top, vh - popRect.height - 8));
    popover.style.left = Math.round(left) + 'px';
    popover.style.top = Math.round(top) + 'px';
    popover.style.visibility = '';
  }

  function conShowSortPopover(targets, anchorRect) {
    conCloseSortPopover();
    if (typeof window.conCloseNumberingPopover === 'function') window.conCloseNumberingPopover();
    if (typeof window.conCloseAllContextMenus === 'function') window.conCloseAllContextMenus();

    const state = {
      criterion: window._conLastSortCriterion || 'alpha-asc',
      direction: window._conLastSortDirection || 'tl-br',
      layout: window._conLastSortLayout || 'slots',
      gap: (typeof window._conLastSortGap === 'number') ? window._conLastSortGap : 20
    };

    const pop = document.createElement('div');
    pop.id = 'con-sort-popover';
    pop.setAttribute('role', 'dialog');
    const titleText = _conSortT('conSortPopoverTitle', 'Sort Elements');
    pop.setAttribute('aria-label', titleText);

    // Header
    const header = document.createElement('div');
    header.className = 'con-numbering-popover-header';

    const icon = document.createElement('img');
    icon.src = '../assets/icons/order.svg';
    icon.className = 'btn-icon';
    icon.alt = '';
    icon.style.width = '16px';
    icon.style.height = '16px';
    icon.style.margin = '0';
    header.appendChild(icon);

    const titleSpan = document.createElement('span');
    titleSpan.textContent = titleText;
    header.appendChild(titleSpan);

    const countPill = document.createElement('span');
    countPill.className = 'con-numbering-list-count';
    countPill.textContent = _conSortT('conNumberListItemsCount', '{n} items').replace('{n}', String(targets.length));
    header.appendChild(countPill);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'action-btn btn-grey con-numbering-popover-close';
    closeBtn.title = _conSortT('btnClose', 'Close');
    closeBtn.setAttribute('aria-label', _conSortT('btnClose', 'Close'));
    closeBtn.textContent = 'x';
    closeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      conCloseSortPopover();
    });
    header.appendChild(closeBtn);
    pop.appendChild(header);

    // Section 1: Sort By
    const critSec = document.createElement('div');
    critSec.className = 'con-numbering-popover-section';
    const critLbl = document.createElement('div');
    critLbl.className = 'con-numbering-section-label';
    critLbl.textContent = _conSortT('conSortCriteriaLabel', 'Sort By');
    critSec.appendChild(critLbl);

    const critRow = document.createElement('div');
    critRow.className = 'con-numbering-type-row';

    const refreshCrit = function () {
      critRow.querySelectorAll('.con-num-type-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.crit === state.criterion);
      });
    };

    _CON_SORT_CRITERIA.forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-num-type-chip' + (state.criterion === c.id ? ' active' : '');
      btn.dataset.crit = c.id;
      btn.textContent = _conSortT(c.labelKey, c.fallback);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.criterion = c.id;
        window._conLastSortCriterion = c.id;
        refreshCrit();
      });
      critRow.appendChild(btn);
    });
    critSec.appendChild(critRow);
    pop.appendChild(critSec);

    // Section 2: Direction
    const dirSec = document.createElement('div');
    dirSec.className = 'con-numbering-popover-section';
    const dirLbl = document.createElement('div');
    dirLbl.className = 'con-numbering-section-label';
    dirLbl.textContent = _conSortT('conNumberDirectionLabel', 'Direction');
    dirSec.appendChild(dirLbl);

    const dirRow = document.createElement('div');
    dirRow.className = 'con-numbering-dir-row';

    const refreshDir = function () {
      dirRow.querySelectorAll('.con-num-dir-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.dir === state.direction);
      });
    };

    _CON_SORT_DIRECTIONS.forEach(d => {
      const tip = _conSortT(d.key, d.fallback);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-num-dir-chip' + (state.direction === d.id ? ' active' : '');
      btn.dataset.dir = d.id;
      btn.title = tip;
      btn.setAttribute('data-hover-help', tip);
      btn.setAttribute('aria-label', tip);
      btn.innerHTML = d.svg;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.direction = d.id;
        window._conLastSortDirection = d.id;
        refreshDir();
      });
      dirRow.appendChild(btn);
    });
    dirSec.appendChild(dirRow);
    pop.appendChild(dirSec);

    // Section 3: Spatial Layout & Spacing
    const layoutSec = document.createElement('div');
    layoutSec.className = 'con-numbering-popover-section';
    const layoutLbl = document.createElement('div');
    layoutLbl.className = 'con-numbering-section-label';
    layoutLbl.textContent = _conSortT('conSortLayoutLabel', 'Layout');
    layoutSec.appendChild(layoutLbl);

    const layoutRow = document.createElement('div');
    layoutRow.className = 'con-numbering-type-row';

    const gapWrap = document.createElement('div');
    gapWrap.className = 'con-sort-gap-wrap';
    const gapLbl = document.createElement('span');
    gapLbl.className = 'con-numbering-section-label';
    gapLbl.textContent = _conSortT('conSortSpacingLabel', 'Spacing');
    gapWrap.appendChild(gapLbl);

    const gapRow = document.createElement('div');
    gapRow.className = 'con-numbering-type-row';

    const refreshLayout = function () {
      layoutRow.querySelectorAll('.con-num-type-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.layout === state.layout);
      });
      gapWrap.style.display = (state.layout === 'slots') ? 'none' : 'flex';
      gapRow.querySelectorAll('.con-num-type-chip').forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.gap) === state.gap);
      });
    };

    _CON_SORT_LAYOUTS.forEach(l => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-num-type-chip' + (state.layout === l.id ? ' active' : '');
      btn.dataset.layout = l.id;
      btn.textContent = _conSortT(l.labelKey, l.fallback);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.layout = l.id;
        window._conLastSortLayout = l.id;
        refreshLayout();
      });
      layoutRow.appendChild(btn);
    });
    layoutSec.appendChild(layoutRow);

    _CON_SORT_GAPS.forEach(g => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-num-type-chip' + (state.gap === g.id ? ' active' : '');
      btn.dataset.gap = String(g.id);
      btn.textContent = _conSortT(g.labelKey, g.fallback);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        state.gap = g.id;
        window._conLastSortGap = g.id;
        refreshLayout();
      });
      gapRow.appendChild(btn);
    });
    gapWrap.appendChild(gapRow);
    layoutSec.appendChild(gapWrap);
    refreshLayout();
    pop.appendChild(layoutSec);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'con-numbering-popover-actions';

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'action-btn con-numbering-choice-btn con-btn-continue';
    applyBtn.textContent = _conSortT('conSortApplyBtn', 'Apply Sort');
    applyBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      window._conLastSortCriterion = state.criterion;
      window._conLastSortDirection = state.direction;
      window._conLastSortLayout = state.layout;
      window._conLastSortGap = state.gap;
      conCloseSortPopover();
      conApplySpatialSort(state);
    });
    actions.appendChild(applyBtn);
    pop.appendChild(actions);

    const onDocClick = function (e) {
      if (!pop.contains(e.target)) {
        conCloseSortPopover();
      }
    };
    pop._onDocClick = onDocClick;
    setTimeout(() => {
      document.addEventListener('pointerdown', onDocClick, true);
    }, 80);

    _conPositionSortPopover(pop, anchorRect || _conGetSortAnchorRect());
  }

  function conTriggerSpatialSort(anchorEl) {
    const targets = _conGetSortTargets();
    if (targets.length < 2) {
      if (typeof showToast === 'function') {
        showToast(_conSortT('conSortNeedSelection', 'Select at least 2 elements to sort'), true);
      }
      return;
    }
    const anchorRect = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
      ? anchorEl.getBoundingClientRect()
      : null;
    conShowSortPopover(targets, anchorRect);
  }

  global.conApplySpatialSort = conApplySpatialSort;
  global.conCloseSortPopover = conCloseSortPopover;
  global.conShowSortPopover = conShowSortPopover;
  global.conTriggerSpatialSort = conTriggerSpatialSort;
})(window);
