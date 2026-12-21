/**
 * Class Management Tools — Board Unified Vocabulary & Relations Hub
 * Coordinates the tabbed modal uniting Synonyms, Antonyms, Definition,
 * Etymology, Translation, IPA, and Word Network for the active board node.
 */
(function (global) {
  'use strict';

  var Board = global.Board = global.Board || {};

  var TAB_CONFIG = {
    synonyms:    { panel: 'rel',     footer: 'rel',     listSelector: '#con-rel-picker-list' },
    antonyms:    { panel: 'rel',     footer: 'rel',     listSelector: '#con-rel-picker-list' },
    definition:  { panel: 'def',     footer: 'def',     listSelector: '#con-def-picker-list' },
    etymology:   { panel: 'trans',   footer: 'trans',   listSelector: '#con-trans-picker-list' },
    translation: { panel: 'trans',   footer: 'trans',   listSelector: '#con-trans-picker-list' },
    ipa:         { panel: 'trans',   footer: 'trans',   listSelector: '#con-trans-picker-list' },
    network:     { panel: 'network', footer: 'network', listSelector: '#con-network-categories' }
  };

  var _activeNode = null;
  var _activeTab = null;
  var _tabSelections = {};
  var _isSwitching = false;
  var _listenersBound = false;

  function _getOverlay() {
    return document.getElementById('con-vocab-hub-overlay');
  }

  function _isOpen() {
    var overlay = _getOverlay();
    return !!(overlay && overlay.classList.contains('active'));
  }

  function _getCheckboxKey(cb, tabKey) {
    if (!cb) return '';
    if (tabKey === 'network') {
      return 'cat:' + String(cb.dataset.cat || '');
    }
    var item = cb.closest('.con-def-picker-item, .con-rel-picker-item, label');
    var valEl = item ? item.querySelector('.con-def-picker-item-value, .con-rel-picker-word, span') : null;
    var text = valEl ? String(valEl.textContent || '').trim().toLowerCase() : '';
    return text || ('idx:' + String(cb.dataset.idx || ''));
  }

  function _saveTabSelection(tabKey) {
    if (!tabKey || !TAB_CONFIG[tabKey]) return;
    var listSel = TAB_CONFIG[tabKey].listSelector;
    var checkboxes = document.querySelectorAll(listSel + ' input[type="checkbox"]');
    if (!checkboxes.length) return;
    var map = {};
    checkboxes.forEach(function (cb) {
      if (cb.disabled) return;
      var key = _getCheckboxKey(cb, tabKey);
      if (key) map[key] = !!cb.checked;
    });
    _tabSelections[tabKey] = map;
  }

  function _restoreTabSelection(tabKey) {
    if (!tabKey || !_tabSelections[tabKey] || !TAB_CONFIG[tabKey]) return;
    var saved = _tabSelections[tabKey];
    var listSel = TAB_CONFIG[tabKey].listSelector;
    var checkboxes = document.querySelectorAll(listSel + ' input[type="checkbox"]');
    checkboxes.forEach(function (cb) {
      if (cb.disabled) return;
      var key = _getCheckboxKey(cb, tabKey);
      if (key && Object.prototype.hasOwnProperty.call(saved, key)) {
        cb.checked = !!saved[key];
      }
    });
  }

  function _countUnique(entries, getter) {
    var seen = new Set();
    entries.forEach(function (e) {
      if (!e) return;
      var raw = getter(e);
      if (!raw) return;
      var arr = Array.isArray(raw) ? raw : [raw];
      arr.forEach(function (item) {
        var val = String(item == null ? '' : item).trim();
        if (val) seen.add(val.toLowerCase());
      });
    });
    return seen.size;
  }

  function _computeCounts(node) {
    var counts = {
      synonyms: 0,
      antonyms: 0,
      definition: 0,
      etymology: 0,
      translation: 0,
      ipa: 0,
      network: 0
    };
    if (!node) return counts;

    var wordStr = node.baseWord || (node.el && (node.el.dataset.baseWord || node.el.textContent.trim().replace(/\n[\s\S]*/, ''))) || '';
    var entries = [];
    if (typeof global.conResolveNodeLookup === 'function') {
      entries = (global.conResolveNodeLookup(node) || {}).entries || [];
    } else if (typeof global.conGetNodeDbEntries === 'function') {
      entries = (global.conGetNodeDbEntries(node) || []).map(function (m) { return m && m.entry; }).filter(Boolean);
    } else if (typeof global.conLookupDbEntries === 'function') {
      entries = global.conLookupDbEntries(wordStr, node.dbWord) || [];
    }
    if (!entries.length) return counts;

    counts.synonyms = _countUnique(entries, function (e) { return e.synonyms; });
    counts.antonyms = _countUnique(entries, function (e) { return e.antonyms; });
    counts.definition = _countUnique(entries, function (e) {
      if (Array.isArray(e.definition)) return e.definition;
      if (e.definition != null && String(e.definition).trim()) return String(e.definition).split(/\n+/);
      if (e.def != null) return e.def;
      return null;
    });
    counts.etymology = _countUnique(entries, function (e) { return e.etymology; });
    counts.ipa = _countUnique(entries, function (e) { return e.ipa; });

    var transSeen = new Set();
    var transFields = [
      { key: 'fr', get: function (e) { return e.french || e.translation; } },
      { key: 'de', get: function (e) { return e.german; } },
      { key: 'it', get: function (e) { return e.italian; } }
    ];
    entries.forEach(function (e) {
      if (!e) return;
      transFields.forEach(function (tf) {
        var raw = tf.get(e);
        if (!raw) return;
        var arr = Array.isArray(raw) ? raw : [raw];
        arr.forEach(function (item) {
          var val = String(item == null ? '' : item).trim();
          if (val) transSeen.add(tf.key + ':' + val.toLowerCase());
        });
      });
    });
    counts.translation = transSeen.size;

    var netSeen = new Set();
    entries.forEach(function (e) {
      if (!e) return;
      ['synonyms', 'antonyms', 'otherForms', 'otherTerms', 'hypernym', 'hyponym'].forEach(function (k) {
        var arr = Array.isArray(e[k]) ? e[k] : (e[k] ? [e[k]] : []);
        arr.forEach(function (w) {
          if (w && typeof w === 'string') {
            var val = w.trim();
            if (val) netSeen.add(val.toLowerCase());
          }
        });
      });
    });
    counts.network = netSeen.size;

    return counts;
  }

  function updateTabCounts(node) {
    var target = node || _activeNode;
    var counts = _computeCounts(target);
    var tabBtns = document.querySelectorAll('#con-vocab-hub-tabs .con-vocab-hub-tab');
    tabBtns.forEach(function (btn) {
      var key = btn.dataset.hubTab;
      var c = Object.prototype.hasOwnProperty.call(counts, key) ? counts[key] : 0;
      var countEl = btn.querySelector('.con-vocab-hub-tab-count');
      if (countEl) {
        countEl.textContent = String(c);
        countEl.classList.toggle('is-zero', c === 0);
      }
      btn.classList.toggle('is-empty', c === 0);
    });
  }

  function _setActiveVisuals(tabKey, wordText) {
    var cfg = TAB_CONFIG[tabKey] || TAB_CONFIG.synonyms;
    var modal = document.getElementById('con-vocab-hub-modal');
    if (modal) {
      modal.dataset.activeTab = tabKey;
      modal.dataset.activePanel = cfg.panel;
    }

    var badge = document.getElementById('con-vocab-hub-word-badge');
    if (badge && wordText != null) {
      badge.textContent = wordText || 'Word';
    }

    var tabBtns = document.querySelectorAll('#con-vocab-hub-tabs .con-vocab-hub-tab');
    tabBtns.forEach(function (btn) {
      var active = btn.dataset.hubTab === tabKey;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    var panels = document.querySelectorAll('#con-vocab-hub-panels .con-vocab-hub-panel');
    panels.forEach(function (panel) {
      panel.classList.toggle('active', panel.dataset.hubPanel === cfg.panel);
    });

    var footers = document.querySelectorAll('#con-vocab-hub-footer .con-vocab-hub-footer-slot');
    footers.forEach(function (slot) {
      slot.classList.toggle('active', slot.dataset.hubFooter === cfg.footer);
    });
  }

  function _bindListeners() {
    if (_listenersBound) return;
    _listenersBound = true;

    var tabsEl = document.getElementById('con-vocab-hub-tabs');
    if (tabsEl) {
      tabsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.con-vocab-hub-tab');
        if (!btn) return;
        var tabKey = btn.dataset.hubTab;
        if (tabKey) switchTab(tabKey);
      });
    }

    var closeBtn = document.getElementById('con-vocab-hub-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        close();
      });
    }

    var overlay = _getOverlay();
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close();
      });
    }
  }

  function activate(tabKey, node, wordText) {
    _bindListeners();
    var overlay = _getOverlay();
    if (!overlay) return false;

    var resolvedTab = TAB_CONFIG[tabKey] ? tabKey : 'synonyms';
    if (node && node !== _activeNode) {
      _tabSelections = {};
      _activeNode = node;
    } else if (!_activeNode && node) {
      _activeNode = node;
    }

    _activeTab = resolvedTab;
    var displayWord = wordText || (_activeNode && (_activeNode.baseWord || (_activeNode.el && _activeNode.el.textContent.trim().replace(/\n[\s\S]*/, '')))) || 'Word';

    _setActiveVisuals(resolvedTab, displayWord);
    updateTabCounts(_activeNode);
    overlay.classList.add('active');
    return true;
  }

  function switchTab(tabKey) {
    if (!TAB_CONFIG[tabKey] || !_activeNode) return;
    if (tabKey === _activeTab && _isOpen()) return;

    var node = _activeNode;
    var prevTab = _activeTab;
    if (prevTab) _saveTabSelection(prevTab);

    _isSwitching = true;
    try {
      if (global.BoardAiPickers && typeof global.BoardAiPickers.abortActive === 'function') {
        global.BoardAiPickers.abortActive();
      }
      if (tabKey === 'synonyms' || tabKey === 'antonyms') {
        if (typeof global.conCtxAddRelated === 'function') global.conCtxAddRelated(tabKey, node);
      } else if (tabKey === 'definition') {
        if (typeof global.conCtxAddDefinition === 'function') global.conCtxAddDefinition(node);
      } else if (tabKey === 'etymology' || tabKey === 'translation' || tabKey === 'ipa') {
        if (typeof global.conCtxToggleAnnotation === 'function') global.conCtxToggleAnnotation(tabKey, node);
      } else if (tabKey === 'network') {
        if (typeof global.conCtxOpenNetworkModal === 'function') global.conCtxOpenNetworkModal(node);
      }
      _restoreTabSelection(tabKey);
    } finally {
      _isSwitching = false;
    }
  }

  function close() {
    if (_isSwitching) return;
    if (global.BoardAiPickers && typeof global.BoardAiPickers.abortActive === 'function') {
      global.BoardAiPickers.abortActive();
    }
    var overlay = _getOverlay();
    if (overlay) overlay.classList.remove('active');
    _activeNode = null;
    _activeTab = null;
    _tabSelections = {};
  }

  Board.vocabHub = {
    activate: activate,
    switchTab: switchTab,
    close: close,
    isOpen: _isOpen,
    isSwitching: function () { return _isSwitching; },
    updateTabCounts: updateTabCounts,
    getActiveTab: function () { return _activeTab; },
    getActiveNode: function () { return _activeNode; }
  };

  global.BoardVocabHub = Board.vocabHub;
})(typeof window !== 'undefined' ? window : this);
