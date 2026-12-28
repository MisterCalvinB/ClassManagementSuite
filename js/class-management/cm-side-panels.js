/* Class Management — SidePanelController registration for key tool modals.
 * Gives Settings, Teams, Roles, History, and Time Machine
 * 4 modes: Docked Side Panel, Floating, Centered Modal, and Detached OS Window.
 */
(function () {
  'use strict';

  if (typeof window.SidePanelController === 'undefined') return;

  function _isOpen(ov) {
    if (!ov || ov.hidden) return false;
    if (ov.classList.contains('active') || ov.classList.contains('open')) return true;
    var cs = window.getComputedStyle(ov);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function _openDefault(ov) {
    if (!ov) return;
    ov.hidden = false;
    ov.style.display = 'flex';
    ov.classList.add('active');
  }

  function _closeDefault(ov) {
    if (!ov) return;
    ov.style.display = 'none';
    ov.classList.remove('active', 'open');
  }

  window.ClassManagementSidePanels = window.SidePanelController.register({
    appId: 'class-management',
    storagePrefix: 'cmt-sp-cm',
    navSelector: '#app-nav, .top-bar, header',
    minWidth: 340,
    defaultWidth: 520,
    defaultMode: 'modal',
    showSwitchStrip: false,
    panels: [
      {
        id: 'settings',
        overlayId: 'settings-modal',
        panelSelector: '.settings-modal-content, .modal-content',
        headerSelector: '.settings-modal-header',
        icon: '../assets/icons/settings.svg',
        labelKey: 'settings',
        fallbackLabel: 'Settings',
        isOpen: _isOpen,
        openFn: _openDefault,
        closeFn: _closeDefault
      },
      {
        id: 'team',
        overlayId: 'team-modal',
        panelSelector: '.cm-team-modal, .modal-content',
        headerSelector: '.modal-header',
        icon: '../assets/icons/users.svg',
        labelKey: 'teams',
        fallbackLabel: 'Teams',
        isOpen: _isOpen,
        openFn: _openDefault,
        closeFn: _closeDefault
      },
      {
        id: 'roles',
        overlayId: 'roles-modal',
        panelSelector: '.cm-roles-modal, .modal-content',
        headerSelector: '.modal-header',
        icon: '../assets/icons/award.svg',
        labelKey: 'roles',
        fallbackLabel: 'Roles',
        isOpen: _isOpen,
        openFn: _openDefault,
        closeFn: _closeDefault
      },
      {
        id: 'history',
        overlayId: 'history-modal',
        panelId: 'history-modal-content',
        headerSelector: '.modal-header',
        icon: '../assets/icons/history.svg',
        labelKey: 'history',
        fallbackLabel: 'History',
        isOpen: _isOpen,
        openFn: _openDefault,
        closeFn: _closeDefault
      },
      {
        id: 'time-machine',
        overlayId: 'time-machine-modal',
        panelSelector: '.modal-content',
        headerSelector: '.modal-header',
        icon: '../assets/icons/clock.svg',
        labelKey: 'timeMachine',
        fallbackLabel: 'Time Machine',
        isOpen: _isOpen,
        openFn: _openDefault,
        closeFn: _closeDefault
      }
    ]
  });
})();
