/* File Manager — SidePanelController registration for tool modals.
 * Gives File Manager modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  function _isOpen(ov) {
    if (!ov || ov.hidden || ov.classList.contains('hidden')) return false;
    var cs = window.getComputedStyle(ov);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function _open(ov) {
    if (!ov) return;
    ov.hidden = false;
    ov.style.display = 'flex';
  }

  function _close(ov) {
    if (!ov) return;
    ov.style.display = 'none';
  }

  window.FileManagerSidePanels = window.SidePanelController.register({
    appId: 'file-manager',
    storagePrefix: 'cmt-sp-fm',
    navSelector: '#app-nav, .fm-header, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'picker', overlayId: 'fmPickerOverlay', panelSelector: '.fm-modal, .modal-box', headerSelector: '.fm-modal-header, .modal-header', icon: '../assets/icons/file-manager.svg', labelKey: 'fmPickerTitle', fallbackLabel: 'File Picker', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'conflict', overlayId: 'fmConflictOverlay', panelSelector: '.fm-modal, .modal-box', headerSelector: '.fm-modal-header, .modal-header', icon: '../assets/icons/info.svg', labelKey: 'fmConflictTitle', fallbackLabel: 'Conflict', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'archive-wizard', overlayId: 'fmArchiveWizardOverlay', panelSelector: '.fm-modal, .modal-box', headerSelector: '.fm-modal-header, .modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'fmArchiveWizardTitle', fallbackLabel: 'Archive Wizard', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'archive-inspect', overlayId: 'fmArchiveInspectOverlay', panelSelector: '.fm-modal, .modal-box', headerSelector: '.fm-modal-header, .modal-header', icon: '../assets/icons/search.svg', labelKey: 'fmArchiveInspectTitle', fallbackLabel: 'Inspect Archive', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'archive-restore', overlayId: 'fmArchiveRestoreOverlay', panelSelector: '.fm-modal, .modal-box', headerSelector: '.fm-modal-header, .modal-header', icon: '../assets/icons/history.svg', labelKey: 'fmArchiveRestoreTitle', fallbackLabel: 'Restore Archive', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
