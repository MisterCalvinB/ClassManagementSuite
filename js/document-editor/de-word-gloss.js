/**
 * js/document-editor/de-word-gloss.js
 * Thin compatibility shim bridging legacy window.DeWordGloss callers
 * to the modular Word Annotations subsystem in js/document-editor/augment/*.js.
 */
(function (global) {
  'use strict';

  function _api() {
    const S = global.DeAugmentStore;
    const D = global.DeAugmentDb;
    const R = global.DeAugmentRender;
    const T = global.DeAugmentTag;
    const P = global.DeAugmentPanel;
    if (!S || !D || !R || !T || !P) return null;
    return { S, D, R, T, P };
  }

  function loadFromDocument(rawText) {
    const a = _api();
    if (!a) return;
    a.S.setConfig(a.S.parseConfigFromText(rawText));
    a.D.invalidateIndex();
    a.D.refreshLinkedWordbanks().then(() => {
      a.P.syncControls();
      if (a.S.getConfig().enabled) a.S.schedulePreviewRender();
    }).catch(() => {});
    a.P.syncControls();
  }

  const facade = {
    getConfig: () => { const a = _api(); return a ? a.S.getLegacyConfigShape() : {}; },
    getConfigV2: () => { const a = _api(); return a ? a.S.getConfigSnapshot() : {}; },
    getLoadedEntries: () => { const a = _api(); return a ? a.D.getLoadedEntries() : []; },
    getActiveWordbankUrn: () => { const a = _api(); return a ? a.D.getActiveWordbankUrn() : ''; },
    getLinkedWordbanks: () => { const a = _api(); return a ? a.D.getLinkedWordbanks() : []; },
    isFeatureEnabled: () => true,
    isEnabledForCurrentDoc: () => { const a = _api(); return Boolean(a && a.S.getConfig().enabled); },
    parseConfigFromText: (t) => { const a = _api(); return a ? a.S.parseConfigFromText(t) : {}; },
    stripMetaFromText: (t) => { const a = _api(); return a ? a.S.stripMetaFromText(t) : String(t || ''); },
    serializeMetaForDocType: (c, d) => { const a = _api(); return a ? a.S.serializeMetaForDocType(c, d) : ''; },
    applyConfigToEditorText: (t, d) => { const a = _api(); return a ? a.S.applyConfigToEditorText(t, d) : String(t || ''); },
    loadFromDocument,
    refreshLinkedWordbanks: () => { const a = _api(); return a ? a.D.refreshLinkedWordbanks() : Promise.resolve([]); },
    listAvailableWordbanks: () => { const a = _api(); return a ? a.D.listAvailableWordbanks() : Promise.resolve([]); },
    loadWordbankEntries: (u, f) => { const a = _api(); return a ? a.D.loadWordbankEntries(u, f) : Promise.resolve([]); },
    saveWordbankEntries: (u, e) => { const a = _api(); return a ? a.D.saveWordbankEntries(u, e) : Promise.resolve({ ok: false }); },
    linkWordbankToCurrentDoc: (u) => { const a = _api(); return a ? a.D.linkWordbankToCurrentDoc(u) : Promise.resolve(); },
    annotateContainer: (el, o) => { const a = _api(); return a ? a.R.annotateContainer(el, o) : Promise.resolve(0); },
    annotateHtmlString: (h, o) => { const a = _api(); return a ? a.R.annotateHtmlString(h, o) : Promise.resolve(h); },
    buildExportCss: (c) => { const a = _api(); return a ? a.R.buildExportCss(c) : ''; },
    applyStyleVars: (el) => { const a = _api(); if (a) a.R.applyStyleVars(el); },
    openPopoverForRuby: (el) => {
      const a = _api();
      if (!a || !el) return;
      const w = String(el.getAttribute('data-gloss-word') || '').trim().toLowerCase();
      a.T.openPopoverForWord(w, w, el.getBoundingClientRect(), false);
    },
    openQuickAddPopover: (tok) => {
      const a = _api();
      if (!a || !tok) return;
      a.T.openPopoverForWord(tok.lower, tok.word, tok.rect, true);
    },
    closePopover: () => { const a = _api(); if (a) a.T.closePopover(); },
    setTagMode: (on) => { const a = _api(); if (a) a.T.setTagMode(on); },
    toggleTagMode: () => { const a = _api(); if (a) a.T.toggleTagMode(); },
    setIndividualEditMode: (on) => { const a = _api(); if (a) a.T.setIndividualEditMode(on); },
    toggleIndividualEditMode: () => { const a = _api(); if (a) a.T.toggleIndividualEditMode(); },
    setInteractionMode: (m) => { const a = _api(); if (a) a.T.setInteractionMode(m); },
    getInteractionMode: () => { const a = _api(); return a ? a.S.getInteractionMode() : 'none'; },
    isTagMode: () => { const a = _api(); return Boolean(a && a.S.getInteractionMode() === 'batch'); },
    getTaggedQueue: () => { const a = _api(); return a ? a.T.getTaggedQueue() : []; },
    removeFromTaggedQueue: (l) => { const a = _api(); if (a) a.T.removeFromTaggedQueue(l); },
    clearTaggedQueue: () => { const a = _api(); if (a) a.T.clearTaggedQueue(); },
    toggleWordInQueue: (w, c) => { const a = _api(); return a ? a.T.toggleWordInQueue(w, c) : { ok: false }; },
    getWordAtPoint: (x, y) => { const a = _api(); return a ? a.T.getWordAtPoint(x, y) : null; },
    searchAllDatabasesForWord: (l, d) => { const a = _api(); return a ? a.D.searchAllDatabasesForWord(l, d) : Promise.resolve([]); },
    syncPanelControls: () => { const a = _api(); if (a) a.P.syncControls(); },
    wirePanel: () => { const a = _api(); if (a) a.P.wire(); },
    togglePanel: () => { const a = _api(); return a ? a.P.togglePanel() : Promise.resolve(); },
    enableAndRender: () => {
      const a = _api();
      if (!a) return;
      a.S.getConfig().enabled = true;
      a.D.invalidateIndex();
      a.S.persistConfigToEditor();
      a.P.syncControls();
      a.S.schedulePreviewRender();
    },
    onLinksChanged: () => {
      const a = _api();
      if (!a) return;
      a.D.refreshLinkedWordbanks().then(() => {
        a.P.syncControls();
        if (a.S.getConfig().enabled) a.S.schedulePreviewRender();
      }).catch(() => {});
    },
    tokenize: (s) => { const a = _api(); return a ? a.S.tokenize(s) : []; },
    fieldValue: (e, f) => { const a = _api(); return a ? a.D.fieldValue(e, f) : ''; }
  };

  global.DeWordAnnotations = facade;
  global.DeWordGloss = facade;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => facade.wirePanel());
  } else {
    facade.wirePanel();
  }
})(typeof window !== 'undefined' ? window : this);
