/**
 * js/pages/css-studio.js
 * Main orchestrator for CSS Studio: theme library, dual visual/code editing,
 * 60fps live multi-app preview, persistence to user/export-css/, and tour.
 */
(function (global) {
  'use strict';

  var _styles = [];
  var _currentStyleId = '';
  var _currentCss = '';
  var _isCustom = false;
  var _dirty = false;
  var _currentSampleId = 'gradeSheet';
  var _editorMode = 'visual'; // 'visual' | 'code'
  var _previewRaf = 0;
  var MAX_UNDO = 5;
  var _undoStack = [];
  var _lastUndoSource = '';
  var _lastUndoTime = 0;

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var v = global.t(key);
      if (v && v !== key) return v;
    }
    return fallback !== undefined ? fallback : key;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getActiveStyleObj() {
    return _styles.find(function (s) { return s.id === _currentStyleId; }) || null;
  }

  function setDirty(flag) {
    _dirty = !!flag;
    var badge = document.getElementById('csDirtyBadge');
    if (badge) badge.hidden = !_dirty;
    var saveBtn = document.getElementById('csSaveBtn');
    if (saveBtn) saveBtn.disabled = !_isCustom;
    updateUndoBtn();
  }

  function updateUndoBtn() {
    var undoBtn = document.getElementById('csUndoBtn');
    var countEl = document.getElementById('csUndoCount');
    var count = _undoStack.length;
    if (undoBtn) undoBtn.disabled = !_isCustom || count === 0;
    if (countEl) {
      countEl.textContent = String(count);
      countEl.hidden = count === 0;
    }
  }

  function resetUndoHistory() {
    _undoStack = [];
    _lastUndoSource = '';
    _lastUndoTime = 0;
    updateUndoBtn();
  }

  function pushUndoSnapshot(prevCss, source) {
    var now = Date.now();
    var coalescedSources = source === 'visual' || source === 'inspector' || source === 'detach-inspector' || source === 'code';
    if (coalescedSources && source === _lastUndoSource && (now - _lastUndoTime) < 600 && _undoStack.length > 0) {
      _lastUndoTime = now;
      return;
    }
    _undoStack.push(prevCss);
    if (_undoStack.length > MAX_UNDO) {
      _undoStack.shift();
    }
    _lastUndoSource = source || '';
    _lastUndoTime = now;
    updateUndoBtn();
  }

  function undo() {
    if (!_isCustom || _undoStack.length === 0) return;
    var prevCss = _undoStack.pop();
    _lastUndoSource = '';
    _lastUndoTime = 0;
    updateUndoBtn();
    applyCssChange(prevCss, 'undo');
    if (global.showToast) {
      global.showToast(tr('csToastUndone', 'Undid last change'));
    }
  }

  function updateToolbarState() {
    var roBanner = document.getElementById('csReadOnlyBanner');
    if (roBanner) roBanner.hidden = _isCustom;
    var delBtn = document.getElementById('csDeleteBtn');
    if (delBtn) delBtn.disabled = !_isCustom;
    var saveBtn = document.getElementById('csSaveBtn');
    if (saveBtn) saveBtn.disabled = !_isCustom;
    updateUndoBtn();
  }

  function updateUndoBtn() {
    var undoBtn = document.getElementById('csUndoBtn');
    var countEl = document.getElementById('csUndoCount');
    var count = _undoStack.length;
    if (undoBtn) undoBtn.disabled = !_isCustom || count === 0;
    if (countEl) {
      countEl.textContent = String(count);
      countEl.hidden = count === 0;
    }
  }

  function resetUndoHistory() {
    _undoStack = [];
    _lastUndoSource = '';
    _lastUndoTime = 0;
    updateUndoBtn();
  }

  function pushUndoSnapshot(prevCss, source) {
    var now = Date.now();
    var coalescedSources = source === 'visual' || source === 'inspector' || source === 'detach-inspector' || source === 'code';
    if (coalescedSources && source === _lastUndoSource && (now - _lastUndoTime) < 600 && _undoStack.length > 0) {
      _lastUndoTime = now;
      return;
    }
    _undoStack.push(prevCss);
    if (_undoStack.length > MAX_UNDO) {
      _undoStack.shift();
    }
    _lastUndoSource = source || '';
    _lastUndoTime = now;
    updateUndoBtn();
  }

  function undo() {
    if (!_isCustom || _undoStack.length === 0) return;
    var prevCss = _undoStack.pop();
    _lastUndoSource = '';
    _lastUndoTime = 0;
    updateUndoBtn();
    applyCssChange(prevCss, 'undo');
    if (global.showToast) {
      global.showToast(tr('csToastUndone', 'Undid last change'));
    }
  }

  function applyPreviewLive() {
    if (_previewRaf) cancelAnimationFrame(_previewRaf);
    _previewRaf = requestAnimationFrame(function () {
      _previewRaf = 0;
      var ifr = document.getElementById('csPreviewIframe');
      if (ifr && global.ExportStylesService) {
        global.ExportStylesService.applyCssTextToIframe(ifr, _currentCss);
      }
    });
  }

  function loadPreviewSample(sampleId) {
    _currentSampleId = sampleId || 'gradeSheet';
    var ifr = document.getElementById('csPreviewIframe');
    if (!ifr || !global.CssStudioSamples) return;
    var html = global.CssStudioSamples.getHtml(_currentSampleId);
    ifr.onload = function () {
      if (global.ExportStylesService) {
        global.ExportStylesService.applyCssTextToIframe(ifr, _currentCss);
      }
      if (global.CssStudioInspector) {
        global.CssStudioInspector.attachToIframe(ifr);
      }
    };
    ifr.srcdoc = html;
  }

  function applyCssChange(nextCss, source) {
    var nextStr = String(nextCss || '');
    if (source !== 'undo' && nextStr !== _currentCss) {
      pushUndoSnapshot(_currentCss, source);
    }
    _currentCss = nextStr;
    setDirty(true);
    if (source !== 'code' && global.CssStudioEditor) {
      global.CssStudioEditor.setValue(_currentCss);
    }
    if (source !== 'visual' && global.CssStudioVisual) {
      global.CssStudioVisual.syncFromCss(_currentCss, !_isCustom);
    }
    if (source !== 'inspector' && source !== 'detach-inspector' && global.CssStudioInspector) {
      global.CssStudioInspector.refreshFromCss();
    }
    if (source !== 'detach-inspector' && global.CssStudioDetach) {
      global.CssStudioDetach.notifyCssChanged(_currentCss, _isCustom);
    }
    applyPreviewLive();
  }

  function renderThemeLibrary(query) {
    var list = document.getElementById('csThemeList');
    if (!list) return;
    var q = String(query || '').trim().toLowerCase();

    var filtered = _styles.filter(function (s) {
      if (!q) return true;
      return (s.name && s.name.toLowerCase().indexOf(q) !== -1) ||
        (s.filename && s.filename.toLowerCase().indexOf(q) !== -1) ||
        (s.tags && s.tags.some(function (tg) { return tg.indexOf(q) !== -1; }));
    });

    var custom = filtered.filter(function (s) { return s.isCustom; });
    var builtin = filtered.filter(function (s) { return !s.isCustom; });

    var html = '';
    function renderGroup(title, items, badgeCls, badgeText) {
      if (!items.length) return;
      html += '<li class="cs-lib-group">' + esc(title) + '</li>';
      for (var i = 0; i < items.length; i++) {
        var st = items[i];
        var active = st.id === _currentStyleId ? ' active' : '';
        html += '<li class="cs-lib-item' + active + '" data-style-id="' + esc(st.id) + '">' +
          '<div class="cs-lib-item-top">' +
          '  <span class="cs-lib-item-name">' + esc(st.name || st.filename) + '</span>' +
          '  <span class="cs-lib-badge ' + badgeCls + '">' + esc(badgeText) + '</span>' +
          '</div>' +
          (st.description ? '<div class="cs-lib-item-desc">' + esc(st.description) + '</div>' : '') +
          '</li>';
      }
    }

    renderGroup(tr('csGroupCustom', 'My Custom Styles'), custom, 'custom', tr('exportStyleUserCustom', 'Custom'));
    renderGroup(tr('csGroupBuiltIn', 'Built-in Models'), builtin, 'builtin', tr('exportStyleBuiltIn', 'Built-in'));

    if (!html) {
      html = '<li class="cs-lib-empty">' + esc(tr('exportStyleNoResults', 'No matching styles found')) + '</li>';
    }
    list.innerHTML = html;
  }

  async function selectStyle(styleId) {
    if (!global.ExportStylesService) return;
    var st = _styles.find(function (s) { return s.id === styleId; }) || _styles[0];
    if (!st) return;

    _currentStyleId = st.id;
    _isCustom = !!st.isCustom;

    var css = await global.ExportStylesService.getStyleContent(st.id, st.target, true);
    _currentCss = css || '';
    resetUndoHistory();

    updateToolbarState();
    setDirty(false);

    if (global.CssStudioVisual) {
      global.CssStudioVisual.syncFromCss(_currentCss, !_isCustom);
    }
    if (global.CssStudioEditor) {
      global.CssStudioEditor.setValue(_currentCss);
      global.CssStudioEditor.setReadOnly(!_isCustom);
    }

    var searchEl = document.getElementById('csLibrarySearch');
    renderThemeLibrary(searchEl ? searchEl.value : '');
    var activeLabel = document.getElementById('csActiveThemeLabel');
    if (activeLabel) activeLabel.textContent = st.name || st.filename || tr('cssStudioLibraryTitle', 'Export Themes');
    applyPreviewLive();
    if (global.CssStudioDetach) {
      global.CssStudioDetach.notifyThemeMeta(_isCustom);
      global.CssStudioDetach.notifyCssChanged(_currentCss, _isCustom);
    }
  }

  async function refreshLibrary(selectId) {
    if (!global.ExportStylesService) return;
    _styles = await global.ExportStylesService.loadAvailableStyles(true);
    var targetId = selectId || _currentStyleId || (_styles[0] && _styles[0].id);
    await selectStyle(targetId);
  }

  async function createNewTheme() {
    var name = await (global.showPrompt
      ? global.showPrompt(tr('csPromptNewName', 'Enter a name for your new export style:'), 'My School Theme')
      : Promise.resolve(prompt('Enter a name for your new export style:', 'My School Theme')));
    if (!name || !name.trim()) return;

    var filename = global.CssStudioParser.slugifyFilename(name.trim());
    var starterCss = global.CssStudioParser.buildStarterCss(name.trim());
    var res = await global.ExportStylesService.saveCustomStyle(filename, starterCss);
    if (res && res.ok) {
      if (global.showToast) global.showToast(tr('csToastCreated', 'Custom style created'));
      await refreshLibrary(res.styleId);
    } else if (global.showToast) {
      global.showToast((res && res.error) || tr('csErrSave', 'Failed to save style'), true);
    }
  }

  async function duplicateCurrentTheme() {
    var st = getActiveStyleObj();
    var defaultName = (st ? st.name : 'Custom Style') + ' (Copy)';
    var name = await (global.showPrompt
      ? global.showPrompt(tr('csPromptDupName', 'Name for the duplicated custom style:'), defaultName)
      : Promise.resolve(prompt('Name for the duplicated custom style:', defaultName)));
    if (!name || !name.trim()) return;

    var filename = global.CssStudioParser.slugifyFilename(name.trim());
    var updatedCss = global.CssStudioParser.updateHeader(_currentCss, {
      name: name.trim(),
      description: (global.CssStudioParser.parseHeader(_currentCss).description || 'Custom export style'),
      category: 'Custom',
      tags: 'custom'
    });

    var res = await global.ExportStylesService.saveCustomStyle(filename, updatedCss);
    if (res && res.ok) {
      if (global.showToast) global.showToast(tr('csToastDuplicated', 'Style duplicated to custom library'));
      await refreshLibrary(res.styleId);
    } else if (global.showToast) {
      global.showToast((res && res.error) || tr('csErrSave', 'Failed to save style'), true);
    }
  }

  async function forkWithCss(name, cssText) {
    if (!global.ExportStylesService || !global.CssStudioParser) return false;
    var cleanName = String(name || 'AI Custom Theme').trim() || 'AI Custom Theme';
    var filename = global.CssStudioParser.slugifyFilename(cleanName);
    var res = await global.ExportStylesService.saveCustomStyle(filename, cssText);
    if (res && res.ok) {
      if (global.showToast) global.showToast(tr('csToastCreated', 'Custom style created'));
      await refreshLibrary(res.styleId);
      return true;
    }
    if (global.showToast) {
      global.showToast((res && res.error) || tr('csErrSave', 'Failed to save style'), true);
    }
    return false;
  }

  async function saveCurrentTheme() {
    if (!_isCustom) {
      await duplicateCurrentTheme();
      return;
    }
    var st = getActiveStyleObj();
    if (!st) return;
    var res = await global.ExportStylesService.saveCustomStyle(st.filename, _currentCss);
    if (res && res.ok) {
      setDirty(false);
      await refreshLibrary(res.styleId);
      if (global.showToast) global.showToast(tr('csToastSaved', 'Custom style saved and synced across all apps'));
    } else if (global.showToast) {
      global.showToast((res && res.error) || tr('csErrSave', 'Failed to save style'), true);
    }
  }

  async function deleteCurrentTheme() {
    if (!_isCustom) return;
    var st = getActiveStyleObj();
    if (!st) return;
    var msg = tr('csConfirmDelete', 'Delete this custom export style? This cannot be undone.');
    var ok = await (global.showConfirm ? global.showConfirm(msg) : Promise.resolve(confirm(msg)));
    if (!ok) return;

    var res = await global.ExportStylesService.deleteCustomStyle(st.id);
    if (res && res.ok) {
      if (global.showToast) global.showToast(tr('csToastDeleted', 'Custom style deleted'));
      await refreshLibrary(global.ExportStylesService.DEFAULT_STYLE_ID);
    } else if (global.showToast) {
      global.showToast((res && res.error) || tr('csErrDelete', 'Failed to delete style'), true);
    }
  }

  async function importCssFile(file) {
    if (!file) return;
    try {
      var text = await file.text();
      var res = await global.ExportStylesService.saveCustomStyle(file.name, text);
      if (res && res.ok) {
        if (global.showToast) global.showToast(tr('csToastImported', 'CSS file imported'));
        await refreshLibrary(res.styleId);
      }
    } catch (err) {
      if (global.showToast) global.showToast(String(err), true);
    }
  }

  function downloadCurrentCss() {
    var st = getActiveStyleObj();
    var filename = (st && st.filename) ? st.filename : 'custom-export-style.css';
    var blob = new Blob([_currentCss || ''], { type: 'text/css;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function setAsSuiteDefault() {
    if (!_currentStyleId || !global.ExportStylesService) return;
    if (_isCustom && _dirty) {
      await saveCurrentTheme();
    }
    global.ExportStylesService.setDefaultStyle(_currentStyleId);
    if (global.showToast) global.showToast(tr('csToastDefaultSet', 'Set as default export style across apps'));
  }

  async function applyToAllExports() {
    if (!_currentStyleId || !global.ExportStylesService) return;
    if (_isCustom && _dirty) {
      await saveCurrentTheme();
    }
    global.ExportStylesService.applyStyleToAllExports(_currentStyleId);
    if (global.showToast) global.showToast(tr('csToastAppliedAll', 'Applied to all exports across all apps'));
  }

  async function testExportHtml() {
    if (!global.CssStudioSamples) return;
    var rawHtml = global.CssStudioSamples.getHtml(_currentSampleId);
    var styleTag = '<style id="cmt-export-theme">\n' + (_currentCss || '') + '\n</style>';
    var html = rawHtml.replace(/<style\s+id="cmt-export-theme"[^>]*>[\s\S]*?<\/style>/i, styleTag);
    var filename = 'css-studio-preview-' + _currentSampleId + '.html';

    if (typeof global.saveExportWithDestination === 'function') {
      await global.saveExportWithDestination({
        defaultFilename: filename,
        content: html,
        ext: 'html',
        mimeType: 'text/html;charset=utf-8'
      });
      return;
    }

    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function applyCssRuleToDoc(cssCode) {
    if (!cssCode) return;
    if (!_isCustom) {
      if (global.showToast) {
        global.showToast(tr('cssStudioReadOnlyEdit', 'Built-in themes are read-only. Duplicate first to apply custom rules.'), true);
      }
      return;
    }
    var cur = _currentCss || '';
    var sep = cur && !cur.endsWith('\n') ? '\n\n' : (cur ? '\n' : '');
    var nextCss = cur + sep + String(cssCode).trim() + '\n';
    applyCssChange(nextCss, 'helper');
    if (_editorMode !== 'code') {
      switchEditorMode('code');
    }
    if (global.showToast) {
      global.showToast(tr('deAppliedCssToast', 'CSS rule applied to stylesheet'));
    }
  }

  function addQuickCssRule() {
    var selEl = document.getElementById('rule-selector');
    var propEl = document.getElementById('rule-property');
    var valEl = document.getElementById('rule-value');
    var selector = selEl ? selEl.value.trim() : '';
    var property = propEl ? propEl.value.trim() : '';
    var value = valEl ? valEl.value.trim() : '';

    if (!_isCustom) {
      if (global.showToast) {
        global.showToast(tr('cssStudioReadOnlyEdit', 'Built-in themes are read-only. Duplicate first to apply custom rules.'), true);
      }
      return;
    }
    if (!selector || !property || !value) {
      if (global.showToast) {
        global.showToast(tr('cssStudioRuleMissing', 'Selector and value are required.'), true);
      }
      return;
    }

    var rule = selector + ' {\n  ' + property + ': ' + value + ';\n}';
    var cur = _currentCss || '';
    var sep = cur && !cur.endsWith('\n') ? '\n\n' : (cur ? '\n' : '');
    applyCssChange(cur + sep + rule + '\n', 'helper');
    if (_editorMode !== 'code') {
      switchEditorMode('code');
    }
    if (valEl) valEl.value = '';
    if (selEl) selEl.focus();
    if (global.showToast) {
      global.showToast(tr('cssStudioRuleAdded', 'CSS rule added'));
    }
  }

  function switchEditorMode(mode) {
    _editorMode = mode === 'code' ? 'code' : 'visual';
    var vPane = document.getElementById('csVisualPane');
    var cPane = document.getElementById('csCodePane');
    var vBtn = document.getElementById('csTabVisual');
    var cBtn = document.getElementById('csTabCode');

    if (vPane) vPane.hidden = _editorMode !== 'visual';
    if (cPane) cPane.hidden = _editorMode !== 'code';
    if (vBtn) vBtn.classList.toggle('active', _editorMode === 'visual');
    if (cBtn) cBtn.classList.toggle('active', _editorMode === 'code');

    if (_editorMode === 'code' && global.CssStudioEditor) {
      global.CssStudioEditor.setValue(_currentCss);
      setTimeout(function () { global.CssStudioEditor.layout(); }, 30);
    } else if (_editorMode === 'visual' && global.CssStudioVisual) {
      global.CssStudioVisual.syncFromCss(_currentCss, !_isCustom);
    }
  }

  function setPreviewFrameMode(mode) {
    var wrap = document.getElementById('csPreviewFrameWrap');
    var screenBtn = document.getElementById('csPreviewScreenBtn');
    var paperBtn = document.getElementById('csPreviewPaperBtn');
    var isPaper = mode === 'paper';
    if (wrap) wrap.classList.toggle('paper-mode', isPaper);
    if (screenBtn) screenBtn.classList.toggle('active', !isPaper);
    if (paperBtn) paperBtn.classList.toggle('active', isPaper);
  }

  function populateSampleSelector() {
    var sel = document.getElementById('csSampleSelect');
    if (!sel || !global.CssStudioSamples) return;
    var items = global.CssStudioSamples.list();
    sel.innerHTML = items.map(function (item) {
      return '<option value="' + esc(item.id) + '">' + esc(tr(item.labelKey, item.fallbackLabel)) + '</option>';
    }).join('');
    sel.value = _currentSampleId;
  }

  function openLibraryModal() {
    var modal = document.getElementById('csLibraryModal');
    if (!modal) return;
    modal.hidden = false;
    var searchEl = document.getElementById('csLibrarySearch');
    if (searchEl) {
      setTimeout(function () { searchEl.focus(); searchEl.select(); }, 30);
    }
  }

  function closeLibraryModal() {
    var modal = document.getElementById('csLibraryModal');
    if (modal) modal.hidden = true;
  }

  function registerTour() {
    if (!global.Tutorial || typeof global.Tutorial.register !== 'function') return;
    var steps = [
      {
        target: '#csThemesBtn',
        title: tr('tutCssStudioLibTitle', 'Theme Library'),
        text: tr('tutCssStudioLibDesc', 'Browse built-in export themes or your custom themes saved in user/export-css/. Duplicate any built-in theme to customize it.')
      },
      {
        target: '#csEditorModeTabs',
        title: tr('tutCssStudioEditorTitle', 'Visual Designer & Code Editor'),
        text: tr('tutCssStudioEditorDesc', 'Adjust fonts, colors, borders, tables, and page margins visually, or switch to the CSS Code tab for full control.')
      }
    ];
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && global.DevFeatures.isEnabled('aiCssStudio')) {
      steps.push({
        target: '#csAiGenBtn',
        title: tr('tutCssStudioAiTitle', 'AI CSS Generator'),
        text: tr('tutCssStudioAiDesc', 'Describe a style or pick a quick preset to generate full themes or targeted CSS rules with local AI.')
      });
    }
    steps.push(
      {
        target: '#csPreviewPanel',
        title: tr('tutCssStudioPreviewTitle', 'Live Multi-App Preview'),
        text: tr('tutCssStudioPreviewDesc', 'Preview your theme in real time across Grade Sheet, Test Creator, Lesson Creator, Schedule Maker, Class Plan, and more.')
      },
      {
        target: '#csSaveBtn',
        title: tr('tutCssStudioSaveTitle', 'Save & Sync Everywhere'),
        text: tr('tutCssStudioSaveDesc', 'Saving writes your .css file to user/export-css/ and makes it immediately available in every tool export dialog.')
      }
    );
    global.Tutorial.register('css-studio', { steps: steps });
  }

  async function init() {
    if (global.i18n && typeof global.i18n.init === 'function') {
      await global.i18n.init();
    }
    if (typeof global._cmtApplyNavBrand === 'function') {
      global._cmtApplyNavBrand();
    }

    if (global.CssStudioDetach && global.CssStudioDetach.isDetached()) {
      if (global.CssStudioInspector) {
        global.CssStudioInspector.init({
          getCss: function () { return global.CssStudioDetach.getRemoteCss(); },
          isCustom: function () { return global.CssStudioDetach.isRemoteCustom(); },
          onApplyCss: function (nextCss) {
            global.CssStudioDetach.setRemoteCss(nextCss);
            global.CssStudioDetach.notifyCssChanged(nextCss);
            global.CssStudioInspector.refreshFromCss();
          },
          onJumpToCss: function (line, rules) {
            global.CssStudioDetach.notifyJumpToCss(line, rules);
          },
          onToast: function (msg, isErr) {
            if (global.showToast) global.showToast(msg, isErr);
          }
        });
      }
      global.CssStudioDetach.initDetachedWindow();
      return;
    }

    populateSampleSelector();
    loadPreviewSample(_currentSampleId);

    if (global.CssStudioEditor) {
      global.CssStudioEditor.init(function (nextCss) {
        if (!_isCustom) return;
        applyCssChange(nextCss, 'code');
      });
    }

    if (global.CssStudioInspector) {
      global.CssStudioInspector.init({
        getCss: function () { return _currentCss; },
        isCustom: function () { return _isCustom; },
        onApplyCss: function (nextCss, source) { applyCssChange(nextCss, source); },
        onJumpToCss: function (line, rules) {
          switchEditorMode('code');
          setTimeout(function () {
            if (global.CssStudioEditor) {
              if (rules && rules.length) global.CssStudioEditor.highlightRules(rules);
              global.CssStudioEditor.revealLine(line || 1);
            }
          }, 50);
        },
        onToast: function (msg, isErr) {
          if (global.showToast) global.showToast(msg, isErr);
        }
      });
    }

    var requestedStyle = '';
    try {
      var params = new URLSearchParams(global.location.search || '');
      requestedStyle = params.get('style') || '';
    } catch (_) {}

    await refreshLibrary(requestedStyle || (global.ExportStylesService && global.ExportStylesService.getSelectedStyle()));
    registerTour();
  }

  global.applyCssRuleToDoc = applyCssRuleToDoc;

  global.CssStudioApp = {
    init: init,
    selectStyle: selectStyle,
    createNewTheme: createNewTheme,
    duplicateCurrentTheme: duplicateCurrentTheme,
    saveCurrentTheme: saveCurrentTheme,
    deleteCurrentTheme: deleteCurrentTheme,
    importCssFile: importCssFile,
    downloadCurrentCss: downloadCurrentCss,
    setAsSuiteDefault: setAsSuiteDefault,
    applyToAllExports: applyToAllExports,
    testExportHtml: testExportHtml,
    switchEditorMode: switchEditorMode,
    setPreviewFrameMode: setPreviewFrameMode,
    loadPreviewSample: loadPreviewSample,
    renderThemeLibrary: renderThemeLibrary,
    openLibraryModal: openLibraryModal,
    closeLibraryModal: closeLibraryModal,
    addQuickCssRule: addQuickCssRule,
    applyCssRuleToDoc: applyCssRuleToDoc,
    undo: undo,
    forkWithCss: forkWithCss,
    getCurrentSampleId: function () { return _currentSampleId; },
    getCurrentCss: function () { return _currentCss; },
    isCustom: function () { return _isCustom; },
    applyCssChange: applyCssChange
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
