/**
 * js/shared/ai-studio-popover.js
 * Unified, Light Neobrutalist in-page AI Studio popover component.
 * Shared by Board, Document Editor, and any future tools via a small adapter object.
 */
(function (global) {
  'use strict';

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

  function _escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _formatAnswerHtml(rawText) {
    var escaped = _escapeHtml(String(rawText || '').trim());
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    escaped = escaped.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g, '$1<i>$2</i>');
    return escaped.replace(/\r?\n/g, '<br>');
  }

  function _ensureStyles() {
    if (document.getElementById('cmt-ai-popover-styles')) return;
    var style = document.createElement('style');
    style.id = 'cmt-ai-popover-styles';
    style.textContent = [
      '.cmt-ai-popover {',
      '  position: fixed; z-index: 10050; width: 420px; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px);',
      '  background: #f5f5f0; border: 2px solid #333333; border-radius: 10px; box-shadow: 4px 4px 0 #555555;',
      '  font-family: "Lexend", "Segoe UI", sans-serif; color: #1e1e1e; display: none; flex-direction: column;',
      '  overflow-y: auto; overflow-x: hidden;',
      '}',
      '.cmt-ai-popover.visible { display: flex; }',
      '.cai-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 12px; background: #ffffff; border-bottom: 2px solid #333333; }',
      '.cai-title-wrap { display: flex; align-items: center; gap: 7px; font-weight: 800; font-size: 0.9rem; }',
      '.cai-title-icon { width: 24px; height: 24px; background: #e2c96e; border: 1.5px solid #333333; border-radius: 6px; box-shadow: 1.5px 1.5px 0 #555555; display: inline-flex; align-items: center; justify-content: center; }',
      '.cai-title-icon img { width: 14px; height: 14px; }',
      '.cai-model-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; font-size: 0.7rem; font-weight: 700; background: #eaeae4; color: #1e1e1e; border: 1.5px solid #333333; border-radius: 4px; box-shadow: 1.5px 1.5px 0 #555555; cursor: pointer; font-family: inherit; }',
      '.cai-model-chip:hover { background: #e2c96e; }',
      '.cai-icon-btn, .cai-close-btn { width: 26px; height: 26px; background: #ffffff; border: 1.5px solid #333333; border-radius: 6px; box-shadow: 1.5px 1.5px 0 #555555; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }',
      '.cai-icon-btn:hover, .cai-icon-btn.active { background: #e2c96e; }',
      '.cai-icon-btn.is-recording { background: #c96b6b; border-color: #111111; }',
      '.cai-icon-btn.is-recording img { filter: brightness(0) invert(1); }',
      '.cai-close-btn:hover { background: #f2dede; }',
      '.cai-prompt-editor { display: none; flex-direction: column; gap: 8px; padding: 10px 12px; background: #efefe9; border-bottom: 1.5px solid #333333; }',
      '.cai-prompt-editor.visible { display: flex; }',
      '.cai-pe-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
      '.cai-pe-label { font-size: 0.7rem; font-weight: 700; color: #444444; }',
      '.cai-pe-select { padding: 3px 6px; border: 1.5px solid #333333; border-radius: 5px; background: #ffffff; font-family: inherit; font-size: 0.7rem; font-weight: 700; color: #1e1e1e; }',
      '.cai-pe-textarea { width: 100%; box-sizing: border-box; padding: 6px 8px; background: #ffffff; border: 1.5px solid #333333; border-radius: 6px; font-family: inherit; font-size: 0.74rem; line-height: 1.35; color: #1e1e1e; resize: vertical; min-height: 44px; max-height: 96px; }',
      '.cai-pe-textarea:focus { outline: none; border-color: #5b8fcc; }',
      '.cai-context-bar { display: none; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 12px; background: #eaeae4; border-bottom: 1.5px solid #333333; font-size: 0.72rem; }',
      '.cai-context-pills { display: flex; flex-wrap: wrap; gap: 4px; flex: 1; min-width: 0; }',
      '.cai-ctx-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; background: #ffffff; border: 1.5px solid #333333; border-radius: 4px; font-size: 0.7rem; font-weight: 700; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cai-ctx-pill.is-note { background: #fef9c3; }',
      '.cai-ctx-clear { background: #ffffff; border: 1.5px solid #333333; border-radius: 4px; padding: 2px 6px; font-size: 0.68rem; font-weight: 700; cursor: pointer; font-family: inherit; }',
      '.cai-ctx-clear:hover { background: #f2dede; }',
      '.cai-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }',
      '.cai-group-tabs { display: flex; flex-wrap: wrap; gap: 4px; }',
      '.cai-group-tab { padding: 2px 7px; background: #f5f5f0; border: 1.5px solid #333333; border-radius: 4px; font-family: inherit; font-size: 0.66rem; font-weight: 700; color: #555555; cursor: pointer; }',
      '.cai-group-tab:hover { background: #e2c96e; color: #1e1e1e; }',
      '.cai-group-tab.active { background: #e2c96e; color: #1e1e1e; box-shadow: 1.5px 1.5px 0 #555555; }',
      '.cai-quick-prompts { display: flex; flex-wrap: wrap; gap: 5px; }',
      '.cai-quick-pill { padding: 3px 8px; background: #ffffff; border: 1.5px solid #333333; border-radius: 4px; box-shadow: 1.5px 1.5px 0 #555555; font-family: inherit; font-size: 0.7rem; font-weight: 700; color: #1e1e1e; cursor: pointer; }',
      '.cai-quick-pill:hover { background: #e2c96e; }',
      '.cai-quick-pill.is-custom { background: #eef6ff; }',
      '.cai-quick-pill.is-custom:hover { background: #e2c96e; }',
      '.cai-length-toggle { display: inline-flex; border: 1.5px solid #333333; border-radius: 5px; overflow: hidden; background: #ffffff; }',
      '.cai-length-btn { padding: 3px 8px; border: none; background: transparent; font-family: inherit; font-size: 0.68rem; font-weight: 700; color: #1e1e1e; cursor: pointer; }',
      '.cai-length-btn + .cai-length-btn { border-left: 1.5px solid #333333; }',
      '.cai-length-btn.active { background: #6abf8e; }',
      '.cai-word-limit { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; background: #ffffff; border: 1.5px solid #333333; border-radius: 5px; font-size: 0.68rem; font-weight: 700; color: #1e1e1e; user-select: none; cursor: pointer; }',
      '.cai-word-limit input[type="checkbox"] { margin: 0; cursor: pointer; accent-color: #6abf8e; }',
      '.cai-word-limit-num { width: 42px; padding: 1px 3px; border: 1.5px solid #333333; border-radius: 4px; font-family: inherit; font-size: 0.68rem; font-weight: 700; text-align: center; background: #f5f5f0; color: #1e1e1e; }',
      '.cai-textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; background: #ffffff; border: 2px solid #333333; border-radius: 6px; font-family: inherit; font-size: 0.82rem; line-height: 1.4; color: #1e1e1e; resize: vertical; min-height: 54px; max-height: 130px; }',
      '.cai-textarea:focus { outline: none; box-shadow: 2px 2px 0 #5b8fcc; }',
      '.cai-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
      '.cai-status-text { font-size: 0.72rem; font-weight: 600; color: #555555; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cai-btn { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555; font-family: inherit; font-size: 0.76rem; font-weight: 800; cursor: pointer; background: #ffffff; color: #1e1e1e; }',
      '.cai-btn:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 #555555; }',
      '.cai-btn:active:not(:disabled) { transform: translate(1px, 1px); box-shadow: 1px 1px 0 #555555; }',
      '.cai-btn:disabled { opacity: 0.55; cursor: not-allowed; }',
      '.cai-btn-primary { background: #e2c96e; }',
      '.cai-btn-green { background: #6abf8e; }',
      '.cai-btn-danger { background: #c96b6b; color: #ffffff; }',
      '.cai-btn-sm { padding: 4px 8px; font-size: 0.7rem; border-width: 1.5px; box-shadow: 1.5px 1.5px 0 #555555; }',
      '.cai-answer-box { display: none; flex-direction: column; border-top: 2px solid #333333; background: #ffffff; }',
      '.cai-answer-box.visible { display: flex; }',
      '.cai-answer-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; background: #eaeae4; border-bottom: 1.5px solid #333333; font-size: 0.7rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }',
      '.cai-answer-content { padding: 10px 12px; font-size: 0.82rem; line-height: 1.48; color: #1e1e1e; max-height: 220px; overflow-y: auto; word-wrap: break-word; }',
      '.cai-answer-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; padding: 7px 12px; background: #f5f5f0; border-top: 1.5px solid #333333; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function _detectListItemCap(question, linkedKey, isLong) {
    if (isLong) return 0;
    var q = String(question || '');
    var isSynAnt = linkedKey === 'synonyms' || linkedKey === 'antonyms' || /\b(synonym|synonyme|sinonim|antonym|antonyme|antonim)\w*\b/i.test(q);
    if (!isSynAnt) return 0;
    var rangeMatch = q.match(/(\d+)\s*[-–]\s*(\d+)/);
    if (rangeMatch) {
      var hi = parseInt(rangeMatch[2], 10);
      if (hi >= 1 && hi <= 20) return hi;
    }
    var countMatch = q.match(/\b(\d+)\s+(?:common\s+|courants?\s+|h[äa]ufige?\s+|comuni?\s+)?(?:synonym|synonyme|sinonim|antonym|antonyme|antonim|word|mot|wort|parol)\w*\b/i);
    if (countMatch) {
      var n = parseInt(countMatch[1], 10);
      if (n >= 1 && n <= 20) return n;
    }
    return 5;
  }

  function _trimCommaList(text, maxItems) {
    if (!maxItems || !text) return { text: text, exceeded: false };
    var raw = String(text);
    var body = raw;
    var colonNl = raw.match(/^[^\n]{1,120}:\s*\n+([\s\S]*)$/);
    if (colonNl) body = colonNl[1];
    if (!body.trim()) return { text: raw, exceeded: false };

    if (body.indexOf(',') !== -1) {
      var parts = body.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      if (parts.length > maxItems) return { text: parts.slice(0, maxItems).join(', '), exceeded: true };
      if (parts.length === maxItems && /,\s*$/.test(body)) return { text: parts.join(', '), exceeded: true };
      return { text: raw, exceeded: false };
    }
    var lines = body.split(/\r?\n/).map(function (l) { return l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim(); }).filter(Boolean);
    if (lines.length > maxItems) return { text: lines.slice(0, maxItems).join(', '), exceeded: true };
    return { text: raw, exceeded: false };
  }

  async function _copyTextToClipboard(text) {
    if (!text) return false;
    var ok = false;
    if (typeof global.Desktop !== 'undefined' && typeof global.Desktop.clipboardWriteText === 'function') {
      try { await global.Desktop.clipboardWriteText(text); ok = true; } catch (_) {}
    }
    if (!ok && global.electronApi && typeof global.electronApi.clipboardWriteText === 'function') {
      try { await global.electronApi.clipboardWriteText(text); ok = true; } catch (_) {}
    }
    if (!ok && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {}
    }
    if (!ok) {
      try {
        var tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.style.cssText = 'position:fixed;left:-9999px;opacity:0;';
        document.body.appendChild(tmp);
        tmp.focus();
        tmp.select();
        ok = document.execCommand('copy');
        tmp.remove();
      } catch (_) {}
    }
    return ok;
  }

  function create(adapter) {
    adapter = adapter || {};
    var toolId = adapter.toolId || 'generic';
    var popId = adapter.popoverId || ('cmt-ai-popover-' + toolId);

    var _popEl = null;
    var _isGenerating = false;
    var _activeRunId = 0;
    var _contextDismissed = false;
    var _activeCtx = null;
    var _lastAnswerText = '';
    var _lastSysPrompt = '';
    var _lastUserPrompt = '';
    var _answerLength = 'brief';
    var _promptEditorOpen = false;
    var _variationMode = 'balanced';
    var _questionLinkedKey = null;
    var _activeGroupTab = 'all';
    var _studioConfig = { systemPrompt: '', variationMode: 'balanced', customPresets: [], presetGroups: [], toolOverrides: {} };
    var _configLoaded = false;
    var _broadcastSeenDuringLoad = false;
    var _genStartTime = 0;
    var _timerInterval = null;
    var _lastChipModelId = '';
    var _lastOpenOptions = null;
    var _activeRequestId = null;
    var _speechListenersBound = false;
    var _warnBanner = null;

    var DEFAULT_QUICK = [
      { key: 'meaning', label: function () { return _t('boardAiQuickMeaning', 'Meaning'); }, prompt: function () { return _t('boardAiQuickMeaningPrompt', 'Give a clear, simple definition of this word:'); } },
      { key: 'explain', label: function () { return _t('boardAiQuickExplain', 'Explain'); }, prompt: function () { return _t('boardAiQuickExplainPrompt', 'Explain this concept clearly in simple terms:'); } },
      { key: 'translate', label: function () { return _t('boardAiQuickTranslate', 'Translate'); }, prompt: function () { return _t('boardAiQuickTranslatePrompt', 'Translate this clearly and note its part of speech:'); } },
      { key: 'example', label: function () { return _t('boardAiQuickExample', 'Example'); }, prompt: function () { return _t('boardAiQuickExamplePrompt', 'Write 2 short, natural example sentences that each include the target word:'); } },
      { key: 'synonyms', label: function () { return _t('boardAiQuickSynonyms', 'Synonyms'); }, prompt: function () { return _t('boardAiQuickSynonymsPrompt', 'List 4-5 common synonyms for this word:'); } },
      { key: 'antonyms', label: function () { return _t('boardAiQuickAntonyms', 'Antonyms'); }, prompt: function () { return _t('boardAiQuickAntonymsPrompt', 'List 4-5 common antonyms for this word:'); } }
    ];

    function _setAnswerLength(len) {
      _answerLength = len === 'long' ? 'long' : 'brief';
      var toggle = _el('length-toggle');
      if (toggle) {
        Array.from(toggle.querySelectorAll('.cai-length-btn')).forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-length') === _answerLength);
        });
      }
      if (_warnBanner && typeof _warnBanner.update === 'function') {
        _warnBanner.update({ taskId: _answerLength === 'long' ? 'popover-long' : 'popover-brief' });
      }
    }

    function _el(suffix) {
      return _popEl ? _popEl.querySelector('[data-cai="' + suffix + '"]') : null;
    }

    function _hasCtx() {
      return Boolean(!_contextDismissed && _activeCtx && _activeCtx.hasContext);
    }

    function _getLimitWords() {
      var chk = _el('word-limit-chk');
      var num = _el('word-limit-num');
      if (chk && chk.checked && num) {
        return Math.max(5, Math.min(500, parseInt(num.value, 10) || 30));
      }
      return 0;
    }

    function _getEffectiveSystemPrompt(limitWords) {
      var base = '';
      if (global.SlmService && typeof global.SlmService.resolveSystemPrompt === 'function') {
        base = global.SlmService.resolveSystemPrompt(toolId, _studioConfig);
      } else {
        base = (_studioConfig.systemPrompt || '').trim();
      }
      if (limitWords && base.indexOf(limitWords + ' words') === -1) {
        base = (base ? base + ' ' : '') + 'Strict limit: at most ' + limitWords + ' words.';
      }
      return base;
    }

    function _syncEditorFields() {
      var sysIn = _el('sys-prompt-input');
      var varSel = _el('variation-select');
      if (sysIn && document.activeElement !== sysIn) {
        sysIn.value = _getEffectiveSystemPrompt(_getLimitWords());
      }
      if (varSel) varSel.value = _variationMode;
    }

    var _dynamicActions = [];

    function _getQuickList() {
      if (typeof adapter.getQuickPrompts === 'function') {
        var customList = adapter.getQuickPrompts(_activeCtx, _hasCtx());
        if (Array.isArray(customList) && customList.length > 0) return customList;
      }
      return DEFAULT_QUICK;
    }

    function _renderQuickPills() {
      var wrap = _el('quick-prompts');
      var tabsWrap = _el('group-tabs');
      if (!wrap) return;
      var list = _getQuickList();
      var custom = Array.isArray(_studioConfig.customPresets) ? _studioConfig.customPresets : [];
      var scopedCustom = custom.filter(function (p) {
        return p && (!p.scope || p.scope === 'all' || p.scope === toolId);
      });
      var groups = Array.isArray(_studioConfig.presetGroups) ? _studioConfig.presetGroups : [];
      var validGroupIds = {};
      groups.forEach(function (g) { if (g && g.id) validGroupIds[g.id] = true; });
      var groupCounts = {};
      var hasUngrouped = false;
      scopedCustom.forEach(function (p) {
        if (p.groupId && validGroupIds[p.groupId]) {
          groupCounts[p.groupId] = (groupCounts[p.groupId] || 0) + 1;
        } else {
          hasUngrouped = true;
        }
      });
      var activeGroups = groups.filter(function (g) { return g && groupCounts[g.id] > 0; });

      if (tabsWrap) {
        if (activeGroups.length > 0) {
          var validTabs = { all: true };
          if (list.length > 0) validTabs.builtin = true;
          activeGroups.forEach(function (g) { validTabs[g.id] = true; });
          if (hasUngrouped) validTabs.ungrouped = true;
          if (!validTabs[_activeGroupTab]) _activeGroupTab = 'all';

          var tabHtml = [
            '<button type="button" class="cai-group-tab' + (_activeGroupTab === 'all' ? ' active' : '') + '" data-group-tab="all">' + _escapeHtml(_t('aisAllGroupsTab', 'All')) + '</button>'
          ];
          if (list.length > 0) {
            tabHtml.push('<button type="button" class="cai-group-tab' + (_activeGroupTab === 'builtin' ? ' active' : '') + '" data-group-tab="builtin">' + _escapeHtml(_t('aisBuiltInTab', 'Built-in')) + '</button>');
          }
          activeGroups.forEach(function (g) {
            tabHtml.push('<button type="button" class="cai-group-tab' + (_activeGroupTab === g.id ? ' active' : '') + '" data-group-tab="' + _escapeHtml(g.id) + '">' + _escapeHtml(g.name) + '</button>');
          });
          if (hasUngrouped) {
            tabHtml.push('<button type="button" class="cai-group-tab' + (_activeGroupTab === 'ungrouped' ? ' active' : '') + '" data-group-tab="ungrouped">' + _escapeHtml(_t('aisGroupUngrouped', 'Ungrouped')) + '</button>');
          }
          tabsWrap.innerHTML = tabHtml.join('');
          tabsWrap.style.display = 'flex';
        } else {
          _activeGroupTab = 'all';
          tabsWrap.innerHTML = '';
          tabsWrap.style.display = 'none';
        }
      }

      var html = [];
      if (_activeGroupTab === 'all' || _activeGroupTab === 'builtin') {
        list.forEach(function (q) {
          var lbl = typeof q.label === 'function' ? q.label() : (q.label || q.key);
          html.push('<button type="button" class="cai-quick-pill" data-prompt-key="' + _escapeHtml(q.key) + '">' + _escapeHtml(lbl) + '</button>');
        });
      }
      scopedCustom.forEach(function (p) {
        var pGroup = (p.groupId && validGroupIds[p.groupId]) ? p.groupId : 'ungrouped';
        if (_activeGroupTab !== 'all' && _activeGroupTab !== pGroup) return;
        html.push('<button type="button" class="cai-quick-pill is-custom" data-custom-id="' + _escapeHtml(p.id) + '">' + _escapeHtml(p.label) + '</button>');
      });
      wrap.innerHTML = html.join('');
    }

    function _renderDynamicActions() {
      var wrap = _el('dynamic-actions');
      if (!wrap) return;
      if (typeof adapter.getAnswerActions !== 'function') {
        _dynamicActions = [];
        wrap.innerHTML = '';
        return;
      }
      _dynamicActions = adapter.getAnswerActions(_activeCtx, _hasCtx()) || [];
      wrap.innerHTML = _dynamicActions.map(function (act, idx) {
        var cls = 'cai-btn cai-btn-sm' + (act.className ? (' ' + act.className) : '');
        var iconHtml = act.icon ? '<img src="' + _escapeHtml(act.icon) + '" style="width:11px;height:11px;" alt="" />' : '';
        var titleAttr = act.title ? ' title="' + _escapeHtml(act.title) + '"' : '';
        return '<button type="button" class="' + cls + '" data-dyn-idx="' + idx + '"' + titleAttr + '>' + iconHtml + '<span>' + _escapeHtml(act.label || '') + '</span></button>';
      }).join('');
    }

    function _renderContextBar() {
      var bar = _el('context-bar');
      var pillsEl = _el('context-pills');
      if (!bar || !pillsEl) return;
      if (!_hasCtx() || !Array.isArray(_activeCtx.pills) || _activeCtx.pills.length === 0) {
        bar.style.display = 'none';
        pillsEl.innerHTML = '';
        return;
      }
      pillsEl.innerHTML = _activeCtx.pills.map(function (p) {
        return '<span class="cai-ctx-pill' + (p.isNote ? ' is-note' : '') + '">' + _escapeHtml(p.label) + '</span>';
      }).join('');
      bar.style.display = 'flex';
    }

    async function _refreshModelChip() {
      var chipLabel = _el('model-chip-label');
      var statusEl = _el('status-text');
      if (!chipLabel || !global.SlmService) return;
      try {
        var st = await global.SlmService.getStatus();
        var activeId = st.activeModelId || st.activeModel;
        _lastChipModelId = activeId || '';
        var activeSpec = (st.models || []).find(function (m) { return m.id === activeId; });
        if (activeSpec) {
          var isInstalled = Boolean(activeSpec.isInstalled || activeSpec.installed);
          chipLabel.textContent = (activeSpec.name || activeSpec.id) + (isInstalled ? '' : ' (!)');
          if (!_isGenerating && statusEl) {
            if (!isInstalled) statusEl.textContent = _t('slmErrorNotInstalled', 'Model not downloaded yet — click chip above');
            else if (global.SlmService.isLoading && global.SlmService.isLoading()) statusEl.textContent = _t('slmStatusWarmingUp', 'Warming up AI model…');
            else statusEl.textContent = _t('slmStatusReady', 'AI Ready');
          }
        }
      } catch (_) {}
    }

    function _clamp() {
      if (!_popEl || !_popEl.classList.contains('visible')) return;
      var r = _popEl.getBoundingClientRect();
      var left = parseFloat(_popEl.style.left) || r.left;
      var top = parseFloat(_popEl.style.top) || r.top;
      if (left + r.width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - r.width - 12);
      if (top + r.height > window.innerHeight - 12) top = Math.max(12, window.innerHeight - r.height - 12);
      _popEl.style.left = Math.round(Math.max(12, left)) + 'px';
      _popEl.style.top = Math.round(Math.max(12, top)) + 'px';
    }

    function _startTimer() {
      _stopTimer();
      _genStartTime = performance.now();
      var timeEl = _el('answer-time');
      if (timeEl) timeEl.textContent = '0.0s';
      _timerInterval = setInterval(function () {
        if (!_isGenerating) return;
        if (timeEl) timeEl.textContent = ((performance.now() - _genStartTime) / 1000).toFixed(1) + 's';
      }, 200);
    }

    function _stopTimer() {
      if (_timerInterval) { clearInterval(_timerInterval); _timerInterval = null; }
    }

    function _setGenerating(running, statusMsg) {
      _isGenerating = !!running;
      var runBtn = _el('run-btn');
      var stopBtn = _el('stop-btn');
      var statusEl = _el('status-text');
      var actionsEl = _el('answer-actions');
      if (runBtn) runBtn.disabled = _isGenerating;
      if (stopBtn) stopBtn.style.display = _isGenerating ? 'inline-flex' : 'none';
      if (actionsEl) actionsEl.style.display = (!_isGenerating && _lastAnswerText) ? 'flex' : 'none';
      if (statusEl && statusMsg) statusEl.textContent = statusMsg;
    }

    function _getSamplingParams(isLong) {
      if (_variationMode === 'focused') return { temperature: 0.1, doSample: false, topK: 20 };
      if (_variationMode === 'creative') return { temperature: isLong ? 0.8 : 0.7, doSample: true, topK: 50 };
      return { temperature: isLong ? 0.55 : 0.4, doSample: true, topK: 40 };
    }

    function _ensureDom() {
      if (_popEl && document.body.contains(_popEl)) return _popEl;
      _ensureStyles();

      var pop = document.createElement('div');
      pop.id = popId;
      pop.className = 'cmt-ai-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', _t('boardAiAskTitle', 'Ask AI'));

      var secBtnHtml = adapter.secondaryAction
        ? '<button type="button" class="cai-btn cai-btn-sm" data-cai="secondary-btn">' + _escapeHtml(adapter.secondaryAction.label) + '</button>'
        : '';
      var priBtnHtml = adapter.primaryAction
        ? '<button type="button" class="cai-btn cai-btn-sm cai-btn-primary" data-cai="primary-btn">' +
            (adapter.primaryAction.icon ? '<img src="' + _escapeHtml(adapter.primaryAction.icon) + '" style="width:11px;height:11px;" alt="" />' : '') +
            '<span>' + _escapeHtml(adapter.primaryAction.label) + '</span></button>'
        : '';

      pop.innerHTML = [
        '<div class="cai-header">',
        '  <div class="cai-title-wrap"><span class="cai-title-icon"><img src="../assets/icons/sparkles.svg" alt="" /></span><span>' + _escapeHtml(_t('boardAiAskTitle', 'Ask AI')) + '</span></div>',
        '  <div style="display:flex;align-items:center;gap:6px;">',
        '    <button type="button" class="cai-model-chip" data-cai="model-chip-btn" title="' + _escapeHtml(_t('slmManageModelsTitle', 'Local AI Language Models')) + '"><img src="../assets/icons/brain.svg" style="width:12px;height:12px;" alt="" /><span data-cai="model-chip-label">AI Model</span></button>',
        '    <button type="button" class="cai-icon-btn" data-cai="open-studio-btn" title="' + _escapeHtml(_t('aisOpenFullStudio', 'Open in AI Studio')) + '"><img src="../assets/icons/external-link.svg" style="width:12px;height:12px;" alt="" /></button>',
        '    <button type="button" class="cai-icon-btn" data-cai="edit-prompt-btn" title="' + _escapeHtml(_t('boardAiEditPromptsBtn', 'Edit prompts')) + '" aria-expanded="false"><img src="../assets/icons/edit.svg" style="width:12px;height:12px;" alt="" /></button>',
        '    <button type="button" class="cai-close-btn" data-cai="close-btn" title="' + _escapeHtml(_t('slmClose', 'Close')) + '"><img src="../assets/icons/close.svg" style="width:12px;height:12px;" alt="" /></button>',
        '  </div>',
        '</div>',
        '<div class="cai-prompt-editor" data-cai="prompt-editor">',
        '  <div class="cai-pe-row">',
        '    <div style="display:flex;align-items:center;gap:6px;">',
        '      <span class="cai-pe-label">' + _escapeHtml(_t('boardAiVariationLabel', 'Variation')) + '</span>',
        '      <select class="cai-pe-select" data-cai="variation-select">',
        '        <option value="focused">' + _escapeHtml(_t('boardAiVarFocused', 'Focused')) + '</option>',
        '        <option value="balanced">' + _escapeHtml(_t('boardAiVarBalanced', 'Balanced')) + '</option>',
        '        <option value="creative">' + _escapeHtml(_t('boardAiVarCreative', 'Creative')) + '</option>',
        '      </select>',
        '    </div>',
        '    <div style="display:flex;align-items:center;gap:6px;">',
        '      <label class="cai-word-limit" title="' + _escapeHtml(_t('boardAiWordLimitTitle', 'Limit answer length in words')) + '">',
        '        <input type="checkbox" data-cai="word-limit-chk" />',
        '        <span>' + _escapeHtml(_t('boardAiWordLimitPrefix', 'Max')) + '</span>',
        '        <input type="number" data-cai="word-limit-num" class="cai-word-limit-num" min="5" max="500" step="5" value="30" />',
        '        <span>' + _escapeHtml(_t('boardAiWordLimitSuffix', 'words')) + '</span>',
        '      </label>',
        '      <button type="button" class="cai-btn cai-btn-sm cai-btn-primary" data-cai="manage-sys-btn"><span>' + _escapeHtml(_t('aisSysMgrManageBtn', 'Manage…')) + '</span></button>',
        '      <button type="button" class="cai-btn cai-btn-sm" data-cai="reset-sys-btn"><img src="../assets/icons/refresh.svg" style="width:10px;height:10px;" alt="" /><span>' + _escapeHtml(_t('boardAiResetPromptBtn', 'Reset')) + '</span></button>',
        '    </div>',
        '  </div>',
        '  <textarea class="cai-pe-textarea" data-cai="sys-prompt-input" rows="3" placeholder="' + _escapeHtml(_t('bcAiCustomiseSysPromptPlaceholder', 'Optional instructions sent as the system prompt…')) + '"></textarea>',
        '</div>',
        '<div class="cai-context-bar" data-cai="context-bar"><div class="cai-context-pills" data-cai="context-pills"></div><button type="button" class="cai-ctx-clear" data-cai="clear-ctx-btn">' + _escapeHtml(_t('boardAiClearBtn', 'Clear')) + '</button></div>',
        '<div class="cai-body">',
        '  <div class="cai-warn-host" data-cai="warn-host"></div>',
        '  <div class="cai-group-tabs" data-cai="group-tabs" style="display:none;"></div>',
        '  <div class="cai-quick-prompts" data-cai="quick-prompts"></div>',
        '  <textarea class="cai-textarea" data-cai="question-input" rows="2" placeholder="' + _escapeHtml(_t('boardAiAskPlaceholder', 'Ask a question…')) + '"></textarea>',
        '  <div class="cai-footer">',
        '    <div class="cai-length-toggle" data-cai="length-toggle"><button type="button" class="cai-length-btn active" data-length="brief">' + _escapeHtml(_t('boardAiLengthBrief', 'Brief')) + '</button><button type="button" class="cai-length-btn" data-length="long">' + _escapeHtml(_t('boardAiLengthLong', 'Long')) + '</button></div>',
        '    <div class="cai-status-text" data-cai="status-text">' + _escapeHtml(_t('slmStatusReady', 'AI Ready')) + '</div>',
        '    <div style="display:flex;align-items:center;gap:6px;">',
        '      <button type="button" class="cai-icon-btn" data-cai="mic-btn" title="' + _escapeHtml(_t('aisMicDictateTitle', 'Dictate prompt (Microphone)')) + '"' + (global.SpeechTranscriber ? '' : ' hidden') + '><img src="../assets/icons/mic.svg" style="width:13px;height:13px;" alt="" /></button>',
        '      <button type="button" class="cai-btn cai-btn-danger" data-cai="stop-btn" style="display:none;"><img src="../assets/icons/stop.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('boardAiStopBtn', 'Stop')) + '</span></button>',
        '      <button type="button" class="cai-btn cai-btn-primary" data-cai="run-btn"><img src="../assets/icons/sparkles.svg" style="width:13px;height:13px;" alt="" /><span>' + _escapeHtml(_t('boardAiAskBtn', 'Ask')) + '</span></button>',
        '    </div>',
        '  </div>',
        '</div>',
        '<div class="cai-answer-box" data-cai="answer-box">',
        '  <div class="cai-answer-head"><span>' + _escapeHtml(_t('boardAiAnswerLabel', 'Answer')) + '</span><span data-cai="answer-time"></span></div>',
        '  <div class="cai-answer-content" data-cai="answer-content"></div>',
        '  <div class="cai-answer-actions" data-cai="answer-actions">',
        '    <button type="button" class="cai-btn cai-btn-sm" data-cai="continue-btn"><img src="../assets/icons/arrow-right.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('boardAiGoOnBtn', 'Go on')) + '</span></button>',
        '    <button type="button" class="cai-btn cai-btn-sm" data-cai="use-as-ctx-btn"><img src="../assets/icons/refresh.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('aisUseAsInputBtn', 'Use as Input')) + '</span></button>',
        '    <button type="button" class="cai-btn cai-btn-sm" data-cai="copy-btn"><img src="../assets/icons/copy.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('boardAiCopyAnswer', 'Copy')) + '</span></button>',
        '    <button type="button" class="cai-btn cai-btn-sm" data-cai="speak-btn"><img src="../assets/icons/volume.svg" style="width:11px;height:11px;" alt="" /><span>' + _escapeHtml(_t('ttsReadAloudBtn', 'Read aloud')) + '</span></button>',
        '    <span data-cai="dynamic-actions" style="display:contents;"></span>',
        secBtnHtml,
        priBtnHtml,
        '  </div>',
        '</div>'
      ].join('\n');

      document.body.appendChild(pop);
      _popEl = pop;
      if (global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
        var warnHost = _el('warn-host');
        if (warnHost) {
          _warnBanner = global.AiWarningBanner.mount(warnHost, {
            taskId: _answerLength === 'long' ? 'popover-long' : 'popover-brief',
            compact: true
          });
        }
      }
      _renderQuickPills();

      _el('close-btn').addEventListener('click', closePopover);
      _el('model-chip-btn').addEventListener('click', function () {
        if (typeof global.openSlmModelManager === 'function') {
          global.openSlmModelManager({ onModelChanged: _refreshModelChip, onSelectModel: _refreshModelChip });
        }
      });
      _el('open-studio-btn').addEventListener('click', function () {
        var qIn = _el('question-input');
        var ctxStr = _hasCtx() ? (_activeCtx.textContext || '') : '';
        var promptStr = qIn ? qIn.value.trim() : '';
        if (global.Desktop && typeof global.Desktop.openTool === 'function') {
          global.Desktop.openTool('ai-studio.html', { query: { context: ctxStr, prompt: promptStr } });
        } else {
          global.open('ai-studio.html?context=' + encodeURIComponent(ctxStr) + '&prompt=' + encodeURIComponent(promptStr), '_blank');
        }
        closePopover();
      });
      _el('clear-ctx-btn').addEventListener('click', function () {
        _contextDismissed = true;
        _renderContextBar();
        _renderQuickPills();
        _renderDynamicActions();
      });
      _el('edit-prompt-btn').addEventListener('click', function () {
        _promptEditorOpen = !_promptEditorOpen;
        this.classList.toggle('active', _promptEditorOpen);
        this.setAttribute('aria-expanded', _promptEditorOpen ? 'true' : 'false');
        var ed = _el('prompt-editor');
        if (ed) ed.classList.toggle('visible', _promptEditorOpen);
        if (_promptEditorOpen) _syncEditorFields();
        _clamp();
      });

      var sysTimer = null;
      _el('sys-prompt-input').addEventListener('input', function () {
        var val = this.value;
        _studioConfig.toolOverrides = _studioConfig.toolOverrides || {};
        _studioConfig.toolOverrides[toolId] = _studioConfig.toolOverrides[toolId] || {};
        _studioConfig.toolOverrides[toolId].systemPrompt = val;
        clearTimeout(sysTimer);
        sysTimer = setTimeout(function () {
          if (!_configLoaded) return;
          if (global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
            global.SlmService.saveStudioConfig(_studioConfig);
          }
        }, 250);
      });
      _el('manage-sys-btn').addEventListener('click', function () {
        if (typeof global.openSystemPromptManager === 'function') {
          global.openSystemPromptManager({
            toolId: toolId,
            onChange: function (cfg) {
              if (cfg) _studioConfig = cfg;
              _syncEditorFields();
            }
          });
        }
      });
      _el('reset-sys-btn').addEventListener('click', function () {
        if (_studioConfig.toolOverrides && _studioConfig.toolOverrides[toolId]) {
          _studioConfig.toolOverrides[toolId].systemPrompt = '';
        }
        _syncEditorFields();
        if (_configLoaded && global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
          global.SlmService.saveStudioConfig(_studioConfig);
        }
      });
      _el('variation-select').addEventListener('change', function () {
        _variationMode = this.value;
      });
      if (_el('group-tabs')) {
        _el('group-tabs').addEventListener('click', function (e) {
          var tab = e.target.closest('[data-group-tab]');
          if (!tab) return;
          _activeGroupTab = tab.getAttribute('data-group-tab') || 'all';
          _renderQuickPills();
        });
      }
      _el('quick-prompts').addEventListener('click', function (e) {
        var btn = e.target.closest('.cai-quick-pill');
        if (!btn || _isGenerating) return;
        var key = btn.getAttribute('data-prompt-key');
        var customId = btn.getAttribute('data-custom-id');
        var promptText = '';
        if (customId) {
          var found = (_studioConfig.customPresets || []).find(function (p) { return p.id === customId; });
          promptText = found
            ? ((global.SlmService && typeof global.SlmService.composePresetPrompt === 'function')
                ? global.SlmService.composePresetPrompt(found, _studioConfig.presetGroups)
                : (found.prompt || ''))
            : '';
          _questionLinkedKey = customId;
        } else if (key) {
          var qList = _getQuickList();
          var def = qList.find(function (q) { return q.key === key; });
          if (def && typeof def.onClick === 'function') {
            def.onClick(_activeCtx);
            return;
          }
          promptText = def ? (typeof def.prompt === 'function' ? def.prompt() : def.prompt) : '';
          _questionLinkedKey = key;
        }
        if (!promptText) return;
        var hasCtx = _hasCtx();
        if (hasCtx && _activeCtx && _activeCtx.primaryWords && _activeCtx.primaryWords.length > 0 && promptText.indexOf('{word}') !== -1) {
          promptText = promptText.replace(/\{word\}/g, '"' + _activeCtx.primaryWords.join('", "') + '"');
        } else if (hasCtx) {
          promptText = promptText.replace(/[:：\s]+$/, '').trim() + '.';
        }
        var qIn = _el('question-input');
        if (qIn) {
          qIn.value = hasCtx ? promptText : (promptText + ' ');
          if (hasCtx && !_promptEditorOpen) {
            askQuestion();
          } else {
            qIn.focus();
            qIn.setSelectionRange(qIn.value.length, qIn.value.length);
          }
        }
      });
      _el('length-toggle').addEventListener('click', function (e) {
        var btn = e.target.closest('.cai-length-btn');
        if (!btn || _isGenerating) return;
        _setAnswerLength(btn.getAttribute('data-length'));
      });
      _el('word-limit-num').addEventListener('input', function () {
        var chk = _el('word-limit-chk');
        if (chk && !chk.checked) chk.checked = true;
        if (_promptEditorOpen) _syncEditorFields();
      });
      _el('word-limit-chk').addEventListener('change', function () {
        if (_promptEditorOpen) _syncEditorFields();
      });
      _el('question-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askQuestion(); }
      });
      if (_el('mic-btn')) {
        var _popMicActive = false;
        _el('mic-btn').addEventListener('click', async function () {
          var micBtn = _el('mic-btn');
          if (!global.SpeechTranscriber) return;
          if (_popMicActive) {
            _popMicActive = false;
            micBtn.classList.remove('is-recording');
            try { global.SpeechTranscriber.stop(); } catch (_) {}
            return;
          }
          if (global.TtsService && global.TtsService.isSpeaking()) global.TtsService.stop();
          _popMicActive = true;
          micBtn.classList.add('is-recording');
          // Always rebind singleton SpeechTranscriber callbacks for the active recording target
          // so Board dictation and the AI popover never clobber each other's listeners.
          global.SpeechTranscriber.on('onStateChange', function (st) {
            if (st === 'idle' || st === 'error') {
              _popMicActive = false;
              var btn = _el('mic-btn');
              if (btn) btn.classList.remove('is-recording');
            }
          });
          global.SpeechTranscriber.on('onMicLevel', null);
          global.SpeechTranscriber.on('onInterimResult', null);
          global.SpeechTranscriber.on('onFinalResult', function (fullText, finalChunk) {
            var text = String(finalChunk || fullText || '').trim();
            if (!text) return;
            var qIn = _el('question-input');
            if (qIn) {
              var prev = qIn.value.trim();
              qIn.value = prev ? (prev + ' ' + text) : text;
              qIn.focus();
            }
          });
          global.SpeechTranscriber.on('onError', function (msg) {
            _popMicActive = false;
            var btn = _el('mic-btn');
            if (btn) btn.classList.remove('is-recording');
            if (msg && typeof adapter.toast === 'function') adapter.toast(msg, true);
          });
          var ok = await global.SpeechTranscriber.start({});
          if (!ok) {
            _popMicActive = false;
            micBtn.classList.remove('is-recording');
          }
        });
      }
      _el('run-btn').addEventListener('click', askQuestion);
      _el('stop-btn').addEventListener('click', function () {
        _activeRunId++;
        if (global.SlmService) {
          if (_activeRequestId) {
            global.SlmService.abort(_activeRequestId);
            _activeRequestId = null;
          } else {
            global.SlmService.abort();
          }
        }
        _stopTimer();
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
      });
      _el('continue-btn').addEventListener('click', continueAnswer);
      _el('use-as-ctx-btn').addEventListener('click', function () {
        if (!_lastAnswerText) return;
        if (_lastOpenOptions && (_lastOpenOptions.answerLength === 'long' || _lastOpenOptions.answerLength === 'brief')) {
          _setAnswerLength(_lastOpenOptions.answerLength);
        }
      _contextDismissed = false;
        _activeCtx = {
          pills: [{ label: _t('aisPrevOutputPill', 'Previous output'), isNote: true }],
          textContext: 'Previous output:\n"""\n' + _lastAnswerText + '\n"""',
          hasContext: true,
          primaryWords: []
        };
        _renderContextBar();
        var qIn = _el('question-input');
        if (qIn) {
          qIn.value = '';
          qIn.focus();
        }
        _clamp();
      });
      _el('copy-btn').addEventListener('click', function () {
        var txt = _lastAnswerText || (_el('answer-content') && _el('answer-content').textContent.trim()) || '';
        _copyTextToClipboard(txt).then(function (ok) {
          if (!ok) return;
          var msg = _t('boardAiCopied', 'Copied to clipboard');
          if (typeof adapter.toast === 'function') adapter.toast(msg);
          var st = _el('status-text');
          if (st) st.textContent = msg;
        });
      });
      if (_el('speak-btn')) {
        _el('speak-btn').addEventListener('click', function () {
          if (!global.TtsService) return;
          if (global.TtsService.isSpeaking()) {
            global.TtsService.stop();
            return;
          }
          var txt = _lastAnswerText || (_el('answer-content') && _el('answer-content').textContent.trim()) || '';
          if (!txt) return;
          global.TtsService.speak(txt).then(function (res) {
            if (res && !res.ok && !res.aborted && res.error && typeof adapter.toast === 'function') {
              adapter.toast(res.error, true);
            }
          });
        });
      }
      if (_el('dynamic-actions')) {
        _el('dynamic-actions').addEventListener('click', function (e) {
          var btn = e.target.closest('button[data-dyn-idx]');
          if (!btn || !_lastAnswerText) return;
          var idx = parseInt(btn.getAttribute('data-dyn-idx'), 10);
          var act = _dynamicActions[idx];
          if (act && typeof act.onClick === 'function') {
            act.onClick(_lastAnswerText, _formatAnswerHtml(_lastAnswerText), _activeCtx, closePopover);
          }
        });
      }
      if (adapter.primaryAction && _el('primary-btn')) {
        _el('primary-btn').addEventListener('click', function () {
          if (_lastAnswerText) adapter.primaryAction.onClick(_lastAnswerText, _formatAnswerHtml(_lastAnswerText), _activeCtx, closePopover);
        });
      }
      if (adapter.secondaryAction && _el('secondary-btn')) {
        _el('secondary-btn').addEventListener('click', function () {
          if (_lastAnswerText) adapter.secondaryAction.onClick(_lastAnswerText, _formatAnswerHtml(_lastAnswerText), _activeCtx, closePopover);
        });
      }

      if (global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
        global.SlmService.onStatusChange(function (evt) {
          if (_isGenerating || !evt || !_popEl || !_popEl.classList.contains('visible')) return;
          var statusEl = _el('status-text');
          if (!statusEl) return;
          var st = evt.state || evt.status;
          if (st === 'loading') {
            var pct = typeof evt.progress === 'number' ? (' ' + Math.round(evt.progress) + '%') : '';
            statusEl.textContent = _t('slmStatusWarmingUp', 'Warming up AI model…') + pct;
            if (evt.modelId && evt.modelId !== _lastChipModelId) {
              _lastChipModelId = evt.modelId;
              _refreshModelChip();
            }
          } else if (st === 'ready') {
            statusEl.textContent = _t('slmStatusReady', 'AI Ready');
            if (evt.modelId && evt.modelId !== _lastChipModelId) {
              _lastChipModelId = evt.modelId;
              _refreshModelChip();
            }
          }
        });
      }

      if (global.SlmService && typeof global.SlmService.onStudioConfigChange === 'function') {
        global.SlmService.onStudioConfigChange(function (cfg) {
          if (!cfg) return;
          _broadcastSeenDuringLoad = true;
          _studioConfig = cfg;
          _configLoaded = true;
          _renderQuickPills();
          if (_promptEditorOpen) _syncEditorFields();
        });
      }

      document.addEventListener('pointerdown', function (e) {
        if (!_popEl || !_popEl.classList.contains('visible')) return;
        if (_popEl.contains(e.target)) return;
        var slmModal = document.getElementById('slm-model-overlay') || document.getElementById('slm-model-modal-backdrop');
        var sysModal = document.getElementById('cmt-sys-mgr-overlay');
        if ((slmModal && slmModal.contains(e.target)) || (sysModal && sysModal.contains(e.target))) return;
        if (!_isGenerating) closePopover();
      }, true);

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && _popEl && _popEl.classList.contains('visible') && !_isGenerating) {
          closePopover();
        }
      });

      return _popEl;
    }

    async function openPopover(options, anchorEl) {
      _lastOpenOptions = options || null;
      if (typeof adapter.dismissCompetingMenus === 'function') adapter.dismissCompetingMenus();
      var pop = _ensureDom();
      if (global.SlmService && typeof global.SlmService.getStudioConfig === 'function') {
        _broadcastSeenDuringLoad = false;
        var loadedCfg = await global.SlmService.getStudioConfig();
        if (!_broadcastSeenDuringLoad && loadedCfg) {
          _studioConfig = loadedCfg;
        }
        _configLoaded = true;
        _renderQuickPills();
      }
      if (options && (options.answerLength === 'long' || options.answerLength === 'brief')) {
        _setAnswerLength(options.answerLength);
      }
      _contextDismissed = false;
      _activeCtx = typeof adapter.resolveContext === 'function' ? adapter.resolveContext(options) : { pills: [], textContext: '', hasContext: false };
      _renderContextBar();
      _renderQuickPills();
      _renderDynamicActions();
      _refreshModelChip();
      if (_promptEditorOpen) _syncEditorFields();

      pop.classList.add('visible');
      var left = 80;
      var top = 90;
      if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
        var r = anchorEl.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) { left = r.left; top = r.bottom + 8; }
      } else if (_activeCtx && _activeCtx.anchorRect) {
        left = _activeCtx.anchorRect.right + 12;
        top = _activeCtx.anchorRect.top;
      } else {
        left = Math.round((window.innerWidth - 420) / 2);
        top = 110;
      }
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(top) + 'px';
      _clamp();
      var qIn = _el('question-input');
      if (qIn) {
        if (options && typeof options.initialPrompt === 'string' && options.initialPrompt.trim()) {
          qIn.value = options.initialPrompt.trim();
        }
        if (options && options.autoAsk && qIn.value.trim()) {
          setTimeout(function () { askQuestion(); }, 40);
        } else {
          setTimeout(function () { qIn.focus(); }, 30);
        }
      }
    }

    function closePopover() {
      if (_popEl) _popEl.classList.remove('visible');
      var micBtn = _el('mic-btn');
      if (micBtn && micBtn.classList.contains('is-recording')) {
        micBtn.classList.remove('is-recording');
        if (global.SpeechTranscriber) { try { global.SpeechTranscriber.stop(); } catch (_) {} }
      }
    }

    async function askQuestion() {
      if (_isGenerating || !global.SlmService) return;
      var qIn = _el('question-input');
      var question = qIn ? qIn.value.trim() : '';
      if (!question) { if (qIn) qIn.focus(); return; }

      var runId = ++_activeRunId;
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));

      var st;
      try {
        st = await global.SlmService.getStatus();
      } catch (statusErr) {
        if (runId !== _activeRunId) return;
        _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
        return;
      }
      if (runId !== _activeRunId) return;

      var activeSpec = (st.models || []).find(function (m) { return m.id === (st.activeModelId || st.activeModel); });
      if (!activeSpec || !(activeSpec.isInstalled || activeSpec.installed)) {
        _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
        if (typeof adapter.toast === 'function') adapter.toast(_t('slmErrorNotInstalled', 'The selected AI model is not downloaded yet.'), true);
        if (typeof global.openSlmModelManager === 'function') global.openSlmModelManager({ onSelectModel: _refreshModelChip });
        return;
      }

      var answerBox = _el('answer-box');
      var answerContent = _el('answer-content');
      var answerTime = _el('answer-time');
      if (answerBox) answerBox.classList.add('visible');
      if (answerContent) answerContent.textContent = _t('slmStatusGenerating', 'Generating…');
      if (answerTime) answerTime.textContent = '';

      _lastAnswerText = '';
      _startTimer();
      var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady()) && !(global.SlmService.isLoading && global.SlmService.isLoading());
      _setGenerating(true, alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…'));
      _clamp();

      var unsub = global.SlmService.onStatusChange(function (evt) {
        if (runId !== _activeRunId || !_isGenerating || !evt) return;
        var evState = evt.state || evt.status;
        if (evState === 'loading') {
          var pct = typeof evt.progress === 'number' ? (' ' + Math.round(evt.progress) + '%') : '';
          _setGenerating(true, _t('slmStatusWarmingUp', 'Warming up AI model…') + pct);
        } else if (evState === 'ready' || evState === 'generating') {
          _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
        }
      });

      var isLong = _answerLength === 'long';
      var limitWords = _getLimitWords();
      var itemCap = _detectListItemCap(question, _questionLinkedKey, isLong);
      var baseSys = _getEffectiveSystemPrompt(limitWords);
      var profile = (global.SlmService && typeof global.SlmService.resolveGenerationProfile === 'function')
        ? global.SlmService.resolveGenerationProfile({
          answerLength: _answerLength,
          enableThinking: Boolean(_studioConfig && _studioConfig.enableThinking),
          limitWords: limitWords,
          variationMode: _variationMode,
          baseSystemPrompt: baseSys,
          skipLengthHint: itemCap > 0
        })
        : {
          maxNewTokens: isLong ? 680 : 240,
          temperature: _getSamplingParams(isLong).temperature,
          doSample: _getSamplingParams(isLong).doSample,
          topK: _getSamplingParams(isLong).topK,
          systemPrompt: baseSys
        };
      var maxTokens = profile.maxNewTokens;
      if (itemCap > 0 && !limitWords) maxTokens = Math.min(maxTokens, Math.max(56, itemCap * 11));

      var sysPrompt = profile.systemPrompt;
      var sampling = profile;
      var ctxStr = _hasCtx() && _activeCtx.textContext ? _activeCtx.textContext : '';
      var cleanQ = question.replace(/[:：\s]+$/, '');
      var userPrompt = ctxStr ? ('Context:\n"""\n' + ctxStr + '\n"""\n\nTask: ' + cleanQ) : question;
      _lastSysPrompt = sysPrompt;
      _lastUserPrompt = userPrompt;

      var rafPending = false;
      function flushAnswer() {
        rafPending = false;
        if (runId !== _activeRunId || !answerContent) return;
        answerContent.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
        answerContent.scrollTop = answerContent.scrollHeight;
      }

      var autoStoppedForCap = false;
      var genPromise = null;
      try {
        genPromise = global.SlmService.generateText({
          systemPrompt: sysPrompt,
          userPrompt: userPrompt,
          temperature: sampling.temperature,
          doSample: sampling.doSample,
          topK: sampling.topK,
          repetitionPenalty: 1.15,
          maxNewTokens: maxTokens,
          promptDownloadIfMissing: false,
          onToken: function (_delta, fullSoFar) {
            if (runId !== _activeRunId) return;
            var nextText = String(fullSoFar || '').trimStart();
            if (itemCap > 0) {
              var capped = _trimCommaList(nextText, itemCap);
              nextText = capped.text;
              if (capped.exceeded && !autoStoppedForCap) {
                autoStoppedForCap = true;
                if (genPromise && typeof genPromise.abort === 'function') genPromise.abort();
              }
            }
            _lastAnswerText = nextText;
            if (!rafPending) {
              rafPending = true;
              requestAnimationFrame(flushAnswer);
            }
          }
        });
        _activeRequestId = genPromise && genPromise.requestId ? genPromise.requestId : null;
        var res = await genPromise;
        _activeRequestId = null;
        if (runId !== _activeRunId) return;
        if (res && res.aborted && !autoStoppedForCap) {
          flushAnswer();
          _setGenerating(false, _t('slmStatusReady', 'AI Ready'));
          return;
        }
        if (res && !res.ok && !autoStoppedForCap) {
          throw new Error(res.error || 'AI generation failed');
        }
        if (res && res.text && !_lastAnswerText) {
          var fTxt = String(res.text || '').trim();
          _lastAnswerText = itemCap > 0 ? _trimCommaList(fTxt, itemCap).text : fTxt;
        } else if (itemCap > 0 && _lastAnswerText) {
          _lastAnswerText = _trimCommaList(_lastAnswerText, itemCap).text;
        }
        var wasTruncated = false;
        if (itemCap <= 0 && !autoStoppedForCap && global.SlmService && typeof global.SlmService.trimToCompleteSentence === 'function') {
          var trimRes = global.SlmService.trimToCompleteSentence(_lastAnswerText, maxTokens, res && res.tokenCount ? res.tokenCount : 0);
          _lastAnswerText = trimRes.text;
          wasTruncated = trimRes.truncated;
        }
        flushAnswer();
        var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
        if (answerTime) answerTime.textContent = elapsed + 's';
        var doneStatus = _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed);
        if (wasTruncated) doneStatus += ' — ' + _t('aisTruncatedHint', 'Truncated (click Go on)');
        _setGenerating(false, doneStatus);
        _clamp();
      } catch (err) {
        if (runId !== _activeRunId) return;
        if (answerContent) answerContent.textContent = (err && err.message) ? err.message : _t('boardAiErrorGen', 'Generation failed — try again');
        _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
      } finally {
        if (runId === _activeRunId) _stopTimer();
        if (typeof unsub === 'function') unsub();
      }
    }

    async function continueAnswer() {
      if (_isGenerating || !_lastAnswerText || !global.SlmService) return;
      var runId = ++_activeRunId;
      var answerContent = _el('answer-content');
      var answerTime = _el('answer-time');
      var baseText = _lastAnswerText;
      var isLong = _answerLength === 'long';
      var sampling = _getSamplingParams(isLong);
      var contProfile = (global.SlmService && typeof global.SlmService.resolveGenerationProfile === 'function')
        ? global.SlmService.resolveGenerationProfile({
          answerLength: _answerLength,
          enableThinking: Boolean(_studioConfig && _studioConfig.enableThinking),
          variationMode: _variationMode,
          skipLengthHint: true
        })
        : Object.assign({ maxNewTokens: isLong ? 680 : 240 }, sampling);
      var rafPending = false;
      function flushCont() {
        rafPending = false;
        if (runId !== _activeRunId || !answerContent) return;
        answerContent.innerHTML = _formatAnswerHtml(_lastAnswerText || '…');
        answerContent.scrollTop = answerContent.scrollHeight;
      }
      _startTimer();
      _setGenerating(true, _t('slmStatusGenerating', 'Generating…'));
      try {
        var contPromise = global.SlmService.generateText({
          messages: [
            { role: 'system', content: _lastSysPrompt || '' },
            { role: 'user', content: _lastUserPrompt || 'Answer the question.' },
            { role: 'assistant', content: baseText },
            { role: 'user', content: 'Continue directly from where you stopped without repeating previous text.' }
          ],
          temperature: contProfile.temperature,
          doSample: contProfile.doSample,
          topK: contProfile.topK,
          repetitionPenalty: 1.15,
          maxNewTokens: contProfile.maxNewTokens,
          promptDownloadIfMissing: false,
          onToken: function (_delta, fullSoFar) {
            if (runId !== _activeRunId) return;
            var chunk = String(fullSoFar || '').trimStart();
            var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
            _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
            if (!rafPending) {
              rafPending = true;
              requestAnimationFrame(flushCont);
            }
          }
        });
        _activeRequestId = contPromise && contPromise.requestId ? contPromise.requestId : null;
        var res = await contPromise;
        _activeRequestId = null;
        if (runId !== _activeRunId) return;
        if (res && res.ok && res.text && _lastAnswerText === baseText) {
          var chunk = String(res.text || '').trim();
          var needsSpace = baseText && !/\s$/.test(baseText) && !/^[\s.,!?;:)'"\]]/.test(chunk);
          _lastAnswerText = baseText + (needsSpace ? ' ' : '') + chunk;
        }
        flushCont();
        var elapsed = ((performance.now() - _genStartTime) / 1000).toFixed(1);
        if (answerTime) answerTime.textContent = elapsed + 's';
        _setGenerating(false, _t('boardAiDoneIn', 'Generated in {time}s').replace('{time}', elapsed));
        _clamp();
      } catch (_) {
        if (runId !== _activeRunId) return;
        _setGenerating(false, _t('boardAiErrorGen', 'Generation failed — try again'));
      } finally {
        if (runId === _activeRunId) _stopTimer();
      }
    }

    return {
      openPopover: openPopover,
      closePopover: closePopover,
      askQuestion: askQuestion,
      continueAnswer: continueAnswer,
      setSystemPrompt: function (val) {
        _studioConfig.toolOverrides = _studioConfig.toolOverrides || {};
        _studioConfig.toolOverrides[toolId] = _studioConfig.toolOverrides[toolId] || {};
        _studioConfig.toolOverrides[toolId].systemPrompt = String(val || '');
        if (_configLoaded && global.SlmService && typeof global.SlmService.saveStudioConfig === 'function') {
          global.SlmService.saveStudioConfig(_studioConfig);
        }
        if (_promptEditorOpen) _syncEditorFields();
      }
    };
  }

  global.AiStudioPopover = {
    create: create
  };
})(typeof window !== 'undefined' ? window : this);
