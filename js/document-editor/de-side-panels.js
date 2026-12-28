/* Document Editor — SidePanelController registration for key tool modals.
 * Gives Settings, History, Syntax Help, CSS Helper, and PDF Export
 * 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  window.DocumentEditorSidePanels = window.SidePanelController.register({
    appId: 'document-editor',
    storagePrefix: 'cmt-sp-de',
    navSelector: '#toolbar, .de-toolbar, header, #app-nav',
    minWidth: 340,
    defaultWidth: 500,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      {
        id: 'settings',
        overlayId: 'settings-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/settings.svg',
        labelKey: 'settings',
        fallbackLabel: 'Settings',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'history',
        overlayId: 'history-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/history.svg',
        labelKey: 'history',
        fallbackLabel: 'History',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'syntax-help',
        overlayId: 'syntax-help-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/book.svg',
        labelKey: 'syntaxHelp',
        fallbackLabel: 'Syntax Help',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'css-helper',
        overlayId: 'css-helper-modal',
        panelSelector: '.modal-box',
        headerSelector: '.cssh-modal-header, .modal-header',
        icon: '../assets/icons/palette.svg',
        labelKey: 'cssHelper',
        fallbackLabel: 'CSS Helper',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'pdf-export',
        overlayId: 'pdf-export-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/export.svg',
        labelKey: 'exportPdf',
        fallbackLabel: 'Export PDF',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      }
    ]
  });
})();
