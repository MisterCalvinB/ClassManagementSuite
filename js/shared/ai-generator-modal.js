/**
 * js/shared/ai-generator-modal.js
 * Shared Light Neobrutalist Structured AI Generator Modal for Lesson Creator,
 * Test Creator, and Reference Builder.
 */
(function (global) {
  'use strict';

  var _overlay = null;
  var _config = null;
  var _state = {
    mode: 'full',
    depth: 'full',
    useContext: true,
    values: {},
    isGenerating: false,
    lastNormalized: null
  };
  var _statusUnsub = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof global.t === 'function') {
      var val2 = global.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _resolveIcon(name) {
    var path = (typeof location !== 'undefined' && location.pathname) ? location.pathname : '';
    var prefix = /\/pages\//i.test(path) ? '../assets/icons/' : 'assets/icons/';
    return prefix + name;
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _ensureStyles() {
    if (document.getElementById('cmt-ai-gen-modal-styles')) return;
    var style = document.createElement('style');
    style.id = 'cmt-ai-gen-modal-styles';
    style.textContent = [
      '.cmt-aigen-overlay {',
      '  position: fixed; inset: 0; z-index: 10040; display: none;',
      '  align-items: center; justify-content: center; padding: 16px;',
      '  background: rgba(30, 30, 30, 0.48);',
      '}',
      '.cmt-aigen-overlay.visible { display: flex; }',
      '.cmt-aigen-dialog {',
      '  width: 680px; max-width: calc(100vw - 28px); max-height: calc(100vh - 32px);',
      '  background: #f5f5f0; border: 2px solid #333333; border-radius: 10px;',
      '  box-shadow: 5px 5px 0 #555555; display: flex; flex-direction: column;',
      '  font-family: "Lexend", "Segoe UI", sans-serif; color: #1e1e1e; overflow: hidden;',
      '}',
      '.cmt-aigen-header {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  padding: 12px 16px; background: #ffffff; border-bottom: 2px solid #333333;',
      '}',
      '.cmt-aigen-title-wrap { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 1rem; }',
      '.cmt-aigen-badge {',
      '  width: 28px; height: 28px; background: #e2c96e; border: 2px solid #333333;',
      '  border-radius: 6px; box-shadow: 2px 2px 0 #555555;',
      '  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;',
      '}',
      '.cmt-aigen-badge img { width: 16px; height: 16px; }',
      '.cmt-aigen-header-right { display: flex; align-items: center; gap: 8px; }',
      '.cmt-aigen-model-chip {',
      '  padding: 4px 10px; background: #eaeae4; border: 2px solid #333333; border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555; font-family: inherit; font-size: 0.74rem; font-weight: 700;',
      '  cursor: pointer; color: #1e1e1e;',
      '}',
      '.cmt-aigen-model-chip:hover { background: #e2c96e; }',
      '.cmt-aigen-close {',
      '  width: 28px; height: 28px; background: #ffffff; border: 2px solid #333333; border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555; font-family: inherit; font-weight: 800; font-size: 0.9rem;',
      '  cursor: pointer; display: inline-flex; align-items: center; justify-content: center;',
      '}',
      '.cmt-aigen-close:hover { background: #f2dede; }',
      '.cmt-aigen-body {',
      '  padding: 14px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;',
      '}',
      '.cmt-aigen-switches {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;',
      '}',
      '.cmt-aigen-seg {',
      '  display: inline-flex; border: 2px solid #333333; border-radius: 6px;',
      '  overflow: hidden; background: #ffffff; box-shadow: 2px 2px 0 #555555;',
      '}',
      '.cmt-aigen-seg-btn {',
      '  padding: 5px 11px; border: none; background: transparent; font-family: inherit;',
      '  font-size: 0.76rem; font-weight: 700; color: #1e1e1e; cursor: pointer;',
      '}',
      '.cmt-aigen-seg-btn + .cmt-aigen-seg-btn { border-left: 2px solid #333333; }',
      '.cmt-aigen-seg-btn.active { background: #e2c96e; }',
      '.cmt-aigen-seg-btn.depth-active { background: #6abf8e; }',
      '.cmt-aigen-context-box {',
      '  padding: 8px 10px; background: #ffffff; border: 2px solid #333333; border-radius: 8px;',
      '  display: flex; flex-direction: column; gap: 6px;',
      '}',
      '.cmt-aigen-context-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 0.78rem; font-weight: 700; }',
      '.cmt-aigen-pills { display: flex; flex-wrap: wrap; gap: 5px; }',
      '.cmt-aigen-pill {',
      '  padding: 2px 8px; background: #eaeae4; border: 1.5px solid #333333; border-radius: 4px;',
      '  font-size: 0.71rem; font-weight: 700; color: #1e1e1e;',
      '}',
      '.cmt-aigen-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }',
      '.cmt-aigen-field { display: flex; flex-direction: column; gap: 4px; }',
      '.cmt-aigen-field.full { grid-column: 1 / -1; }',
      '.cmt-aigen-label { font-size: 0.75rem; font-weight: 800; color: #333333; }',
      '.cmt-aigen-input, .cmt-aigen-select, .cmt-aigen-textarea {',
      '  width: 100%; box-sizing: border-box; padding: 7px 10px; background: #ffffff;',
      '  border: 2px solid #333333; border-radius: 6px; font-family: inherit; font-size: 0.82rem; color: #1e1e1e;',
      '}',
      '.cmt-aigen-textarea { min-height: 66px; resize: vertical; line-height: 1.4; }',
      '.cmt-aigen-input:focus, .cmt-aigen-select:focus, .cmt-aigen-textarea:focus {',
      '  outline: none; box-shadow: 2px 2px 0 #5b8fcc;',
      '}',
      '.cmt-aigen-preview-wrap {',
      '  display: none; flex-direction: column; gap: 8px; padding: 10px 12px;',
      '  background: #ffffff; border: 2px solid #333333; border-radius: 8px;',
      '  box-shadow: 3px 3px 0 #555555;',
      '}',
      '.cmt-aigen-preview-wrap.visible { display: flex; }',
      '.cmt-aigen-preview-head { font-size: 0.8rem; font-weight: 800; color: #1e1e1e; border-bottom: 1.5px solid #eaeae4; padding-bottom: 5px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }',
      '.cmt-aigen-preview-body { max-height: 320px; overflow-y: auto; font-size: 0.8rem; line-height: 1.45; }',
      '.cmt-aigen-preview-title { font-weight: 800; font-size: 0.92rem; margin-bottom: 4px; color: #1e1e1e; }',
      '.cmt-aigen-preview-sub { font-size: 0.75rem; color: #555555; margin-bottom: 6px; }',
      '.cmt-aigen-preview-list { margin: 0 0 8px 18px; padding: 0; font-size: 0.76rem; color: #333333; }',
      '.cmt-aigen-preview-card { padding: 7px 9px; margin-bottom: 6px; background: #f5f5f0; border: 1.5px solid #333333; border-radius: 6px; }',
      '.cmt-aigen-preview-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-weight: 800; font-size: 0.8rem; color: #1e1e1e; }',
      '.cmt-aigen-preview-meta { font-size: 0.72rem; font-weight: 700; color: #555555; white-space: nowrap; }',
      '.cmt-aigen-preview-text { font-size: 0.74rem; color: #333333; margin-top: 3px; white-space: pre-wrap; word-break: break-word; }',
      '.cmt-aigen-preview-muted { font-size: 0.72rem; color: #555555; margin-top: 3px; }',
      '.cmt-aigen-preview-hint { font-size: 0.7rem; color: #666666; font-style: italic; margin-top: 3px; }',
      '.cmt-aigen-ctx-warn { font-size: 0.71rem; font-weight: 700; color: #7a5c12; background: #f8efd0; border: 1.5px solid #333333; border-radius: 4px; padding: 2px 7px; }',
      '.cmt-aigen-close img { width: 14px; height: 14px; display: block; }',
      '.cmt-aigen-footer {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;',
      '  padding: 10px 16px; background: #ffffff; border-top: 2px solid #333333;',
      '}',
      '.cmt-aigen-status { font-size: 0.74rem; font-weight: 700; color: #555555; flex: 1; min-width: 140px; }',
      '.cmt-aigen-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }',
      '.cmt-aigen-btn {',
      '  display: inline-flex; align-items: center; gap: 5px; padding: 7px 13px;',
      '  border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555;',
      '  font-family: inherit; font-size: 0.78rem; font-weight: 800; cursor: pointer;',
      '  background: #ffffff; color: #1e1e1e;',
      '}',
      '.cmt-aigen-btn:hover { background: #eaeae4; }',
      '.cmt-aigen-btn:disabled { opacity: 0.55; cursor: not-allowed; }',
      '.cmt-aigen-btn.primary { background: #e2c96e; }',
      '.cmt-aigen-btn.primary:hover { background: #d6ba56; }',
      '.cmt-aigen-btn.sage { background: #6abf8e; }',
      '.cmt-aigen-btn.sage:hover { background: #59ae7d; }',
      '.cmt-aigen-btn.danger { background: #c96b6b; color: #ffffff; }',
      '.cmt-aigen-btn.danger:hover { background: #b45858; }',
      '@media (max-width: 600px) { .cmt-aigen-grid { grid-template-columns: 1fr; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function _getModelLabel() {
    if (!global.SlmService) return _t('aiGenModalNoModel', 'No AI model');
    var activeId = typeof global.SlmService.getActiveModel === 'function' ? global.SlmService.getActiveModel() : '';
    if (!activeId) return _t('aiGenModalSelectModel', 'Select AI Model');
    if (global.SlmService.isLoading && global.SlmService.isLoading()) {
      return activeId + ' (' + _t('aiGenModalLoading', 'Loading…') + ')';
    }
    return activeId;
  }

  function _refreshModelChip() {
    if (!_overlay) return;
    var chip = _overlay.querySelector('[data-aigen-model-chip]');
    if (chip) chip.textContent = _getModelLabel();
  }

  function _setStatus(text, isError) {
    if (!_overlay) return;
    var el = _overlay.querySelector('[data-aigen-status]');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = isError ? '#b91c1c' : '#555555';
  }

  function _readFormValues() {
    if (!_overlay || !_config) return {};
    var out = Object.assign({}, _state.values);
    (_config.fields || []).forEach(function (f) {
      var input = _overlay.querySelector('[data-aigen-field="' + f.id + '"]');
      if (input) {
        out[f.id] = f.type === 'number' ? Number(input.value || 0) : input.value;
      }
    });
    _state.values = out;
    return out;
  }

  function _renderFields() {
    if (!_overlay || !_config) return;
    var grid = _overlay.querySelector('[data-aigen-grid]');
    if (!grid) return;
    var fields = _config.fields || [];
    var html = [];
    fields.forEach(function (f) {
      if (typeof f.showWhen === 'function' && !f.showWhen(_state)) return;
      var val = _state.values[f.id] !== undefined ? _state.values[f.id] : (f.defaultValue !== undefined ? f.defaultValue : '');
      var fullCls = (f.fullWidth || f.type === 'textarea') ? ' full' : '';
      html.push('<div class="cmt-aigen-field' + fullCls + '">');
      html.push('<label class="cmt-aigen-label" for="aigen-f-' + _esc(f.id) + '">' + _esc(f.label) + '</label>');
      if (f.type === 'textarea') {
        html.push('<textarea id="aigen-f-' + _esc(f.id) + '" class="cmt-aigen-textarea" data-aigen-field="' + _esc(f.id) + '" placeholder="' + _esc(f.placeholder || '') + '">' + _esc(val) + '</textarea>');
      } else if (f.type === 'select') {
        html.push('<select id="aigen-f-' + _esc(f.id) + '" class="cmt-aigen-select" data-aigen-field="' + _esc(f.id) + '">');
        var opts = typeof f.options === 'function' ? f.options(_state) : (f.options || []);
        opts.forEach(function (o) {
          var ov = typeof o === 'string' ? o : o.value;
          var ol = typeof o === 'string' ? o : o.label;
          var sel = String(ov) === String(val) ? ' selected' : '';
          html.push('<option value="' + _esc(ov) + '"' + sel + '>' + _esc(ol) + '</option>');
        });
        html.push('</select>');
      } else if (f.type === 'number') {
        html.push('<input id="aigen-f-' + _esc(f.id) + '" type="number" class="cmt-aigen-input" data-aigen-field="' + _esc(f.id) + '" value="' + _esc(val) + '"' + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + (f.step != null ? ' step="' + f.step + '"' : '') + '>');
      } else {
        html.push('<input id="aigen-f-' + _esc(f.id) + '" type="text" class="cmt-aigen-input" data-aigen-field="' + _esc(f.id) + '" value="' + _esc(val) + '" placeholder="' + _esc(f.placeholder || '') + '">');
      }
      html.push('</div>');
    });
    grid.innerHTML = html.join('');
  }

  function _renderContextBar() {
    if (!_overlay || !_config) return;
    var box = _overlay.querySelector('[data-aigen-context-box]');
    if (!box) return;
    var ctxInfo = typeof _config.getContextSummary === 'function' ? _config.getContextSummary(_state) : null;
    if (!ctxInfo || !ctxInfo.pills || !ctxInfo.pills.length) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'flex';
    var chk = box.querySelector('[data-aigen-use-ctx]');
    if (chk) chk.checked = _state.useContext;
    var pillsEl = box.querySelector('[data-aigen-pills]');
    if (pillsEl) {
      pillsEl.innerHTML = ctxInfo.pills.map(function (p) {
        return '<span class="cmt-aigen-pill">' + _esc(p) + '</span>';
      }).join('');
      pillsEl.style.opacity = _state.useContext ? '1' : '0.45';
    }
  }

  function _renderButtons() {
    if (!_overlay || !_config) return;
    var genBtn = _overlay.querySelector('[data-aigen-generate]');
    var stopBtn = _overlay.querySelector('[data-aigen-stop]');
    var appendBtn = _overlay.querySelector('[data-aigen-append]');
    var replaceBtn = _overlay.querySelector('[data-aigen-replace]');

    if (genBtn) genBtn.disabled = _state.isGenerating;
    if (stopBtn) stopBtn.style.display = _state.isGenerating ? 'inline-flex' : 'none';

    var hasRes = Boolean(_state.lastNormalized);
    var showAppend = hasRes && !_config.hideAppend;
    if (appendBtn) {
      appendBtn.style.display = showAppend ? 'inline-flex' : 'none';
      appendBtn.textContent = (_config.appendLabel && _config.appendLabel(_state)) || _t('aiGenModalAppend', 'Append');
    }
    var allowReplace = hasRes && (_state.mode === 'full' || _config.allowReplaceInBlock === true) && (_config.allowReplace !== false);
    if (replaceBtn) {
      replaceBtn.style.display = allowReplace ? 'inline-flex' : 'none';
      replaceBtn.classList.toggle('sage', Boolean(_config.hideAppend));
      replaceBtn.textContent = (_config.replaceLabel && _config.replaceLabel(_state)) || _t('aiGenModalReplace', 'Replace Current');
    }
  }

  async function _handleGenerate() {
    if (!_config || _state.isGenerating) return;
    if (!global.SlmService || typeof global.SlmService.generateJson !== 'function') {
      _setStatus(_t('aiGenModalSlmMissing', 'SLM service is not available.'), true);
      return;
    }

    var values = _readFormValues();
    if (typeof _config.validate === 'function') {
      var err = _config.validate(values, _state);
      if (err) {
        _setStatus(err, true);
        return;
      }
    }

    _state.isGenerating = true;
    _state.lastNormalized = null;
    var prevWrap = _overlay.querySelector('[data-aigen-preview-wrap]');
    if (prevWrap) prevWrap.classList.remove('visible');
    _renderButtons();
    _setStatus(_t('aiGenModalGenerating', 'Generating with local AI…'));

    try {
      var promptSpec = _config.buildPrompt(values, _state.mode, _state.depth, _state.useContext);
      var tokenCount = 0;
      _state.abortController = typeof AbortController === 'function' ? new AbortController() : null;
      var res = await global.SlmService.generateJson({
        systemPrompt: promptSpec.systemPrompt,
        userPrompt: promptSpec.userPrompt,
        expectObject: promptSpec.expectObject !== false,
        maxNewTokens: promptSpec.maxNewTokens || 900,
        temperature: typeof promptSpec.temperature === 'number' ? promptSpec.temperature : 0.25,
        doSample: promptSpec.doSample !== undefined ? promptSpec.doSample : true,
        promptDownloadIfMissing: true,
        signal: _state.abortController ? _state.abortController.signal : undefined,
        onToken: function () {
          tokenCount += 1;
          if (tokenCount % 6 === 0) {
            _setStatus(_t('aiGenModalGenerating', 'Generating with local AI…') + ' (' + tokenCount + ' tok)');
          }
        }
      });

      if (!res || !res.ok || !res.data) {
        var msg = (res && res.aborted)
          ? _t('aiGenModalStopped', 'Generation stopped.')
          : ((res && res.error) || _t('aiGenModalParseError', 'Could not generate valid structured output. Try again or simplify the prompt.'));
        _setStatus(msg, !(res && res.aborted));
        return;
      }

      var normalized = _config.normalizeResult(res.data, values, _state.mode, _state.depth);
      if (!normalized) {
        _setStatus(_t('aiGenModalParseError', 'Could not parse generated structure.'), true);
        return;
      }

      _state.lastNormalized = normalized;
      var prevBody = _overlay.querySelector('[data-aigen-preview-body]');
      if (prevBody && typeof _config.renderPreview === 'function') {
        _config.renderPreview(normalized, prevBody, _state.mode, _state.depth);
      }
      if (prevWrap) prevWrap.classList.add('visible');
      var doneMsg = _t('aiGenModalReadyPreview', 'Preview ready. Review and insert below.');
      if (promptSpec && promptSpec.truncationNotice) {
        doneMsg += ' (' + promptSpec.truncationNotice + ')';
      }
      _setStatus(doneMsg);
    } catch (err) {
      _setStatus(String((err && err.message) || err || 'Error'), true);
    } finally {
      _state.isGenerating = false;
      _state.abortController = null;
      _renderButtons();
    }
  }

  function _handleApply(applyMode) {
    if (!_config || !_state.lastNormalized) return;
    var values = _readFormValues();
    try {
      var res = _config.onApply(_state.lastNormalized, applyMode, _state.mode, _state.depth, values);
      if (res && typeof res.then === 'function') {
        res.then(function (ok) {
          if (ok !== false) close();
        });
      } else if (res !== false) {
        close();
      }
    } catch (err) {
      _toast(String((err && err.message) || err || 'Apply failed'), true);
    }
  }

  function _ensureOverlay() {
    if (_overlay) return _overlay;
    _ensureStyles();
    var el = document.createElement('div');
    el.className = 'cmt-aigen-overlay';
    el.id = 'cmt-ai-generator-modal';
    el.innerHTML = [
      '<div class="cmt-aigen-dialog" role="dialog" aria-modal="true">',
      '  <div class="cmt-aigen-header">',
      '    <div class="cmt-aigen-title-wrap">',
      '      <span class="cmt-aigen-badge"><img src="' + _esc(_resolveIcon('sparkles.svg')) + '" alt="" /></span>',
      '      <span data-aigen-title>AI Generator</span>',
      '    </div>',
      '    <div class="cmt-aigen-header-right">',
      '      <button type="button" class="cmt-aigen-model-chip" data-aigen-model-chip></button>',
      '      <button type="button" class="cmt-aigen-close" data-aigen-close aria-label="Close"><img src="' + _esc(_resolveIcon('close.svg')) + '" alt="" /></button>',
      '    </div>',
      '  </div>',
      '  <div class="cmt-aigen-body">',
      '    <div data-aigen-warn-host></div>',
      '    <div class="cmt-aigen-switches">',
      '      <div class="cmt-aigen-seg" data-aigen-modes></div>',
      '      <div class="cmt-aigen-seg" data-aigen-depths>',
      '        <button type="button" class="cmt-aigen-seg-btn" data-aigen-depth="full">' + _esc(_t('aiGenModalDepthFull', 'Full Content')) + '</button>',
      '        <button type="button" class="cmt-aigen-seg-btn" data-aigen-depth="structure">' + _esc(_t('aiGenModalDepthStructure', 'Structure / Outline Only')) + '</button>',
      '      </div>',
      '    </div>',
      '    <div class="cmt-aigen-context-box" data-aigen-context-box style="display:none;">',
      '      <div class="cmt-aigen-context-head">',
      '        <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">',
      '          <input type="checkbox" data-aigen-use-ctx checked />',
      '          <span>' + _esc(_t('aiGenModalUseContext', 'Use current document & linked competences as context')) + '</span>',
      '        </label>',
      '      </div>',
      '      <div class="cmt-aigen-pills" data-aigen-pills></div>',
      '    </div>',
      '    <div class="cmt-aigen-grid" data-aigen-grid></div>',
      '    <div class="cmt-aigen-preview-wrap" data-aigen-preview-wrap>',
      '      <div class="cmt-aigen-preview-head">' + _esc(_t('aiGenModalPreviewTitle', 'Generated Preview')) + '</div>',
      '      <div class="cmt-aigen-preview-body" data-aigen-preview-body></div>',
      '    </div>',
      '  </div>',
      '  <div class="cmt-aigen-footer">',
      '    <div class="cmt-aigen-status" data-aigen-status></div>',
      '    <div class="cmt-aigen-actions">',
      '      <button type="button" class="cmt-aigen-btn danger" data-aigen-stop style="display:none;">' + _esc(_t('aiGenModalStop', 'Stop')) + '</button>',
      '      <button type="button" class="cmt-aigen-btn primary" data-aigen-generate>' + _esc(_t('aiGenModalGenerate', 'Generate')) + '</button>',
      '      <button type="button" class="cmt-aigen-btn sage" data-aigen-append style="display:none;">' + _esc(_t('aiGenModalAppend', 'Append')) + '</button>',
      '      <button type="button" class="cmt-aigen-btn" data-aigen-replace style="display:none;">' + _esc(_t('aiGenModalReplace', 'Replace Current')) + '</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    el.addEventListener('click', function (e) {
      if (e.target === el) {
        if (!_state.isGenerating) close();
        return;
      }
      var closeBtn = e.target.closest('[data-aigen-close]');
      if (closeBtn) { close(); return; }
      var chip = e.target.closest('[data-aigen-model-chip]');
      if (chip && typeof global.openSlmModelManager === 'function') {
        global.openSlmModelManager({ onClose: _refreshModelChip, onModelChanged: _refreshModelChip });
        return;
      }
      var modeBtn = e.target.closest('[data-aigen-mode]');
      if (modeBtn && !_state.isGenerating) {
        _readFormValues();
        _state.mode = modeBtn.getAttribute('data-aigen-mode') || 'full';
        _state.lastNormalized = null;
        _overlay.querySelector('[data-aigen-preview-wrap]').classList.remove('visible');
        _renderModes();
        _renderFields();
        _renderButtons();
        return;
      }
      var depthBtn = e.target.closest('[data-aigen-depth]');
      if (depthBtn && !_state.isGenerating) {
        _state.depth = depthBtn.getAttribute('data-aigen-depth') || 'full';
        _renderDepths();
        return;
      }
      if (e.target.closest('[data-aigen-generate]')) { _handleGenerate(); return; }
      if (e.target.closest('[data-aigen-stop]')) {
        if (_state.abortController) {
          _state.abortController.abort();
        } else if (global.SlmService && global.SlmService.abort) {
          global.SlmService.abort();
        }
        return;
      }
      if (e.target.closest('[data-aigen-append]')) { _handleApply('append'); return; }
      if (e.target.closest('[data-aigen-replace]')) { _handleApply('replace'); return; }
    });

    el.addEventListener('change', function (e) {
      if (e.target && e.target.hasAttribute('data-aigen-use-ctx')) {
        _state.useContext = !!e.target.checked;
        _renderContextBar();
      } else if (e.target && e.target.hasAttribute('data-aigen-field')) {
        _readFormValues();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _overlay && _overlay.classList.contains('visible') && !_state.isGenerating) {
        close();
      }
    });

    document.body.appendChild(el);
    _overlay = el;
    if (global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      var warnHost = el.querySelector('[data-aigen-warn-host]');
      if (warnHost) {
        global.AiWarningBanner.mount(warnHost, { taskId: 'structured-generator' });
      }
    }
    return el;
  }

  function _renderModes() {
    if (!_overlay || !_config) return;
    var wrap = _overlay.querySelector('[data-aigen-modes]');
    if (!wrap) return;
    var modes = _config.modes || [{ id: 'full', label: _t('aiGenModalFull', 'Full') }];
    wrap.style.display = (!_config.lockMode && modes.length > 1) ? 'inline-flex' : 'none';
    wrap.innerHTML = modes.map(function (m) {
      var cls = m.id === _state.mode ? ' active' : '';
      return '<button type="button" class="cmt-aigen-seg-btn' + cls + '" data-aigen-mode="' + _esc(m.id) + '">' + _esc(m.label) + '</button>';
    }).join('');
  }

  function _renderDepths() {
    if (!_overlay || !_config) return;
    var wrap = _overlay.querySelector('[data-aigen-depths]');
    if (!wrap) return;
    wrap.style.display = _config.depthToggle === false ? 'none' : 'inline-flex';
    wrap.querySelectorAll('[data-aigen-depth]').forEach(function (btn) {
      var isAct = btn.getAttribute('data-aigen-depth') === _state.depth;
      btn.classList.toggle('depth-active', isAct);
    });
  }

  function open(config) {
    if (!config) return;
    _config = config;
    _state = {
      mode: config.initialMode || (config.modes && config.modes[0] && config.modes[0].id) || 'full',
      depth: config.initialDepth || 'full',
      useContext: config.useContext !== false,
      values: Object.assign({}, config.initialValues || {}),
      isGenerating: false,
      lastNormalized: null
    };
    _ensureOverlay();
    var titleEl = _overlay.querySelector('[data-aigen-title]');
    if (titleEl) titleEl.textContent = config.title || 'AI Generator';
    _overlay.querySelector('[data-aigen-preview-wrap]').classList.remove('visible');
    _setStatus(_t('aiGenModalReady', 'Configure options and click Generate.'));
    _refreshModelChip();
    _renderModes();
    _renderDepths();
    _renderContextBar();
    _renderFields();
    _renderButtons();

    if (_statusUnsub) {
      try { _statusUnsub(); } catch (_) {}
      _statusUnsub = null;
    }
    if (global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
      _statusUnsub = global.SlmService.onStatusChange(function () {
        _refreshModelChip();
      });
    }

    _overlay.classList.add('visible');
  }

  function close() {
    if (!_overlay) return;
    if (_state.isGenerating && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
      _state.isGenerating = false;
    }
    if (_statusUnsub) {
      try { _statusUnsub(); } catch (_) {}
      _statusUnsub = null;
    }
    _overlay.classList.remove('visible');
  }

  global.AiGeneratorModal = {
    open: open,
    close: close
  };
})(typeof window !== 'undefined' ? window : this);
