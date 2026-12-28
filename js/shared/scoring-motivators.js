// Scoring Motivators Service
// Provides playful, encouraging micro-feedback and milestone celebrations
// for teachers scoring tests in Grade Sheet and reviewing deadlines in Launcher.
// Supports user-customized overrides, added phrases, and disabled defaults
// stored in user/app-settings.json and mirrored in localStorage.
(function () {
  'use strict';

  var STORAGE_KEY_ENABLED = 'cmt-scoring-motivators-enabled';
  var STORAGE_KEY_CUSTOM = 'cmt-scoring-motivators-custom';
  var _lastPickedId = null;
  var _customCache = null;

  var MOTIVATOR_KEYS = {
    start: [
      'gsMotivStart1',
      'gsMotivStart2',
      'gsMotivStart3'
    ],
    milestone25: [
      'gsMotiv25_1',
      'gsMotiv25_2',
      'gsMotiv25_3'
    ],
    milestone50: [
      'gsMotiv50_1',
      'gsMotiv50_2',
      'gsMotiv50_3'
    ],
    milestone75: [
      'gsMotiv75_1',
      'gsMotiv75_2',
      'gsMotiv75_3'
    ],
    last3: [
      'gsMotivLast3_1',
      'gsMotivLast3_2',
      'gsMotivLast3_3'
    ],
    last2: [
      'gsMotivLast2_1'
    ],
    last1: [
      'gsMotivLast1_1',
      'gsMotivLast1_2'
    ],
    completed: [
      'gsMotivDone1',
      'gsMotivDone2',
      'gsMotivDone3',
      'gsMotivDone4'
    ],
    speed: [
      'gsMotivSpeed1',
      'gsMotivSpeed2'
    ],
    deadlineOnTrack: [
      'gsMotivDlOnTrack1',
      'gsMotivDlOnTrack2'
    ],
    deadlineBehind: [
      'gsMotivDlBehind1',
      'gsMotivDlBehind2'
    ],
    deadlineOverdue: [
      'gsMotivDlOverdue1'
    ],
    general: [
      'gsMotivGen1',
      'gsMotivGen2',
      'gsMotivGen3',
      'gsMotivGen4'
    ]
  };

  var CATEGORIES = [
    { key: 'start', labelKey: 'gcMotivCatStart', defaultKeys: MOTIVATOR_KEYS.start },
    { key: 'milestone25', labelKey: 'gcMotivCat25', defaultKeys: MOTIVATOR_KEYS.milestone25 },
    { key: 'milestone50', labelKey: 'gcMotivCat50', defaultKeys: MOTIVATOR_KEYS.milestone50 },
    { key: 'milestone75', labelKey: 'gcMotivCat75', defaultKeys: MOTIVATOR_KEYS.milestone75 },
    { key: 'last3', labelKey: 'gcMotivCatLast3', defaultKeys: MOTIVATOR_KEYS.last3 },
    { key: 'last2', labelKey: 'gcMotivCatLast2', defaultKeys: MOTIVATOR_KEYS.last2 },
    { key: 'last1', labelKey: 'gcMotivCatLast1', defaultKeys: MOTIVATOR_KEYS.last1 },
    { key: 'completed', labelKey: 'gcMotivCatCompleted', defaultKeys: MOTIVATOR_KEYS.completed },
    { key: 'speed', labelKey: 'gcMotivCatSpeed', defaultKeys: MOTIVATOR_KEYS.speed },
    { key: 'deadlineOnTrack', labelKey: 'gcMotivCatDlOnTrack', defaultKeys: MOTIVATOR_KEYS.deadlineOnTrack },
    { key: 'deadlineBehind', labelKey: 'gcMotivCatDlBehind', defaultKeys: MOTIVATOR_KEYS.deadlineBehind },
    { key: 'deadlineOverdue', labelKey: 'gcMotivCatDlOverdue', defaultKeys: MOTIVATOR_KEYS.deadlineOverdue },
    { key: 'general', labelKey: 'gcMotivCatGeneral', defaultKeys: MOTIVATOR_KEYS.general }
  ];

  function createEmptyCustomData() {
    return { overrides: {}, added: {}, disabled: [] };
  }

  function normalizeCustomData(raw) {
    var out = createEmptyCustomData();
    if (!raw || typeof raw !== 'object') return out;
    if (raw.overrides && typeof raw.overrides === 'object') {
      Object.keys(raw.overrides).forEach(function (k) {
        if (typeof raw.overrides[k] === 'string' && raw.overrides[k].trim()) {
          out.overrides[k] = raw.overrides[k];
        }
      });
    }
    if (raw.added && typeof raw.added === 'object') {
      Object.keys(raw.added).forEach(function (cat) {
        if (!Array.isArray(raw.added[cat]) || !MOTIVATOR_KEYS[cat]) return;
        var list = [];
        raw.added[cat].forEach(function (item) {
          if (!item || typeof item !== 'object') return;
          var txt = typeof item.text === 'string' ? item.text.trim() : '';
          var id = typeof item.id === 'string' && item.id ? item.id : generateId();
          if (txt) list.push({ id: id, text: txt });
        });
        if (list.length) out.added[cat] = list;
      });
    }
    if (Array.isArray(raw.disabled)) {
      var seen = {};
      raw.disabled.forEach(function (k) {
        if (typeof k === 'string' && k && !seen[k]) {
          seen[k] = true;
          out.disabled.push(k);
        }
      });
    }
    return out;
  }

  function generateId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return 'cmotiv-' + crypto.randomUUID();
      }
    } catch (e) {}
    return 'cmotiv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function getCustomData() {
    if (_customCache) {
      return normalizeCustomData(_customCache);
    }
    try {
      var raw = localStorage.getItem(STORAGE_KEY_CUSTOM);
      if (raw) {
        _customCache = normalizeCustomData(JSON.parse(raw));
        return normalizeCustomData(_customCache);
      }
    } catch (e) {}
    _customCache = createEmptyCustomData();
    return createEmptyCustomData();
  }

  function setCustomData(data) {
    var normalized = normalizeCustomData(data);
    _customCache = normalized;
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(normalized));
    } catch (e) {}
    return normalized;
  }

  function isEnabled() {
    try {
      if (localStorage.getItem(STORAGE_KEY_ENABLED) === 'false') return false;
      if (window.CONFIG && window.CONFIG.motivatorsEnabled === false) return false;
    } catch (e) {}
    return true;
  }

  function getDefaultText(key) {
    if (!key) return '';
    if (typeof window.t === 'function') {
      var val = window.t(key);
      if (val && val !== key) return val;
    }
    if (window.i18n && typeof window.i18n.t === 'function') {
      var val2 = window.i18n.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return key;
  }

  function getCategoryItems(categoryKey) {
    var defaults = MOTIVATOR_KEYS[categoryKey] || [];
    var custom = getCustomData();
    var disabledSet = {};
    custom.disabled.forEach(function (k) { disabledSet[k] = true; });

    var items = [];
    defaults.forEach(function (key) {
      var defText = getDefaultText(key);
      var hasOverride = Object.prototype.hasOwnProperty.call(custom.overrides, key);
      items.push({
        id: key,
        category: categoryKey,
        text: hasOverride ? custom.overrides[key] : defText,
        defaultText: defText,
        isCustom: false,
        isEdited: hasOverride,
        isDisabled: !!disabledSet[key]
      });
    });

    var addedList = custom.added[categoryKey] || [];
    addedList.forEach(function (entry) {
      items.push({
        id: entry.id,
        category: categoryKey,
        text: entry.text,
        defaultText: '',
        isCustom: true,
        isEdited: false,
        isDisabled: false
      });
    });

    return items;
  }

  function getActivePool(categoryKey) {
    var items = getCategoryItems(categoryKey);
    return items.filter(function (item) {
      return !item.isDisabled && item.text && item.text.trim();
    });
  }

  function pickRandomItem(items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    var candidates = items.filter(function (item) { return item.id !== _lastPickedId; });
    if (candidates.length === 0) candidates = items;
    var selected = candidates[Math.floor(Math.random() * candidates.length)];
    _lastPickedId = selected.id;
    return selected;
  }

  function resolveCategoryForContext(context) {
    if (context.remaining === 0 && context.total > 0) return 'completed';
    if (context.remaining === 1 && context.total > 1) return 'last1';
    if (context.remaining <= 2 && context.remaining > 1 && context.total >= 3) return 'last2';
    if (context.remaining <= 3 && context.remaining > 1 && context.total >= 4) return 'last3';
    if (context.deadlineStatus === 'overdue') return 'deadlineOverdue';
    if (context.deadlineStatus === 'behind') return 'deadlineBehind';
    if (context.pct >= 75) return 'milestone75';
    if (context.pct >= 50) return 'milestone50';
    if (context.pct >= 25) return 'milestone25';
    if (context.deadlineStatus === 'on-track') return 'deadlineOnTrack';
    if (context.scored === 0) return 'start';
    return 'general';
  }

  function pick(context) {
    if (!isEnabled()) return null;
    context = context || {};

    var catKey = (context.category && MOTIVATOR_KEYS[context.category])
      ? context.category
      : resolveCategoryForContext(context);

    var pool = getActivePool(catKey);
    if (pool.length === 0 && catKey !== 'general') {
      pool = getActivePool('general');
    }
    if (pool.length === 0) return null;

    var chosen = pickRandomItem(pool);
    if (!chosen) return null;

    return {
      key: chosen.id,
      text: chosen.text,
      isCustom: !!chosen.isCustom,
      categoryKey: chosen.category,
      category: catKey === 'completed' ? 'celebrate' : (context.deadlineStatus === 'overdue' ? 'warning' : 'encouragement')
    };
  }

  function syncFromAppSettings() {
    if (typeof window === 'undefined' || !window.Desktop || typeof window.Desktop.isElectron !== 'function' || !window.Desktop.isElectron()) {
      return Promise.resolve(getCustomData());
    }
    if (typeof window.Desktop.readJson !== 'function') {
      return Promise.resolve(getCustomData());
    }
    return window.Desktop.readJson('user', 'app-settings.json').then(function (res) {
      if (res && res.ok && res.data && typeof res.data === 'object') {
        if (typeof res.data.scoringMotivatorsEnabled === 'boolean') {
          try {
            localStorage.setItem(STORAGE_KEY_ENABLED, res.data.scoringMotivatorsEnabled ? 'true' : 'false');
          } catch (e) {}
        }
        if (res.data.scoringMotivatorsCustom && typeof res.data.scoringMotivatorsCustom === 'object') {
          return setCustomData(res.data.scoringMotivatorsCustom);
        }
      }
      return getCustomData();
    }).catch(function () {
      return getCustomData();
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY_CUSTOM) {
        _customCache = null;
      }
    });
    syncFromAppSettings();
  }

  window.ScoringMotivators = {
    isEnabled: isEnabled,
    pick: pick,
    MOTIVATOR_KEYS: MOTIVATOR_KEYS,
    CATEGORIES: CATEGORIES,
    getCustomData: getCustomData,
    setCustomData: setCustomData,
    getDefaultText: getDefaultText,
    getCategoryItems: getCategoryItems,
    getActivePool: getActivePool,
    generateId: generateId,
    syncFromAppSettings: syncFromAppSettings,
    STORAGE_KEY_ENABLED: STORAGE_KEY_ENABLED,
    STORAGE_KEY_CUSTOM: STORAGE_KEY_CUSTOM
  };
})();
