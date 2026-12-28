/* Participation Tracker — SidePanelController registration for tool modals.
 * Gives Participation Tracker modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 * Note: Tiny blocking confirmation/warning dialogs remain centered modals.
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
    ov.classList.remove('hidden');
    ov.classList.add('active', 'open');
    ov.style.display = 'flex';
  }

  function _close(ov) {
    if (!ov) return;
    ov.classList.remove('active', 'open');
    ov.style.display = 'none';
  }

  window.ParticipationTrackerSidePanels = window.SidePanelController.register({
    appId: 'participation-tracker',
    storagePrefix: 'cmt-sp-pt',
    navSelector: '#app-nav, .pt-topbar, header',
    minWidth: 340,
    defaultWidth: 560,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'student-profile', overlayId: 'ptStudentProfileModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'ptStudentProfileTitle', fallbackLabel: 'Student Profile', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'compare', overlayId: 'ptCompareModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'ptCompareTitle', fallbackLabel: 'Compare Students', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'date-filter', overlayId: 'ptDateFilterModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'ptDateFilterTitle', fallbackLabel: 'Date Filter', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'settings', overlayId: 'ptSettingsModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/settings.svg', labelKey: 'settings', fallbackLabel: 'Settings', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'import-upload', overlayId: 'ptImportUploadModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'import', fallbackLabel: 'Import', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'rules', overlayId: 'rulesModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/settings.svg', labelKey: 'ptRulesModalTitle', fallbackLabel: 'Grading Rules', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'saved-rules', overlayId: 'savedRulesModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'ptSavedRulesTitle', fallbackLabel: 'Saved Rules', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'pdf-export', overlayId: 'ptPdfExportModal', panelSelector: '.modal-content', headerSelector: '.pt-export-modal-header, .modal-header', icon: '../assets/icons/download.svg', labelKey: 'deExportPdfDestinationTitle', fallbackLabel: 'Export PDF', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'rules-export', overlayId: 'rulesExportModal', panelSelector: '.modal-content', headerSelector: '.pt-export-modal-header, .modal-header', icon: '../assets/icons/export.svg', labelKey: 'ptRulesExportTitle', fallbackLabel: 'Export Rules', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'detail', overlayId: 'detailModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/info.svg', labelKey: 'ptDetailTitle', fallbackLabel: 'Details', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'import', overlayId: 'importModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'import', fallbackLabel: 'Import Data', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'compare-groups', overlayId: 'compareGroupsModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'ptCompareGroupsTitle', fallbackLabel: 'Compare Groups', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'columns-config', overlayId: 'columnsConfigModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'ptConfigureColumnsTitle', fallbackLabel: 'Columns', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export', overlayId: 'ptExportModal', panelSelector: '.modal-content', headerSelector: '.pt-export-modal-header, .modal-header', icon: '../assets/icons/export.svg', labelKey: 'export', fallbackLabel: 'Export', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-preview', overlayId: 'ptExportPreviewModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Preview', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'add-session', overlayId: 'ptAddSessionModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/plus.svg', labelKey: 'ptAddSessionTitle', fallbackLabel: 'Add Session', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'session-timeline', overlayId: 'sessionTimelineModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/clock.svg', labelKey: 'ptTimelineTitle', fallbackLabel: 'Session Timeline', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'ai-report', overlayId: 'pt-ai-report-overlay', panelSelector: '.pt-ai-report-modal, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/sparkles.svg', labelKey: 'ptAiReportTitle', fallbackLabel: 'AI Report', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'phase-rollover', overlayId: 'ptPhaseRolloverModal', panelSelector: '.modal-content', headerSelector: '.modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'ptPhaseRolloverTitle', fallbackLabel: 'Phase Rollover', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
