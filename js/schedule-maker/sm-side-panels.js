/* Schedule Maker — SidePanelController registration for tool modals.
 * Gives Schedule Maker modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  function _isOpen(ov) {
    if (!ov || ov.hidden || ov.classList.contains('hidden')) return false;
    if (ov.classList.contains('active') || ov.classList.contains('open')) return true;
    var cs = window.getComputedStyle(ov);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function _open(ov) {
    if (!ov) return;
    ov.hidden = false;
    ov.classList.add('open', 'active');
    ov.style.display = 'flex';
  }

  function _close(ov) {
    if (!ov) return;
    ov.classList.remove('open', 'active');
    ov.style.display = 'none';
  }

  window.ScheduleMakerSidePanels = window.SidePanelController.register({
    appId: 'schedule-maker',
    storagePrefix: 'cmt-sp-sm',
    navSelector: '#app-nav, .sm-topbar, header',
    minWidth: 340,
    defaultWidth: 500,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'link', overlayId: 'sm-link-modal', panelSelector: '.sm-modal, .modal-box, .modal-content', headerSelector: '.sm-modal-header, .modal-header', icon: '../assets/icons/links.svg', labelKey: 'smLinkTitle', fallbackLabel: 'Link', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'load', overlayId: 'sm-load-modal', panelSelector: '.sm-modal, .modal-box, .modal-content', headerSelector: '.sm-modal-header, .modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'smLoadTitle', fallbackLabel: 'Load Schedule', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'group', overlayId: 'sm-group-modal', panelSelector: '.sm-group-modal, .sm-modal, .modal-box', headerSelector: '.sm-modal-header, .modal-header', icon: '../assets/icons/users.svg', labelKey: 'smGroupTitle', fallbackLabel: 'Groups', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export', overlayId: 'sm-export-modal', panelSelector: '.sm-export-modal, .sm-modal, .modal-box', headerSelector: '.sm-modal-header, .modal-header', icon: '../assets/icons/export.svg', labelKey: 'export', fallbackLabel: 'Export', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'preview', overlayId: 'sm-preview-modal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Preview', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
