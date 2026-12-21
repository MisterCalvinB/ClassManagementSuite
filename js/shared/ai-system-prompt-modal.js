/**
 * js/shared/ai-system-prompt-modal.js
 * Light Neobrutalist modal to create, edit, duplicate, delete, and activate
 * named custom system prompts stored in user/ai-studio-config.json via SlmService.
 */
(function (global) {
  'use strict';

  var _overlay = null;
  var _toolId = 'global';
  var _onChange = null;
  var _cfg = null;
  var _editingId = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v = global.i18n.t(key);
      if (v && v !== key) return v;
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

  function _injectStyles() {
    if (document.getElementById('cmt-sys-mgr-styles')) return;
    var s = document.createElement('style');
    s.id = 'cmt-sys-mgr-styles';
    s.textContent = [
      '#cmt-sys-mgr-overlay { position:fixed; inset:0; z-index:101000; background:rgba(20,20,20,0.48); display:none; align-items:center; justify-content:center; padding:16px; }',
      '#cmt-sys-mgr-overlay.visible { display:flex; }',
      '#cmt-sys-mgr-modal { width:min(640px,96vw); max-height:88vh; background:#f5f5f0; border:2px solid #333333; border-radius:10px; box-shadow:5px 5px 0 #555555; display:flex; flex-direction:column; overflow:hidden; font-family:"Lexend","Segoe UI",sans-serif; color:#1e1e1e; }',
      '.csm-head { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:11px 14px; background:#ffffff; border-bottom:2px solid #333333; font-weight:800; font-size:0.95rem; }',
      '.csm-body { padding:12px 14px; display:flex; flex-direction:column; gap:10px; overflow-y:auto; }',
      '.csm-toolbar { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }',
      '.csm-editor { display:none; flex-direction:column; gap:8px; padding:10px 12px; background:#ffffff; border:2px solid #333333; border-radius:8px; box-shadow:2px 2px 0 #555555; }',
      '.csm-editor.visible { display:flex; }',
      '.csm-input, .csm-textarea { width:100%; box-sizing:border-box; padding:7px 9px; border:1.5px solid #333333; border-radius:6px; font-family:inherit; font-size:0.82rem; background:#fafaf7; color:#1e1e1e; }',
      '.csm-input:focus, .csm-textarea:focus { outline:none; background:#ffffff; border-color:#5b8fcc; }',
      '.csm-list { display:flex; flex-direction:column; gap:8px; }',
      '.csm-item { display:flex; flex-direction:column; gap:6px; padding:10px 12px; background:#ffffff; border:2px solid #333333; border-radius:8px; box-shadow:2px 2px 0 #555555; }',
      '.csm-item.is-active { background:#fef9c3; }',
      '.csm-item-top { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }',
      '.csm-item-title { font-weight:800; font-size:0.85rem; }',
      '.csm-badge { font-size:0.68rem; font-weight:800; padding:2px 6px; border:1.5px solid #333333; border-radius:4px; background:#6abf8e; color:#1e1e1e; }',
      '.csm-item-preview { font-size:0.76rem; color:#444444; line-height:1.4; white-space:pre-wrap; word-break:break-word; max-height:64px; overflow:hidden; }',
      '.csm-btn { display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border:1.5px solid #333333; border-radius:6px; box-shadow:2px 2px 0 #555555; background:#ffffff; color:#1e1e1e; font-family:inherit; font-size:0.74rem; font-weight:800; cursor:pointer; }',
      '.csm-btn:hover { background:#e2c96e; }',
      '.csm-btn-primary { background:#e2c96e; }',
      '.csm-btn-green { background:#6abf8e; }',
      '.csm-btn-danger:hover { background:#f2dede; }',
      '.csm-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }'
    ].join('\n');
    document.head.appendChild(s);
  }

  function _getActiveIdForScope() {
    if (!_cfg) return '';
    if (_toolId && _toolId !== 'global' && _cfg.toolActiveSystemPromptIds && _cfg.toolActiveSystemPromptIds[_toolId]) {
      return _cfg.toolActiveSystemPromptIds[_toolId];
    }
    return _cfg.activeSystemPromptId || '';
  }

  async function _saveCfg() {
    if (global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
      _cfg = await global.SlmService.saveStudioConfig(_cfg);
    }
    if (typeof _onChange === 'function') _onChange(_cfg);
  }

  function _renderList() {
    if (!_overlay) return;
    var listEl = _overlay.querySelector('#csm-list');
    if (!listEl) return;
    var items = (_cfg && Array.isArray(_cfg.systemPrompts)) ? _cfg.systemPrompts : [];
    var activeId = _getActiveIdForScope();
    if (items.length === 0) {
      listEl.innerHTML = '<div style="padding:14px;text-align:center;color:#555;font-size:0.82rem;font-weight:600;">' + _esc(_t('aisSysMgrEmpty', 'No saved system prompts yet. Click New to create one.')) + '</div>';
      return;
    }
    listEl.innerHTML = items.map(function (sp) {
      var isActive = sp.id === activeId;
      return (
        '<div class="csm-item' + (isActive ? ' is-active' : '') + '" data-sp-id="' + _esc(sp.id) + '">' +
          '<div class="csm-item-top">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="csm-item-title">' + _esc(sp.name || 'Untitled') + '</span>' +
              (isActive ? '<span class="csm-badge">' + _esc(_t('aisSysMgrActiveBadge', 'Active')) + '</span>' : '') +
            '</div>' +
            '<div class="csm-actions">' +
              '<button type="button" class="csm-btn ' + (isActive ? '' : 'csm-btn-green') + '" data-csm-use="' + _esc(sp.id) + '">' + _esc(_t('aisSysMgrUseBtn', 'Use')) + '</button>' +
              '<button type="button" class="csm-btn" data-csm-edit="' + _esc(sp.id) + '">' + _esc(_t('aisEditBtn', 'Edit')) + '</button>' +
              '<button type="button" class="csm-btn" data-csm-dup="' + _esc(sp.id) + '">' + _esc(_t('aisSysMgrDuplicateBtn', 'Duplicate')) + '</button>' +
              '<button type="button" class="csm-btn csm-btn-danger" data-csm-del="' + _esc(sp.id) + '">' + _esc(_t('aisDeleteBtn', 'Delete')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="csm-item-preview">' + _esc(sp.prompt || '') + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function _openEditor(spId) {
    if (!_overlay) return;
    var ed = _overlay.querySelector('#csm-editor');
    var nameIn = _overlay.querySelector('#csm-name-input');
    var promptIn = _overlay.querySelector('#csm-prompt-input');
    _editingId = spId || null;
    if (spId) {
      var found = (_cfg.systemPrompts || []).find(function (p) { return p.id === spId; });
      if (found) {
        nameIn.value = found.name || '';
        promptIn.value = found.prompt || '';
      }
    } else {
      nameIn.value = '';
      promptIn.value = '';
    }
    ed.classList.add('visible');
    nameIn.focus();
  }

  function _closeEditor() {
    if (!_overlay) return;
    _overlay.querySelector('#csm-editor').classList.remove('visible');
    _editingId = null;
  }

  function _resolveIcon(name) {
    var path = (typeof location !== 'undefined' && location.pathname) ? location.pathname : '';
    var prefix = /\/pages\//i.test(path) ? '../assets/icons/' : 'assets/icons/';
    return prefix + name;
  }

  function _ensureModal() {
    if (_overlay && document.body.contains(_overlay)) return _overlay;
    _injectStyles();
    var ov = document.createElement('div');
    ov.id = 'cmt-sys-mgr-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = [
      '<div id="cmt-sys-mgr-modal">',
      '  <div class="csm-head">',
      '    <span>' + _esc(_t('aisSysMgrTitle', 'Manage System Prompts')) + '</span>',
      '    <button type="button" class="csm-btn csm-btn-danger" id="csm-close-btn" aria-label="' + _esc(_t('btnClose', 'Close')) + '"><img src="' + _esc(_resolveIcon('close.svg')) + '" style="width:12px;height:12px;" alt="" /></button>',
      '  </div>',
      '  <div class="csm-body">',
      '    <div class="csm-toolbar">',
      '      <select id="csm-scope-select" class="csm-input" style="width:auto;font-weight:700;">',
      '        <option value="global">' + _esc(_t('aisScopeGlobal', 'Global Default (All Tools)')) + '</option>',
      '        <option value="board">' + _esc(_t('aisScopeBoardOverride', 'Board Override')) + '</option>',
      '        <option value="document-editor">' + _esc(_t('aisScopeDocEditorOverride', 'Document Editor Override')) + '</option>',
      '        <option value="participation-tracker">' + _esc(_t('toolParticipationTracker', 'Participation Tracker')) + '</option>',
      '        <option value="grade-sheet">' + _esc(_t('toolGradeSheet', 'Grade Sheet')) + '</option>',
      '        <option value="lesson-creator">' + _esc(_t('toolLessonCreator', 'Lesson Creator')) + '</option>',
      '        <option value="test-creator">' + _esc(_t('toolTestCreator', 'Test Creator')) + '</option>',
      '        <option value="reference-builder">' + _esc(_t('toolReferenceBuilder', 'Reference Builder')) + '</option>',
      '        <option value="ai-studio">' + _esc(_t('aisTitle', 'AI Studio')) + '</option>',
      '      </select>',
      '      <div class="csm-actions">',
      '        <button type="button" class="csm-btn" id="csm-clear-active-btn">' + _esc(_t('aisSysMgrNone', 'None (Default)')) + '</button>',
      '        <button type="button" class="csm-btn csm-btn-primary" id="csm-new-btn"><img src="' + _esc(_resolveIcon('plus.svg')) + '" style="width:12px;height:12px;" alt="" /><span>' + _esc(_t('aisSysMgrNewBtn', 'New')) + '</span></button>',
      '      </div>',
      '    </div>',
      '    <div class="csm-editor" id="csm-editor">',
      '      <input type="text" id="csm-name-input" class="csm-input" placeholder="' + _esc(_t('aisSysMgrNamePlaceholder', 'System prompt name…')) + '" />',
      '      <textarea id="csm-prompt-input" class="csm-textarea" rows="4" placeholder="' + _esc(_t('bcAiCustomiseSysPromptPlaceholder', 'Optional instructions sent as the system prompt…')) + '"></textarea>',
      '      <div class="csm-actions" style="justify-content:flex-end;">',
      '        <button type="button" class="csm-btn" id="csm-cancel-btn">' + _esc(_t('aisCancelBtn', 'Cancel')) + '</button>',
      '        <button type="button" class="csm-btn csm-btn-green" id="csm-save-btn">' + _esc(_t('aisSaveBtn', 'Save')) + '</button>',
      '      </div>',
      '    </div>',
      '    <div class="csm-list" id="csm-list"></div>',
      '  </div>',
      '</div>'
    ].join('\n');
    document.body.appendChild(ov);
    _overlay = ov;

    ov.addEventListener('click', function (e) {
      if (e.target === ov) closeSystemPromptManager();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _overlay && _overlay.classList.contains('visible')) {
        closeSystemPromptManager();
      }
    });
    ov.querySelector('#csm-close-btn').addEventListener('click', closeSystemPromptManager);
    ov.querySelector('#csm-new-btn').addEventListener('click', function () { _openEditor(null); });
    ov.querySelector('#csm-cancel-btn').addEventListener('click', _closeEditor);
    ov.querySelector('#csm-scope-select').addEventListener('change', function () {
      _toolId = this.value || 'global';
      _renderList();
    });
    ov.querySelector('#csm-clear-active-btn').addEventListener('click', async function () {
      if (_toolId && _toolId !== 'global') {
        if (_cfg.toolActiveSystemPromptIds) delete _cfg.toolActiveSystemPromptIds[_toolId];
        if (_cfg.toolOverrides && _cfg.toolOverrides[_toolId]) _cfg.toolOverrides[_toolId].systemPrompt = '';
      } else {
        _cfg.activeSystemPromptId = '';
        _cfg.systemPrompt = '';
      }
      await _saveCfg();
      _renderList();
    });

    ov.querySelector('#csm-save-btn').addEventListener('click', async function () {
      var name = ov.querySelector('#csm-name-input').value.trim() || 'Custom Prompt';
      var prompt = ov.querySelector('#csm-prompt-input').value.trim();
      if (!prompt) {
        if (typeof global.showToast === 'function') {
          global.showToast(_t('aisSysMgrEmptyPrompt', 'Please enter a system prompt before saving.'), true);
        }
        return;
      }
      _cfg.systemPrompts = Array.isArray(_cfg.systemPrompts) ? _cfg.systemPrompts : [];
      if (_editingId) {
        var idx = _cfg.systemPrompts.findIndex(function (p) { return p.id === _editingId; });
        if (idx !== -1) _cfg.systemPrompts[idx] = { id: _editingId, name: name, prompt: prompt };
      } else {
        var newId = 'sys-' + Date.now().toString(36);
        _cfg.systemPrompts.unshift({ id: newId, name: name, prompt: prompt });
        if (_toolId && _toolId !== 'global') {
          _cfg.toolActiveSystemPromptIds = _cfg.toolActiveSystemPromptIds || {};
          _cfg.toolActiveSystemPromptIds[_toolId] = newId;
        } else {
          _cfg.activeSystemPromptId = newId;
        }
      }
      await _saveCfg();
      _closeEditor();
      _renderList();
    });

    ov.querySelector('#csm-list').addEventListener('click', async function (e) {
      var useBtn = e.target.closest('[data-csm-use]');
      if (useBtn) {
        var uid = useBtn.getAttribute('data-csm-use');
        if (_toolId && _toolId !== 'global') {
          _cfg.toolActiveSystemPromptIds = _cfg.toolActiveSystemPromptIds || {};
          _cfg.toolActiveSystemPromptIds[_toolId] = uid;
        } else {
          _cfg.activeSystemPromptId = uid;
        }
        await _saveCfg();
        _renderList();
        return;
      }
      var editBtn = e.target.closest('[data-csm-edit]');
      if (editBtn) {
        _openEditor(editBtn.getAttribute('data-csm-edit'));
        return;
      }
      var dupBtn = e.target.closest('[data-csm-dup]');
      if (dupBtn) {
        var did = dupBtn.getAttribute('data-csm-dup');
        var src = (_cfg.systemPrompts || []).find(function (p) { return p.id === did; });
        if (src) {
          _cfg.systemPrompts.unshift({
            id: 'sys-' + Date.now().toString(36),
            name: (src.name || 'Prompt') + ' (Copy)',
            prompt: src.prompt || ''
          });
          await _saveCfg();
          _renderList();
        }
        return;
      }
      var delBtn = e.target.closest('[data-csm-del]');
      if (delBtn) {
        var delId = delBtn.getAttribute('data-csm-del');
        if (typeof global.showConfirm === 'function') {
          var ok = await global.showConfirm(_t('aisSysMgrConfirmDelete', 'Delete this system prompt?'));
          if (!ok) return;
        }
        _cfg.systemPrompts = (_cfg.systemPrompts || []).filter(function (p) { return p.id !== delId; });
        if (_cfg.activeSystemPromptId === delId) _cfg.activeSystemPromptId = '';
        if (_cfg.toolActiveSystemPromptIds) {
          Object.keys(_cfg.toolActiveSystemPromptIds).forEach(function (k) {
            if (_cfg.toolActiveSystemPromptIds[k] === delId) delete _cfg.toolActiveSystemPromptIds[k];
          });
        }
        await _saveCfg();
        _renderList();
      }
    });

    return ov;
  }

  async function openSystemPromptManager(options) {
    options = options || {};
    _toolId = options.toolId || 'global';
    _onChange = typeof options.onChange === 'function' ? options.onChange : null;
    var ov = _ensureModal();
    if (global.SlmService && typeof global.SlmService.getStudioConfig === 'function') {
      _cfg = await global.SlmService.getStudioConfig(true);
    } else {
      _cfg = { systemPrompts: [], activeSystemPromptId: '', toolActiveSystemPromptIds: {} };
    }
    var scopeSel = ov.querySelector('#csm-scope-select');
    if (scopeSel) scopeSel.value = _toolId;
    _closeEditor();
    _renderList();
    ov.classList.add('visible');
  }

  function closeSystemPromptManager() {
    if (_overlay) _overlay.classList.remove('visible');
  }

  global.openSystemPromptManager = openSystemPromptManager;
  global.closeSystemPromptManager = closeSystemPromptManager;
})(typeof window !== 'undefined' ? window : this);
