/* Manage Database — SidePanelController registration for tool modals.
 * Gives Manage Database modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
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

  window.ManageDatabaseSidePanels = window.SidePanelController.register({
    appId: 'manage-database',
    storagePrefix: 'cmt-sp-mdb',
    navSelector: '#app-nav, .mdb-topbar, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      { id: 'edit', overlayId: 'edit-bg', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/edit.svg', labelKey: 'edit', fallbackLabel: 'Edit Entry', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'comp-picker', overlayId: 'mdb-comp-picker-bg', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/check.svg', labelKey: 'mdbCompPickerTitle', fallbackLabel: 'Competence Picker', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'col-picker', overlayId: 'col-picker-bg', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/table.svg', labelKey: 'mdbColPickerTitle', fallbackLabel: 'Columns', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'word-usage', overlayId: 'word-usage-modal', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/search.svg', labelKey: 'mdbWordUsageTitle', fallbackLabel: 'Word Usage', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'import-modal', overlayId: 'mdb-import-modal-bg', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/import.svg', labelKey: 'import', fallbackLabel: 'Import', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'ai-prompt', overlayId: 'ai-prompt-bg', panelSelector: '.modal', headerSelector: '.modal-header, .modal-head', icon: '../assets/icons/sparkles.svg', labelKey: 'mdbAiPromptTitle', fallbackLabel: 'AI Prompt', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'ai-field-picker', overlayId: 'ai-field-picker-bg', panelSelector: '.modal', headerSelector: '.modal-hd, .modal-header, .modal-head', icon: '../assets/icons/sparkles.svg', labelKey: 'mdbAiPickFieldsTitle', fallbackLabel: 'Select Fields', isOpen: _isOpen, openFn: _open, closeFn: _close },
      { id: 'ai-studio', overlayId: 'ai-studio-bg', panelSelector: '.modal', headerSelector: '.modal-hd, .modal-header, .modal-head', icon: '../assets/icons/sparkles.svg', labelKey: 'mdbBtnAiStudio', fallbackLabel: 'AI Studio', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });

  // Independent docked-by-default controller for Batch AI Autofill
  window.ManageDatabaseBatchAutofillPanel = window.SidePanelController.register({
    appId: 'manage-database-batch-autofill',
    storagePrefix: 'cmt-sp-mdb-baf',
    navSelector: '#app-nav, .mdb-topbar, header',
    minWidth: 360,
    defaultWidth: 480,
    defaultMode: 'docked',
    showSwitchStrip: false,
    panels: [
      { id: 'batch-autofill', overlayId: 'batch-autofill-bg', panelSelector: '.modal', headerSelector: '.modal-hd, .modal-header, .modal-head', icon: '../assets/icons/sparkles.svg', labelKey: 'mdbBatchAutofillModalTitle', fallbackLabel: 'Batch Autofill', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });

  // Independent docked-by-default controller for AI Word Sorting
  window.ManageDatabaseAiSortPanel = window.SidePanelController.register({
    appId: 'manage-database-ai-sort',
    storagePrefix: 'cmt-sp-mdb-aisort',
    navSelector: '#app-nav, .mdb-topbar, header',
    minWidth: 360,
    defaultWidth: 500,
    defaultMode: 'docked',
    showSwitchStrip: false,
    panels: [
      { id: 'ai-sorting', overlayId: 'ai-sort-bg', panelSelector: '.modal', headerSelector: '.modal-hd, .modal-header, .modal-head', icon: '../assets/icons/groups.svg', labelKey: 'mdbAiSortTitle', fallbackLabel: 'AI Word Sorting', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });

  // Independent docked-by-default controller for Consolidate Database
  window.ManageDatabaseConsolidatePanel = window.SidePanelController.register({
    appId: 'manage-database-consolidate',
    storagePrefix: 'cmt-sp-mdb-consolidate',
    navSelector: '#app-nav, .mdb-topbar, header',
    minWidth: 380,
    defaultWidth: 540,
    defaultMode: 'docked',
    showSwitchStrip: false,
    panels: [
      { id: 'consolidate-db', overlayId: 'mdb-consolidate-bg', panelSelector: '.modal', headerSelector: '.modal-hd, .modal-header, .modal-head', icon: '../assets/icons/merge.svg', labelKey: 'mdbConTitle', fallbackLabel: 'Consolidate Database', isOpen: _isOpen, openFn: _open, closeFn: _close }
    ]
  });
})();
