/* Class Management — 450ms debounced autosave + Revert for #settings-modal panes. */
(function () {
  'use strict';

  function _clone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
  }

  function _isSettingsModalOpen() {
    var m = document.getElementById('settings-modal');
    if (!m) return false;
    return m.classList.contains('active') || m.classList.contains('open') || (m.style.display && m.style.display !== 'none');
  }

  function _isPaneActive(paneName) {
    if (!_isSettingsModalOpen()) return false;
    var pane = document.querySelector('.settings-tab-pane[data-pane="' + paneName + '"]');
    return !!(pane && pane.classList.contains('active'));
  }

  function _init() {
    if (!window.ModalAutosave) return;
    var statusEl = document.getElementById('cm-settings-autosave-status');

    var panes = [
      {
        name: 'teams',
        revertBtn: 'cm-teams-revert-btn',
        getSnapshot: function () { return typeof teamColors !== 'undefined' ? _clone(teamColors) : null; },
        restoreSnapshot: function (snap) {
          if (!snap || typeof teamColors === 'undefined') return;
          teamColors.splice(0, teamColors.length, ..._clone(snap));
          if (typeof renderEditTeamsModal === 'function') renderEditTeamsModal();
        },
        saveFn: async function () {
          return typeof saveTeamSettings === 'function' ? await saveTeamSettings({ silent: true, keepOpen: true }) : true;
        }
      },
      {
        name: 'badges',
        revertBtn: 'cm-badges-revert-btn',
        getSnapshot: function () { return typeof badgeDefinitions !== 'undefined' ? _clone(badgeDefinitions) : null; },
        restoreSnapshot: function (snap) {
          if (!snap || typeof badgeDefinitions === 'undefined') return;
          badgeDefinitions = _clone(snap);
          if (typeof renderEditBadgesModal === 'function') renderEditBadgesModal();
        },
        saveFn: async function () {
          return typeof saveBadgeSettings === 'function' ? await saveBadgeSettings({ silent: true, keepOpen: true }) : true;
        }
      },
      {
        name: 'sounds',
        revertBtn: 'cm-sounds-revert-btn',
        getSnapshot: function () { return typeof soundSettings !== 'undefined' ? _clone(soundSettings) : null; },
        restoreSnapshot: function (snap) {
          if (!snap || typeof soundSettings === 'undefined') return;
          soundSettings = _clone(snap);
          if (typeof renderEditSoundsModal === 'function') renderEditSoundsModal();
        },
        saveFn: async function () {
          return typeof saveSoundSettings === 'function' ? await saveSoundSettings({ silent: true, keepOpen: true }) : true;
        }
      },
      {
        name: 'roles',
        revertBtn: 'cm-roles-revert-btn',
        getSnapshot: function () { return typeof roleDefinitions !== 'undefined' ? _clone(roleDefinitions) : null; },
        restoreSnapshot: function (snap) {
          if (!snap || typeof roleDefinitions === 'undefined') return;
          roleDefinitions = _clone(snap);
          if (typeof renderRolesSettingsEditor === 'function') renderRolesSettingsEditor();
        },
        saveFn: async function () {
          return typeof saveRolesLibrary === 'function' ? await saveRolesLibrary({ silent: true, keepOpen: true }) : true;
        }
      },
      {
        name: 'autoflag',
        revertBtn: 'cm-autoflag-revert-btn',
        getSnapshot: function () {
          return {
            enabled: !!(document.getElementById('af-enabled') || {}).checked,
            rules: typeof tempFlagRules !== 'undefined' ? _clone(tempFlagRules) : [],
            tlMode: (document.querySelector('input[name="af-timeline"]:checked') || {}).value || 'all',
            tlWeeks: (document.getElementById('af-tl-weeks-value') || {}).value || '4',
            tlDate: (document.getElementById('af-tl-date-value') || {}).value || ''
          };
        },
        restoreSnapshot: function (snap) {
          if (!snap) return;
          var en = document.getElementById('af-enabled');
          if (en) en.checked = !!snap.enabled;
          if (typeof tempFlagRules !== 'undefined' && Array.isArray(snap.rules)) {
            tempFlagRules = _clone(snap.rules);
          }
          var rad = document.querySelector('input[name="af-timeline"][value="' + (snap.tlMode || 'all') + '"]');
          if (rad) rad.checked = true;
          var w = document.getElementById('af-tl-weeks-value');
          if (w) w.value = snap.tlWeeks || '4';
          var d = document.getElementById('af-tl-date-value');
          if (d) d.value = snap.tlDate || '';
          if (typeof renderAutoFlagRulesTable === 'function') renderAutoFlagRulesTable();
        },
        saveFn: async function () {
          return typeof saveAutoFlagSettings === 'function' ? await saveAutoFlagSettings({ silent: true, keepOpen: true }) : true;
        }
      }
    ];

    var ctrls = {};
    panes.forEach(function (cfg) {
      var paneEl = document.querySelector('.settings-tab-pane[data-pane="' + cfg.name + '"]');
      if (!paneEl) return;
      ctrls[cfg.name] = window.ModalAutosave.create({
        modalEl: paneEl,
        statusEl: statusEl,
        revertBtn: cfg.revertBtn,
        debounceMs: 450,
        isActive: function () { return _isPaneActive(cfg.name); },
        getSnapshot: cfg.getSnapshot,
        restoreSnapshot: cfg.restoreSnapshot,
        saveFn: cfg.saveFn
      });
    });

    function _captureActivePaneBaseline() {
      var activePane = document.querySelector('.settings-tab-pane.active');
      if (!activePane) return;
      var name = activePane.getAttribute('data-pane');
      if (name && ctrls[name]) {
        ctrls[name].beginSession({ isCreate: false });
      }
    }

    async function _flushAllPanes() {
      var names = Object.keys(ctrls);
      for (var i = 0; i < names.length; i++) {
        await ctrls[names[i]].flush('close');
      }
    }

    // Flush & capture fresh baseline on settings sidebar tab switch
    var sidebar = document.querySelector('#settings-modal .settings-sidebar');
    if (sidebar) {
      sidebar.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.settings-tab-btn') : null;
        if (!btn) return;
        _flushAllPanes().then(function () {
          setTimeout(_captureActivePaneBaseline, 20);
        });
      });
    }

    // Watch modal open/close to capture baseline on open & flush on close
    var modalEl = document.getElementById('settings-modal');
    if (modalEl && typeof MutationObserver !== 'undefined') {
      var wasOpen = _isSettingsModalOpen();
      var obs = new MutationObserver(function () {
        var nowOpen = _isSettingsModalOpen();
        if (nowOpen && !wasOpen) {
          setTimeout(_captureActivePaneBaseline, 40);
        } else if (!nowOpen && wasOpen) {
          _flushAllPanes();
        }
        wasOpen = nowOpen;
      });
      obs.observe(modalEl, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    window.cmSettingsAutosave = {
      controllers: ctrls,
      flushAll: _flushAllPanes,
      captureActiveBaseline: _captureActivePaneBaseline
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})();
