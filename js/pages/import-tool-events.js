(function () {
  'use strict';

  function bindClick(selector, fn) {
    var el = document.querySelector(selector);
    if (el) el.addEventListener('click', fn);
  }

  function backToDataStudio() {
    if (window.parent && window.parent !== window && typeof window.parent.resetToTaskChooser === 'function') {
      window.parent.resetToTaskChooser();
    } else {
      window.location.href = 'database-converter.html';
    }
  }

  function bindDestModalEvents() {
    var modal = document.getElementById('dest-config-modal');
    bindClick('#dest-modal-close', function () { window.closeDestConfigModal(); });
    bindClick('#dest-modal-cancel', function () { window.closeDestConfigModal(); });
    bindClick('#dest-modal-continue', function () { window.confirmDestConfigModal(); });

    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) window.closeDestConfigModal();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (!modal || modal.style.display !== 'flex') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        window.closeDestConfigModal();
      } else if (e.key === 'Enter' && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
        e.preventDefault();
        window.confirmDestConfigModal();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (window.ImportTool && typeof window.ImportTool.init === 'function') {
      window.ImportTool.init();
    }

    bindDestModalEvents();

    bindClick('#skm-trigger', function () { window.openImportShortcutsModal(); });
    bindClick('#tut-trigger', function () { window.startImportTutorial(); });

    var adminIcon = document.querySelector('#admin-group-target-text img');
    if (adminIcon) {
      var onErr = function () { this.style.display = 'none'; };
      adminIcon.addEventListener('error', onErr);
      if (adminIcon.complete && adminIcon.naturalWidth === 0) onErr.call(adminIcon);
    }

    bindClick('#grp-btn-new', function () { window.setGroupMode('new'); });
    bindClick('#grp-btn-existing', function () { window.setGroupMode('existing'); });
    bindClick('#wb-btn-new', function () { window.setWbMode('new'); });
    bindClick('#wb-btn-existing', function () { window.setWbMode('existing'); });

    var wbNewInp = document.getElementById('wb-new-name');
    if (wbNewInp) wbNewInp.addEventListener('input', function () { window.onWbNewNameChange(); });

    var wbExistSel = document.getElementById('wb-existing-select');
    if (wbExistSel) wbExistSel.addEventListener('change', function () { window.onWbExistingChange(); });

    bindClick('.drop-browse', function (e) {
      e.stopPropagation();
      var fi = document.getElementById('file-input');
      if (fi) fi.click();
    });
    bindClick('.file-info-remove', function () { window.clearFile(); });

    var startRowSel = document.getElementById('start-row-select');
    if (startRowSel) {
      startRowSel.addEventListener('change', function () {
        window.onStartRowSelectChange(this.value);
      });
    }

    bindClick('[data-bulk-conflict="skip"]', function () { window.applyBulkConflict('skip'); });
    bindClick('[data-bulk-conflict="overwrite"]', function () { window.applyBulkConflict('overwrite'); });
    bindClick('[data-bulk-conflict="new"]', function () { window.applyBulkConflict('new'); });

    bindClick('#btn-done-action', function () {
      if (typeof window.doneAction === 'function') window.doneAction();
    });
    bindClick('#btn-import-another', function () { window.resetWizard(); });
    bindClick('#btn-done-close', function () {
      if (window.parent && window.parent !== window && typeof window.parent.resetToTaskChooser === 'function') {
        window.parent.resetToTaskChooser();
      } else if (window.Desktop && Desktop.isElectron()) {
        window.close();
      }
    });

    bindClick('#btn-back', function () { window.goBack(); });
    bindClick('#btn-next', function () { window.goNext(); });
    bindClick('#btn-back-datastudio', backToDataStudio);
    bindClick('#btn-done-datastudio', backToDataStudio);

    bindClick('#btn-open-doc-wb-wizard-modal', function () { window.openDocWordbankWizardFromImportTool(); });
    bindClick('#btn-open-doc-wb-wizard-step2', function () { window.openDocWordbankWizardFromImportTool(); });
    bindClick('#btn-open-pdf-mapper', function () { window.openPdfVisualMapper(); });

    bindClick('#btn-ai-extract-step2', function () {
      if (window.ImportTool && typeof window.ImportTool.runAiExtract === 'function') window.ImportTool.runAiExtract();
    });
    bindClick('#btn-ai-smart-map', function () {
      if (window.ImportTool && typeof window.ImportTool.runAiSmartMap === 'function') window.ImportTool.runAiSmartMap();
    });
    bindClick('#btn-ai-clean-enrich', function () {
      if (window.ImportTool && typeof window.ImportTool.runAiCleanEnrich === 'function') window.ImportTool.runAiCleanEnrich();
    });
    bindClick('#btn-ai-conflict-advisor', function () {
      if (window.ImportTool && typeof window.ImportTool.runAiConflictAdvisor === 'function') window.ImportTool.runAiConflictAdvisor();
    });
  });
})();
