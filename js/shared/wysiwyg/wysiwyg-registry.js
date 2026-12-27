(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};

  var _groups = new Map();
  var _options = new Map();
  var _presets = new Map();

  function registerGroup(def) {
    if (!def || !def.id) return;
    _groups.set(def.id, {
      id: def.id,
      order: typeof def.order === 'number' ? def.order : 100,
      separatorAfter: def.separatorAfter !== false
    });
  }

  function registerOption(def) {
    if (!def || !def.id) return;
    _options.set(def.id, Object.assign({
      group: 'inline',
      order: 100,
      kind: 'format',
      syntax: ['markdown', 'html', 'mixed']
    }, def));
  }

  function registerPreset(name, config) {
    if (!name || !config) return;
    _presets.set(name, config);
  }

  function getGroups() {
    return Array.from(_groups.values()).sort(function (a, b) { return a.order - b.order; });
  }

  function getOption(id) {
    return _options.get(id) || null;
  }

  function getOptions() {
    return Array.from(_options.values()).sort(function (a, b) { return (a.order || 100) - (b.order || 100); });
  }

  function expandPreset(name, seen) {
    var visited = seen || {};
    if (visited[name]) return [];
    visited[name] = true;
    var cfg = _presets.get(name);
    if (!cfg) return [];

    var list = [];
    if (Array.isArray(cfg.features)) {
      list = cfg.features.slice();
    } else if (cfg.extends) {
      list = expandPreset(cfg.extends, visited);
    }

    if (Array.isArray(cfg.add)) {
      cfg.add.forEach(function (id) {
        if (list.indexOf(id) === -1) list.push(id);
      });
    }
    if (Array.isArray(cfg.remove)) {
      list = list.filter(function (id) { return cfg.remove.indexOf(id) === -1; });
    }
    return list;
  }

  function resolveOptions(opts) {
    var cfg = opts || {};
    var syntax = cfg.syntax || 'mixed';
    var ids = [];

    if (Array.isArray(cfg.features)) {
      ids = cfg.features.slice();
    } else if (cfg.preset) {
      ids = expandPreset(cfg.preset);
    } else {
      ids = expandPreset('full');
    }

    if (Array.isArray(cfg.add)) {
      cfg.add.forEach(function (id) {
        if (ids.indexOf(id) === -1) ids.push(id);
      });
    }
    if (Array.isArray(cfg.remove)) {
      ids = ids.filter(function (id) { return cfg.remove.indexOf(id) === -1; });
    }

    // Group expansion shorthand (e.g., 'headings', 'align', 'lists')
    var expanded = [];
    ids.forEach(function (id) {
      if (id === 'headings') expanded.push('blockSelect');
      else if (id === 'align') expanded.push('alignLeft', 'alignCenter', 'alignRight', 'alignJustify');
      else if (id === 'lists') expanded.push('ul', 'ol');
      else expanded.push(id);
    });

    var customMap = new Map();
    if (Array.isArray(cfg.customActions)) {
      cfg.customActions.forEach(function (act) {
        if (!act || !act.id) return;
        customMap.set(act.id, Object.assign({ group: 'custom', order: 200, kind: 'custom', syntax: ['markdown', 'html', 'mixed', 'plain'] }, act));
        if (expanded.indexOf(act.id) === -1) expanded.push(act.id);
      });
    }

    var resolved = [];
    var seenIds = {};
    expanded.forEach(function (id) {
      if (seenIds[id]) return;
      seenIds[id] = true;
      var def = customMap.get(id) || _options.get(id);
      if (!def) return;
      if (Array.isArray(def.syntax) && def.syntax.indexOf(syntax) === -1) return;
      resolved.push(def);
    });

    // Bucket by ordered groups
    var groupOrder = getGroups();
    var buckets = {};
    groupOrder.forEach(function (g) { buckets[g.id] = []; });
    resolved.forEach(function (def) {
      var gid = def.group || 'custom';
      if (!buckets[gid]) {
        buckets[gid] = [];
        groupOrder.push({ id: gid, order: 999, separatorAfter: false });
      }
      buckets[gid].push(def);
    });

    return groupOrder
      .map(function (g) {
        var items = (buckets[g.id] || []).sort(function (a, b) { return (a.order || 100) - (b.order || 100); });
        return { id: g.id, separatorAfter: g.separatorAfter, items: items };
      })
      .filter(function (g) { return g.items.length > 0; });
  }

  // ── Built-in Groups ────────────────────────────────────────────────────────
  registerGroup({ id: 'history', order: 10 });
  registerGroup({ id: 'block', order: 20 });
  registerGroup({ id: 'inline', order: 30 });
  registerGroup({ id: 'align', order: 40 });
  registerGroup({ id: 'list', order: 50 });
  registerGroup({ id: 'insert', order: 60 });
  registerGroup({ id: 'view', order: 70, separatorAfter: false });
  registerGroup({ id: 'custom', order: 80, separatorAfter: false });

  // ── Built-in Options (dogfooding registerOption) ───────────────────────────
  registerOption({ id: 'undo', group: 'history', order: 10, kind: 'action', labelKey: 'wyUndo', fallback: 'Undo (Ctrl+Z)', icon: 'arrow-left.svg' });
  registerOption({ id: 'redo', group: 'history', order: 20, kind: 'action', labelKey: 'wyRedo', fallback: 'Redo (Ctrl+Y)', icon: 'arrow-right.svg' });

  registerOption({
    id: 'blockSelect',
    group: 'block',
    order: 10,
    kind: 'select',
    labelKey: 'wyBlockFormat',
    fallback: 'Text format',
    options: [
      { value: 'p', labelKey: 'wyBlockParagraph', fallback: 'Paragraph' },
      { value: 'h1', labelKey: 'wyBlockH1', fallback: 'Heading 1' },
      { value: 'h2', labelKey: 'wyBlockH2', fallback: 'Heading 2' },
      { value: 'h3', labelKey: 'wyBlockH3', fallback: 'Heading 3' },
      { value: 'blockquote', labelKey: 'wyBlockQuote', fallback: 'Quote' }
    ]
  });

  registerOption({ id: 'bold', group: 'inline', order: 10, kind: 'format', labelKey: 'wyBold', fallback: 'Bold (Ctrl+B)', textLabel: 'B', htmlTag: 'b', shortcut: 'Mod+B' });
  registerOption({ id: 'italic', group: 'inline', order: 20, kind: 'format', labelKey: 'wyItalic', fallback: 'Italic (Ctrl+I)', textLabel: 'I', htmlTag: 'i', shortcut: 'Mod+I' });
  registerOption({ id: 'underline', group: 'inline', order: 30, kind: 'format', labelKey: 'wyUnderline', fallback: 'Underline (Ctrl+U)', textLabel: 'U', htmlTag: 'u', shortcut: 'Mod+U' });
  registerOption({ id: 'strike', group: 'inline', order: 40, kind: 'format', labelKey: 'wyStrike', fallback: 'Strikethrough', textLabel: 'S', htmlTag: 's' });
  registerOption({ id: 'sup', group: 'inline', order: 50, kind: 'format', labelKey: 'wySup', fallback: 'Superscript', textLabel: 'x2' });
  registerOption({ id: 'sub', group: 'inline', order: 60, kind: 'format', labelKey: 'wySub', fallback: 'Subscript', textLabel: 'x2' });
  registerOption({ id: 'code', group: 'inline', order: 70, kind: 'format', labelKey: 'wyCode', fallback: 'Inline Code', textLabel: '</>' });
  registerOption({ id: 'mark', group: 'inline', order: 80, kind: 'format', labelKey: 'wyHighlight', fallback: 'Highlight', textLabel: 'M', sampleClass: 'wy-btn-mark-sample' });
  registerOption({ id: 'color', group: 'inline', order: 90, kind: 'popover', labelKey: 'wyColor', fallback: 'Text Color', textLabel: 'A', sampleClass: 'wy-btn-color-sample' });
  registerOption({ id: 'clear', group: 'inline', order: 100, kind: 'format', labelKey: 'wyClearFormat', fallback: 'Clear Formatting', icon: 'clear-format.svg' });

  registerOption({ id: 'alignLeft', group: 'align', order: 10, kind: 'format', labelKey: 'wyAlignLeft', fallback: 'Align Left', icon: 'align-left.svg' });
  registerOption({ id: 'alignCenter', group: 'align', order: 20, kind: 'format', labelKey: 'wyAlignCenter', fallback: 'Align Center', icon: 'align-center-h.svg' });
  registerOption({ id: 'alignRight', group: 'align', order: 30, kind: 'format', labelKey: 'wyAlignRight', fallback: 'Align Right', icon: 'align-right.svg' });
  registerOption({ id: 'alignJustify', group: 'align', order: 40, kind: 'format', labelKey: 'wyAlignJustify', fallback: 'Justify', icon: 'align-justify.svg' });

  registerOption({ id: 'ul', group: 'list', order: 10, kind: 'format', labelKey: 'wyListUl', fallback: 'Bullet List', icon: 'menu.svg' });
  registerOption({ id: 'ol', group: 'list', order: 20, kind: 'format', labelKey: 'wyListOl', fallback: 'Numbered List', textLabel: '1.' });
  registerOption({ id: 'listStyle', group: 'list', order: 25, kind: 'popover', labelKey: 'wyListStyle', fallback: 'List / Bullet Style', textLabel: 'List...' });
  registerOption({ id: 'outdent', group: 'list', order: 30, kind: 'format', labelKey: 'wyOutdent', fallback: 'Outdent (Ctrl+[)', icon: 'outdent.svg', shortcut: 'Mod+[' });
  registerOption({ id: 'indent', group: 'list', order: 40, kind: 'format', labelKey: 'wyIndent', fallback: 'Indent (Ctrl+])', icon: 'indent.svg', shortcut: 'Mod+]' });

  registerOption({ id: 'table', group: 'insert', order: 10, kind: 'popover', labelKey: 'wyTable', fallback: 'Insert Table', icon: 'table.svg' });
  registerOption({ id: 'link', group: 'insert', order: 20, kind: 'popover', labelKey: 'wyLink', fallback: 'Insert Link', icon: 'links.svg' });
  registerOption({ id: 'image', group: 'insert', order: 30, kind: 'popover', labelKey: 'wyImage', fallback: 'Insert Image', icon: 'media.svg' });
  registerOption({ id: 'katex', group: 'insert', order: 40, kind: 'popover', labelKey: 'wyKatex', fallback: 'KaTeX Math', textLabel: 'fx', syntax: ['markdown', 'mixed'] });
  registerOption({ id: 'blank', group: 'insert', order: 50, kind: 'format', labelKey: 'wyBlank', fallback: 'Fill-in Blank [answer]', textLabel: '[ _ ]', syntax: ['markdown', 'html', 'mixed'] });
  registerOption({ id: 'pagebreak', group: 'insert', order: 60, kind: 'format', labelKey: 'wyPageBreak', fallback: 'Page Break', icon: 'scissors.svg' });

  registerOption({ id: 'preview', group: 'view', order: 10, kind: 'toggle', labelKey: 'wyPreview', fallback: 'Toggle Preview', icon: 'eye.svg' });
  registerOption({ id: 'visualToggle', group: 'view', order: 20, kind: 'toggle', labelKey: 'wyModeVisual', fallback: 'Visual / Source Mode', icon: 'edit.svg' });

  // ── Built-in Presets ───────────────────────────────────────────────────────
  registerPreset('minimal', {
    features: ['bold', 'italic', 'underline', 'mark', 'color', 'clear']
  });

  registerPreset('inline', {
    features: ['undo', 'redo', 'bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'code', 'mark', 'color', 'clear']
  });

  registerPreset('exam', {
    extends: 'inline',
    add: ['lists', 'indent', 'outdent', 'katex', 'blank', 'preview']
  });

  registerPreset('report', {
    features: ['undo', 'redo', 'headings', 'bold', 'italic', 'underline', 'mark', 'color', 'clear', 'align', 'lists', 'listStyle', 'indent', 'outdent', 'blockquote', 'table', 'preview']
  });

  registerPreset('html', {
    features: ['undo', 'redo', 'headings', 'bold', 'italic', 'underline', 'strike', 'mark', 'color', 'clear', 'align', 'lists', 'listStyle', 'indent', 'outdent', 'table', 'link', 'image', 'pagebreak']
  });

  registerPreset('full', {
    features: [
      'undo', 'redo', 'headings',
      'bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'code', 'mark', 'color', 'clear',
      'align', 'lists', 'listStyle', 'indent', 'outdent',
      'table', 'link', 'image', 'katex', 'blank', 'pagebreak',
      'preview', 'visualToggle'
    ]
  });

  modules.registry = {
    registerGroup: registerGroup,
    registerOption: registerOption,
    registerPreset: registerPreset,
    getGroups: getGroups,
    getOption: getOption,
    getOptions: getOptions,
    resolveOptions: resolveOptions
  };
})(typeof window !== 'undefined' ? window : globalThis);
