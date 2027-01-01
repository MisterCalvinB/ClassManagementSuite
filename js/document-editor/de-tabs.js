/* Document Editor — Multi-Tab Editing Bar
 * Allows keeping multiple documents open in one window while preserving
 * full multi-window support and existing global editor variables.
 */
(function (global) {
  'use strict';

  let _tabs = [];
  let _activeId = null;
  let _counter = 1;
  let _switching = false;

  function _t(key, fallback) {
    if (typeof global.t === 'function') {
      const v = global.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function _nextId() {
    return 'tab-' + (_counter++);
  }

  function _captureCurrent(tab) {
    if (!tab) return;
    const ed = (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor : null;
    const ce = (typeof cssEditor !== 'undefined' && cssEditor) ? cssEditor : null;
    const se = (typeof scriptEditor !== 'undefined' && scriptEditor) ? scriptEditor : null;

    if (ed && typeof ed.getValue === 'function') tab.content = ed.getValue();
    if (ce && typeof ce.getValue === 'function') tab.css = ce.getValue();
    if (se && typeof se.getValue === 'function') tab.script = se.getValue();
    tab.docType = (typeof currentDocType !== 'undefined' && currentDocType) ? currentDocType : 'md';
    tab.name = (typeof currentDocName !== 'undefined' && currentDocName) ? currentDocName : 'Untitled';
    tab.modified = (typeof docModified !== 'undefined') ? !!docModified : false;
    tab.target = (typeof currentEditTarget !== 'undefined') ? currentEditTarget : null;
    tab.relPath = (typeof currentEditRelPath !== 'undefined') ? currentEditRelPath : null;
    tab.subdir = (typeof currentDocSubdir !== 'undefined') ? currentDocSubdir : null;
    tab.storedInDocs = (typeof currentDocStoredInDocs !== 'undefined') ? !!currentDocStoredInDocs : false;
    tab.absPath = (typeof currentOpenedDiskPath !== 'undefined') ? currentOpenedDiskPath : null;
    tab.meta = (typeof currentDocMeta !== 'undefined' && currentDocMeta) ? Object.assign({}, currentDocMeta) : {};
    tab.isOdt = (typeof currentDocIsOdt !== 'undefined') ? !!currentDocIsOdt : false;
  }

  function _applyTab(tab) {
    if (!tab) return;
    _switching = true;
    try {
      const nextType = tab.docType || 'md';
      if (typeof currentDocType !== 'undefined') currentDocType = nextType;
      const typeBtn = document.getElementById('btn-doc-type');
      if (typeBtn) {
        typeBtn.textContent = nextType.toUpperCase();
        typeBtn.classList.toggle('html-mode', nextType === 'html');
        typeBtn.classList.toggle('typ-mode', nextType === 'typ');
      }
      if (typeof mdEditor !== 'undefined' && mdEditor) {
        if (typeof monaco !== 'undefined' && monaco.editor && typeof mdEditor.getModel === 'function') {
          const model = mdEditor.getModel();
          if (model) {
            monaco.editor.setModelLanguage(model, nextType === 'html' ? 'html' : (nextType === 'typ' ? 'typst' : 'markdown'));
          }
        }
        if (typeof mdEditor.setValue === 'function') {
          mdEditor.setValue(tab.content || '');
        }
      }
      if (typeof cssEditor !== 'undefined' && cssEditor && typeof cssEditor.setValue === 'function') {
        cssEditor.setValue(tab.css || '');
      }
      if (typeof scriptEditor !== 'undefined' && scriptEditor && typeof scriptEditor.setValue === 'function') {
        scriptEditor.setValue(tab.script || '');
      }
      if (typeof currentDocName !== 'undefined') currentDocName = tab.name || null;
      if (typeof docModified !== 'undefined') docModified = !!tab.modified;
      if (typeof currentEditTarget !== 'undefined') currentEditTarget = tab.target || null;
      if (typeof currentEditRelPath !== 'undefined') currentEditRelPath = tab.relPath || null;
      if (typeof currentDocSubdir !== 'undefined') currentDocSubdir = tab.subdir || null;
      if (typeof currentDocStoredInDocs !== 'undefined') currentDocStoredInDocs = !!tab.storedInDocs;
      if (typeof currentOpenedDiskPath !== 'undefined') currentOpenedDiskPath = tab.absPath || null;
      if (typeof currentDocMeta !== 'undefined') currentDocMeta = tab.meta ? Object.assign({}, tab.meta) : {};
      if (typeof currentDocIsOdt !== 'undefined') currentDocIsOdt = !!tab.isOdt;

      if (typeof deUpdateViewSwitcherState === 'function') deUpdateViewSwitcherState();
      if (typeof updateDocIndicator === 'function') updateDocIndicator();
      if (typeof updatePinButtonState === 'function') updatePinButtonState();
      if (global.DeWordGloss && typeof global.DeWordGloss.loadFromDocument === 'function') {
        global.DeWordGloss.loadFromDocument(tab.content || '');
      }
      if (global.DeMasterDoc && typeof global.DeMasterDoc.updateMasterBadge === 'function') {
        global.DeMasterDoc.updateMasterBadge();
      }
      if (typeof updateDeDocLinksBadge === 'function') {
        updateDeDocLinksBadge({ syncFromLinks: true });
      }
      if (typeof renderPreview === 'function') renderPreview();
      if (global.DeOutlinePanel && typeof global.DeOutlinePanel.render === 'function') global.DeOutlinePanel.render();
      if (global.DeStatusBar && typeof global.DeStatusBar.update === 'function') global.DeStatusBar.update();
    } finally {
      _switching = false;
    }
  }

  function _renderTabs() {
    const list = document.getElementById('de-tabs-list');
    if (!list) return;

    const frag = document.createDocumentFragment();
    _tabs.forEach(function (tab) {
      const btn = document.createElement('div');
      btn.className = 'de-tab-item' + (tab.id === _activeId ? ' is-active' : '') + (tab.modified ? ' is-dirty' : '');
      btn.setAttribute('data-tab-id', tab.id);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', tab.id === _activeId ? 'true' : 'false');

      const badge = document.createElement('span');
      badge.className = 'de-tab-type de-tab-type-' + (tab.docType || 'md');
      badge.textContent = (tab.docType || 'md').toUpperCase();

      const label = document.createElement('span');
      label.className = 'de-tab-label';
      label.textContent = tab.name || _t('deUntitledDoc', 'Untitled');
      label.title = tab.relPath || tab.absPath || label.textContent;

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'de-tab-close';
      close.setAttribute('data-close-tab', tab.id);
      close.setAttribute('aria-label', _t('btnClose', 'Close'));
      const closeIcon = document.createElement('img');
      closeIcon.src = '../assets/icons/close.svg';
      closeIcon.alt = '';
      close.appendChild(closeIcon);

      btn.appendChild(badge);
      btn.appendChild(label);
      if (tab.modified) {
        const dot = document.createElement('span');
        dot.className = 'de-tab-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }
      btn.appendChild(close);
      frag.appendChild(btn);
    });
    list.textContent = '';
    list.appendChild(frag);
  }

  function getActiveTab() {
    return _tabs.find(function (t) { return t.id === _activeId; }) || null;
  }

  function switchTab(tabId) {
    if (tabId === _activeId) return;
    const current = getActiveTab();
    const target = _tabs.find(function (t) { return t.id === tabId; });
    if (!target) return;
    if (current) _captureCurrent(current);
    _activeId = target.id;
    _applyTab(target);
    _renderTabs();
  }

  function createNewTab(initial) {
    const current = getActiveTab();
    if (current) _captureCurrent(current);
    const data = initial || {};
    const tab = {
      id: _nextId(),
      name: data.name || _t('deUntitledDoc', 'Untitled'),
      docType: data.docType || 'md',
      content: data.content || '',
      css: data.css || '',
      script: data.script || '',
      modified: !!data.modified,
      target: data.target || null,
      relPath: data.relPath || null,
      absPath: data.absPath || null,
      isOdt: !!data.isOdt
    };
    _tabs.push(tab);
    _activeId = tab.id;
    _applyTab(tab);
    _renderTabs();
    return tab;
  }

  async function closeTab(tabId) {
    const idx = _tabs.findIndex(function (t) { return t.id === tabId; });
    if (idx === -1) return;
    const tab = _tabs[idx];
    if (tab.id === _activeId) _captureCurrent(tab);

    if (tab.modified && typeof global.showConfirm === 'function') {
      const ok = await global.showConfirm(_t('deTabCloseDirtyConfirm', 'This tab has unsaved changes. Close it anyway?'));
      if (!ok) return;
    }

    if (_tabs.length === 1) {
      // Reset single remaining tab to blank Untitled
      tab.name = _t('deUntitledDoc', 'Untitled');
      tab.content = '';
      tab.css = '';
      tab.script = '';
      tab.modified = false;
      tab.target = null;
      tab.relPath = null;
      tab.subdir = null;
      tab.storedInDocs = false;
      tab.absPath = null;
      tab.meta = {};
      tab.isOdt = false;
      _applyTab(tab);
      _renderTabs();
      return;
    }

    _tabs.splice(idx, 1);
    if (_activeId === tabId) {
      const next = _tabs[Math.min(idx, _tabs.length - 1)];
      _activeId = next.id;
      _applyTab(next);
    }
    _renderTabs();
  }

  function syncActiveMeta() {
    if (_switching) return;
    const tab = getActiveTab();
    if (!tab) return;
    const prevName = tab.name;
    const prevType = tab.docType;
    const prevMod = tab.modified;
    tab.name = (typeof currentDocName !== 'undefined' && currentDocName) ? currentDocName : _t('deUntitledDoc', 'Untitled');
    tab.docType = (typeof currentDocType !== 'undefined' && currentDocType) ? currentDocType : 'md';
    tab.modified = (typeof docModified !== 'undefined') ? !!docModified : false;
    tab.target = (typeof currentEditTarget !== 'undefined') ? currentEditTarget : null;
    tab.relPath = (typeof currentEditRelPath !== 'undefined') ? currentEditRelPath : null;
    tab.subdir = (typeof currentDocSubdir !== 'undefined') ? currentDocSubdir : null;
    tab.storedInDocs = (typeof currentDocStoredInDocs !== 'undefined') ? !!currentDocStoredInDocs : false;
    tab.absPath = (typeof currentOpenedDiskPath !== 'undefined') ? currentOpenedDiskPath : null;
    if (prevName !== tab.name || prevType !== tab.docType || prevMod !== tab.modified) {
      _renderTabs();
    }
  }

  function init() {
    const bar = document.getElementById('de-tabs-bar');
    const list = document.getElementById('de-tabs-list');
    const addBtn = document.getElementById('btn-de-tab-new');
    if (!bar || !list) return;

    const first = {
      id: _nextId(),
      name: (typeof currentDocName !== 'undefined' && currentDocName) ? currentDocName : _t('deUntitledDoc', 'Untitled'),
      docType: (typeof currentDocType !== 'undefined' && currentDocType) ? currentDocType : 'md',
      content: '',
      css: '',
      script: '',
      modified: false,
      target: null,
      relPath: null,
      absPath: null,
      isOdt: false
    };
    _tabs = [first];
    _activeId = first.id;
    _renderTabs();

    if (addBtn) addBtn.addEventListener('click', function () { createNewTab(); });
    list.addEventListener('click', function (e) {
      const closeBtn = e.target.closest('[data-close-tab]');
      if (closeBtn) {
        e.stopPropagation();
        closeTab(closeBtn.getAttribute('data-close-tab'));
        return;
      }
      const item = e.target.closest('[data-tab-id]');
      if (item) switchTab(item.getAttribute('data-tab-id'));
    });

    // Observe the existing doc-name indicator so load/save/rename/dirty updates
    // stay in sync automatically without scattering hooks across every file op.
    const ind = document.getElementById('doc-name-indicator');
    if (ind && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(syncActiveMeta);
      obs.observe(ind, { childList: true, characterData: true, subtree: true, attributes: true });
    }
    setTimeout(syncActiveMeta, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.DeTabs = {
    createNewTab: createNewTab,
    switchTab: switchTab,
    closeTab: closeTab,
    syncActiveMeta: syncActiveMeta
  };
})(typeof window !== 'undefined' ? window : this);
