/**
 * js/reference-builder/rb-terminology.js
 * User-selectable terminology presets for Reference Builder hierarchy:
 * Subject -> Manual -> [Unit] -> [Item] -> Field
 */
(function (root) {
  'use strict';

  var LS_KEY = 'cmt_rb_terminology_v1';
  var DEFAULT_PRESET_ID = 'unit_item';

  var PRESETS = [
    {
      id: 'unit_item',
      labelKey: 'rbPresetUnitItem',
      defaultLabel: 'Unit / Item',
      descKey: 'rbPresetUnitItemDesc',
      defaultDesc: 'Academic and curriculum style (matches default Unit numbering).',
      unitKey: 'rbTermUnit', unitDefault: 'Unit',
      unitsKey: 'rbTermUnits', unitsDefault: 'Units',
      itemKey: 'rbTermItem', itemDefault: 'Item',
      itemsKey: 'rbTermItems', itemsDefault: 'Items'
    },
    {
      id: 'section_block',
      labelKey: 'rbPresetSectionBlock',
      defaultLabel: 'Section / Block',
      descKey: 'rbPresetSectionBlockDesc',
      defaultDesc: 'Document and page-builder style (clean, neutral structure).',
      unitKey: 'rbTermSection', unitDefault: 'Section',
      unitsKey: 'rbTermSections', unitsDefault: 'Sections',
      itemKey: 'rbTermBlock', itemDefault: 'Block',
      itemsKey: 'rbTermBlocks', itemsDefault: 'Blocks'
    },
    {
      id: 'chapter_entry',
      labelKey: 'rbPresetChapterEntry',
      defaultLabel: 'Chapter / Entry',
      descKey: 'rbPresetChapterEntryDesc',
      defaultDesc: 'Handbook and glossary style (fits Reference Manual).',
      unitKey: 'rbTermChapter', unitDefault: 'Chapter',
      unitsKey: 'rbTermChapters', unitsDefault: 'Chapters',
      itemKey: 'rbTermEntry', itemDefault: 'Entry',
      itemsKey: 'rbTermEntries', itemsDefault: 'Entries'
    },
    {
      id: 'section_card',
      labelKey: 'rbPresetSectionCard',
      defaultLabel: 'Section / Card',
      descKey: 'rbPresetSectionCardDesc',
      defaultDesc: 'Visual cheat-sheet style (tactile cards inside sections).',
      unitKey: 'rbTermSection', unitDefault: 'Section',
      unitsKey: 'rbTermSections', unitsDefault: 'Sections',
      itemKey: 'rbTermCard', itemDefault: 'Card',
      itemsKey: 'rbTermCards', itemsDefault: 'Cards'
    },
    {
      id: 'part_element',
      labelKey: 'rbPresetPartElement',
      defaultLabel: 'Part / Element',
      descKey: 'rbPresetPartElementDesc',
      defaultDesc: 'Visual layout style (emphasizes structure and print elements).',
      unitKey: 'rbTermPart', unitDefault: 'Part',
      unitsKey: 'rbTermParts', unitsDefault: 'Parts',
      itemKey: 'rbTermElement', itemDefault: 'Element',
      itemsKey: 'rbTermElements', itemsDefault: 'Elements'
    }
  ];

  function _t(key, fallback) {
    if (root.i18n && typeof root.i18n.t === 'function') {
      var val = root.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _isValidPresetId(id) {
    return PRESETS.some(function (p) { return p.id === id; });
  }

  function getCurrentId() {
    if (typeof localStorage !== 'undefined') {
      try {
        var saved = localStorage.getItem(LS_KEY);
        if (saved && _isValidPresetId(saved)) return saved;
      } catch (_) {}
    }
    return DEFAULT_PRESET_ID;
  }

  function setCurrentId(id) {
    var nextId = _isValidPresetId(id) ? id : DEFAULT_PRESET_ID;
    if (typeof localStorage !== 'undefined') {
      try { localStorage.setItem(LS_KEY, nextId); } catch (_) {}
    }
    return nextId;
  }

  function getPreset(id) {
    var targetId = _isValidPresetId(id) ? id : getCurrentId();
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === targetId) return PRESETS[i];
    }
    return PRESETS[0];
  }

  function getTerms(id) {
    var p = getPreset(id);
    var Unit = _t(p.unitKey, p.unitDefault);
    var Units = _t(p.unitsKey, p.unitsDefault);
    var Item = _t(p.itemKey, p.itemDefault);
    var Items = _t(p.itemsKey, p.itemsDefault);
    return {
      presetId: p.id,
      Unit: Unit,
      unit: Unit.toLowerCase(),
      Units: Units,
      units: Units.toLowerCase(),
      Item: Item,
      item: Item.toLowerCase(),
      Items: Items,
      items: Items.toLowerCase()
    };
  }

  /**
   * Formats a string containing {Unit}, {unit}, {Units}, {units}, {Item}, {item}, {Items}, {items}.
   */
  function format(text, id) {
    var s = String(text == null ? '' : text);
    if (s.indexOf('{') === -1) return s;
    var terms = getTerms(id);
    return s
      .replace(/\{Unit\}/g, terms.Unit)
      .replace(/\{unit\}/g, terms.unit)
      .replace(/\{Units\}/g, terms.Units)
      .replace(/\{units\}/g, terms.units)
      .replace(/\{Item\}/g, terms.Item)
      .replace(/\{item\}/g, terms.item)
      .replace(/\{Items\}/g, terms.Items)
      .replace(/\{items\}/g, terms.items);
  }

  function t(key, fallback, id) {
    return format(_t(key, fallback), id);
  }

  /**
   * Updates all DOM elements with data-i18n / data-i18n-placeholder / data-i18n-title
   * inside rootEl when their translated string contains terminology placeholders.
   */
  function applyToDom(rootEl, id) {
    var scope = rootEl || (typeof document !== 'undefined' ? document : null);
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    var nodes = scope.querySelectorAll('[data-i18n]');
    nodes.forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (!key) return;
      var raw = _t(key, '');
      if (!raw || raw.indexOf('{') === -1) {
        var cur = el.textContent || '';
        if (cur.indexOf('{') === -1) return;
        raw = cur;
      }
      el.textContent = format(raw, id);
    });
    var phNodes = scope.querySelectorAll('[data-i18n-placeholder]');
    phNodes.forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      if (!key) return;
      var raw = _t(key, '');
      if (!raw || raw.indexOf('{') === -1) {
        var cur = el.getAttribute('placeholder') || '';
        if (cur.indexOf('{') === -1) return;
        raw = cur;
      }
      el.setAttribute('placeholder', format(raw, id));
    });
    var titleNodes = scope.querySelectorAll('[data-i18n-title]');
    titleNodes.forEach(function (el) {
      var key = el.getAttribute('data-i18n-title');
      if (!key) return;
      var raw = _t(key, '');
      if (!raw || raw.indexOf('{') === -1) {
        var cur = el.getAttribute('title') || '';
        if (cur.indexOf('{') === -1) return;
        raw = cur;
      }
      el.setAttribute('title', format(raw, id));
    });
    var helpNodes = scope.querySelectorAll('[data-i18n-help]');
    helpNodes.forEach(function (el) {
      var key = el.getAttribute('data-i18n-help');
      if (!key) return;
      var raw = _t(key, '');
      if (!raw || raw.indexOf('{') === -1) {
        var cur = el.getAttribute('data-hover-help') || '';
        if (cur.indexOf('{') === -1) return;
        raw = cur;
      }
      el.setAttribute('data-hover-help', format(raw, id));
    });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('cmt:i18n-applied', function () {
      applyToDom(document);
    });
  }

  root.RbTerminology = {
    DEFAULT_PRESET_ID: DEFAULT_PRESET_ID,
    PRESETS: PRESETS,
    getCurrentId: getCurrentId,
    setCurrentId: setCurrentId,
    getPreset: getPreset,
    getTerms: getTerms,
    format: format,
    t: t,
    applyToDom: applyToDom
  };
})(typeof window !== 'undefined' ? window : globalThis);
