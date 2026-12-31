/**
 * js/shared/dev-features.js
 * Shared helper for gating development / beta / AI features across tools.
 *
 * Reads master `showDevFeatures` (default false) and per-feature `devFeatures` map
 * from `window.CMT_APP_SETTINGS`, `localStorage('cmt-general-config')`, and
 * asynchronously from `user/app-settings.json` (falling back to `user/config.js`).
 */
(function (global) {
  'use strict';

  var DEV_FEATURE_KEYS = [
    'ftpSync',
    'gdriveSync',
    'webdavSync',
    'phoneRemote',
    'studentInputNote',
    'multiplayerHost',
    'documentWordGloss',
    'aiBoard',
    'aiDocumentEditor',
    'aiGradeSheet',
    'aiParticipationTracker',
    'aiLessonCreator',
    'aiTestCreator',
    'aiReferenceBuilder',
    'aiCssStudio',
    'aiDocumentWordbank',
    'aiImportStudio',
    'aiDistantReading',
    'aiWordSorting',
    'aiDatabaseAudit',
    'aiPosHighlight',
    'boardHandwritingOcr'
  ];

  var _listeners = [];
  var _diskState = null;
  var _diskLoadPromise = null;
  var _channel = null;

  function _readSyncConfig() {
    var cfg = {};
    try {
      var ls = JSON.parse(localStorage.getItem('cmt-general-config') || '{}');
      if (ls && typeof ls === 'object') Object.assign(cfg, ls);
    } catch (_) {}
    if (global.CMT_APP_SETTINGS && typeof global.CMT_APP_SETTINGS === 'object') {
      Object.assign(cfg, global.CMT_APP_SETTINGS);
    }
    if (_diskState && typeof _diskState === 'object') {
      Object.assign(cfg, _diskState);
    }
    return cfg;
  }

  function getState() {
    var cfg = _readSyncConfig();
    var showDevFeatures = cfg.showDevFeatures === true;
    var rawMap = (cfg.devFeatures && typeof cfg.devFeatures === 'object') ? cfg.devFeatures : {};
    var features = {};
    for (var i = 0; i < DEV_FEATURE_KEYS.length; i++) {
      var k = DEV_FEATURE_KEYS[i];
      features[k] = rawMap[k] !== false;
    }
    return {
      showDevFeatures: showDevFeatures,
      features: features
    };
  }

  function isEnabled(featureKey) {
    var st = getState();
    if (!st.showDevFeatures) return false;
    if (!featureKey) return true;
    return st.features[featureKey] !== false;
  }

  function applyVisibility(root) {
    if (typeof document === 'undefined') return;
    var scope = root || document;
    var masterOn = isEnabled();
    var devOnlyNodes = scope.querySelectorAll('[data-dev-only="true"]');
    for (var i = 0; i < devOnlyNodes.length; i++) {
      var el = devOnlyNodes[i];
      var next = masterOn ? '' : 'none';
      if (el.style.display !== next) el.style.display = next;
    }
    var featureNodes = scope.querySelectorAll('[data-dev-feature]');
    for (var j = 0; j < featureNodes.length; j++) {
      var node = featureNodes[j];
      var key = node.getAttribute('data-dev-feature');
      var disp = isEnabled(key) ? '' : 'none';
      if (node.style.display !== disp) node.style.display = disp;
    }
  }

  function _notifyListeners() {
    applyVisibility();
    var st = getState();
    for (var i = 0; i < _listeners.length; i++) {
      try {
        _listeners[i](st);
      } catch (_) {}
    }
  }

  function onChange(cb) {
    if (typeof cb !== 'function') return function () {};
    _listeners.push(cb);
    return function () {
      var idx = _listeners.indexOf(cb);
      if (idx !== -1) _listeners.splice(idx, 1);
    };
  }

  function broadcastChange() {
    _notifyListeners();
    try {
      if (_channel) _channel.postMessage({ type: 'dev-features-updated', ts: Date.now() });
    } catch (_) {}
  }

  function loadFromDisk() {
    if (_diskLoadPromise) return _diskLoadPromise;
    _diskLoadPromise = (async function () {
      try {
        if (global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.readJson === 'function') {
          var appRes = await global.Desktop.readJson('user', 'app-settings.json');
          var data = (appRes && appRes.ok && appRes.data && typeof appRes.data === 'object') ? appRes.data : null;
          if (!data || data.showDevFeatures === undefined) {
            var legacyRes = await global.Desktop.readJson('user', 'config.js');
            var ls = legacyRes && legacyRes.ok && legacyRes.data && legacyRes.data.launcherSettings;
            if (ls && typeof ls === 'object') {
              data = Object.assign({}, ls, data || {});
            }
          }
          if (data) {
            _diskState = {
              showDevFeatures: data.showDevFeatures === true,
              devFeatures: (data.devFeatures && typeof data.devFeatures === 'object') ? Object.assign({}, data.devFeatures) : undefined
            };
            _notifyListeners();
          }
        }
      } catch (_) {}
      return getState();
    })();
    return _diskLoadPromise;
  }

  function _init() {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        _channel = new BroadcastChannel('cmt-dev-features');
        _channel.addEventListener('message', function (e) {
          if (e && e.data && e.data.type === 'dev-features-updated') {
            _diskState = null;
            _diskLoadPromise = null;
            _notifyListeners();
            loadFromDisk();
          }
        });
      }
    } catch (_) {}

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('storage', function (e) {
        if (e && e.key === 'cmt-general-config') {
          _diskState = null;
          _notifyListeners();
        }
      });
    }

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          applyVisibility();
          loadFromDisk();
        }, { once: true });
      } else {
        applyVisibility();
        loadFromDisk();
      }
    }
  }

  _init();

  global.DevFeatures = {
    KEYS: DEV_FEATURE_KEYS.slice(),
    getState: getState,
    isEnabled: isEnabled,
    applyVisibility: applyVisibility,
    onChange: onChange,
    broadcastChange: broadcastChange,
    loadFromDisk: loadFromDisk
  };
})(typeof window !== 'undefined' ? window : this);
