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
      },
      {
        id: 'epub-export',
        overlayId: 'epub-export-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/book.svg',
        labelKey: 'deExportEpubModalTitle',
        fallbackLabel: 'Export EPUB',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'file-browser',
        overlayId: 'file-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/folder-open.svg',
        labelKey: 'btnOpen',
        fallbackLabel: 'Open Document',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'mp-connect',
        overlayId: 'mp-connect-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/groups.svg',
        labelKey: 'deMpConnect',
        fallbackLabel: 'Connect Class',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'mp-field-picker',
        overlayId: 'mp-field-picker-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/groups.svg',
        labelKey: 'deInsertStudentField',
        fallbackLabel: 'Insert Field',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'mp-export',
        overlayId: 'mp-export-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/export.svg',
        labelKey: 'deExportBatchMp',
        fallbackLabel: 'Batch Export',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'pull-lesson',
        overlayId: 'de-pull-lesson-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/links.svg',
        labelKey: 'dePullFromLessonTitle',
        fallbackLabel: 'Generate Handout',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'mindmap-export',
        overlayId: 'de-mindmap-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/board.svg',
        labelKey: 'deMindmapModalTitle',
        fallbackLabel: 'Mindmap Export',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'class-link',
        overlayId: 'de-class-link-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/groups.svg',
        labelKey: 'deLinkClassTitle',
        fallbackLabel: 'Link Class',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'add-syntax-snippet',
        overlayId: 'add-syntax-snippet-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/plus.svg',
        labelKey: 'deAddSyntaxSnippetTitle',
        fallbackLabel: 'Add Snippet',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'add-custom-css',
        overlayId: 'add-custom-css-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/palette.svg',
        labelKey: 'deAddCustomCssTitle',
        fallbackLabel: 'Add Custom CSS',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'db-import',
        overlayId: 'db-import-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/paste.svg',
        labelKey: 'deMiniDbImportTitle',
        fallbackLabel: 'Import Data',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'external-assets',
        overlayId: 'de-external-assets-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/links.svg',
        labelKey: 'deExtAssetsTitle',
        fallbackLabel: 'External CSS / JS',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'footnotes',
        overlayId: 'de-footnotes-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/note.svg',
        labelKey: 'deFootnotesModalTitle',
        fallbackLabel: 'Footnotes',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'master-doc',
        overlayId: 'de-master-doc-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/file-text.svg',
        labelKey: 'deMasterModalTitle',
        fallbackLabel: 'Master Document',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'merge-docs',
        overlayId: 'de-merge-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/merge.svg',
        labelKey: 'deMergeModalTitle',
        fallbackLabel: 'Merge Documents',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'recent-docs',
        overlayId: 'de-recent-docs-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/history.svg',
        labelKey: 'deRecentModalTitle',
        fallbackLabel: 'Recent Documents',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      },
      {
        id: 'split-doc',
        overlayId: 'de-split-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/split.svg',
        labelKey: 'deSplitModalTitle',
        fallbackLabel: 'Split Document',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) { ov.hidden = false; },
        closeFn: function (ov) { ov.hidden = true; }
      }
    ]
  });

  window.DocumentEditorSearchPanel = window.SidePanelController.register({
    appId: 'document-editor-search',
    storagePrefix: 'cmt-sp-de-search',
    navSelector: '#toolbar, .de-toolbar, header, #app-nav',
    minWidth: 340,
    defaultWidth: 460,
    defaultMode: 'floating',
    showSwitchStrip: false,
    panels: [
      {
        id: 'search-replace',
        overlayId: 'de-search-replace-modal',
        panelSelector: '.modal-box',
        headerSelector: '.modal-header',
        icon: '../assets/icons/search.svg',
        labelKey: 'deSrTitle',
        fallbackLabel: 'Search & Replace',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) {
          if (window.DeSearchReplace && typeof window.DeSearchReplace.open === 'function') {
            window.DeSearchReplace.open({ mode: 'find' });
          } else {
            ov.hidden = false;
          }
        },
        closeFn: function (ov) {
          if (window.DeSearchReplace && typeof window.DeSearchReplace.close === 'function') {
            window.DeSearchReplace.close();
          } else {
            ov.hidden = true;
          }
        }
      }
    ]
  });
  window.DocumentEditorAnnotationsPanel = window.SidePanelController.register({
    appId: 'document-editor-annotations',
    storagePrefix: 'cmt-sp-de-annotations',
    navSelector: '#toolbar, .de-toolbar, header, #app-nav',
    minWidth: 340,
    defaultWidth: 400,
    defaultMode: 'floating',
    showSwitchStrip: false,
    panels: [
      {
        id: 'annotations',
        overlayId: 'de-gloss-modal',
        panelId: 'de-gloss-panel',
        headerSelector: '.de-gloss-header',
        icon: '../assets/icons/globe.svg',
        labelKey: 'deAugPanelTitle',
        fallbackLabel: 'Word Annotations',
        isOpen: function (ov) { return !ov.hidden; },
        openFn: function (ov) {
          if (window.DeAugmentPanel && typeof window.DeAugmentPanel.openPanel === 'function') {
            window.DeAugmentPanel.openPanel();
          } else {
            ov.hidden = false;
          }
        },
        closeFn: function (ov) {
          if (window.DeAugmentPanel && typeof window.DeAugmentPanel.closePanel === 'function') {
            window.DeAugmentPanel.closePanel();
          } else {
            ov.hidden = true;
          }
        }
      }
    ]
  });
})();
