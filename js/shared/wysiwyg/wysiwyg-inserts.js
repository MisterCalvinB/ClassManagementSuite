(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};
  var _activePopover = null;
  var _outsideHandler = null;
  var _escHandler = null;

  var PALETTE = [
    '#333333', '#555555', '#888888', '#c96b6b', '#d98a4e', '#e2c96e',
    '#6abf8e', '#5b8fcc', '#8b7cc2', '#a86b99', '#2f6f6d', '#8c5a3c'
  ];

  var KATEX_CHIPS = [
    { label: 'a/b', tex: '\\frac{a}{b}' },
    { label: 'sqrt', tex: '\\sqrt{x}' },
    { label: 'x^n', tex: 'x^{n}' },
    { label: 'x_i', tex: 'x_{i}' },
    { label: 'sum', tex: '\\sum_{i=1}^{n}' },
    { label: 'int', tex: '\\int_{a}^{b}' },
    { label: 'alpha', tex: '\\alpha' },
    { label: 'pi', tex: '\\pi' },
    { label: 'leq', tex: '\\leq' },
    { label: 'neq', tex: '\\neq' }
  ];

  function _t(key, fallback) {
    if (root.i18n && typeof root.i18n.t === 'function') {
      var val = root.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof root.t === 'function') {
      var val2 = root.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return fallback || key;
  }

  function closePopover() {
    if (_activePopover && _activePopover.parentNode) {
      _activePopover.parentNode.removeChild(_activePopover);
    }
    _activePopover = null;
    if (_outsideHandler) {
      document.removeEventListener('mousedown', _outsideHandler, true);
      _outsideHandler = null;
    }
    if (_escHandler) {
      document.removeEventListener('keydown', _escHandler, true);
      _escHandler = null;
    }
  }

  function createPopover(anchorEl, titleText) {
    closePopover();
    var pop = document.createElement('div');
    pop.className = 'wy-popover';
    pop.setAttribute('role', 'dialog');

    if (titleText) {
      var title = document.createElement('div');
      title.className = 'wy-popover-title';
      title.textContent = titleText;
      pop.appendChild(title);
    }

    document.body.appendChild(pop);

    // Position near anchor button within viewport
    var rect = anchorEl && anchorEl.getBoundingClientRect
      ? anchorEl.getBoundingClientRect()
      : { left: 100, bottom: 100, top: 80 };
    var left = Math.max(8, Math.min(rect.left, window.innerWidth - 320));
    var top = rect.bottom + 6;
    if (top + 240 > window.innerHeight) {
      top = Math.max(8, rect.top - 220);
    }
    pop.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(top) + 'px,0)';

    _activePopover = pop;
    _outsideHandler = function (e) {
      if (_activePopover && !_activePopover.contains(e.target) && (!anchorEl || !anchorEl.contains(e.target))) {
        closePopover();
      }
    };
    _escHandler = function (e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closePopover();
      }
    };
    setTimeout(function () {
      document.addEventListener('mousedown', _outsideHandler, true);
      document.addEventListener('keydown', _escHandler, true);
    }, 0);

    return pop;
  }

  function appendActions(pop, onSubmit, submitLabel) {
    var row = document.createElement('div');
    row.className = 'wy-popover-actions';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'wy-popover-btn';
    cancelBtn.textContent = _t('wyCancel', 'Cancel');
    cancelBtn.addEventListener('click', closePopover);

    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'wy-popover-btn wy-popover-btn--primary';
    okBtn.textContent = submitLabel || _t('wyInsert', 'Insert');
    okBtn.addEventListener('click', function () {
      onSubmit();
      closePopover();
    });

    row.appendChild(cancelBtn);
    row.appendChild(okBtn);
    pop.appendChild(row);
    return okBtn;
  }

  // Generic schema-driven popover so custom options need zero UI boilerplate
  function openFormPopover(anchorEl, titleText, fields, onSubmit) {
    var pop = createPopover(anchorEl, titleText);
    var inputs = {};
    (fields || []).forEach(function (f) {
      var wrap = document.createElement('div');
      wrap.className = 'wy-popover-field';
      if (f.label || f.labelKey) {
        var lbl = document.createElement('label');
        lbl.className = 'wy-popover-label';
        lbl.textContent = f.labelKey ? _t(f.labelKey, f.label || f.name) : f.label;
        wrap.appendChild(lbl);
      }

      var ctrl;
      if (f.type === 'select') {
        ctrl = document.createElement('select');
        ctrl.className = 'wy-popover-select';
        (f.options || []).forEach(function (opt) {
          var o = document.createElement('option');
          o.value = typeof opt === 'object' ? opt.value : opt;
          o.textContent = typeof opt === 'object' ? opt.label : opt;
          ctrl.appendChild(o);
        });
      } else if (f.type === 'textarea') {
        ctrl = document.createElement('textarea');
        ctrl.className = 'wy-popover-textarea';
        ctrl.rows = f.rows || 3;
      } else {
        ctrl = document.createElement('input');
        ctrl.type = f.type || 'text';
        ctrl.className = 'wy-popover-input';
      }
      if (f.placeholder || f.placeholderKey) {
        ctrl.placeholder = f.placeholderKey ? _t(f.placeholderKey, f.placeholder || '') : f.placeholder;
      }
      if (f.defaultValue != null) ctrl.value = String(f.defaultValue);
      inputs[f.name] = ctrl;
      wrap.appendChild(ctrl);
      pop.appendChild(wrap);
    });

    appendActions(pop, function () {
      var values = {};
      Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].value; });
      if (typeof onSubmit === 'function') onSubmit(values);
    });

    var firstKey = Object.keys(inputs)[0];
    if (firstKey && inputs[firstKey].focus) inputs[firstKey].focus();
    return pop;
  }

  function openColorPopover(anchorEl, onPick) {
    var pop = createPopover(anchorEl, _t('wyColor', 'Text Color'));
    var grid = document.createElement('div');
    grid.className = 'wy-color-grid';
    PALETTE.forEach(function (hex) {
      var sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'wy-color-swatch';
      sw.style.backgroundColor = hex;
      sw.title = hex;
      sw.addEventListener('click', function () {
        if (typeof onPick === 'function') onPick(hex);
        closePopover();
      });
      grid.appendChild(sw);
    });
    pop.appendChild(grid);

    var row = document.createElement('div');
    row.className = 'wy-popover-row';
    var picker = document.createElement('input');
    picker.type = 'color';
    picker.value = '#c96b6b';
    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'wy-popover-btn wy-popover-btn--primary';
    applyBtn.textContent = _t('wyCustomColor', 'Custom');
    applyBtn.addEventListener('click', function () {
      if (typeof onPick === 'function') onPick(picker.value);
      closePopover();
    });
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wy-popover-btn';
    clearBtn.textContent = _t('wyClearColor', 'Clear');
    clearBtn.addEventListener('click', function () {
      if (typeof onPick === 'function') onPick('');
      closePopover();
    });
    row.appendChild(picker);
    row.appendChild(applyBtn);
    row.appendChild(clearBtn);
    pop.appendChild(row);
    return pop;
  }

  function openTablePopover(anchorEl, onPick) {
    var pop = createPopover(anchorEl, _t('wyTable', 'Insert Table'));
    var grid = document.createElement('div');
    grid.className = 'wy-table-grid';
    var meta = document.createElement('div');
    meta.className = 'wy-table-meta';
    meta.textContent = '3 x 3';
    var cells = [];

    function highlight(rows, cols) {
      cells.forEach(function (c) {
        var r = parseInt(c.dataset.r, 10);
        var col = parseInt(c.dataset.c, 10);
        c.classList.toggle('is-selected', r <= rows && col <= cols);
      });
      meta.textContent = rows + ' x ' + cols;
    }

    for (var r = 1; r <= 6; r++) {
      for (var c = 1; c <= 6; c++) {
        (function (rowIdx, colIdx) {
          var cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'wy-table-cell';
          cell.dataset.r = String(rowIdx);
          cell.dataset.c = String(colIdx);
          cell.addEventListener('mouseenter', function () { highlight(rowIdx, colIdx); });
          cell.addEventListener('click', function () {
            if (typeof onPick === 'function') onPick({ rows: rowIdx, cols: colIdx });
            closePopover();
          });
          cells.push(cell);
          grid.appendChild(cell);
        })(r, c);
      }
    }
    highlight(3, 3);
    pop.appendChild(grid);
    pop.appendChild(meta);
    return pop;
  }

  function openKatexPopover(anchorEl, initialExpr, onSubmit) {
    var pop = createPopover(anchorEl, _t('wyKatex', 'KaTeX Math'));
    var chips = document.createElement('div');
    chips.className = 'wy-katex-chips';
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'wy-popover-input';
    input.value = initialExpr || 'x^2';
    var preview = document.createElement('div');
    preview.className = 'wy-katex-preview';

    var modeSel = document.createElement('select');
    modeSel.className = 'wy-popover-select';
    var optInline = document.createElement('option');
    optInline.value = 'inline';
    optInline.textContent = _t('wyKatexInline', 'Inline ($...$)');
    var optBlock = document.createElement('option');
    optBlock.value = 'block';
    optBlock.textContent = _t('wyKatexBlock', 'Block ($$...$$)');
    modeSel.appendChild(optInline);
    modeSel.appendChild(optBlock);

    function updatePreview() {
      if (root.katex && typeof root.katex.renderToString === 'function') {
        try {
          preview.innerHTML = root.katex.renderToString(input.value || '', {
            displayMode: modeSel.value === 'block',
            throwOnError: false
          });
          return;
        } catch (_) {}
      }
      preview.textContent = input.value;
    }

    KATEX_CHIPS.forEach(function (ch) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wy-katex-chip';
      btn.textContent = ch.label;
      btn.addEventListener('click', function () {
        input.value = (input.value ? input.value + ' ' : '') + ch.tex;
        input.focus();
        updatePreview();
      });
      chips.appendChild(btn);
    });

    input.addEventListener('input', updatePreview);
    modeSel.addEventListener('change', updatePreview);

    pop.appendChild(chips);
    pop.appendChild(input);
    var modeWrap = document.createElement('div');
    modeWrap.className = 'wy-popover-field';
    modeWrap.style.marginTop = '6px';
    modeWrap.appendChild(modeSel);
    pop.appendChild(modeWrap);
    pop.appendChild(preview);
    updatePreview();

    appendActions(pop, function () {
      if (typeof onSubmit === 'function') {
        onSubmit({ expr: input.value.trim(), display: modeSel.value === 'block' });
      }
    });
    input.focus();
    return pop;
  }

  var LIST_STYLES = [
    { id: 'disc', badge: 'o', labelKey: 'wyListDisc', fallback: 'Disc', ordered: false },
    { id: 'circle', badge: '()', labelKey: 'wyListCircle', fallback: 'Circle', ordered: false },
    { id: 'square', badge: '[]', labelKey: 'wyListSquare', fallback: 'Square', ordered: false },
    { id: 'decimal', badge: '1.', labelKey: 'wyListDecimal', fallback: 'Numbers (1, 2, 3)', ordered: true },
    { id: 'lower-alpha', badge: 'a.', labelKey: 'wyListLowerAlpha', fallback: 'Letters (a, b, c)', ordered: true },
    { id: 'upper-alpha', badge: 'A.', labelKey: 'wyListUpperAlpha', fallback: 'Letters (A, B, C)', ordered: true },
    { id: 'lower-roman', badge: 'i.', labelKey: 'wyListLowerRoman', fallback: 'Roman (i, ii, iii)', ordered: true },
    { id: 'upper-roman', badge: 'I.', labelKey: 'wyListUpperRoman', fallback: 'Roman (I, II, III)', ordered: true },
    { id: 'checklist', badge: '[x]', labelKey: 'wyListChecklist', fallback: 'Checklist ([ ])', ordered: false },
    { id: 'none', badge: '--', labelKey: 'wyListNone', fallback: 'None', ordered: false }
  ];

  function openListStylePopover(anchorEl, onPick) {
    var pop = createPopover(anchorEl, _t('wyListStyle', 'List / Bullet Style'));
    var grid = document.createElement('div');
    grid.className = 'wy-list-style-grid';
    LIST_STYLES.forEach(function (st) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wy-list-style-btn';
      btn.dataset.listStyle = st.id;
      var badge = document.createElement('span');
      badge.className = 'wy-list-style-badge';
      badge.textContent = st.badge;
      var label = document.createElement('span');
      label.textContent = _t(st.labelKey, st.fallback);
      btn.appendChild(badge);
      btn.appendChild(label);
      btn.addEventListener('click', function () {
        if (typeof onPick === 'function') onPick(st.id);
        closePopover();
      });
      grid.appendChild(btn);
    });
    pop.appendChild(grid);
    return pop;
  }

  modules.inserts = {
    closePopover: closePopover,
    openFormPopover: openFormPopover,
    openColorPopover: openColorPopover,
    openTablePopover: openTablePopover,
    openKatexPopover: openKatexPopover,
    openListStylePopover: openListStylePopover
  };
})(typeof window !== 'undefined' ? window : globalThis);
