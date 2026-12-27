(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};
  var _instances = new WeakMap();
  var _floatingBoundContainers = new WeakSet();
  var _maxUndo = 50;

  function _t(key, fallback) {
    if (root.i18n && typeof root.i18n.t === 'function') {
      var val = root.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function emitChange(el, value, source, opts) {
    if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (opts && typeof opts.onChange === 'function') {
      opts.onChange(value, { source: source });
    }
  }

  function pushSnapshot(inst) {
    var el = inst.el;
    if (!el || (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT')) return;
    var snap = { value: el.value, start: el.selectionStart || 0, end: el.selectionEnd || 0 };
    var top = inst.undoStack[inst.undoStack.length - 1];
    if (top && top.value === snap.value) return;
    inst.undoStack.push(snap);
    if (inst.undoStack.length > _maxUndo) inst.undoStack.shift();
    inst.redoStack.length = 0;
  }

  function restoreSnapshot(el, snap, opts, source) {
    el.value = snap.value;
    try { el.setSelectionRange(snap.start, snap.end); } catch (_) {}
    emitChange(el, snap.value, source, opts);
  }

  function getOrCreateTempInstance(el, fallbackOpts) {
    var existing = _instances.get(el);
    if (existing) return existing;
    var opts = Object.assign({ syntax: el.dataset && el.dataset.wySyntax || 'mixed', indentSize: 2 }, fallbackOpts);
    return { el: el, opts: opts, undoStack: [], redoStack: [], mode: el.isContentEditable ? 'visual' : 'source', visualEl: el.isContentEditable ? el : null };
  }

  function applyCommand(el, cmd, arg, anchorEl, fallbackOpts) {
    if (!el || !cmd) return;
    var inst = getOrCreateTempInstance(el, fallbackOpts);
    var opts = inst.opts || {};
    var def = modules.registry ? modules.registry.getOption(cmd) : null;

    // Host customAction callback
    if (Array.isArray(opts.customActions)) {
      for (var ci = 0; ci < opts.customActions.length; ci++) {
        if (opts.customActions[ci].id === cmd && typeof opts.customActions[ci].onClick === 'function') {
          opts.customActions[ci].onClick({
            el: el,
            syntax: opts.syntax || 'mixed',
            mode: inst.mode,
            insertText: function (txt) { applyDirectTextInsert(el, txt); }
          });
          return;
        }
      }
    }

    // Special actions
    if (cmd === 'undo') {
      if (inst.mode === 'visual' && inst.visualEl) {
        modules.visual.execVisualCommand(inst.visualEl, 'undo');
      } else if (inst.undoStack.length > 0) {
        inst.redoStack.push({ value: el.value, start: el.selectionStart || 0, end: el.selectionEnd || 0 });
        restoreSnapshot(el, inst.undoStack.pop(), opts, 'undo');
      }
      return;
    }
    if (cmd === 'redo') {
      if (inst.mode === 'visual' && inst.visualEl) {
        modules.visual.execVisualCommand(inst.visualEl, 'redo');
      } else if (inst.redoStack.length > 0) {
        inst.undoStack.push({ value: el.value, start: el.selectionStart || 0, end: el.selectionEnd || 0 });
        restoreSnapshot(el, inst.redoStack.pop(), opts, 'redo');
      }
      return;
    }
    if (cmd === 'preview') {
      togglePreview(el);
      return;
    }
    if (cmd === 'visualToggle') {
      setMode(el, inst.mode === 'visual' ? 'source' : 'visual');
      return;
    }

    // Popover-driven commands (built-in or custom schema-driven)
    if (arg === undefined && anchorEl && modules.inserts) {
      if (cmd === 'color') {
        modules.inserts.openColorPopover(anchorEl, function (hex) { applyCommand(el, 'color', hex); });
        return;
      }
      if (cmd === 'listStyle') {
        modules.inserts.openListStylePopover(anchorEl, function (style) { applyCommand(el, 'listStyle', style); });
        return;
      }
      if (cmd === 'table') {
        if (typeof opts.onInsertTable === 'function') {
          opts.onInsertTable({ el: el });
          return;
        }
        modules.inserts.openTablePopover(anchorEl, function (dim) { applyCommand(el, 'table', dim); });
        return;
      }
      if (cmd === 'link') {
        var curSel = (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')
          ? el.value.slice(el.selectionStart || 0, el.selectionEnd || 0)
          : '';
        modules.inserts.openFormPopover(anchorEl, _t('wyLink', 'Insert Link'), [
          { name: 'text', type: 'text', placeholderKey: 'wyLinkTextPlaceholder', placeholder: 'Link text', defaultValue: curSel },
          { name: 'url', type: 'url', placeholderKey: 'wyLinkUrlPlaceholder', placeholder: 'https://...' }
        ], function (vals) { applyCommand(el, 'link', vals); });
        return;
      }
      if (cmd === 'image') {
        if (typeof opts.onInsertImage === 'function') {
          opts.onInsertImage({ el: el });
          return;
        }
        modules.inserts.openFormPopover(anchorEl, _t('wyImage', 'Insert Image'), [
          { name: 'url', type: 'url', placeholderKey: 'wyImageUrlPlaceholder', placeholder: 'Image URL' },
          { name: 'alt', type: 'text', placeholderKey: 'wyImageAltPlaceholder', placeholder: 'Alt text' }
        ], function (vals) { applyCommand(el, 'image', vals); });
        return;
      }
      if (cmd === 'katex') {
        var kSel = (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')
          ? el.value.slice(el.selectionStart || 0, el.selectionEnd || 0)
          : '';
        modules.inserts.openKatexPopover(anchorEl, kSel, function (res) {
          applyCommand(el, res.display ? 'katexBlock' : 'katexInline', res.expr);
        });
        return;
      }
      if (def && def.kind === 'popover' && Array.isArray(def.popoverFields)) {
        modules.inserts.openFormPopover(
          anchorEl,
          _t(def.labelKey, def.fallback || def.id),
          def.popoverFields,
          function (vals) {
            if (typeof def.onSubmit === 'function') {
              def.onSubmit(vals, {
                el: el,
                syntax: opts.syntax || 'mixed',
                insertText: function (txt) { applyDirectTextInsert(el, txt); }
              });
            }
          }
        );
        return;
      }
    }

    // Visual mode execution
    if (inst.mode === 'visual' && inst.visualEl && modules.visual) {
      if (def && typeof def.visualCmd === 'function') {
        def.visualCmd(inst.visualEl, arg);
      } else {
        modules.visual.execVisualCommand(inst.visualEl, cmd, arg);
      }
      if (inst.el !== inst.visualEl) {
        inst.el.value = modules.visual.visualToSource(inst.visualEl, opts.syntax || 'mixed');
      }
      emitChange(el, el.value, 'visual', opts);
      syncToolbar(inst);
      return;
    }

    // Monaco editor adapter (optional)
    if (opts.editorAdapter && typeof opts.editorAdapter.getSelection === 'function') {
      var info = opts.editorAdapter.getSelection();
      var mRes = runSourceFormat(info.value, info.start, info.end, cmd, arg, opts, def);
      opts.editorAdapter.replace(mRes.value, mRes.selStart, mRes.selEnd);
      return;
    }

    // Standard textarea / input
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      pushSnapshot(inst);
      var s = el.selectionStart !== undefined ? el.selectionStart : el.value.length;
      var e = el.selectionEnd !== undefined ? el.selectionEnd : s;
      var res = runSourceFormat(el.value, s, e, cmd, arg, opts, def);
      el.value = res.value;
      el.focus();
      try { el.setSelectionRange(res.selStart, res.selEnd); } catch (_) {}
      emitChange(el, res.value, 'toolbar', opts);
      updatePreview(inst);
    }
  }

  function applyDirectTextInsert(el, text) {
    var inst = getOrCreateTempInstance(el);
    if (inst.mode === 'visual' && inst.visualEl) {
      document.execCommand('insertText', false, text);
      return;
    }
    pushSnapshot(inst);
    var s = el.selectionStart || 0;
    var e = el.selectionEnd || s;
    var res = modules.formats.insertText(el.value, s, e, text);
    el.value = res.value;
    el.focus();
    try { el.setSelectionRange(res.selStart, res.selEnd); } catch (_) {}
    emitChange(el, res.value, 'toolbar', inst.opts);
    updatePreview(inst);
  }

  function runSourceFormat(val, start, end, cmd, arg, opts, def) {
    var syntax = opts.syntax || 'mixed';
    // Declarative wrap rule for custom options registered via registerOption()
    if (def && def.wrap && typeof def.wrap === 'object') {
      var pair = def.wrap[syntax] || def.wrap.markdown || def.wrap.html;
      if (Array.isArray(pair) && pair.length === 2) {
        return modules.formats.applyWrapRule(val, start, end, pair[0], pair[1], def.placeholder || '');
      }
    }
    if (def && typeof def.apply === 'function') {
      return def.apply({ value: val, start: start, end: end, arg: arg, syntax: syntax, options: opts });
    }
    return modules.formats.formatSelection(val, start, end, cmd, arg, opts);
  }

  function updatePreview(inst) {
    if (!inst || !inst.previewEl || inst.previewEl.classList.contains('is-hidden')) return;
    var raw = inst.el.value || '';
    var html = '';
    if (typeof inst.opts.onPreviewRender === 'function') {
      html = inst.opts.onPreviewRender(raw, inst.opts.syntax || 'mixed');
    } else if (modules.preview) {
      html = modules.preview.renderPreview(raw, inst.opts.syntax || 'mixed', { highlightBlanks: !!inst.opts.highlightBlanks });
    }
    inst.previewEl.innerHTML = '<div class="wy-preview-badge">' + _t('wyPreview', 'Preview') + '</div><div>' + html + '</div>';
  }

  function togglePreview(el) {
    var inst = _instances.get(el);
    if (!inst) return;
    if (!inst.previewEl) {
      var prev = document.createElement('div');
      prev.className = 'wy-preview-pane is-hidden';
      inst.wrapEl.appendChild(prev);
      inst.previewEl = prev;
    }
    var willShow = inst.previewEl.classList.contains('is-hidden');
    inst.previewEl.classList.toggle('is-hidden', !willShow);
    if (willShow) updatePreview(inst);
    syncToolbar(inst);
  }

  function setMode(el, mode) {
    var inst = _instances.get(el);
    if (!inst || inst.mode === mode) return;
    if (mode === 'visual') {
      if (!inst.visualEl) {
        var surface = document.createElement('div');
        surface.className = 'wy-visual-surface';
        surface.contentEditable = 'true';
        surface.addEventListener('input', function () {
          if (inst.el.tagName === 'TEXTAREA') {
            inst.el.value = modules.visual.visualToSource(surface, inst.opts.syntax || 'mixed');
            emitChange(inst.el, inst.el.value, 'visual', inst.opts);
          }
          syncToolbar(inst);
        });
        inst.wrapEl.insertBefore(surface, inst.el);
        inst.visualEl = surface;
      }
      inst.visualEl.innerHTML = modules.visual.sourceToVisualHtml(inst.el.value, inst.opts.syntax || 'mixed');
      inst.visualEl.classList.remove('is-hidden');
      inst.el.classList.add('wy-source-hidden');
      inst.mode = 'visual';
      inst.visualEl.focus();
    } else {
      if (inst.visualEl) {
        inst.el.value = modules.visual.visualToSource(inst.visualEl, inst.opts.syntax || 'mixed');
        inst.visualEl.classList.add('is-hidden');
        emitChange(inst.el, inst.el.value, 'visual', inst.opts);
      }
      inst.el.classList.remove('wy-source-hidden');
      inst.mode = 'source';
      inst.el.focus();
    }
    syncToolbar(inst);
  }

  function syncToolbar(inst) {
    if (!inst || !inst.toolbarEl || !modules.toolbar) return;
    var state = inst.mode === 'visual' && inst.visualEl
      ? modules.visual.queryVisualState(inst.visualEl)
      : {};
    state.preview = !!(inst.previewEl && !inst.previewEl.classList.contains('is-hidden'));
    state.visualToggle = inst.mode === 'visual';
    modules.toolbar.syncActiveState(inst.toolbarEl, state);
  }

  function matchShortcut(e, spec) {
    if (!spec) return false;
    var parts = spec.split('+');
    var key = parts.pop().toLowerCase();
    var needMod = parts.indexOf('Mod') !== -1;
    var needShift = parts.indexOf('Shift') !== -1;
    var hasMod = !!(e.ctrlKey || e.metaKey);
    if (needMod !== hasMod) return false;
    if (needShift !== !!e.shiftKey) return false;
    return String(e.key || '').toLowerCase() === key;
  }

  function attachKeyHandler(el, inst) {
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && inst.opts.tabIndents) {
        e.preventDefault();
        applyCommand(el, e.shiftKey ? 'outdent' : 'indent');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && inst.undoStack.length > 0 && inst.mode === 'source') {
        e.preventDefault();
        applyCommand(el, 'undo');
        return;
      }
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')) {
        if (inst.redoStack.length > 0 && inst.mode === 'source') {
          e.preventDefault();
          applyCommand(el, 'redo');
          return;
        }
      }
      if (modules.registry) {
        var opts = modules.registry.getOptions();
        for (var i = 0; i < opts.length; i++) {
          if (opts[i].shortcut && matchShortcut(e, opts[i].shortcut)) {
            e.preventDefault();
            applyCommand(el, opts[i].id);
            return;
          }
        }
      }
    });
  }

  function attach(targetEl, options) {
    if (!targetEl) return null;
    if (_instances.has(targetEl)) return _instances.get(targetEl);
    var opts = Object.assign({
      preset: 'full',
      syntax: 'mixed',
      mode: 'both',
      compact: false,
      tabIndents: false,
      indentSize: 2
    }, options);

    var inst = {
      el: targetEl,
      opts: opts,
      wrapEl: null,
      toolbarEl: null,
      previewEl: null,
      visualEl: targetEl.isContentEditable ? targetEl : null,
      mode: targetEl.isContentEditable ? 'visual' : 'source',
      undoStack: [],
      redoStack: []
    };

    if (opts.mode !== 'floating') {
      var wrap = document.createElement('div');
      wrap.className = 'wy-wrap';
      if (targetEl.parentNode) {
        targetEl.parentNode.insertBefore(wrap, targetEl);
      }
      var tb = modules.toolbar.buildToolbar(opts);
      tb.addEventListener('mousedown', function (e) {
        var btn = e.target.closest('[data-wy-cmd]');
        if (!btn) return;
        e.preventDefault();
        applyCommand(targetEl, btn.dataset.wyCmd, undefined, btn);
      });
      tb.addEventListener('change', function (e) {
        var sel = e.target.closest('[data-wy-select="blockSelect"]');
        if (!sel) return;
        applyCommand(targetEl, sel.value);
      });
      wrap.appendChild(tb);
      wrap.appendChild(targetEl);
      inst.wrapEl = wrap;
      inst.toolbarEl = tb;
    }

    if (opts.mode === 'floating' || opts.mode === 'both') {
      var onSel = function () {
        if (!_instances.has(targetEl)) return;
        if (document.activeElement === targetEl || (inst.visualEl && document.activeElement === inst.visualEl)) {
          modules.toolbar.updateFloatingBar(
            inst.mode === 'visual' && inst.visualEl ? inst.visualEl : targetEl,
            function (t, cmd, anchor) { applyCommand(targetEl, cmd, undefined, anchor); }
          );
        }
      };
      targetEl.addEventListener('mouseup', onSel);
      targetEl.addEventListener('keyup', onSel);
    }

    targetEl.addEventListener('input', function () {
      if (inst.previewEl && !inst.previewEl.classList.contains('is-hidden')) {
        updatePreview(inst);
      }
    });

    attachKeyHandler(targetEl, inst);
    _instances.set(targetEl, inst);
    return inst;
  }

  function bindContainer(rootEl, config) {
    if (!rootEl || _floatingBoundContainers.has(rootEl)) return;
    _floatingBoundContainers.add(rootEl);
    var cfg = Object.assign({
      selector: 'textarea[data-wysiwyg], input[data-wysiwyg]',
      floating: true,
      defaultOptions: { preset: 'minimal', syntax: 'mixed', mode: 'floating' }
    }, config);

    function handleSelect(e) {
      var target = e.target && e.target.closest ? e.target.closest(cfg.selector) : null;
      if (!target || !cfg.floating) return;
      modules.toolbar.updateFloatingBar(target, function (t, cmd, anchor) {
        applyCommand(t, cmd, undefined, anchor, cfg.defaultOptions);
      });
    }

    rootEl.addEventListener('mouseup', handleSelect);
    rootEl.addEventListener('keyup', handleSelect);
    rootEl.addEventListener('focusout', function () {
      setTimeout(function () {
        var ae = document.activeElement;
        if (ae && ae.closest) {
          if (ae.closest('.wy-floating-bar, .wy-popover')) return;
          if (ae.closest(cfg.selector)) return;
        }
        if (modules.toolbar) modules.toolbar.hideFloatingBar();
      }, 150);
    });
  }

  function detach(targetEl) {
    var inst = _instances.get(targetEl);
    if (!inst) return;
    if (inst.wrapEl && inst.wrapEl.parentNode) {
      inst.wrapEl.parentNode.insertBefore(targetEl, inst.wrapEl);
      inst.wrapEl.parentNode.removeChild(inst.wrapEl);
    }
    targetEl.classList.remove('wy-source-hidden');
    _instances.delete(targetEl);
  }

  var api = {
    attach: attach,
    detach: detach,
    bindContainer: bindContainer,
    applyFormat: applyCommand,
    insertSnippet: applyCommand,
    togglePreview: togglePreview,
    setMode: setMode,
    hasRichFormatting: function (s) { return modules.preview ? modules.preview.hasRichFormatting(s) : false; },
    renderPreview: function (s, syn, o) { return modules.preview ? modules.preview.renderPreview(s, syn, o) : ''; },
    // Option & Preset Registry API
    registerGroup: function (d) { return modules.registry && modules.registry.registerGroup(d); },
    registerOption: function (d) { return modules.registry && modules.registry.registerOption(d); },
    registerPreset: function (n, c) { return modules.registry && modules.registry.registerPreset(n, c); },
    getOptions: function () { return modules.registry ? modules.registry.getOptions() : []; }
  };

  root.WysiwygHelper = api;
})(typeof window !== 'undefined' ? window : globalThis);
