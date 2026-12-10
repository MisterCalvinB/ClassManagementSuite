// Lightweight slice-based reactive store, data-bind DOM patcher, and form serializer.
// Zero-build UMD module designed to pair with DomSync (js/shared/dom-sync.js).
(function () {
  'use strict';

  /**
   * @template T
   * @callback StoreListener
   * @param {T} state
   * @param {string[]} changedKeys
   * @param {*} [meta]
   * @returns {void}
   */

  /**
   * Create a slice-based reactive store with batched updates and computed selectors.
   * @template {Record<string, any>} T
   * @param {T} [initialState]
   */
  function createStore(initialState) {
    /** @type {T} */
    var state = /** @type {T} */ (Object.assign({}, initialState || {}));
    /** @type {Map<string, Set<StoreListener<T>>>} */
    var listeners = new Map();
    var batchDepth = 0;
    /** @type {Set<string>} */
    var pendingKeys = new Set();
    /** @type {*} */
    var pendingMeta = undefined;

    function _notify(keys, meta) {
      if (!keys.length) return;
      /** @type {Set<StoreListener<T>>} */
      var toCall = new Set();
      for (var i = 0; i < keys.length; i++) {
        var bucket = listeners.get(keys[i]);
        if (bucket) {
          bucket.forEach(function (fn) { toCall.add(fn); });
        }
      }
      var wildcard = listeners.get('*');
      if (wildcard) {
        wildcard.forEach(function (fn) { toCall.add(fn); });
      }
      toCall.forEach(function (fn) {
        fn(state, keys, meta);
      });
    }

    function _flush(keys, meta) {
      if (!keys.length) return;
      if (batchDepth > 0) {
        for (var i = 0; i < keys.length; i++) {
          pendingKeys.add(keys[i]);
        }
        if (meta !== undefined) pendingMeta = meta;
        return;
      }
      _notify(keys, meta);
    }

    return {
      /** @returns {T} */
      getState: function () {
        return state;
      },

      /**
       * @template {keyof T} K
       * @param {K} key
       * @returns {T[K]}
       */
      get: function (key) {
        return state[key];
      },

      /**
       * Update a single slice key and notify matching subscribers if changed.
       * @template {keyof T} K
       * @param {K} key
       * @param {T[K]} value
       * @param {*} [meta]
       * @returns {boolean}
       */
      set: function (key, value, meta) {
        if (Object.is(state[key], value)) return false;
        state[key] = value;
        _flush([String(key)], meta);
        return true;
      },

      /**
       * Merge multiple keys at once and notify subscribers once for all changed keys.
       * @param {Partial<T>} partial
       * @param {*} [meta]
       * @returns {string[]}
       */
      patch: function (partial, meta) {
        if (!partial || typeof partial !== 'object') return [];
        /** @type {string[]} */
        var changed = [];
        var keys = Object.keys(partial);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          if (!Object.is(state[k], partial[k])) {
            /** @type {Record<string, any>} */ (state)[k] = partial[k];
            changed.push(k);
          }
        }
        _flush(changed, meta);
        return changed;
      },

      /**
       * Coalesce multiple set/patch calls into a single notification pass.
       * @param {() => void} fn
       * @returns {void}
       */
      batch: function (fn) {
        batchDepth++;
        try {
          fn();
        } finally {
          batchDepth--;
          if (batchDepth === 0 && pendingKeys.size > 0) {
            var keys = Array.from(pendingKeys);
            var meta = pendingMeta;
            pendingKeys.clear();
            pendingMeta = undefined;
            _notify(keys, meta);
          }
        }
      },

      /**
       * Subscribe to one key, an array of keys, or '*' for all changes.
       * @param {string | string[]} keys
       * @param {StoreListener<T>} listener
       * @returns {() => void} Unsubscribe function
       */
      subscribe: function (keys, listener) {
        var keyList = Array.isArray(keys) ? keys : [keys];
        for (var i = 0; i < keyList.length; i++) {
          var k = String(keyList[i]);
          if (!listeners.has(k)) listeners.set(k, new Set());
          listeners.get(k).add(listener);
        }
        return function unsubscribe() {
          for (var j = 0; j < keyList.length; j++) {
            var bucket = listeners.get(String(keyList[j]));
            if (bucket) {
              bucket.delete(listener);
              if (bucket.size === 0) listeners.delete(String(keyList[j]));
            }
          }
        };
      },

      /**
       * Define a cached derived selector that recomputes only when dependencies change.
       * @template R
       * @param {string[]} deps
       * @param {(state: T) => R} computeFn
       * @returns {{ get: () => R, invalidate: () => void }}
       */
      computed: function (deps, computeFn) {
        var dirty = true;
        /** @type {R} */
        var cached;
        var self = this;
        this.subscribe(deps, function () {
          dirty = true;
        });
        return {
          get: function () {
            if (dirty) {
              cached = computeFn(self.getState());
              dirty = false;
            }
            return cached;
          },
          invalidate: function () {
            dirty = true;
          }
        };
      }
    };
  }

  /**
   * Patch elements with `[data-bind]` in-place from a data object without rebuilding DOM.
   * Uses DomSync.setText when available.
   * @param {Element | Document | null} root
   * @param {Record<string, any>} data
   * @param {{ formatters?: Record<string, (val: any, data: Record<string, any>) => string> }} [options]
   * @returns {number} Number of elements updated
   */
  function bindElements(root, data, options) {
    if (!root || !data) return 0;
    var formatters = (options && options.formatters) || {};
    var domSync = (typeof window !== 'undefined' && window.DomSync) ? window.DomSync : null;
    var nodes = root.querySelectorAll('[data-bind]');
    var updated = 0;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute('data-bind');
      if (!key || !(key in data)) continue;
      var raw = data[key];
      var text = typeof formatters[key] === 'function'
        ? formatters[key](raw, data)
        : (raw == null ? '' : String(raw));
      if (domSync && typeof domSync.setText === 'function') {
        if (domSync.setText(el, text)) updated++;
      } else if (el.textContent !== text) {
        el.textContent = text;
        updated++;
      }
    }
    return updated;
  }

  /**
   * Serialize named controls (`[name]` or `[data-field]`) inside a form/container into a plain object.
   * @param {Element | null} formEl
   * @returns {Record<string, any>}
   */
  function readForm(formEl) {
    /** @type {Record<string, any>} */
    var out = {};
    if (!formEl) return out;
    var controls = formEl.querySelectorAll('[name], [data-field]');
    for (var i = 0; i < controls.length; i++) {
      var el = /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (controls[i]);
      var key = el.getAttribute('data-field') || el.getAttribute('name');
      if (!key) continue;
      var type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'checkbox') {
        out[key] = !!(/** @type {HTMLInputElement} */ (el)).checked;
      } else if (type === 'radio') {
        if ((/** @type {HTMLInputElement} */ (el)).checked) out[key] = el.value;
      } else if (type === 'number' || type === 'range') {
        out[key] = el.value === '' ? null : Number(el.value);
      } else {
        out[key] = el.value;
      }
    }
    return out;
  }

  /**
   * Populate named controls (`[name]` or `[data-field]`) inside a form/container from a data object.
   * @param {Element | null} formEl
   * @param {Record<string, any>} data
   * @returns {number} Number of controls updated
   */
  function writeForm(formEl, data) {
    if (!formEl || !data) return 0;
    var controls = formEl.querySelectorAll('[name], [data-field]');
    var updated = 0;
    for (var i = 0; i < controls.length; i++) {
      var el = /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (controls[i]);
      var key = el.getAttribute('data-field') || el.getAttribute('name');
      if (!key || !(key in data)) continue;
      var val = data[key];
      var type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'checkbox') {
        var nextChecked = !!val;
        var checkboxEl = /** @type {HTMLInputElement} */ (el);
        if (checkboxEl.checked !== nextChecked) {
          checkboxEl.checked = nextChecked;
          updated++;
        }
      } else if (type === 'radio') {
        var shouldCheck = String(el.value) === String(val);
        var radioEl = /** @type {HTMLInputElement} */ (el);
        if (radioEl.checked !== shouldCheck) {
          radioEl.checked = shouldCheck;
          updated++;
        }
      } else {
        var nextVal = val == null ? '' : String(val);
        if (el.value !== nextVal) {
          el.value = nextVal;
          updated++;
        }
      }
    }
    return updated;
  }

  var api = {
    createStore: createStore,
    bindElements: bindElements,
    readForm: readForm,
    writeForm: writeForm
  };

  if (typeof window !== 'undefined') {
    window.StateStore = api;
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})();
