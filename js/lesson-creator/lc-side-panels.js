/* Lesson Creator — SidePanelController registration for tool modals.
 * Gives Lesson Creator modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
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

  window.LessonCreatorSidePanels = window.SidePanelController.register({
    appId: 'lesson-creator',
    storagePrefix: 'cmt-sp-lc',
    navSelector: '#app-nav, .lc-topbar, header',
    minWidth: 340,
    defaultWidth: 540,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'competence-customize', overlayId: 'competenceCustomizeModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/check.svg', labelKey: 'lcCompCustomizeTitle', fallbackLabel: 'Competences', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'activity-customize', overlayId: 'activityCustomizeModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/edit.svg', labelKey: 'lcActivityCustomizeTitle', fallbackLabel: 'Activity', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'coverage', overlayId: 'coverageModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'lcCoverageTitle', fallbackLabel: 'Coverage', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'team', overlayId: 'teamModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/users.svg', labelKey: 'teams', fallbackLabel: 'Teams', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'pills-guide', overlayId: 'pillsGuideModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/book.svg', labelKey: 'lcPillsGuideTitle', fallbackLabel: 'Pills Guide', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'outline', overlayId: 'outlineModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/menu.svg', labelKey: 'lcOutlineTitle', fallbackLabel: 'Outline', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'split', overlayId: 'splitModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/layout.svg', labelKey: 'lcSplitTitle', fallbackLabel: 'Split', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-plan', overlayId: 'exportPlanModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'lcExportPlanTitle', fallbackLabel: 'Export Plan', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-destination', overlayId: 'exportDestinationModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/download.svg', labelKey: 'export', fallbackLabel: 'Export Destination', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-preview', overlayId: 'exportPreviewModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/eye.svg', labelKey: 'preview', fallbackLabel: 'Preview', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'copy-text', overlayId: 'copyTextModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/copy.svg', labelKey: 'copy', fallbackLabel: 'Copy Text', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'board-export', overlayId: 'boardExportModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'lcBoardExportTitle', fallbackLabel: 'Export to Board', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sound', overlayId: 'soundModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/settings.svg', labelKey: 'lcSoundTitle', fallbackLabel: 'Sound', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'template', overlayId: 'templateModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/saved-files.svg', labelKey: 'lcTemplateTitle', fallbackLabel: 'Templates', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'open-plan', overlayId: 'openPlanModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/search.svg', labelKey: 'lcOpenPlanTitle', fallbackLabel: 'Open Plan', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sequence', overlayId: 'sequenceModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/table.svg', labelKey: 'lcSequenceTitle', fallbackLabel: 'Sequence', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'sequence-export', overlayId: 'sequenceExportModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'lcSequenceExportTitle', fallbackLabel: 'Export Sequence', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'descriptor-import', overlayId: 'descriptorImportModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/import.svg', labelKey: 'lcDescImportTitle', fallbackLabel: 'Import Descriptors', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'export-phase', overlayId: 'exportPhaseModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/export.svg', labelKey: 'lcExportPhaseTitle', fallbackLabel: 'Export Phase', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'phase-mindmap', overlayId: 'phaseMindmapModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/links.svg', labelKey: 'lcPhaseMindmapTitle', fallbackLabel: 'Phase Mindmap', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'planner-link', overlayId: 'plannerLinkModal', panelSelector: '.modal-box, .modal-content', headerSelector: '.modal-header', icon: '../assets/icons/calendar.svg', labelKey: 'lcPlannerLinkTitle', fallbackLabel: 'Planner Link', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
