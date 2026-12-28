/* Reference Builder — SidePanelController registration for tool modals.
 * Gives Reference Builder modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  function _isOpen(ov) {
    if (!ov || ov.hidden || ov.classList.contains('is-hidden') || ov.classList.contains('hidden')) return false;
    var cs = window.getComputedStyle(ov);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function _open(ov) {
    if (!ov) return;
    ov.classList.remove('is-hidden', 'hidden');
    ov.hidden = false;
  }

  function _close(ov) {
    if (!ov) return;
    ov.classList.add('is-hidden');
  }

  window.ReferenceBuilderSidePanels = window.SidePanelController.register({
    appId: 'reference-builder',
    storagePrefix: 'cmt-sp-rb',
    navSelector: '#app-nav, .rb-topbar, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'subject', overlayId: 'rb-subject-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/book.svg', labelKey: 'rbSubjectTitle', fallbackLabel: 'Subject', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'manual', overlayId: 'rb-manual-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/file-text.svg', labelKey: 'rbManualTitle', fallbackLabel: 'Manual', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'type', overlayId: 'rb-type-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/layout.svg', labelKey: 'rbTypeTitle', fallbackLabel: 'Module Type', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'css', overlayId: 'rb-css-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/palette.svg', labelKey: 'rbCssTitle', fallbackLabel: 'CSS Theme', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export', overlayId: 'rb-export-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/export.svg', labelKey: 'export', fallbackLabel: 'Export', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-preview', overlayId: 'rb-export-preview-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Preview', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'terminology', overlayId: 'rb-terminology-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/book.svg', labelKey: 'rbTerminologyTitle', fallbackLabel: 'Terminology', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'saved-topics', overlayId: 'rb-saved-topics-modal', panelSelector: '.rb-modal, .modal-box', headerSelector: '.rb-modal-header, .modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'rbSavedTopicsTitle', fallbackLabel: 'Saved Topics', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
