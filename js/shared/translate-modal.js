/**
 * js/shared/translate-modal.js
 * Shared Light Neobrutalist Translate Modal for context menus across tools.
 * Shows explicit LLM selector, Source/Target language selectors, swap button,
 * formality selector, streaming output, TTS read aloud, copy, and pluggable
 * destination actions (Replace, Duplicate, Add New Element, Send to Board, etc.).
 */
(function (global) {
  'use strict';

  var _backdrop = null;
  var _activeAbort = null;
  var _activeOpts = null;
  var _rafId = 0;
  var _pendingText = '';
  var _lastOutput = '';
  var _isRunning = false;
  var _keyHandler = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _iconPath(name) {
    var pathName = '';
    try { pathName = global.location && global.location.pathname ? global.location.pathname : ''; } catch (_) {}
    var prefix = (pathName.indexOf('/pages/') !== -1 || pathName.indexOf('\\pages\\') !== -1) ? '../' : '';
    return prefix + 'assets/icons/' + name;
  }

  function _makeBtn(label, iconName, cls, title) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cmt-tr-btn' + (cls ? ' ' + cls : '');
    if (title) {
      btn.title = title;
      btn.setAttribute('data-hover-help', title);
    }
    if (iconName) {
      var img = document.createElement('img');
      img.src = _iconPath(iconName);
      img.alt = '';
      btn.appendChild(img);
    }
    if (label) {
      var span = document.createElement('span');
      span.textContent = label;
      btn.appendChild(span);
    }
    return btn;
  }

  function _fillLangSelect(sel, includeAuto, selectedCode) {
    if (!sel || !global.TranslateService) return;
    sel.textContent = '';
    var langs = global.TranslateService.getLanguages(includeAuto);
    langs.forEach(function (l) {
      var opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = global.TranslateService.getLanguageLabel(l.code);
      sel.appendChild(opt);
    });
    if (selectedCode && langs.some(function (l) { return l.code === selectedCode; })) {
      sel.value = selectedCode;
    } else if (langs.length) {
      sel.value = langs[0].code;
    }
  }

  async function _fillModelSelect(sel, preferredId) {
    if (!sel) return;
    var res = global.TranslateService
      ? await global.TranslateService.listInstalledModels()
      : { models: [], activeModelId: '' };
    sel.textContent = '';
    var models = res.models || [];
    if (!models.length) {
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = _t('trNoModels', 'No local LLM installed');
      sel.appendChild(empty);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    models.forEach(function (m) {
      var opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name || m.id;
      sel.appendChild(opt);
    });
    var pick = preferredId && models.some(function (m) { return m.id === preferredId; })
      ? preferredId
      : (res.activeModelId && models.some(function (m) { return m.id === res.activeModelId; }) ? res.activeModelId : models[0].id);
    sel.value = pick;
  }

  async function _copyText(text) {
    var val = String(text || '');
    if (!val) return false;
    var ok = false;
    try {
      if (global.Desktop && typeof global.Desktop.clipboardWriteText === 'function') {
        var res = await global.Desktop.clipboardWriteText(val);
        ok = Boolean(res && res.ok !== false);
      }
    } catch (_) {}
    if (!ok && global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      try {
        await global.navigator.clipboard.writeText(val);
        ok = true;
      } catch (_) {}
    }
    if (ok && typeof global.showToast === 'function') {
      global.showToast(_t('trCopiedToast', 'Translation copied'));
    }
    return ok;
  }

  function _speakText(text) {
    if (!text || !global.TtsService) return;
    if (global.TtsService.isSpeaking()) {
      global.TtsService.stop();
      return;
    }
    global.TtsService.speak(String(text)).then(function (res) {
      if (res && !res.ok && !res.aborted && res.error && typeof global.showToast === 'function') {
        global.showToast(res.error, true);
      }
    });
  }

  function close() {
    if (_activeAbort && typeof _activeAbort === 'function') {
      try { _activeAbort(); } catch (_) {}
      _activeAbort = null;
    }
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
    if (_keyHandler) {
      document.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
    if (_backdrop) {
      var el = _backdrop;
      _backdrop = null;
      el.classList.remove('is-open');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 160);
    }
    _isRunning = false;
    _activeOpts = null;
  }

  function open(options) {
    close();
    if (!global.TranslateService) {
      if (typeof global.showToast === 'function') global.showToast('TranslateService unavailable.', true);
      return;
    }

    var opts = options || {};
    _activeOpts = opts;
    _lastOutput = '';
    _pendingText = '';

    var prefs = global.TranslateService.getPrefs();
    var initSrc = opts.sourceLang || prefs.sourceLang || 'auto';
    var initTgt = (opts.targetLang && opts.targetLang !== 'auto') ? opts.targetLang : (prefs.targetLang || 'fr');
    var initFormality = opts.formality || prefs.formality || 'default';
    var initModel = opts.modelId || prefs.lastModelId || '';

    var backdrop = document.createElement('div');
    backdrop.id = 'cmt-translate-modal';
    backdrop.className = 'cmt-tr-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    var dialog = document.createElement('div');
    dialog.className = 'cmt-tr-dialog';

    // Header
    var header = document.createElement('div');
    header.className = 'cmt-tr-header';
    var titleEl = document.createElement('div');
    titleEl.className = 'cmt-tr-title';
    var titleIcon = document.createElement('img');
    titleIcon.src = _iconPath('globe.svg');
    titleIcon.alt = '';
    var titleSpan = document.createElement('span');
    titleSpan.textContent = opts.title || _t('trTabTranslate', 'Translate');
    titleEl.appendChild(titleIcon);
    titleEl.appendChild(titleSpan);

    var headerActions = document.createElement('div');
    headerActions.className = 'cmt-tr-header-actions';
    var openStudioBtn = _makeBtn(_t('trOpenInStudio', 'Open in AI Studio'), 'sparkles.svg', 'cmt-tr-btn-sm');
    var closeBtn = _makeBtn('', 'close.svg', 'cmt-tr-btn-sm', _t('close', 'Close'));
    closeBtn.setAttribute('aria-label', _t('close', 'Close'));
    headerActions.appendChild(openStudioBtn);
    headerActions.appendChild(closeBtn);
    header.appendChild(titleEl);
    header.appendChild(headerActions);

    // Toolbar: LLM + Formality
    var toolbar = document.createElement('div');
    toolbar.className = 'cmt-tr-toolbar';

    var modelField = document.createElement('label');
    modelField.className = 'cmt-tr-field';
    var modelLabel = document.createElement('span');
    modelLabel.textContent = _t('trModelLabel', 'LLM');
    var modelSelect = document.createElement('select');
    modelSelect.className = 'cmt-tr-select';
    modelSelect.id = 'cmt-tr-model-select';
    modelField.appendChild(modelLabel);
    modelField.appendChild(modelSelect);

    var formField = document.createElement('label');
    formField.className = 'cmt-tr-field';
    var formLabel = document.createElement('span');
    formLabel.textContent = _t('trFormalityLabel', 'Tone');
    var formSelect = document.createElement('select');
    formSelect.className = 'cmt-tr-select';
    formSelect.id = 'cmt-tr-formality-select';
    [
      ['default', _t('trFormalityDefault', 'Default')],
      ['formal', _t('trFormalityFormal', 'Formal')],
      ['informal', _t('trFormalityInformal', 'Informal')]
    ].forEach(function (pair) {
      var o = document.createElement('option');
      o.value = pair[0];
      o.textContent = pair[1];
      formSelect.appendChild(o);
    });
    formSelect.value = initFormality;
    formField.appendChild(formLabel);
    formField.appendChild(formSelect);

    toolbar.appendChild(modelField);
    toolbar.appendChild(formField);

    // Body: dual pane
    var body = document.createElement('div');
    body.className = 'cmt-tr-body';
    var panes = document.createElement('div');
    panes.className = 'cmt-tr-panes';

    // Source pane
    var srcPane = document.createElement('div');
    srcPane.className = 'cmt-tr-pane';
    var srcHead = document.createElement('div');
    srcHead.className = 'cmt-tr-pane-head';
    var srcLangSel = document.createElement('select');
    srcLangSel.className = 'cmt-tr-select';
    srcLangSel.id = 'cmt-tr-source-lang';
    _fillLangSelect(srcLangSel, true, initSrc);
    srcHead.appendChild(srcLangSel);

    var srcInput = document.createElement('textarea');
    srcInput.className = 'cmt-tr-textarea';
    srcInput.id = 'cmt-tr-source-input';
    srcInput.placeholder = _t('trPlaceholder', 'Type or paste text to translate…');
    srcInput.value = String(opts.text || '');

    var srcFoot = document.createElement('div');
    srcFoot.className = 'cmt-tr-pane-foot';
    var srcMeta = document.createElement('div');
    srcMeta.className = 'cmt-tr-actions-group';
    var srcCount = document.createElement('span');
    var srcSpeakBtn = _makeBtn('', 'volume.svg', 'cmt-tr-btn-sm', _t('ttsReadAloudBtn', 'Read aloud'));
    srcMeta.appendChild(srcCount);
    srcMeta.appendChild(srcSpeakBtn);

    var runGroup = document.createElement('div');
    runGroup.className = 'cmt-tr-actions-group';
    var runBtn = _makeBtn(_t('trTranslateBtn', 'Translate'), 'arrow-right.svg', 'cmt-tr-btn-primary cmt-tr-cta-btn', _t('trTranslateBtn', 'Translate') + ' (Ctrl+Enter)');
    runBtn.classList.add('cmt-tr-icon-right');
    var stopBtn = _makeBtn(_t('boardAiStopBtn', 'Stop'), 'stop.svg', 'cmt-tr-btn-danger cmt-tr-cta-btn');
    stopBtn.style.display = 'none';
    runGroup.appendChild(runBtn);
    runGroup.appendChild(stopBtn);

    srcFoot.appendChild(srcMeta);
    srcFoot.appendChild(runGroup);

    srcPane.appendChild(srcHead);
    srcPane.appendChild(srcInput);
    srcPane.appendChild(srcFoot);

    // Swap column
    var swapCol = document.createElement('div');
    swapCol.className = 'cmt-tr-swap-col';
    var swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'cmt-tr-swap-btn';
    swapBtn.title = _t('trSwapLangs', 'Swap languages');
    var swapIcon = document.createElement('img');
    swapIcon.src = _iconPath('swap.svg');
    swapIcon.alt = '';
    swapBtn.appendChild(swapIcon);
    swapCol.appendChild(swapBtn);

    // Target pane
    var tgtPane = document.createElement('div');
    tgtPane.className = 'cmt-tr-pane';
    var tgtHead = document.createElement('div');
    tgtHead.className = 'cmt-tr-pane-head';
    var tgtLangSel = document.createElement('select');
    tgtLangSel.className = 'cmt-tr-select';
    tgtLangSel.id = 'cmt-tr-target-lang';
    _fillLangSelect(tgtLangSel, false, initTgt);
    tgtHead.appendChild(tgtLangSel);

    var tgtOutput = document.createElement('div');
    tgtOutput.className = 'cmt-tr-output';
    tgtOutput.id = 'cmt-tr-target-output';
    tgtOutput.setAttribute('contenteditable', 'true');
    tgtOutput.setAttribute('data-placeholder', _t('trOutputPlaceholder', 'Translation will appear here…'));

    var tgtFoot = document.createElement('div');
    tgtFoot.className = 'cmt-tr-pane-foot';
    var statusEl = document.createElement('span');
    statusEl.className = 'cmt-tr-status';
    var tgtFootBtns = document.createElement('div');
    tgtFootBtns.className = 'cmt-tr-actions-group';
    var tgtSpeakBtn = _makeBtn('', 'volume.svg', 'cmt-tr-btn-sm', _t('ttsReadAloudBtn', 'Read aloud'));
    var copyBtn = _makeBtn(_t('boardAiCopyAnswer', 'Copy'), 'copy.svg', 'cmt-tr-btn-sm');
    tgtSpeakBtn.disabled = true;
    copyBtn.disabled = true;
    tgtFootBtns.appendChild(tgtSpeakBtn);
    tgtFootBtns.appendChild(copyBtn);
    tgtFoot.appendChild(statusEl);
    tgtFoot.appendChild(tgtFootBtns);

    tgtPane.appendChild(tgtHead);
    tgtPane.appendChild(tgtOutput);
    tgtPane.appendChild(tgtFoot);

    panes.appendChild(srcPane);
    panes.appendChild(swapCol);
    panes.appendChild(tgtPane);
    body.appendChild(panes);

    // Footer: shortcut hint + destination actions
    var footer = document.createElement('div');
    footer.className = 'cmt-tr-footer';

    var shortcutHint = document.createElement('span');
    shortcutHint.className = 'cmt-tr-shortcut-hint';
    shortcutHint.textContent = 'Ctrl+Enter';

    var destGroup = document.createElement('div');
    destGroup.className = 'cmt-tr-actions-group';
    var destBtns = [];
    var actionsList = Array.isArray(opts.actions) ? opts.actions : [];
    actionsList.forEach(function (act) {
      if (!act || !act.label) return;
      var iconFile = act.icon ? act.icon.replace(/^(\.\.\/)?assets\/icons\//, '') : '';
      var b = _makeBtn(act.label, iconFile, act.className || '', act.title || '');
      b.disabled = true;
      b.addEventListener('click', function () {
        var currentText = (tgtOutput.innerText || tgtOutput.textContent || _lastOutput || '').trim();
        if (!currentText) return;
        if (typeof act.onClick === 'function') {
          act.onClick(currentText, {
            sourceText: srcInput.value.trim(),
            sourceLang: srcLangSel.value,
            targetLang: tgtLangSel.value,
            modelId: modelSelect.value,
            formality: formSelect.value
          }, close);
        }
      });
      destBtns.push(b);
      destGroup.appendChild(b);
    });

    footer.appendChild(shortcutHint);
    footer.appendChild(destGroup);

    dialog.appendChild(header);
    dialog.appendChild(toolbar);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    _backdrop = backdrop;

    requestAnimationFrame(function () { backdrop.classList.add('is-open'); });

    function _updateSrcCount() {
      var len = srcInput.value.length;
      srcCount.textContent = len + ' chars';
    }

    function _setActionButtonsEnabled(enabled) {
      copyBtn.disabled = !enabled;
      tgtSpeakBtn.disabled = !enabled;
      destBtns.forEach(function (b) { b.disabled = !enabled; });
    }

    function _setRunning(running) {
      _isRunning = running;
      runBtn.style.display = running ? 'none' : '';
      stopBtn.style.display = running ? '' : 'none';
      if (running) statusEl.classList.remove('is-error');
    }

    function _flushOutput() {
      _rafId = 0;
      if (tgtOutput.textContent !== _pendingText) {
        tgtOutput.textContent = _pendingText;
      }
    }

    async function _runTranslate() {
      var txt = srcInput.value.trim();
      if (!txt) {
        statusEl.textContent = _t('trEmptySource', 'Enter text to translate.');
        statusEl.classList.add('is-error');
        return;
      }
      if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }

      var modelId = modelSelect.value || '';
      var srcLang = srcLangSel.value || 'auto';
      var tgtLang = tgtLangSel.value || 'fr';
      var formality = formSelect.value || 'default';

      global.TranslateService.savePrefs({
        sourceLang: srcLang,
        targetLang: tgtLang,
        formality: formality,
        lastModelId: modelId
      });

      _lastOutput = '';
      _pendingText = '';
      tgtOutput.textContent = '';
      _setActionButtonsEnabled(false);
      _setRunning(true);
      statusEl.textContent = _t('trTranslating', 'Translating…');
      var t0 = Date.now();

      var req = global.TranslateService.translate({
        text: txt,
        sourceLang: srcLang,
        targetLang: tgtLang,
        formality: formality,
        modelId: modelId || undefined,
        onToken: function (_delta, fullSoFar) {
          _pendingText = fullSoFar;
          if (!_rafId) _rafId = requestAnimationFrame(_flushOutput);
        }
      });

      _activeAbort = typeof req.abort === 'function' ? function () { req.abort(); } : null;

      try {
        var res = await req;
        if (_backdrop !== backdrop) return;
        if (_rafId) { cancelAnimationFrame(_rafId); _rafId = 0; }
        _activeAbort = null;
        _setRunning(false);
        if (res && res.ok) {
          _lastOutput = res.text || _pendingText || '';
          tgtOutput.textContent = _lastOutput;
          var secs = ((Date.now() - t0) / 1000).toFixed(1);
          statusEl.textContent = secs + 's';
          _setActionButtonsEnabled(Boolean(_lastOutput));
        } else if (res && res.aborted) {
          statusEl.textContent = _t('trStopped', 'Stopped');
          _setActionButtonsEnabled(Boolean((tgtOutput.textContent || '').trim()));
        } else {
          statusEl.textContent = (res && res.error) || _t('slmStatusError', 'Translation failed.');
          statusEl.classList.add('is-error');
        }
      } catch (err) {
        if (_backdrop !== backdrop) return;
        _activeAbort = null;
        _setRunning(false);
        statusEl.textContent = (err && err.message) || _t('slmStatusError', 'Translation failed.');
        statusEl.classList.add('is-error');
      }
    }

    // Event bindings
    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    _keyHandler = function (e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !_isRunning) {
        e.preventDefault();
        _runTranslate();
      }
    };
    document.addEventListener('keydown', _keyHandler);

    srcInput.addEventListener('input', _updateSrcCount);
    srcSpeakBtn.addEventListener('click', function () { _speakText(srcInput.value.trim()); });
    tgtSpeakBtn.addEventListener('click', function () { _speakText((tgtOutput.innerText || tgtOutput.textContent || '').trim()); });
    copyBtn.addEventListener('click', function () { _copyText((tgtOutput.innerText || tgtOutput.textContent || '').trim()); });

    tgtOutput.addEventListener('input', function () {
      var has = Boolean((tgtOutput.innerText || tgtOutput.textContent || '').trim());
      _setActionButtonsEnabled(has);
    });

    swapBtn.addEventListener('click', function () {
      var oldSrc = srcLangSel.value;
      var oldTgt = tgtLangSel.value;
      if (oldSrc === 'auto') {
        srcLangSel.value = oldTgt;
        tgtLangSel.value = oldTgt === 'en' ? 'fr' : 'en';
      } else {
        srcLangSel.value = oldTgt;
        tgtLangSel.value = oldSrc;
      }
      var currentOut = (tgtOutput.innerText || tgtOutput.textContent || '').trim();
      if (currentOut) {
        srcInput.value = currentOut;
        tgtOutput.textContent = '';
        _lastOutput = '';
        _setActionButtonsEnabled(false);
        _updateSrcCount();
      }
      global.TranslateService.savePrefs({ sourceLang: srcLangSel.value, targetLang: tgtLangSel.value });
    });

    srcLangSel.addEventListener('change', function () {
      global.TranslateService.savePrefs({ sourceLang: srcLangSel.value });
    });
    tgtLangSel.addEventListener('change', function () {
      global.TranslateService.savePrefs({ targetLang: tgtLangSel.value });
    });
    formSelect.addEventListener('change', function () {
      global.TranslateService.savePrefs({ formality: formSelect.value });
    });
    modelSelect.addEventListener('change', function () {
      global.TranslateService.savePrefs({ lastModelId: modelSelect.value });
    });

    runBtn.addEventListener('click', _runTranslate);
    stopBtn.addEventListener('click', function () {
      if (_activeAbort) { try { _activeAbort(); } catch (_) {} _activeAbort = null; }
      _setRunning(false);
    });

    openStudioBtn.addEventListener('click', function () {
      var txt = srcInput.value.trim();
      var s = srcLangSel.value;
      var t = tgtLangSel.value;
      close();
      global.TranslateService.openInAiStudio({ text: txt, sourceLang: s, targetLang: t, autoRun: Boolean(txt) });
    });

    _updateSrcCount();
    _fillModelSelect(modelSelect, initModel).then(function () {
      if (opts.autoRun && srcInput.value.trim() && !modelSelect.disabled) {
        _runTranslate();
      }
    });
  }

  global.TranslateModal = {
    open: open,
    close: close
  };
})(typeof window !== 'undefined' ? window : this);
