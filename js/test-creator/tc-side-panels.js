/* Test Creator — SidePanelController registration for tool modals.
 * Gives Test Creator modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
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
    ov.classList.add('open', 'active');
    ov.style.display = 'flex';
  }

  function _close(ov) {
    if (!ov) return;
    ov.classList.remove('open', 'active');
    ov.style.display = 'none';
  }

  window.TestCreatorSidePanels = window.SidePanelController.register({
    appId: 'test-creator',
    storagePrefix: 'cmt-sp-tc',
    navSelector: '#app-nav, .tc-topbar, header',
    minWidth: 340,
    defaultWidth: 540,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'export', overlayId: 'exportModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'export', fallbackLabel: 'Export', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-preview', overlayId: 'exportPreviewModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Preview', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sequence', overlayId: 'tcSequenceModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'tcSequenceTitle', fallbackLabel: 'Sequence', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'pull-lesson', overlayId: 'tcPullLessonModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'tcPullLessonTitle', fallbackLabel: 'Pull Lesson', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sequence-export', overlayId: 'tcSequenceExportModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'tcSequenceExportTitle', fallbackLabel: 'Export Sequence', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'style-customisation', overlayId: 'styleCustomisationModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/palette.svg', labelKey: 'tcStyleCustomTitle', fallbackLabel: 'Style Customisation', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'exercise-style', overlayId: 'exerciseStyleModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/palette.svg', labelKey: 'tcExerciseStyleTitle', fallbackLabel: 'Exercise Style', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'exercise-settings', overlayId: 'exerciseSettingsModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/settings.svg', labelKey: 'tcExerciseSettingsTitle', fallbackLabel: 'Exercise Settings', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'header-customizer', overlayId: 'headerCustomizerModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'tcHeaderCustomizerTitle', fallbackLabel: 'Header Customizer', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'universal-block-html', overlayId: 'universalBlockHtmlModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/file-text.svg', labelKey: 'tcBlockHtmlTitle', fallbackLabel: 'Block HTML', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'grade-sheet', overlayId: 'gradeSheetModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'gradeSheet', fallbackLabel: 'Grade Sheet', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'variant-matrix', overlayId: 'variantMatrixModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'tcVariantMatrixTitle', fallbackLabel: 'Variant Matrix', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'bulk-add', overlayId: 'bulkAddModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/plus.svg', labelKey: 'tcBulkAddTitle', fallbackLabel: 'Bulk Add', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'test-picker', overlayId: 'testPickerModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/search.svg', labelKey: 'tcTestPickerTitle', fallbackLabel: 'Open Test', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'template', overlayId: 'templateModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'tcTemplateTitle', fallbackLabel: 'Templates', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'drawer-item', overlayId: 'drawerItemModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'tcDrawerItemTitle', fallbackLabel: 'Edit Item', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'competence-customize', overlayId: 'competenceCustomizeModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/check.svg', labelKey: 'tcCompCustomizeTitle', fallbackLabel: 'Competences', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'rubric-matrix', overlayId: 'tcRubricMatrixModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'tcRubricMatrixTitle', fallbackLabel: 'Rubric Matrix', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'rubric-layout', overlayId: 'tcRubricLayoutModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/layout.svg', labelKey: 'tcRubricLayoutTitle', fallbackLabel: 'Rubric Layout', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'comp-layout', overlayId: 'tcCompLayoutModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/layout.svg', labelKey: 'tcCompLayoutTitle', fallbackLabel: 'Competence Layout', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'scale-layout', overlayId: 'tcScaleLayoutModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/layout.svg', labelKey: 'tcScaleLayoutTitle', fallbackLabel: 'Scale Layout', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'pdf-zoom', overlayId: 'tcPdfZoomModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'PDF Preview', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
