(function (root) {
  'use strict';

  var TYPE_TO_IMPORT_DEST = {
    wordbanks: 'wordbank',
    quotebanks: 'quote',
    dictations: 'dictation',
    gapfillbanks: 'gapfill',
    errorbanks: 'error',
    sentencebanks: 'sentence',
    storybanks: 'story',
    quizzes: 'quiz',
    competences: 'competences'
  };

  function tr(key, fallback) {
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function openImportToolForActiveType(destOverride) {
    var dest = destOverride || '';
    if (!dest && root.S && root.S.typeKey && TYPE_TO_IMPORT_DEST[root.S.typeKey]) {
      dest = TYPE_TO_IMPORT_DEST[root.S.typeKey];
    }
    var page = dest ? ('import-tool.html?dest=' + encodeURIComponent(dest)) : 'import-tool.html';
    if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
      root.Desktop.openTool(page);
    } else {
      window.location.href = page;
    }
  }

  function openCompleteImportModal() {
    var bg = document.getElementById('mdb-import-modal-bg');
    if (!bg) {
      openImportToolForActiveType();
      return;
    }
    var ctxEl = document.getElementById('mdb-import-context-text');
    if (ctxEl) {
      var activeType = (root.S && root.S.typeKey) ? root.S.typeKey : '';
      var activeFile = (root.S && root.S.activeFile) ? root.S.activeFile : '';
      if (activeType) {
        ctxEl.textContent = tr('mdbImportContextActive', 'Active database') + ': ' + activeType + (activeFile ? (' / ' + activeFile) : '');
      } else {
        ctxEl.textContent = tr('mdbImportContextNone', 'No database selected yet — choose an import workflow below.');
      }
      var stagedDoc = peekPendingDocumentMeta();
      if (stagedDoc && stagedDoc.fileName) {
        ctxEl.textContent += '  |  ' + stagedDoc.fileName;
      }
    }
    var mergeCard = document.getElementById('mdb-imp-card-merge');
    if (mergeCard) {
      var hasActiveType = Boolean(root.S && root.S.typeKey);
      mergeCard.disabled = !hasActiveType;
      mergeCard.style.opacity = hasActiveType ? '1' : '0.55';
    }
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(bg);
    }
    bg.classList.remove('hidden');
  }

  function closeCompleteImportModal() {
    var bg = document.getElementById('mdb-import-modal-bg');
    if (bg) bg.classList.add('hidden');
  }

  var PENDING_DOC_STORAGE_KEY = 'cmt_de_send_to_mdb';

  function peekPendingDocumentMeta() {
    try {
      var raw = localStorage.getItem(PENDING_DOC_STORAGE_KEY);
      if (!raw) return null;
      var payload = JSON.parse(raw);
      if (!payload || !payload.content) return null;
      if (payload.savedAt && (Date.now() - payload.savedAt) > 15 * 60 * 1000) return null;
      return { fileName: String(payload.fileName || 'document.md') };
    } catch (_) {
      return null;
    }
  }

  async function consumePendingDocumentOptions() {
    var raw = null;
    try {
      raw = localStorage.getItem(PENDING_DOC_STORAGE_KEY);
      if (raw) localStorage.removeItem(PENDING_DOC_STORAGE_KEY);
    } catch (_) {
      return null;
    }
    if (!raw) return null;
    try {
      var payload = JSON.parse(raw);
      if (!payload || !payload.content) return null;
      if (payload.savedAt && (Date.now() - payload.savedAt) > 15 * 60 * 1000) return null;
      var fileName = String(payload.fileName || 'document.md');
      var ext = String(payload.ext || fileName.split('.').pop() || 'md').toLowerCase();
      var extractedText = String(payload.content);
      if (root.DocumentWordbankExtractor && typeof root.DocumentWordbankExtractor.extractRawTextFromFile === 'function') {
        var res = await root.DocumentWordbankExtractor.extractRawTextFromFile({
          name: fileName,
          text: async function () { return String(payload.content); },
          arrayBuffer: async function () { return new TextEncoder().encode(String(payload.content)).buffer; }
        });
        if (res && typeof res.text === 'string') extractedText = res.text;
      }
      var appSource = payload.appSource ? Object.assign({}, payload.appSource, {
        relativePath: String(payload.appSource.relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '')
      }) : null;
      return {
        initialFileName: fileName,
        initialExt: ext,
        initialRawText: extractedText,
        initialAppSource: appSource
      };
    } catch (_) {
      return null;
    }
  }

  async function launchDocumentWordbankWizard(extraOpts) {
    closeCompleteImportModal();
    if (!root.DocumentWordbankWizard) return;
    var defaultFile = (root.S && root.S.typeKey === 'wordbanks' && root.S.activeFile) ? root.S.activeFile : '';
    var openOpts = {
      defaultTargetFile: defaultFile,
      onSaved: async function (res) {
        if (typeof root.mdbRefreshDatabaseType === 'function') {
          await root.mdbRefreshDatabaseType('wordbanks', {
            activateFilename: res && res.filename,
            switchToType: true
          });
        }
      }
    };
    var pendingDocOpts = await consumePendingDocumentOptions();
    if (pendingDocOpts) {
      Object.assign(openOpts, pendingDocOpts);
    }
    if (extraOpts && typeof extraOpts === 'object') {
      Object.assign(openOpts, extraOpts);
    }
    root.DocumentWordbankWizard.open(openOpts);
  }

  function bindImportModalEvents() {
    var bg = document.getElementById('mdb-import-modal-bg');
    if (!bg) return;

    bg.addEventListener('click', function (ev) {
      if (ev.target === bg) closeCompleteImportModal();
    });

    var closeBtn = document.getElementById('mdb-import-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', closeCompleteImportModal);

    var cancelBtn = document.getElementById('mdb-import-modal-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeCompleteImportModal);

    var docCard = document.getElementById('mdb-imp-card-doc-wizard');
    if (docCard) docCard.addEventListener('click', function () { launchDocumentWordbankWizard(); });

    var aiBookCard = document.getElementById('mdb-imp-card-ai-book-finder');
    if (aiBookCard) {
      aiBookCard.addEventListener('click', function () {
        launchDocumentWordbankWizard({ initialAiMode: 'discover' });
      });
    }

    var toolCard = document.getElementById('mdb-imp-card-full-tool');
    if (toolCard) {
      toolCard.addEventListener('click', function () {
        closeCompleteImportModal();
        openImportToolForActiveType();
      });
    }

    var mergeCard = document.getElementById('mdb-imp-card-merge');
    if (mergeCard) {
      mergeCard.addEventListener('click', function () {
        if (mergeCard.disabled) return;
        closeCompleteImportModal();
        if (typeof root.openMerge === 'function') root.openMerge();
      });
    }

    var studioBtn = document.getElementById('mdb-imp-open-studio');
    if (studioBtn) {
      studioBtn.addEventListener('click', function () {
        closeCompleteImportModal();
        if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
          root.Desktop.openTool('database-converter.html');
        } else {
          window.location.href = 'database-converter.html';
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindImportModalEvents();
    var params = new URLSearchParams(window.location.search);
    if (params.get('openImportModal') === '1') {
      Promise.resolve(window.__mdbReadyPromise || window.__mdbBootstrapPromise).catch(function () {}).then(function () {
        openCompleteImportModal();
      });
    } else if (params.get('openDocWizard') === '1') {
      Promise.resolve(window.__mdbReadyPromise || window.__mdbBootstrapPromise).catch(function () {}).then(function () {
        launchDocumentWordbankWizard();
      });
    }
  });

  root.openCompleteImportModal = openCompleteImportModal;
  root.closeCompleteImportModal = closeCompleteImportModal;
  root.launchDocumentWordbankWizard = launchDocumentWordbankWizard;
  root.openImportToolForActiveType = openImportToolForActiveType;
})(typeof window !== 'undefined' ? window : globalThis);
