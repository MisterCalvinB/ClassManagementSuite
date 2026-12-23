/* Test Creator — 450ms debounced autosave + Revert for style & competence modals. */
(function () {
  'use strict';

  function _isVisible(id) {
    var el = document.getElementById(id);
    if (!el) return false;
    return !!(el.classList.contains('active') || el.classList.contains('open') || (el.style.display && el.style.display !== 'none'));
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

    var exStyleCtrl = window.ModalAutosave.create({
      modalEl: 'exerciseStyleModal',
      statusEl: 'tc-exstyle-autosave-status',
      revertBtn: 'tc-exstyle-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isVisible('exerciseStyleModal'); },
      getSnapshot: function () {
        if (typeof currentEditingExStyleId === 'undefined' || !currentEditingExStyleId || typeof currentTest === 'undefined') return null;
        var ex = (currentTest.exercises || []).find(function (e) { return e.id === currentEditingExStyleId; });
        return ex ? JSON.parse(JSON.stringify(ex.exportStyle || null)) : null;
      },
      restoreSnapshot: function (snap) {
        if (typeof currentEditingExStyleId === 'undefined' || !currentEditingExStyleId || typeof currentTest === 'undefined') return;
        var ex = (currentTest.exercises || []).find(function (e) { return e.id === currentEditingExStyleId; });
        if (!ex) return;
        if (snap) ex.exportStyle = JSON.parse(JSON.stringify(snap));
        else delete ex.exportStyle;
        if (typeof tcSaveCurrentTest === 'function') tcSaveCurrentTest(false);
        if (typeof renderExerciseCards === 'function') renderExerciseCards();
        if (typeof tcScheduleLivePreviewUpdate === 'function') tcScheduleLivePreviewUpdate();
      },
      saveFn: function () {
        return typeof tcSaveExerciseStyle === 'function' ? tcSaveExerciseStyle({ keepOpen: true }) : true;
      }
    });
    _observe('exerciseStyleModal', function () { exStyleCtrl.beginSession({ isCreate: false }); }, function () { exStyleCtrl.flush('close'); });

    var compCtrl = window.ModalAutosave.create({
      modalEl: 'competenceCustomizeModal',
      statusEl: 'tc-comp-autosave-status',
      revertBtn: 'tc-comp-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isVisible('competenceCustomizeModal'); },
      getSnapshot: function () {
        return typeof competenceDisplayConfig !== 'undefined' ? JSON.parse(JSON.stringify(competenceDisplayConfig)) : null;
      },
      restoreSnapshot: function (snap) {
        if (!snap || typeof competenceDisplayConfig === 'undefined') return;
        competenceDisplayConfig = JSON.parse(JSON.stringify(snap));
        if (typeof tcOpenCompetenceCustomizeModal === 'function') tcOpenCompetenceCustomizeModal();
      },
      saveFn: async function () {
        return typeof tcSaveCompetenceConfig === 'function' ? await tcSaveCompetenceConfig({ silent: true, keepOpen: true }) : true;
      }
    });
    _observe('competenceCustomizeModal', function () { compCtrl.beginSession({ isCreate: false }); }, function () { compCtrl.flush('close'); });

    var ubhCtrl = window.ModalAutosave.create({
      modalEl: 'universalBlockHtmlModal',
      statusEl: 'tc-ubh-autosave-status',
      revertBtn: 'tc-ubh-revert-btn',
      debounceMs: 450,
      isActive: function () { return _isVisible('universalBlockHtmlModal'); },
      getSnapshot: function () {
        return {
          enabled: !!(document.getElementById('ubhCustomEnabled') || {}).checked,
          html: (document.getElementById('ubhHtmlTextarea') || {}).value || '',
          css: (document.getElementById('ubhCssTextarea') || {}).value || ''
        };
      },
      restoreSnapshot: function (snap) {
        if (!snap) return;
        var en = document.getElementById('ubhCustomEnabled');
        var ht = document.getElementById('ubhHtmlTextarea');
        var cs = document.getElementById('ubhCssTextarea');
        if (en) en.checked = !!snap.enabled;
        if (ht) ht.value = snap.html || '';
        if (cs) cs.value = snap.css || '';
        if (typeof tcUbhUpdatePreview === 'function') tcUbhUpdatePreview();
      },
      saveFn: function () {
        return typeof tcSaveBlockHtmlEditor === 'function' ? tcSaveBlockHtmlEditor({ keepOpen: true }) : true;
      }
    });
    _observe('universalBlockHtmlModal', function () { ubhCtrl.beginSession({ isCreate: false }); }, function () { ubhCtrl.flush('close'); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _init);
  else _init();
})();
