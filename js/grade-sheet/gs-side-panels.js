/* Grade Sheet — SidePanelController registration for tool modals.
 * Gives Grade Sheet modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 * Note: Tiny blocking alert/confirm/prompt dialogs remain centered modals.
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
    ov.classList.remove('hidden');
    ov.hidden = false;
  }

  function _close(ov) {
    if (!ov) return;
    ov.classList.add('hidden');
  }

  window.GradeSheetSidePanels = window.SidePanelController.register({
    appId: 'grade-sheet',
    storagePrefix: 'cmt-sp-gs',
    navSelector: '#app-nav, .gs-toolbar, header',
    minWidth: 340,
    defaultWidth: 540,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'reference-data', overlayId: 'reference-data-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'gsRefDataTitle', fallbackLabel: 'Reference Data', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'mdb-modal', overlayId: 'gs-mdb-modal-overlay', panelSelector: '.crit-popup', headerSelector: '.gs-mdb-modal-head', icon: '../assets/icons/saved-files.svg', labelKey: 'gsMdbTitle', fallbackLabel: 'Database', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'dup-test', overlayId: 'dup-test-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/copy.svg', labelKey: 'gsDupTestTitle', fallbackLabel: 'Duplicate Test', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'student-modal', overlayId: 'student-modal-overlay', panelSelector: '.student-modal', headerSelector: '.student-modal-header', icon: '../assets/icons/users.svg', labelKey: 'gsStudentModalTitle', fallbackLabel: 'Student Grades', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'copy-student', overlayId: 'gs-copy-student-overlay', panelSelector: '.add-class-modal, .crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/copy.svg', labelKey: 'gsCopyStudentTitle', fallbackLabel: 'Copy Student', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'coeff', overlayId: 'coeff-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/settings.svg', labelKey: 'gsCoeffTitle', fallbackLabel: 'Test Weight', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'grading', overlayId: 'grading-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/award.svg', labelKey: 'gsGradingTitle', fallbackLabel: 'Grading Scale', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'criteria-mgmt', overlayId: 'criteria-mgmt-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'gsCriteriaMgmtTitle', fallbackLabel: 'Criteria', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'test-info', overlayId: 'test-info-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/info.svg', labelKey: 'gsTestInfoTitle', fallbackLabel: 'Test Info', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'test-options', overlayId: 'test-options-overlay', panelSelector: '.crit-popup', headerSelector: '.topt-modal-header, .modal-header', icon: '../assets/icons/settings.svg', labelKey: 'gsTestOptionsTitle', fallbackLabel: 'Test Options', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'csv-export', overlayId: 'csv-export-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'gsCsvTitle', fallbackLabel: 'Export CSV', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'pdf-export', overlayId: 'gs-pdf-export-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/download.svg', labelKey: 'deExportPdfDestinationTitle', fallbackLabel: 'Export PDF', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'criterion', overlayId: 'criterion-popup-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'gsCriterionTitle', fallbackLabel: 'Criterion', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'tc-import', overlayId: 'gs-tc-import-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'gsTcImportTitle', fallbackLabel: 'Import from Test Creator', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'competence-picker', overlayId: 'gs-competence-picker-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/check.svg', labelKey: 'gsCompPickerTitle', fallbackLabel: 'Competences', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'import-grades', overlayId: 'import-grades-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'gsImportGradesTitle', fallbackLabel: 'Import Grades', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'participation-link', overlayId: 'participation-link-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/links.svg', labelKey: 'gsPlModalTitle', fallbackLabel: 'Participation Link', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'finish-semester', overlayId: 'finish-semester-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'gsFinishSemTitle', fallbackLabel: 'Finish Semester', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'add-class', overlayId: 'add-class-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/plus.svg', labelKey: 'gsAddClassTitle', fallbackLabel: 'Add Class', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'add-test-overview', overlayId: 'add-test-overview-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/plus.svg', labelKey: 'gsAddTestTitle', fallbackLabel: 'Add Test', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'edit-class', overlayId: 'edit-class-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'gsEditClassTitle', fallbackLabel: 'Edit Class', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'class-templates', overlayId: 'class-criteria-templates-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'gsTemplatesTitle', fallbackLabel: 'Criteria Templates', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'rename', overlayId: 'gs-rename-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'rename', fallbackLabel: 'Rename', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'add-students', overlayId: 'gs-add-students-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'gsAddStudentsTitle', fallbackLabel: 'Add Students', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'report-modal', overlayId: 'gs-report-modal-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/file-text.svg', labelKey: 'gsReportTitle', fallbackLabel: 'Report', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'custom-template', overlayId: 'gs-custom-template-modal-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/palette.svg', labelKey: 'gsCustomTemplateTitle', fallbackLabel: 'Custom Template', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'student-select', overlayId: 'gs-student-select-overlay', panelSelector: '.crit-popup', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'gsSelectStudentTitle', fallbackLabel: 'Select Student', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'ai-report', overlayId: 'gs-ai-report-overlay', panelSelector: '.gs-ai-report-modal, .crit-popup', headerSelector: '.modal-header, .gs-ai-report-header', icon: '../assets/icons/sparkles.svg', labelKey: 'gsAiReportTitle', fallbackLabel: 'AI Report', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
