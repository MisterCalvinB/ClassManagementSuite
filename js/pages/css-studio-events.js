/**
 * js/pages/css-studio-events.js
 * Delegated event bindings for pages/css-studio.html (zero inline on* attributes).
 */
(function (global) {
  'use strict';

  function bind() {
    var app = function () { return global.CssStudioApp; };

    var libList = document.getElementById('csThemeList');
    if (libList) {
      libList.addEventListener('click', function (e) {
        var item = e.target.closest('.cs-lib-item[data-style-id]');
        if (!item) return;
        app().selectStyle(item.getAttribute('data-style-id'));
      });
    }

    var searchInput = document.getElementById('csLibrarySearch');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        app().renderThemeLibrary(searchInput.value);
      });
    }

    var visualPane = document.getElementById('csVisualPane');
    if (visualPane) {
      var onVisualInput = function () {
        if (!app().isCustom() || !global.CssStudioVisual) return;
        global.CssStudioVisual.scheduleUpdate(app().getCurrentCss, function (nextCss) {
          app().applyCssChange(nextCss, 'visual');
        });
      };
      visualPane.addEventListener('input', onVisualInput);
      visualPane.addEventListener('change', onVisualInput);
    }

    var btnMap = {
      csNewBtn: function () { app().createNewTheme(); },
      csDuplicateBtn: function () { app().duplicateCurrentTheme(); },
      csRoForkBtn: function () { app().duplicateCurrentTheme(); },
      csSaveBtn: function () { app().saveCurrentTheme(); },
      csDeleteBtn: function () { app().deleteCurrentTheme(); },
      csDownloadBtn: function () { app().downloadCurrentCss(); },
      csSetDefaultBtn: function () { app().setAsSuiteDefault(); },
      csTestExportBtn: function () { app().testExportHtml(); },
      csTabVisual: function () { app().switchEditorMode('visual'); },
      csTabCode: function () { app().switchEditorMode('code'); },
      csPreviewScreenBtn: function () { app().setPreviewFrameMode('screen'); },
      csPreviewPaperBtn: function () { app().setPreviewFrameMode('paper'); },
      csImportBtn: function () {
        var fi = document.getElementById('csImportFileInput');
        if (fi) fi.click();
      },
      csTourBtn: function () {
        if (global.Tutorial && typeof global.Tutorial.start === 'function') {
          global.Tutorial.start('css-studio');
        }
      },
      csLauncherBtn: function () {
        if (global.Desktop && typeof global.Desktop.openTool === 'function') {
          global.Desktop.openTool('launcher.html');
        } else {
          global.location.href = '../launcher.html';
        }
      }
    };

    Object.keys(btnMap).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', btnMap[id]);
    });

    var importInput = document.getElementById('csImportFileInput');
    if (importInput) {
      importInput.addEventListener('change', function () {
        if (importInput.files && importInput.files[0]) {
          app().importCssFile(importInput.files[0]);
          importInput.value = '';
        }
      });
    }

    var sampleSelect = document.getElementById('csSampleSelect');
    if (sampleSelect) {
      sampleSelect.addEventListener('change', function () {
        app().loadPreviewSample(sampleSelect.value);
      });
    }

    var snippetBar = document.getElementById('csSnippetBar');
    if (snippetBar) {
      snippetBar.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-snippet]');
        if (!btn || !app().isCustom() || !global.CssStudioEditor) return;
        global.CssStudioEditor.insertSnippet(btn.getAttribute('data-snippet'));
      });
    }

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        app().saveCurrentTheme();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})(window);
