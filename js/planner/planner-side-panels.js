/* Planner — SidePanelController registration for tool modals.
 * Gives Planner modals 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 * Note: Tiny blocking confirmation prompts (confirmModal, recurScopeModal) remain centered modals.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  function _open(id) {
    if (typeof window.openModal === 'function') window.openModal(id);
    else {
      var ov = document.getElementById(id);
      if (ov) { ov.classList.add('open'); ov.style.display = 'flex'; }
    }
  }

  function _close(id) {
    if (typeof window.closeModal === 'function') window.closeModal(id);
    else {
      var ov = document.getElementById(id);
      if (ov) { ov.classList.remove('open'); ov.style.display = 'none'; }
    }
  }

  function _isOpen(ov) {
    if (!ov) return false;
    return ov.classList.contains('open') || ov.classList.contains('active') || window.getComputedStyle(ov).display !== 'none';
  }

  window.PlannerSidePanels = window.SidePanelController.register({
    appId: 'planner',
    storagePrefix: 'cmt-sp-planner',
    navSelector: '#app-nav, .pl-topbar, header',
    minWidth: 340,
    defaultWidth: 500,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      {
        id: 'todo',
        overlayId: 'td-modal',
        panelSelector: '.td-modal-box',
        headerSelector: '.td-modal-hd',
        icon: '../assets/icons/check.svg',
        labelKey: 'td_addTodo',
        fallbackLabel: 'To-do',
        isOpen: _isOpen,
        openFn: function (ov) { ov.style.display = 'flex'; ov.classList.add('open'); },
        closeFn: function (ov) { ov.style.display = 'none'; ov.classList.remove('open'); }
      },
      {
        id: 'batch-action',
        overlayId: 'batchActionModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/table.svg',
        labelKey: 'pl_batchModalTitle',
        fallbackLabel: 'Batch Actions',
        isOpen: _isOpen,
        openFn: function () { _open('batchActionModal'); },
        closeFn: function () { _close('batchActionModal'); }
      },
      {
        id: 'semester',
        overlayId: 'semModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/calendar.svg',
        labelKey: 'pl_semModalTitle',
        fallbackLabel: 'Term Setup',
        isOpen: _isOpen,
        openFn: function () { _open('semModal'); },
        closeFn: function () { _close('semModal'); }
      },
      {
        id: 'class-setup',
        overlayId: 'classModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/users.svg',
        labelKey: 'pl_classModalTitle',
        fallbackLabel: 'Class Setup',
        isOpen: _isOpen,
        openFn: function () { _open('classModal'); },
        closeFn: function () { _close('classModal'); }
      },
      {
        id: 'entry',
        overlayId: 'entryModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/calendar.svg',
        labelKey: 'plannerEntry',
        fallbackLabel: 'Entry',
        isOpen: _isOpen,
        openFn: function () { _open('entryModal'); },
        closeFn: function () { _close('entryModal'); }
      },
      {
        id: 'board-link',
        overlayId: 'boardLinkModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/links.svg',
        labelKey: 'boardLink',
        fallbackLabel: 'Board Link',
        isOpen: _isOpen,
        openFn: function () { _open('boardLinkModal'); },
        closeFn: function () { _close('boardLinkModal'); }
      },
      {
        id: 'lp-link',
        overlayId: 'lpLinkModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/file-text.svg',
        labelKey: 'lessonPlanLink',
        fallbackLabel: 'Lesson Plan Link',
        isOpen: _isOpen,
        openFn: function () { _open('lpLinkModal'); },
        closeFn: function () { _close('lpLinkModal'); }
      },
      {
        id: 'export',
        overlayId: 'exportModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/export.svg',
        labelKey: 'pl_exportTitle',
        fallbackLabel: 'Export Planner',
        isOpen: _isOpen,
        openFn: function () { _open('exportModal'); },
        closeFn: function () { _close('exportModal'); }
      },
      {
        id: 'preview',
        overlayId: 'pl-preview-modal',
        panelSelector: '.pl-preview-modal-box, .modal-box',
        headerSelector: '.pl-preview-header, .modal-header',
        icon: '../assets/icons/eye.svg',
        labelKey: 'preview',
        fallbackLabel: 'Preview',
        isOpen: _isOpen,
        openFn: function (ov) { ov.style.display = 'flex'; ov.classList.add('open'); },
        closeFn: function (ov) { ov.style.display = 'none'; ov.classList.remove('open'); }
      },
      {
        id: 'pdf-export',
        overlayId: 'pdfExportModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/download.svg',
        labelKey: 'deExportPdfDestinationTitle',
        fallbackLabel: 'Export PDF',
        isOpen: _isOpen,
        openFn: function () { _open('pdfExportModal'); },
        closeFn: function () { _close('pdfExportModal'); }
      },
      {
        id: 'ics-import',
        overlayId: 'icsImportModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/import.svg',
        labelKey: 'icsImportTitle',
        fallbackLabel: 'ICS Import',
        isOpen: _isOpen,
        openFn: function () { _open('icsImportModal'); },
        closeFn: function () { _close('icsImportModal'); }
      },
      {
        id: 'fields',
        overlayId: 'fieldsModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/table.svg',
        labelKey: 'fields',
        fallbackLabel: 'Fields',
        isOpen: _isOpen,
        openFn: function () { _open('fieldsModal'); },
        closeFn: function () { _close('fieldsModal'); }
      },
      {
        id: 'subscriptions',
        overlayId: 'subscriptionsModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/feed.svg',
        labelKey: 'pl_subscriptionsTitle',
        fallbackLabel: 'Subscriptions',
        isOpen: _isOpen,
        openFn: function () { _open('subscriptionsModal'); },
        closeFn: function () { _close('subscriptionsModal'); }
      },
      {
        id: 'subscribed-event',
        overlayId: 'subscribedEventModal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/feed.svg',
        labelKey: 'pl_subscribedEventTitle',
        fallbackLabel: 'Subscribed Event',
        isOpen: _isOpen,
        openFn: function () { _open('subscribedEventModal'); },
        closeFn: function () { _close('subscribedEventModal'); }
      }
    ]
  });
})();
