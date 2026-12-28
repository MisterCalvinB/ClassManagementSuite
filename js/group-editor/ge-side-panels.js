/* Group Editor — SidePanelController registration for tool modals.
 * Gives Group Editor modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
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

  window.GroupEditorSidePanels = window.SidePanelController.register({
    appId: 'group-editor',
    storagePrefix: 'cmt-sp-ge',
    navSelector: '#app-nav, .ge-header, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'active-context', overlayId: 'ge-active-context-modal', panelSelector: '.ge-modal, .modal-box', headerSelector: '.ge-modal-header, .modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'geActiveContextTitle', fallbackLabel: 'Active Context', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'add-group', overlayId: 'ge-add-group-modal', panelSelector: '.ge-modal, .modal-box', headerSelector: '.ge-modal-header, .modal-header', icon: '../assets/icons/plus.svg', labelKey: 'geAddGroupTitle', fallbackLabel: 'Add Group', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'group-edit', overlayId: 'ge-group-edit-modal', panelSelector: '.ge-modal, .modal-box', headerSelector: '.ge-modal-header, .modal-header', icon: '../assets/icons/edit.svg', labelKey: 'geEditGroupTitle', fallbackLabel: 'Edit Group', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'students', overlayId: 'ge-students-modal', panelSelector: '.ge-modal, .modal-box', headerSelector: '.ge-modal-header, .modal-header', icon: '../assets/icons/users.svg', labelKey: 'geStudentsTitle', fallbackLabel: 'Students', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
