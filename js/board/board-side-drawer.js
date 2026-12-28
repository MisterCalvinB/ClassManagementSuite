/* Board — Thin wrapper around shared SidePanelController for Customise, Search, and History.
 * Preserves window.BoardSideDrawer API and existing cmt-board-drawer-* localStorage keys.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') {
    console.warn('BoardSideDrawer: SidePanelController not loaded.');
    return;
  }

  var api = window.SidePanelController.register({
    appId: 'board',
    storagePrefix: 'cmt-board-drawer',
    navSelector: '#app-nav',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'docked',
    panels: [
      {
        id: 'customise',
        overlayId: 'board-customise-overlay',
        panelId: 'board-customise-modal',
        headerSelector: '.bc-header',
        icon: '../assets/icons/palette.svg',
        labelKey: 'bsdTabCustomise',
        fallbackLabel: 'Customise',
        isOpen: function (ov) { return ov.classList.contains('active'); },
        openFn: function () {
          if (typeof window.boardCustomiseOpen === 'function') {
            window.boardCustomiseOpen(window._bcActiveTab || 'nodes');
          }
        },
        closeFn: function () {
          if (typeof window.boardCustomiseClose === 'function') window.boardCustomiseClose();
        }
      },
      {
        id: 'search',
        overlayId: 'search-modal-overlay',
        panelId: 'search-modal-dialog',
        headerSelector: '.search-modal-header',
        icon: '../assets/icons/search.svg',
        labelKey: 'bsdTabSearch',
        fallbackLabel: 'Search',
        isOpen: function (ov) {
          return ov.style.display !== 'none' && ov.getAttribute('aria-hidden') !== 'true';
        },
        openFn: function () {
          if (typeof window.openVocabSearchModal === 'function') window.openVocabSearchModal();
          else {
            var ov = document.getElementById('search-modal-overlay');
            if (ov) { ov.style.display = 'flex'; ov.classList.add('active'); ov.setAttribute('aria-hidden', 'false'); }
          }
        },
        closeFn: function () {
          if (typeof window.closeVocabSearchModal === 'function') window.closeVocabSearchModal();
          else {
            var ov = document.getElementById('search-modal-overlay');
            if (ov) { ov.style.display = 'none'; ov.classList.remove('active'); ov.setAttribute('aria-hidden', 'true'); }
          }
        }
      },
      {
        id: 'history',
        overlayId: 'history-modal-overlay',
        panelId: 'history-modal-dialog',
        headerSelector: '.history-modal-header',
        icon: '../assets/icons/history.svg',
        labelKey: 'bsdTabHistory',
        fallbackLabel: 'History',
        isOpen: function (ov) {
          return ov.style.display !== 'none' && ov.getAttribute('aria-hidden') !== 'true';
        },
        openFn: function () {
          if (typeof window.openHistoryModal === 'function') window.openHistoryModal();
          else {
            var ov = document.getElementById('history-modal-overlay');
            if (ov) { ov.style.display = 'flex'; ov.classList.add('active'); ov.setAttribute('aria-hidden', 'false'); }
          }
        },
        closeFn: function () {
          if (typeof window.closeHistoryModal === 'function') window.closeHistoryModal();
          else {
            var ov = document.getElementById('history-modal-overlay');
            if (ov) { ov.style.display = 'none'; ov.classList.remove('active'); ov.setAttribute('aria-hidden', 'true'); }
          }
        }
      }
    ]
  });

  window.BoardSideDrawer = api;
})();
