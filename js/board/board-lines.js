/**
 * Class Management Tools — Board Lined & Squared Ruling Engine
 * Per-page lined/squared background overlay, saved ruling styles, .cstz page reuse,
 * and snap-to-line / snap-to-intersection helpers.
 */
(function (global) {
  'use strict';

  var DEFAULT_COLOR = '#cbd5e1';
  var DEFAULT_SPACING = 32;
  var MIN_SPACING = 12;
  var MAX_SPACING = 160;
  var LINE_COLOR_PRESETS = ['#cbd5e1', '#94a3b8', '#93c5fd', '#fca5a5', '#fcd34d', '#86efac', '#c4b5fd', '#334155'];
  var DEFAULT_LINE_STYLES = [
    { id: 'builtin-lined-slate', name: 'Ruled Slate', type: 'lined', color: '#cbd5e1', spacing: 32, builtin: true },
    { id: 'builtin-lined-blue', name: 'Ruled Blue', type: 'lined', color: '#93c5fd', spacing: 36, builtin: true },
    { id: 'builtin-sq-small', name: 'Squared 24px', type: 'squared', color: '#cbd5e1', spacing: 24, builtin: true },
    { id: 'builtin-sq-med', name: 'Squared 40px', type: 'squared', color: '#94a3b8', spacing: 40, builtin: true }
  ];

  function _t(key, fallback) {
    if (typeof i18n !== 'undefined' && i18n && typeof i18n.t === 'function') {
      var val = i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _normalizeHex(value) {
    if (typeof window.conNormalizeColorHex === 'function') {
      return window.conNormalizeColorHex(value);
    }
    var v = String(value || '').trim();
    if (!v) return '';
    var m = v.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (!m) return '';
    var h = m[1].toLowerCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h;
  }

  function conNormalizeBoardLines(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var type = String(raw.type || '').toLowerCase();
    if (type !== 'lined' && type !== 'squared') return null;
    var color = _normalizeHex(raw.color) || DEFAULT_COLOR;
    var spacing = Math.round(Number(raw.spacing));
    if (!Number.isFinite(spacing) || spacing < MIN_SPACING) {
      spacing = (Number.isFinite(spacing) && spacing > 0) ? MIN_SPACING : DEFAULT_SPACING;
    }
    if (spacing > MAX_SPACING) spacing = MAX_SPACING;
    return { type: type, color: color, spacing: spacing };
  }

  function conGetEffectiveBoardLines() {
    var cur = (typeof _conBoardLines !== 'undefined' && _conBoardLines) ? _conBoardLines : null;
    if (cur && (cur.type === 'lined' || cur.type === 'squared')) {
      return { type: cur.type, color: cur.color || DEFAULT_COLOR, spacing: cur.spacing || DEFAULT_SPACING };
    }
    return { type: 'none', color: DEFAULT_COLOR, spacing: DEFAULT_SPACING };
  }

  function _ensureBoardLinesLayer() {
    var layer = document.getElementById('con-board-lines-layer');
    var brd = document.getElementById('constellation-board');
    if (!layer && brd) {
      layer = document.createElement('div');
      layer.id = 'con-board-lines-layer';
      layer.setAttribute('aria-hidden', 'true');
      brd.insertBefore(layer, brd.firstChild);
    }
    return layer;
  }

  function conSyncBoardLinesLayerSize() {
    var brd = document.getElementById('constellation-board');
    var layer = _ensureBoardLinesLayer();
    if (!brd || !layer) return;
    var w = Math.max(brd.scrollWidth || 0, brd.clientWidth || 0);
    var h = Math.max(brd.scrollHeight || 0, brd.clientHeight || 0);
    if (w > 0) layer.style.width = w + 'px';
    if (h > 0) layer.style.height = h + 'px';
  }

  function conApplyBoardLines() {
    var layer = _ensureBoardLinesLayer();
    var eff = conGetEffectiveBoardLines();
    if (layer) {
      if (eff.type === 'lined') {
        layer.style.display = 'block';
        layer.style.backgroundImage = 'linear-gradient(to bottom, ' + eff.color + ' 1px, transparent 1px)';
        layer.style.backgroundSize = '100% ' + eff.spacing + 'px';
        conSyncBoardLinesLayerSize();
      } else if (eff.type === 'squared') {
        layer.style.display = 'block';
        layer.style.backgroundImage = 'linear-gradient(to right, ' + eff.color + ' 1px, transparent 1px), linear-gradient(to bottom, ' + eff.color + ' 1px, transparent 1px)';
        layer.style.backgroundSize = eff.spacing + 'px ' + eff.spacing + 'px';
        conSyncBoardLinesLayerSize();
      } else {
        layer.style.display = 'none';
        layer.style.backgroundImage = '';
        layer.style.backgroundSize = '';
      }
    }
    var tbBtn = document.getElementById('con-tb-lines-btn');
    if (tbBtn) {
      tbBtn.classList.toggle('con-panel-active', eff.type !== 'none');
    }
    conRenderBoardLinesControls();
  }

  function _readSavedCustomStyles() {
    var cfg = (typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : (window.BOARD_CONFIG || {});
    var list = Array.isArray(cfg.boardLineStyles) ? cfg.boardLineStyles : [];
    if (!list.length) {
      try {
        var raw = localStorage.getItem('cmt_board_line_styles');
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) list = parsed;
        }
      } catch (_) {}
    }
    return list.map(function (st) {
      var norm = conNormalizeBoardLines(st);
      if (!norm) return null;
      return {
        id: String(st.id || ('cls-' + Math.random().toString(36).slice(2, 8))),
        name: String(st.name || (norm.type === 'squared' ? 'Squared' : 'Lined')).slice(0, 32),
        type: norm.type,
        color: norm.color,
        spacing: norm.spacing,
        builtin: false
      };
    }).filter(Boolean);
  }

  function conGetBoardLineStyles() {
    return DEFAULT_LINE_STYLES.concat(_readSavedCustomStyles());
  }

  async function _persistCustomStyles(customStyles) {
    var clean = customStyles.map(function (st) {
      return { id: st.id, name: st.name, type: st.type, color: st.color, spacing: st.spacing };
    });
    try {
      localStorage.setItem('cmt_board_line_styles', JSON.stringify(clean));
    } catch (_) {}
    var existing = (window.BOARD_CONFIG && typeof window.BOARD_CONFIG === 'object')
      ? window.BOARD_CONFIG
      : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {});
    var next = Object.assign({}, existing, { boardLineStyles: clean });
    window.BOARD_CONFIG = next;
    if (typeof BOARD_CONFIG !== 'undefined') BOARD_CONFIG = next;
    if (window.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.saveJson === 'function') {
      try {
        await Desktop.saveJson('user', 'board-config.json', next);
      } catch (_) {}
    }
  }

  async function conSaveBoardLineStyle() {
    var eff = conGetEffectiveBoardLines();
    if (eff.type === 'none') {
      if (typeof mdbToast === 'function') mdbToast(_t('conLinesSelectTypeFirst', 'Choose Lined or Squared first.'), true);
      return;
    }
    var defaultName = (eff.type === 'squared' ? _t('conLinesSquared', 'Squared') : _t('conLinesLined', 'Lined')) + ' ' + eff.spacing + 'px';
    var name = '';
    if (typeof showPrompt === 'function') {
      name = await showPrompt(_t('conLinesStyleNamePrompt', 'Name for this ruling style:'), defaultName);
    } else {
      name = defaultName;
    }
    if (!name || !String(name).trim()) return;
    var custom = _readSavedCustomStyles();
    custom.push({
      id: 'cls-' + Date.now().toString(36),
      name: String(name).trim().slice(0, 32),
      type: eff.type,
      color: eff.color,
      spacing: eff.spacing,
      builtin: false
    });
    await _persistCustomStyles(custom);
    conRenderBoardLinesControls();
    if (typeof mdbToast === 'function') mdbToast(_t('conToastLinesStyleSaved', 'Ruling style saved.'));
  }

  async function conDeleteBoardLineStyle(styleId) {
    var custom = _readSavedCustomStyles().filter(function (s) { return s.id !== styleId; });
    await _persistCustomStyles(custom);
    conRenderBoardLinesControls();
  }

  function conApplyBoardLineStyle(styleId) {
    var all = conGetBoardLineStyles();
    var found = all.find(function (s) { return s.id === styleId; });
    if (!found) return;
    conSetBoardLines({ type: found.type, color: found.color, spacing: found.spacing });
  }

  function conGetOtherPagesWithLines() {
    if (typeof conPageSnapshots === 'undefined' || !Array.isArray(conPageSnapshots)) return [];
    var curIdx = (typeof conCurrentPageIndex === 'number') ? conCurrentPageIndex : 0;
    var out = [];
    conPageSnapshots.forEach(function (snap, idx) {
      if (idx === curIdx || !snap) return;
      var lines = conNormalizeBoardLines(snap.boardLines);
      var bgColor = _normalizeHex(snap.boardBgColor || snap.boardBackgroundColor || '');
      if (lines || bgColor) {
        out.push({
          index: idx,
          pageNumber: idx + 1,
          label: snap.label || (_t('conPageWord', 'Page') + ' ' + (idx + 1)),
          boardLines: lines,
          boardBgColor: bgColor
        });
      }
    });
    return out;
  }

  function conCopyLinesFromPage(pageIdx, includeBgColor) {
    if (typeof conPageSnapshots === 'undefined' || !Array.isArray(conPageSnapshots)) return;
    var snap = conPageSnapshots[pageIdx];
    if (!snap) return;
    var lines = conNormalizeBoardLines(snap.boardLines);
    conSetBoardLines(lines || { type: 'none' }, { silent: true });
    if (includeBgColor !== false) {
      var bgColor = _normalizeHex(snap.boardBgColor || snap.boardBackgroundColor || '');
      if (bgColor && typeof window.conSetBoardBackgroundColor === 'function') {
        window.conSetBoardBackgroundColor(bgColor, { silent: true });
      }
    }
    if (typeof mdbToast === 'function') {
      mdbToast(_t('conToastLinesCopiedFromPage', 'Copied ruling from page {n}.').replace('{n}', String(pageIdx + 1)));
    }
  }

  function conApplyLinesToAllPages() {
    if (typeof conPageSnapshots === 'undefined' || !Array.isArray(conPageSnapshots)) return;
    var norm = conNormalizeBoardLines(_conBoardLines);
    conPageSnapshots.forEach(function (snap, idx) {
      if (!snap) return;
      snap.boardLines = norm ? Object.assign({}, norm) : null;
      if (typeof window._conInvalidatePageDomCache === 'function') {
        window._conInvalidatePageDomCache(idx);
      }
    });
    if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
    if (typeof window.boardSetDirty === 'function') window.boardSetDirty(true);
    if (typeof mdbToast === 'function') {
      mdbToast(_t('conToastLinesAppliedAll', 'Ruling applied to all pages.'));
    }
  }

  function _syncContainerControls(root) {
    if (!root) return;
    var eff = conGetEffectiveBoardLines();
    var isActive = eff.type !== 'none';

    root.querySelectorAll('[data-lines-mode]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-lines-mode') === eff.type);
    });

    var colorInput = root.querySelector('.con-lines-color-input');
    if (colorInput && colorInput.value.toLowerCase() !== eff.color.toLowerCase()) {
      colorInput.value = eff.color;
    }

    var swatchesWrap = root.querySelector('.con-lines-swatches');
    if (swatchesWrap) {
      if (!swatchesWrap.hasChildNodes()) {
        LINE_COLOR_PRESETS.forEach(function (hex) {
          var sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'con-lines-swatch';
          sw.setAttribute('data-lines-color', hex);
          sw.title = hex;
          sw.style.background = hex;
          swatchesWrap.appendChild(sw);
        });
      }
      swatchesWrap.querySelectorAll('.con-lines-swatch').forEach(function (sw) {
        sw.classList.toggle('active', (sw.getAttribute('data-lines-color') || '').toLowerCase() === eff.color.toLowerCase());
      });
    }

    var spacingInput = root.querySelector('.con-lines-spacing-input');
    if (spacingInput && String(spacingInput.value) !== String(eff.spacing)) {
      spacingInput.value = String(eff.spacing);
    }
    var spacingRange = root.querySelector('.con-lines-spacing-range');
    if (spacingRange && String(spacingRange.value) !== String(eff.spacing)) {
      spacingRange.value = String(eff.spacing);
    }
    root.querySelectorAll('[data-lines-spacing]').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-lines-spacing')) === eff.spacing);
    });

    var optionsWrap = root.querySelector('.con-lines-options-wrap');
    if (optionsWrap) {
      optionsWrap.classList.toggle('is-disabled', !isActive);
    }

    var stylesWrap = root.querySelector('.con-lines-styles-list');
    if (stylesWrap) {
      stylesWrap.textContent = '';
      var styles = conGetBoardLineStyles();
      styles.forEach(function (st) {
        var chip = document.createElement('div');
        chip.className = 'con-lines-style-chip';
        if (eff.type === st.type && eff.color === st.color && eff.spacing === st.spacing) {
          chip.classList.add('active');
        }
        var applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'con-lines-style-apply';
        applyBtn.setAttribute('data-lines-apply-style', st.id);
        var dot = document.createElement('span');
        dot.className = 'con-lines-style-dot';
        dot.style.background = st.color;
        applyBtn.appendChild(dot);
        var txt = document.createElement('span');
        txt.textContent = st.name;
        applyBtn.appendChild(txt);
        chip.appendChild(applyBtn);

        if (!st.builtin) {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'con-lines-style-del';
          delBtn.setAttribute('data-lines-del-style', st.id);
          delBtn.title = _t('delete', 'Delete');
          delBtn.textContent = 'x';
          chip.appendChild(delBtn);
        }
        stylesWrap.appendChild(chip);
      });
    }

    var copySelect = root.querySelector('.con-lines-copy-page-select');
    if (copySelect) {
      var prevVal = copySelect.value;
      copySelect.textContent = '';
      var placeholderOpt = document.createElement('option');
      placeholderOpt.value = '';
      placeholderOpt.textContent = _t('conLinesCopyFromPage', 'Copy from page...');
      copySelect.appendChild(placeholderOpt);
      var otherPages = conGetOtherPagesWithLines();
      otherPages.forEach(function (op) {
        var opt = document.createElement('option');
        opt.value = String(op.index);
        var desc = op.boardLines
          ? (op.boardLines.type === 'squared' ? _t('conLinesSquared', 'Squared') : _t('conLinesLined', 'Lined')) + ' ' + op.boardLines.spacing + 'px'
          : _t('conCtxBackground', 'Background');
        opt.textContent = op.label + ' (' + desc + ')';
        copySelect.appendChild(opt);
      });
      copySelect.disabled = otherPages.length === 0;
      if (prevVal && otherPages.some(function (op) { return String(op.index) === prevVal; })) {
        copySelect.value = prevVal;
      }
    }
  }

  function conRenderBoardLinesControls() {
    _syncContainerControls(document.getElementById('con-board-ctx-lines-block'));
    _syncContainerControls(document.getElementById('con-board-lines-popover'));
  }

  function conSetBoardLines(next, opts) {
    opts = opts || {};
    var normalized = conNormalizeBoardLines(next);
    var prev = conNormalizeBoardLines(_conBoardLines);
    var changed = JSON.stringify(prev) !== JSON.stringify(normalized);
    if (changed && !opts.skipUndo && typeof window.conPushUndo === 'function') {
      window.conPushUndo();
    }
    _conBoardLines = normalized;
    if (typeof conPageSnapshots !== 'undefined' && Array.isArray(conPageSnapshots)) {
      var curIdx = (typeof conCurrentPageIndex === 'number') ? conCurrentPageIndex : 0;
      if (conPageSnapshots[curIdx]) {
        conPageSnapshots[curIdx].boardLines = normalized ? Object.assign({}, normalized) : null;
      }
    }
    conApplyBoardLines();

    if (!opts.silent) {
      if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
      if (typeof window.boardSetDirty === 'function') window.boardSetDirty(true);
      if (typeof mdbToast === 'function' && changed) {
        mdbToast(normalized ? _t('conToastLinesUpdated', 'Board lines updated.') : _t('conToastLinesReset', 'Board lines cleared.'));
      }
    }
    if (!opts.skipBroadcast) {
      if (changed && typeof window._conBumpBoardRevision === 'function') {
        window._conBumpBoardRevision();
      }
      if (typeof window._conMirrorSend === 'function') {
        window._conMirrorSend({ type: 'board-lines', lines: normalized });
      } else if (typeof window._conMirrorBroadcast === 'function') {
        window._conMirrorBroadcast();
      }
    }
  }

  function conResetBoardLines(opts) {
    conSetBoardLines(null, Object.assign({ silent: false }, opts || {}));
  }

  function conUpdateBoardLinesProp(patch) {
    var cur = conGetEffectiveBoardLines();
    var nextType = (patch.type !== undefined) ? patch.type : (cur.type === 'none' ? 'lined' : cur.type);
    if (nextType === 'none') {
      conSetBoardLines(null);
      return;
    }
    conSetBoardLines({
      type: nextType,
      color: patch.color !== undefined ? patch.color : cur.color,
      spacing: patch.spacing !== undefined ? patch.spacing : cur.spacing
    });
  }

  function conOpenBoardLinesPopover(anchorEl, opts) {
    opts = opts || {};
    var pop = document.getElementById('con-board-lines-popover');
    if (!pop) return;
    var isOpen = pop.style.display === 'block';
    if (isOpen && !opts.forceOpen) {
      conCloseBoardLinesPopover();
      return;
    }
    conRenderBoardLinesControls();
    pop.style.display = 'block';
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      var rect = anchorEl.getBoundingClientRect();
      var popW = pop.offsetWidth || 292;
      var popH = pop.offsetHeight || 260;
      var left, top;
      if (opts.preferSide) {
        var menuEl = anchorEl.closest ? anchorEl.closest('#con-board-ctx-menu') : null;
        var refRect = menuEl ? menuEl.getBoundingClientRect() : rect;
        left = refRect.right + 8;
        if (left + popW > window.innerWidth - 8) {
          left = refRect.left - popW - 8;
        }
        left = Math.max(8, Math.min(window.innerWidth - popW - 8, left));
        top = Math.max(8, Math.min(window.innerHeight - popH - 8, rect.top));
      } else {
        left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
        top = Math.max(8, Math.min(window.innerHeight - popH - 8, rect.bottom + 6));
      }
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    }
  }

  function conCloseBoardLinesPopover() {
    var pop = document.getElementById('con-board-lines-popover');
    if (pop) pop.style.display = 'none';
  }

  // ---- Snap & Intersection Helpers ----

  function conSnapPointToBoardLines(x, y, snapDist) {
    var lines = conNormalizeBoardLines(_conBoardLines);
    var snapOn = (typeof window.conGetSnapEnabled === 'function')
      ? window.conGetSnapEnabled()
      : (typeof conSnapEnabled !== 'undefined' ? !!conSnapEnabled : false);
    if (!lines || !snapOn) {
      return { x: x, y: y, snappedX: false, snappedY: false, ix: null, iy: null };
    }
    var dist = Number.isFinite(Number(snapDist)) ? Number(snapDist) : 10;
    var sp = lines.spacing;
    var outX = x;
    var outY = y;
    var snappedX = false;
    var snappedY = false;

    var nearestY = Math.round(y / sp) * sp;
    if (Math.abs(y - nearestY) <= dist) {
      outY = nearestY;
      snappedY = true;
    }
    if (lines.type === 'squared') {
      var nearestX = Math.round(x / sp) * sp;
      if (Math.abs(x - nearestX) <= dist) {
        outX = nearestX;
        snappedX = true;
      }
    }
    return {
      x: outX,
      y: outY,
      snappedX: snappedX,
      snappedY: snappedY,
      ix: snappedX ? outX : null,
      iy: snappedY ? outY : null
    };
  }

  function conSnapAnchorsToBoardLines(anchorsX, anchorsY, snapDist) {
    var lines = conNormalizeBoardLines(_conBoardLines);
    if (!lines) return { bestSnapX: null, bestSnapY: null };
    var dist = Number.isFinite(Number(snapDist)) ? Number(snapDist) : 8;
    var sp = lines.spacing;
    var bestSnapX = null;
    var bestSnapY = null;

    if (Array.isArray(anchorsY)) {
      anchorsY.forEach(function (da) {
        var nearest = Math.round(da / sp) * sp;
        var diff = Math.abs(da - nearest);
        if (diff < dist && (!bestSnapY || diff < bestSnapY.diff)) {
          bestSnapY = { shift: nearest - da, line: nearest, diff: diff };
        }
      });
    }
    if (lines.type === 'squared' && Array.isArray(anchorsX)) {
      anchorsX.forEach(function (da) {
        var nearest = Math.round(da / sp) * sp;
        var diff = Math.abs(da - nearest);
        if (diff < dist && (!bestSnapX || diff < bestSnapX.diff)) {
          bestSnapX = { shift: nearest - da, line: nearest, diff: diff };
        }
      });
    }
    return { bestSnapX: bestSnapX, bestSnapY: bestSnapY };
  }

  // Click-outside & Escape dismissal for toolbar popover
  document.addEventListener('mousedown', function (e) {
    var pop = document.getElementById('con-board-lines-popover');
    if (!pop || pop.style.display !== 'block') return;
    if (pop.contains(e.target)) return;
    if (e.target && e.target.closest && (e.target.closest('#con-tb-lines-btn') || e.target.closest('#con-board-ctx-lines-block') || e.target.closest('[data-action="board_lines"]'))) return;
    conCloseBoardLinesPopover();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') conCloseBoardLinesPopover();
  });

  global.conNormalizeBoardLines = window.conNormalizeBoardLines = conNormalizeBoardLines;
  global.conGetEffectiveBoardLines = window.conGetEffectiveBoardLines = conGetEffectiveBoardLines;
  global.conSyncBoardLinesLayerSize = window.conSyncBoardLinesLayerSize = conSyncBoardLinesLayerSize;
  global.conApplyBoardLines = window.conApplyBoardLines = conApplyBoardLines;
  global.conGetBoardLineStyles = window.conGetBoardLineStyles = conGetBoardLineStyles;
  global.conSaveBoardLineStyle = window.conSaveBoardLineStyle = conSaveBoardLineStyle;
  global.conDeleteBoardLineStyle = window.conDeleteBoardLineStyle = conDeleteBoardLineStyle;
  global.conApplyBoardLineStyle = window.conApplyBoardLineStyle = conApplyBoardLineStyle;
  global.conGetOtherPagesWithLines = window.conGetOtherPagesWithLines = conGetOtherPagesWithLines;
  global.conCopyLinesFromPage = window.conCopyLinesFromPage = conCopyLinesFromPage;
  global.conApplyLinesToAllPages = window.conApplyLinesToAllPages = conApplyLinesToAllPages;
  global.conRenderBoardLinesControls = window.conRenderBoardLinesControls = conRenderBoardLinesControls;
  global.conSetBoardLines = window.conSetBoardLines = conSetBoardLines;
  global.conResetBoardLines = window.conResetBoardLines = conResetBoardLines;
  global.conUpdateBoardLinesProp = window.conUpdateBoardLinesProp = conUpdateBoardLinesProp;
  global.conOpenBoardLinesPopover = window.conOpenBoardLinesPopover = conOpenBoardLinesPopover;
  global.conCloseBoardLinesPopover = window.conCloseBoardLinesPopover = conCloseBoardLinesPopover;
  global.conSnapPointToBoardLines = window.conSnapPointToBoardLines = conSnapPointToBoardLines;
  global.conSnapAnchorsToBoardLines = window.conSnapAnchorsToBoardLines = conSnapAnchorsToBoardLines;
})(typeof window !== 'undefined' ? window : globalThis);
