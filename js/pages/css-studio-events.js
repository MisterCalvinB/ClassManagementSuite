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
        app().closeLibraryModal();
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
      var onVisualInput = function (e) {
        if (!app().isCustom() || !global.CssStudioVisual) return;
        var targetId = e && e.target && e.target.id ? e.target.id : '';
        global.CssStudioVisual.scheduleUpdate(app().getCurrentCss, function (nextCss) {
          app().applyCssChange(nextCss, 'visual');
        }, targetId);
      };
      visualPane.addEventListener('input', onVisualInput);
      visualPane.addEventListener('change', onVisualInput);
    }

    var btnMap = {
      csThemesBtn: function () { app().openLibraryModal(); },
      csLibraryCloseBtn: function () { app().closeLibraryModal(); },
      csNewBtn: function () { app().createNewTheme(); },
      csDuplicateBtn: function () { app().duplicateCurrentTheme(); },
      csRoForkBtn: function () { app().duplicateCurrentTheme(); },
      csSaveBtn: function () { app().saveCurrentTheme(); },
      csUndoBtn: function () { app().undo(); },
      csDeleteBtn: function () { app().deleteCurrentTheme(); },
      csDownloadBtn: function () { app().downloadCurrentCss(); },
      csSetDefaultBtn: function () { app().setAsSuiteDefault(); },
      csApplyAllBtn: function () { app().applyToAllExports(); },
      csTestExportBtn: function () { app().testExportHtml(); },
      csTabVisual: function () { app().switchEditorMode('visual'); },
      csTabCode: function () { app().switchEditorMode('code'); },
      csInspDetachBtn: function () {
        if (global.CssStudioDetach) global.CssStudioDetach.openDetachedInspector();
      },
      csInspRedockBtn: function () {
        if (global.CssStudioDetach) global.CssStudioDetach.redockAndClose();
      },
      'btn-add-rule': function () { app().addQuickCssRule(); },
      csAiGenBtn: function () {
        if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiCssStudio')) return;
        if (global.CssStudioAi && typeof global.CssStudioAi.open === 'function') {
          global.CssStudioAi.open();
        }
      },
      'btn-css-helper': function () {
        if (global.DeCssHelper && typeof global.DeCssHelper.open === 'function') {
          global.DeCssHelper.open('properties');
        }
      },
      'css-helper-close': function () {
        if (global.DeCssHelper && typeof global.DeCssHelper.close === 'function') {
          global.DeCssHelper.close();
        }
      },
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

    var propSel = document.getElementById('rule-property');
    var valList = document.getElementById('csValueDatalist');
    var valInput = document.getElementById('rule-value');
    function syncValueDatalist() {
      if (!propSel || !valList || !global.DeCssHelper) return;
      var opts = global.DeCssHelper.getPropertyOptions(propSel.value) || [];
      valList.innerHTML = '';
      opts.forEach(function (v) {
        var opt = document.createElement('option');
        opt.value = v;
        valList.appendChild(opt);
      });
    }
    if (propSel && global.DeCssHelper && typeof global.DeCssHelper.getPropertyNames === 'function') {
      var names = global.DeCssHelper.getPropertyNames();
      var existing = new Set(Array.from(propSel.options).map(function (o) { return o.value; }));
      names.forEach(function (name) {
        if (!existing.has(name)) {
          var opt = document.createElement('option');
          opt.value = name;
          opt.textContent = name;
          propSel.appendChild(opt);
        }
      });
      syncValueDatalist();
      propSel.addEventListener('change', syncValueDatalist);
    }
    if (valInput) {
      valInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          app().addQuickCssRule();
        }
      });
    }

    var libraryModal = document.getElementById('csLibraryModal');
    if (libraryModal) {
      libraryModal.addEventListener('click', function (e) {
        if (e.target === libraryModal) {
          app().closeLibraryModal();
        }
      });
    }

    var cssHelperModal = document.getElementById('css-helper-modal');
    if (cssHelperModal) {
      cssHelperModal.addEventListener('click', function (e) {
        if (e.target === cssHelperModal && global.DeCssHelper) {
          global.DeCssHelper.close();
        }
      });
    }
    var cssHelperBody = document.getElementById('css-helper-body');
    if (cssHelperBody) {
      cssHelperBody.addEventListener('click', function (e) {
        var useBtn = e.target.closest('[data-cssh-action="use-option"]');
        if (useBtn) {
          app().switchEditorMode('code');
          setTimeout(syncValueDatalist, 0);
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var libModal = document.getElementById('csLibraryModal');
        if (libModal && !libModal.hidden) {
          app().closeLibraryModal();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        app().saveCurrentTheme();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        var active = document.activeElement;
        var inInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
        var inMonaco = active && active.closest && active.closest('#csMonacoContainer');
        if (!inInput && !inMonaco) {
          e.preventDefault();
          app().undo();
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})(window);
