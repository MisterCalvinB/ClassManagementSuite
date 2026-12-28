/* Administrative Groups — SidePanelController registration for tool modals.
 * Gives Administrative Groups modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 * Note: Destructive erase/reset modals (agEraseStudentModal, agResetAllModal) remain centered modals.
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

  window.AdminGroupsSidePanels = window.SidePanelController.register({
    appId: 'administrative-groups',
    storagePrefix: 'cmt-sp-ag',
    navSelector: '#app-nav, .ag-header, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'student', overlayId: 'agStudentModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/users.svg', labelKey: 'agStudentTitle', fallbackLabel: 'Student', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'new-action', overlayId: 'agNewActionModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/plus.svg', labelKey: 'agNewActionTitle', fallbackLabel: 'New Action', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export', overlayId: 'agExportModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/export.svg', labelKey: 'export', fallbackLabel: 'Export', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'report-preview', overlayId: 'agReportPreviewModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Report Preview', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'period-chips', overlayId: 'agPeriodChipsModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'agPeriodChipsTitle', fallbackLabel: 'Period Chips', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'settings', overlayId: 'agSettingsModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/settings.svg', labelKey: 'settings', fallbackLabel: 'Settings', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'import-confirm', overlayId: 'agImportConfirmModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/import.svg', labelKey: 'import', fallbackLabel: 'Import', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sanction-decision', overlayId: 'agSanctionDecisionModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/award.svg', labelKey: 'agSanctionTitle', fallbackLabel: 'Sanction Decision', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'period-attachments', overlayId: 'agPeriodAttachmentsModal', panelSelector: '.ag-modal, .modal-content, .modal-box', headerSelector: '.ag-modal-header, .modal-header', icon: '../assets/icons/file-text.svg', labelKey: 'agAttachmentsTitle', fallbackLabel: 'Attachments', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
