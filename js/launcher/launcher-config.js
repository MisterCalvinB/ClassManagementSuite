/**
 * js/launcher/launcher-config.js
 * Unified Launcher configuration manager (user/launcher-config.json v2 + localStorage cache).
 */
(function (global) {
  'use strict';

  var CACHE_KEY = 'cmt-launcher-config-v2';
  var DEFAULT_SECTION_ORDER = [
    'sbPinnedSection',
    'sbUpcomingSection',
    'sbTodoSection',
    'sbRecentSection',
    'sbTagSection'
  ];

  function createDefaults() {
    return {
      version: 2,
      groups: null,
      cardConfigs: {},
      hiddenApps: [],
      view: {
        density: 'compact',
        cardSize: 'md'
      },
      sidebar: {
        open: true,
        position: 'right',
        width: 340,
        activeTab: 'all',
        sectionOrder: DEFAULT_SECTION_ORDER.slice(),
        hiddenSections: [],
        collapsedSections: []
      },
      pinned: {
        groupBy: 'none',
        showTags: true,
        filterType: 'all'
      },
      calendar: {
        defaultView: 'month',
        weekStart: 1,
        showWeekends: true,
        hidePastToday: false,
        lookaheadDays: 7,
        hiddenTypes: [],
        classFilter: ''
      },
      recent: {
        count: 5,
        sources: ['mindmaps', 'docEditorDocs'],
        groupBy: 'none',
        typeFilter: 'all',
        showInlinePin: true,
        rememberModalFilters: false,
        modalFilter: 'all',
        modalSort: 'date-desc'
      },
      todos: {
        count: 10,
        filter: 'all'
      },
      tags: {
        count: 6
      }
    };
  }

  function deepMerge(target, source) {
    if (!source || typeof source !== 'object') return target;
    Object.keys(source).forEach(function (k) {
      var val = source[k];
      if (Array.isArray(val)) {
        target[k] = val.slice();
      } else if (val && typeof val === 'object' && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
        deepMerge(target[k], val);
      } else if (val !== undefined) {
        target[k] = val;
      }
    });
    return target;
  }

  function readLegacyLocalStorage() {
    var patch = createDefaults();
    try {
      var rawGroups = localStorage.getItem('cmt-launcher-groups');
      if (rawGroups) {
        var parsedGroups = JSON.parse(rawGroups);
        if (Array.isArray(parsedGroups) && parsedGroups.length) patch.groups = parsedGroups;
      }
    } catch (_) {}

    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('cmt-card-config-') === 0) {
          var appId = k.slice('cmt-card-config-'.length);
          try {
            patch.cardConfigs[appId] = JSON.parse(localStorage.getItem(k));
          } catch (_) {}
        }
      }
    } catch (_) {}

    try {
      var vm = localStorage.getItem('cmt-launcher-view-mode');
      if (vm === 'compact' || vm === 'detailed' || vm === 'list') {
        patch.view.density = vm;
      }
    } catch (_) {}

    try {
      var sbRaw = localStorage.getItem('cmt-launcher-sidebar');
      if (sbRaw) {
        var sb = JSON.parse(sbRaw);
        if (sb && typeof sb === 'object') {
          if (typeof sb.open === 'boolean') patch.sidebar.open = sb.open;
          if (sb.docsCount) patch.recent.count = Math.max(1, Math.min(20, parseInt(sb.docsCount, 10) || 5));
        }
      }
    } catch (_) {}

    try {
      var tab = localStorage.getItem('cmt-launcher-sb-tab');
      if (tab === 'all' || tab === 'agenda' || tab === 'library') {
        patch.sidebar.activeTab = tab;
      }
    } catch (_) {}

    try {
      var calView = localStorage.getItem('sbCalView');
      if (calView === 'day' || calView === 'week' || calView === 'month' || calView === 'year') {
        patch.calendar.defaultView = calView;
      }
    } catch (_) {}

    DEFAULT_SECTION_ORDER.forEach(function (secId) {
      try {
        if (localStorage.getItem('sb-collapsed-' + secId) === 'true') {
          if (patch.sidebar.collapsedSections.indexOf(secId) === -1) {
            patch.sidebar.collapsedSections.push(secId);
          }
        }
      } catch (_) {}
    });

    return patch;
  }

  var _state = (function initSync() {
    var base = readLegacyLocalStorage();
    try {
      var cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        var parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          deepMerge(base, parsed);
        }
      }
    } catch (_) {}
    normalizeState(base);
    return base;
  })();

  function normalizeState(cfg) {
    cfg.version = 2;
    if (!Array.isArray(cfg.hiddenApps)) cfg.hiddenApps = [];
    if (!cfg.cardConfigs || typeof cfg.cardConfigs !== 'object') cfg.cardConfigs = {};
    if (!cfg.view || typeof cfg.view !== 'object') cfg.view = { density: 'compact', cardSize: 'md' };
    if (['compact', 'detailed', 'list'].indexOf(cfg.view.density) === -1) cfg.view.density = 'compact';
    if (['xs', 'sm', 'md', 'lg'].indexOf(cfg.view.cardSize) === -1) cfg.view.cardSize = 'md';

    if (!cfg.sidebar || typeof cfg.sidebar !== 'object') cfg.sidebar = createDefaults().sidebar;
    if (typeof cfg.sidebar.open !== 'boolean') cfg.sidebar.open = true;
    if (cfg.sidebar.position !== 'left' && cfg.sidebar.position !== 'right') cfg.sidebar.position = 'right';
    cfg.sidebar.width = Math.max(260, Math.min(540, Number(cfg.sidebar.width) || 340));
    if (['all', 'agenda', 'library'].indexOf(cfg.sidebar.activeTab) === -1) cfg.sidebar.activeTab = 'all';
    if (!Array.isArray(cfg.sidebar.sectionOrder) || !cfg.sidebar.sectionOrder.length) {
      cfg.sidebar.sectionOrder = DEFAULT_SECTION_ORDER.slice();
    } else {
      DEFAULT_SECTION_ORDER.forEach(function (id) {
        if (cfg.sidebar.sectionOrder.indexOf(id) === -1) cfg.sidebar.sectionOrder.push(id);
      });
      cfg.sidebar.sectionOrder = cfg.sidebar.sectionOrder.filter(function (id) {
        return DEFAULT_SECTION_ORDER.indexOf(id) !== -1;
      });
    }
    if (!Array.isArray(cfg.sidebar.hiddenSections)) cfg.sidebar.hiddenSections = [];
    if (!Array.isArray(cfg.sidebar.collapsedSections)) cfg.sidebar.collapsedSections = [];

    if (!cfg.pinned || typeof cfg.pinned !== 'object') cfg.pinned = createDefaults().pinned;
    if (!cfg.calendar || typeof cfg.calendar !== 'object') cfg.calendar = createDefaults().calendar;
    if (!Array.isArray(cfg.calendar.hiddenTypes)) cfg.calendar.hiddenTypes = [];
    if (cfg.calendar.weekStart !== 0 && cfg.calendar.weekStart !== 1) cfg.calendar.weekStart = 1;
    if (typeof cfg.calendar.showWeekends !== 'boolean') cfg.calendar.showWeekends = true;
    if (!cfg.recent || typeof cfg.recent !== 'object') cfg.recent = createDefaults().recent;
    if (!Array.isArray(cfg.recent.sources) || !cfg.recent.sources.length) {
      cfg.recent.sources = ['mindmaps', 'docEditorDocs'];
    }
    cfg.recent.count = Math.max(1, Math.min(20, parseInt(cfg.recent.count, 10) || 5));
    if (!cfg.todos || typeof cfg.todos !== 'object') cfg.todos = createDefaults().todos;
    cfg.todos.count = Math.max(1, Math.min(30, parseInt(cfg.todos.count, 10) || 10));
    if (!cfg.tags || typeof cfg.tags !== 'object') cfg.tags = createDefaults().tags;
    cfg.tags.count = Math.max(1, Math.min(30, parseInt(cfg.tags.count, 10) || 6));
  }

  function syncToLegacyStorage() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(_state));
      if (Array.isArray(_state.groups)) {
        localStorage.setItem('cmt-launcher-groups', JSON.stringify(_state.groups));
      }
      localStorage.setItem('cmt-launcher-view-mode', _state.view.density);
      localStorage.setItem('cmt-launcher-sb-tab', _state.sidebar.activeTab);
      localStorage.setItem('sbCalView', _state.calendar.defaultView);
      localStorage.setItem('cmt-launcher-sidebar', JSON.stringify({
        open: _state.sidebar.open,
        docsCount: _state.recent.count
      }));
      DEFAULT_SECTION_ORDER.forEach(function (secId) {
        var col = _state.sidebar.collapsedSections.indexOf(secId) !== -1;
        localStorage.setItem('sb-collapsed-' + secId, col ? 'true' : 'false');
      });
      Object.keys(_state.cardConfigs || {}).forEach(function (appId) {
        localStorage.setItem('cmt-card-config-' + appId, JSON.stringify(_state.cardConfigs[appId]));
      });
    } catch (_) {}
    global.LAUNCHER_CONFIG = _state;
  }

  var _saveTimer = null;
  function save(immediate) {
    syncToLegacyStorage();
    clearTimeout(_saveTimer);
    var doSave = async function () {
      if (global.Desktop && global.Desktop.isElectron && global.Desktop.isElectron() && typeof global.Desktop.saveJson === 'function') {
        try {
          await global.Desktop.saveJson('user', 'launcher-config.json', _state);
        } catch (e) {
          console.warn('launcher-config: failed to save user/launcher-config.json:', e);
        }
      }
    };
    if (immediate) {
      return doSave();
    }
    _saveTimer = setTimeout(doSave, 250);
    return Promise.resolve();
  }

  async function load() {
    if (!global.Desktop || !global.Desktop.isElectron || !global.Desktop.isElectron()) {
      return false;
    }
    try {
      var parsed = null;
      if (typeof global.Desktop.readJson === 'function') {
        var rJson = await global.Desktop.readJson('user', 'launcher-config.json');
        if (rJson && rJson.ok && rJson.data && typeof rJson.data === 'object') {
          parsed = rJson.data;
        }
      }
      if (!parsed && typeof global.Desktop.readText === 'function') {
        var rLegacy = await global.Desktop.readText('user', 'launcher-config.js');
        if (rLegacy && rLegacy.ok && rLegacy.content) {
          var match = rLegacy.content.match(/window\.LAUNCHER_CONFIG\s*=\s*(\{[\s\S]*?\});/);
          if (match) parsed = JSON.parse(match[1]);
        }
      }
      if (parsed) {
        var merged = createDefaults();
        deepMerge(merged, _state);
        deepMerge(merged, parsed);
        normalizeState(merged);
        _state = merged;
        syncToLegacyStorage();
        // Upgrade v1 -> v2 on disk silently
        if (!parsed.version || parsed.version < 2) {
          save(true);
        }
        return true;
      } else {
        save(true);
      }
    } catch (e) {
      console.warn('launcher-config: could not load user/launcher-config.json:', e);
    }
    return false;
  }

  function get() {
    return _state;
  }

  function update(patch, immediate) {
    if (patch && typeof patch === 'object') {
      deepMerge(_state, patch);
      normalizeState(_state);
    }
    return save(!!immediate);
  }

  function reset(keepCardConfigs) {
    var next = createDefaults();
    if (keepCardConfigs && _state.cardConfigs) {
      next.cardConfigs = JSON.parse(JSON.stringify(_state.cardConfigs));
    }
    _state = next;
    try {
      localStorage.removeItem('cmt-launcher-groups');
    } catch (_) {}
    return save(true);
  }

  function exportJson() {
    return JSON.stringify(_state, null, 2);
  }

  function importJson(rawOrObj) {
    var obj = typeof rawOrObj === 'string' ? JSON.parse(rawOrObj) : rawOrObj;
    if (!obj || typeof obj !== 'object') throw new Error('Invalid launcher config');
    var next = createDefaults();
    deepMerge(next, obj);
    normalizeState(next);
    _state = next;
    return save(true);
  }

  syncToLegacyStorage();

  global.LauncherConfig = {
    DEFAULT_SECTION_ORDER: DEFAULT_SECTION_ORDER,
    get: get,
    load: load,
    save: save,
    update: update,
    reset: reset,
    exportJson: exportJson,
    importJson: importJson
  };
})(window);
