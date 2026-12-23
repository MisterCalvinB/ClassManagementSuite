/* Lesson Creator — 450ms debounced autosave + Revert for customize modals. */
(function () {
  'use strict';

  function _isVisible(id) {
    var el = document.getElementById(id);
    if (!el) return false;
    return el.style.display && el.style.display !== 'none';
  }

  function _observe(id, onOpen, onClose) {
    var el = document.getElementById(id);
    if (!el || typeof MutationObserver === 'undefined') return;
    var wasOpen = _isVisible(id);
    new MutationObserver(function () {
      var now = _isVisible(id);
      if (now && !wasOpen) setTimeout(onOpen, 25);
      else if (!now && wasOpen) onClose();
      wasOpen = now;
    }).observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  function _init() {
    if (!window.ModalAutosave) return;

    var compCtrl = window.ModalAutosave.create({
      modalEl: 'competenceCustomizeModal',
      statusEl: 'lc-comp-autosave-status',
      revertBtn: 'lc-comp-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isVisible('competenceCustomizeModal'); },
      getSnapshot: function () {
        return typeof window._lcGetCompetenceConfig === 'function' ? window._lcGetCompetenceConfig() : null;
      },
      restoreSnapshot: function (snap) {
        if (!snap || typeof window._lcSetCompetenceConfig !== 'function') return;
        window._lcSetCompetenceConfig(snap);
      },
      saveFn: async function () {
        return typeof lcSaveCompetenceConfig === 'function' ? await lcSaveCompetenceConfig({ silent: true, keepOpen: true }) : true;
      }
    });
    _observe('competenceCustomizeModal', function () { compCtrl.beginSession({ isCreate: false }); }, function () { compCtrl.flush('close'); });

    var actCtrl = window.ModalAutosave.create({
      modalEl: 'activityCustomizeModal',
      statusEl: 'lc-act-autosave-status',
      revertBtn: 'lc-act-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isVisible('activityCustomizeModal'); },
      getSnapshot: function () {
        return typeof window._lcGetActivityConfig === 'function' ? window._lcGetActivityConfig() : null;
      },
      restoreSnapshot: function (snap) {
        if (!snap || typeof window._lcSetActivityConfig !== 'function') return;
        window._lcSetActivityConfig(snap);
      },
      saveFn: async function () {
        return typeof lcSaveActivityConfig === 'function' ? await lcSaveActivityConfig({ silent: true, keepOpen: true }) : true;
      }
    });
    _observe('activityCustomizeModal', function () { actCtrl.beginSession({ isCreate: false }); }, function () { actCtrl.flush('close'); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _init);
  else _init();
})();
