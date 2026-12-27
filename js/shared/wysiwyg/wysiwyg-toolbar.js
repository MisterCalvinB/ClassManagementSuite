(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};
  var _iconBase = '../assets/icons/';
  var _floatingBar = null;
  var _floatingTarget = null;
  var _floatingOnCommand = null;
  var _floatingRaf = 0;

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

  function resolveIconPath(icon) {
    if (!icon) return '';
    if (icon.indexOf('/') !== -1) return icon;
    return _iconBase + icon;
  }

  function createControlEl(def) {
    var tip = def.labelKey ? _t(def.labelKey, def.fallback || def.id) : (def.fallback || def.id);
    if (def.kind === 'select') {
      var sel = document.createElement('select');
      sel.className = 'wy-select';
      sel.dataset.wySelect = def.id;
      sel.title = tip;
      sel.setAttribute('aria-label', tip);
      (def.options || []).forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.labelKey ? _t(opt.labelKey, opt.fallback || opt.value) : (opt.label || opt.value);
        sel.appendChild(o);
      });
      return sel;
    }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wy-btn';
    btn.dataset.wyCmd = def.id;
    btn.title = tip;
    btn.setAttribute('aria-label', tip);

    if (def.icon) {
      var img = document.createElement('img');
      img.src = resolveIconPath(def.icon);
      img.className = 'wy-icon';
      img.alt = '';
      btn.appendChild(img);
    }

    if (def.textLabel) {
      var inner;
      if (def.htmlTag) {
        inner = document.createElement(def.htmlTag);
        inner.textContent = def.textLabel;
      } else if (def.id === 'sup') {
        inner = document.createElement('span');
        inner.innerHTML = 'x<sup>2</sup>';
      } else if (def.id === 'sub') {
        inner = document.createElement('span');
        inner.innerHTML = 'x<sub>2</sub>';
      } else {
        inner = document.createElement('span');
        inner.className = def.sampleClass || 'wy-btn-text';
        inner.textContent = def.textLabel;
      }
      btn.appendChild(inner);
    }

    return btn;
  }

  function buildToolbar(opts) {
    var cfg = opts || {};
    var bar = document.createElement('div');
    bar.className = 'wy-toolbar' + (cfg.compact ? ' wy-toolbar--compact' : '');
    bar.setAttribute('role', 'toolbar');

    var groups = modules.registry ? modules.registry.resolveOptions(cfg) : [];
    groups.forEach(function (g, idx) {
      g.items.forEach(function (def) {
        bar.appendChild(createControlEl(def));
      });
      if (g.separatorAfter && idx < groups.length - 1) {
        var sep = document.createElement('div');
        sep.className = 'wy-sep';
        bar.appendChild(sep);
      }
    });

    return bar;
  }

  function syncActiveState(toolbarEl, state) {
    if (!toolbarEl || !state) return;
    var btns = toolbarEl.querySelectorAll('[data-wy-cmd]');
    for (var i = 0; i < btns.length; i++) {
      var cmd = btns[i].dataset.wyCmd;
      if (cmd in state) {
        btns[i].classList.toggle('is-active', !!state[cmd]);
      }
    }
    var sel = toolbarEl.querySelector('[data-wy-select="blockSelect"]');
    if (sel && state.block && sel.value !== state.block) {
      sel.value = state.block;
    }
  }

  function ensureFloatingBar(onCommand) {
    if (typeof onCommand === 'function') _floatingOnCommand = onCommand;
    if (_floatingBar) return _floatingBar;
    var bar = document.createElement('div');
    bar.className = 'wy-floating-bar';
    bar.setAttribute('role', 'toolbar');
    var groups = modules.registry ? modules.registry.resolveOptions({ preset: 'minimal', syntax: 'mixed' }) : [];
    groups.forEach(function (g) {
      g.items.forEach(function (def) {
        bar.appendChild(createControlEl(def));
      });
    });

    bar.addEventListener('mousedown', function (e) {
      var btn = e.target.closest('[data-wy-cmd]');
      if (!btn) return;
      e.preventDefault();
      if (_floatingTarget && typeof _floatingOnCommand === 'function') {
        _floatingOnCommand(_floatingTarget, btn.dataset.wyCmd, btn);
      }
    });

    document.body.appendChild(bar);
    _floatingBar = bar;
    return bar;
  }

  function hideFloatingBar() {
    if (_floatingBar) {
      _floatingBar.classList.remove('is-visible');
      _floatingBar.style.transform = 'translate3d(-9999px,-9999px,0)';
    }
    _floatingTarget = null;
  }

  function updateFloatingBar(targetEl, onCommand) {
    if (_floatingRaf) cancelAnimationFrame(_floatingRaf);
    _floatingRaf = requestAnimationFrame(function () {
      _floatingRaf = 0;
      if (!targetEl) {
        hideFloatingBar();
        return;
      }
      var hasSel = false;
      if (targetEl.tagName === 'TEXTAREA' || targetEl.tagName === 'INPUT') {
        hasSel = targetEl.selectionStart !== undefined && targetEl.selectionEnd !== undefined && targetEl.selectionEnd > targetEl.selectionStart;
      } else if (targetEl.isContentEditable) {
        var sel = window.getSelection();
        hasSel = !!(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
      }
      if (!hasSel) {
        hideFloatingBar();
        return;
      }

      var bar = ensureFloatingBar(onCommand);
      _floatingTarget = targetEl;
      var rect = targetEl.getBoundingClientRect();
      var x = Math.max(8, Math.min(rect.left, window.innerWidth - 240));
      var y = Math.max(8, rect.top - 36);
      bar.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
      bar.classList.add('is-visible');
    });
  }

  modules.toolbar = {
    buildToolbar: buildToolbar,
    syncActiveState: syncActiveState,
    ensureFloatingBar: ensureFloatingBar,
    hideFloatingBar: hideFloatingBar,
    updateFloatingBar: updateFloatingBar
  };
})(typeof window !== 'undefined' ? window : globalThis);
