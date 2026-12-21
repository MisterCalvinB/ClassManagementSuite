/**
 * js/pages/ai-studio-pills.js
 * Customizable quick-modifier pills for the AI Studio "Compose Prompt" box.
 */
(function (global) {
  'use strict';

  var DEFAULT_PILLS = [
    { id: 'pill-no-md', label: 'No markdown', text: 'Use plain text only with no markdown formatting.' },
    { id: 'pill-comma', label: 'Comma-separated', text: 'Output as a comma-separated list only.' },
    { id: 'pill-bullets', label: 'Bullet list', text: 'Format the answer as concise bullet points.' },
    { id: 'pill-b1', label: 'Simple English', text: 'Use clear, simple CEFR B1-level language.' }
  ];

  var _editingPillId = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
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

  function _getPills() {
    var app = global.AiStudioApp;
    var cfg = app && typeof app.getConfig === 'function' ? app.getConfig() : null;
    if (cfg && Array.isArray(cfg.promptPills)) return cfg.promptPills;
    return DEFAULT_PILLS;
  }

  function _savePills(nextPills) {
    var app = global.AiStudioApp;
    if (!app || typeof app.getConfig !== 'function' || typeof app.saveConfig !== 'function') return Promise.resolve();
    var cfg = app.getConfig();
    cfg.promptPills = nextPills;
    return app.saveConfig();
  }

  function _syncActiveStates() {
    var qIn = document.getElementById('ais-question-input');
    var val = qIn ? qIn.value : '';
    var bar = document.getElementById('ais-prompt-pills-bar');
    if (!bar) return;
    var pills = _getPills();
    var map = {};
    for (var i = 0; i < pills.length; i++) map[pills[i].id] = pills[i].text;
    var btns = bar.querySelectorAll('.ais-prompt-pill[data-pill-id]');
    for (var j = 0; j < btns.length; j++) {
      var id = btns[j].getAttribute('data-pill-id');
      var txt = map[id] || '';
      btns[j].classList.toggle('active', Boolean(txt && val.indexOf(txt) !== -1));
    }
  }

  function render() {
    var bar = document.getElementById('ais-prompt-pills-bar');
    if (!bar) return;
    var pills = _getPills();
    var qIn = document.getElementById('ais-question-input');
    var currentVal = qIn ? qIn.value : '';

    var html = pills.map(function (p) {
      var isActive = Boolean(p.text && currentVal.indexOf(p.text) !== -1);
      return '<button type="button" class="ais-prompt-pill' + (isActive ? ' active' : '') + '" data-pill-id="' + _esc(p.id) + '" title="' + _esc(p.text) + '">' +
        _esc(p.label) +
      '</button>';
    });

    var customTitle = _esc(_t('aisPillsCustomizeBtn', 'Customize'));
    html.push(
      '<button type="button" id="ais-customize-pills-btn" class="ais-mini-btn" title="' + customTitle + '">' +
        '<img src="../assets/icons/edit.svg" width="11" height="11" alt="" />' +
        '<span>' + customTitle + '</span>' +
      '</button>'
    );
    bar.innerHTML = html.join('');
    _renderEditorList();
  }

  function _renderEditorList() {
    var listEl = document.getElementById('ais-pills-editor-list');
    if (!listEl) return;
    var pills = _getPills();
    if (!pills.length) {
      listEl.innerHTML = '<div style="font-size:0.74rem;color:#666;padding:2px 0;">' +
        _esc(_t('aisPillsEmpty', 'No pills yet. Add one above.')) + '</div>';
      return;
    }
    var editLbl = _esc(_t('aisEditBtn', 'Edit'));
    var delLbl = _esc(_t('aisDeleteBtn', 'Delete'));
    listEl.innerHTML = pills.map(function (p) {
      return '<div class="ais-pill-edit-row">' +
        '<span class="ais-pill-edit-label">' + _esc(p.label) + '</span>' +
        '<span class="ais-pill-edit-text" title="' + _esc(p.text) + '">' + _esc(p.text) + '</span>' +
        '<span class="ais-preset-actions">' +
          '<button type="button" class="ais-mini-btn" data-edit-pill="' + _esc(p.id) + '" title="' + editLbl + '"><img src="../assets/icons/edit.svg" width="11" height="11" alt="" /></button>' +
          '<button type="button" class="ais-mini-btn danger" data-del-pill="' + _esc(p.id) + '" title="' + delLbl + '"><img src="../assets/icons/close.svg" width="11" height="11" alt="" /></button>' +
        '</span>' +
      '</div>';
    }).join('');
  }

  function togglePill(pillId) {
    var pills = _getPills();
    var pill = pills.find(function (p) { return p.id === pillId; });
    if (!pill || !pill.text) return;
    var qIn = document.getElementById('ais-question-input');
    if (!qIn) return;
    var val = qIn.value;
    var idx = val.indexOf(pill.text);
    if (idx !== -1) {
      var before = val.slice(0, idx).replace(/[ \t]+$/, '');
      var after = val.slice(idx + pill.text.length).replace(/^[ \t]+/, '');
      if (before.endsWith('\n') && after.startsWith('\n')) after = after.slice(1);
      qIn.value = (before && after) ? (before + (before.endsWith('\n') || after.startsWith('\n') ? '' : ' ') + after) : (before + after);
    } else {
      var trimmed = val.replace(/[ \t]+$/, '');
      if (!trimmed) {
        qIn.value = pill.text;
      } else if (trimmed.endsWith('\n')) {
        qIn.value = trimmed + pill.text;
      } else {
        qIn.value = trimmed + '\n' + pill.text;
      }
    }
    _syncActiveStates();
    if (global.AiStudioApp && typeof global.AiStudioApp.updateInputWordCount === 'function') {
      global.AiStudioApp.updateInputWordCount();
    }
    qIn.focus();
  }

  function _openEditor(forceOpen) {
    var ed = document.getElementById('ais-pills-editor');
    if (!ed) return;
    var next = forceOpen !== undefined ? Boolean(forceOpen) : !ed.classList.contains('visible');
    ed.classList.toggle('visible', next);
    if (next) _renderEditorList();
  }

  function _resetForm() {
    _editingPillId = null;
    var lblIn = document.getElementById('ais-pill-label-input');
    var txtIn = document.getElementById('ais-pill-text-input');
    if (lblIn) lblIn.value = '';
    if (txtIn) txtIn.value = '';
  }

  function init() {
    render();
    var bar = document.getElementById('ais-prompt-pills-bar');
    if (bar) {
      bar.addEventListener('click', function (e) {
        if (e.target.closest('#ais-customize-pills-btn')) {
          _openEditor();
          return;
        }
        var pillBtn = e.target.closest('.ais-prompt-pill[data-pill-id]');
        if (pillBtn) {
          togglePill(pillBtn.getAttribute('data-pill-id'));
        }
      });
    }

    var qIn = document.getElementById('ais-question-input');
    if (qIn) {
      qIn.addEventListener('input', _syncActiveStates);
    }

    var saveBtn = document.getElementById('ais-pill-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function () {
        var lblIn = document.getElementById('ais-pill-label-input');
        var txtIn = document.getElementById('ais-pill-text-input');
        var label = lblIn ? lblIn.value.trim() : '';
        var text = txtIn ? txtIn.value.trim() : '';
        if (!label || !text) {
          if (typeof global.showToast === 'function') {
            global.showToast(_t('aisPillValidation', 'Enter both a pill label and text to insert.'), true);
          }
          return;
        }
        var next = _getPills().slice();
        if (_editingPillId) {
          var idx = next.findIndex(function (p) { return p.id === _editingPillId; });
          if (idx !== -1) next[idx] = { id: _editingPillId, label: label, text: text };
        } else {
          next.push({ id: 'pill-' + Date.now().toString(36), label: label, text: text });
        }
        await _savePills(next);
        _resetForm();
        render();
      });
    }

    var cancelBtn = document.getElementById('ais-pill-cancel-btn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        _resetForm();
        _openEditor(false);
      });
    }

    var resetBtn = document.getElementById('ais-pill-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', async function () {
        await _savePills(DEFAULT_PILLS.map(function (p) { return Object.assign({}, p); }));
        _resetForm();
        render();
      });
    }

    var listEl = document.getElementById('ais-pills-editor-list');
    if (listEl) {
      listEl.addEventListener('click', async function (e) {
        var editBtn = e.target.closest('[data-edit-pill]');
        if (editBtn) {
          var id = editBtn.getAttribute('data-edit-pill');
          var found = _getPills().find(function (p) { return p.id === id; });
          if (found) {
            _editingPillId = found.id;
            var lblIn = document.getElementById('ais-pill-label-input');
            var txtIn = document.getElementById('ais-pill-text-input');
            if (lblIn) lblIn.value = found.label;
            if (txtIn) txtIn.value = found.text;
            if (lblIn) lblIn.focus();
          }
          return;
        }
        var delBtn = e.target.closest('[data-del-pill]');
        if (delBtn) {
          var delId = delBtn.getAttribute('data-del-pill');
          var next = _getPills().filter(function (p) { return p.id !== delId; });
          if (_editingPillId === delId) _resetForm();
          await _savePills(next);
          render();
        }
      });
    }
  }

  global.AiStudioPills = {
    init: init,
    render: render,
    syncActiveStates: _syncActiveStates
  };
})(typeof window !== 'undefined' ? window : this);
