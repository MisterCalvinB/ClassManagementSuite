/**
 * js/pages/ai-studio-events.js
 * Delegated event wiring for pages/ai-studio.html.
 */
(function (global) {
  'use strict';

  function bindEvents() {
    var app = global.AiStudioApp;
    if (!app) return;

    var backBtn = document.getElementById('ais-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if (global.Desktop && typeof global.Desktop.openTool === 'function') {
          global.Desktop.openTool('launcher.html');
        } else {
          global.location.href = '../launcher.html';
        }
      });
    }

    var modelChip = document.getElementById('ais-model-chip-btn');
    if (modelChip) {
      modelChip.addEventListener('click', function () {
        if (typeof global.openSlmModelManager === 'function') {
          global.openSlmModelManager({
            onModelChanged: function () { app.refreshModelChip(); },
            onSelectModel: function () { app.refreshModelChip(); }
          });
        }
      });
    }

    var tourBtn = document.getElementById('ais-tour-btn');
    if (tourBtn) {
      tourBtn.addEventListener('click', function () {
        if (global.Tutorial && typeof global.Tutorial.start === 'function') {
          var _tt = function (k, fb) {
            return (global.i18n && typeof global.i18n.t === 'function' && global.i18n.t(k) !== k) ? global.i18n.t(k) : fb;
          };
          var steps = [
            { selector: '#ais-model-chip-btn', title: _tt('tutAisModelTitle', 'Local AI Model'), text: _tt('tutAisModelText', 'Switch, download, or import offline Hugging Face models shared across all tools.') },
            { selector: '#ais-presets-card', title: _tt('tutAisPresetsTitle', 'Prompt Presets'), text: _tt('tutAisPresetsText', 'Create and manage your own custom preset prompts.') },
            { selector: '#ais-prompt-card', title: _tt('tutAisPromptTitle', 'Compose & System Prompt'), text: _tt('tutAisPromptText', 'Write your prompt, adjust length or variation, and customize global or per-tool system instructions.') },
            { selector: '#ais-answer-card', title: _tt('tutAisAnswerTitle', 'Cross-Tool Actions'), text: _tt('tutAisAnswerText', 'Copy the answer, send it directly to Board as a sticky note, insert into Document Editor, or export.') }
          ].filter(function (s) { return document.querySelector(s.selector); });
          global.Tutorial.start(steps, {
            next: _tt('tutNext', 'Next'),
            prev: _tt('tutPrev', 'Back'),
            skip: _tt('tutSkip', 'Skip'),
            done: _tt('tutDone', 'Done')
          });
        }
      });
    }

    var newGroupBtn = document.getElementById('ais-new-group-btn');
    if (newGroupBtn) newGroupBtn.addEventListener('click', function () { app.openGroupForm(null); });

    var cancelGroupBtn = document.getElementById('ais-cancel-group-btn');
    if (cancelGroupBtn) cancelGroupBtn.addEventListener('click', function () { app.closeGroupForm(); });

    var saveGroupBtn = document.getElementById('ais-save-group-btn');
    if (saveGroupBtn) saveGroupBtn.addEventListener('click', function () { app.saveGroupFromForm(); });

    var newPresetBtn = document.getElementById('ais-new-preset-btn');
    if (newPresetBtn) newPresetBtn.addEventListener('click', function () { app.openPresetForm(null); });

    var presetSearch = document.getElementById('ais-preset-search');
    if (presetSearch) {
      presetSearch.addEventListener('input', function () {
        if (typeof app.filterPresets === 'function') app.filterPresets(presetSearch.value);
      });
    }

    var cancelPresetBtn = document.getElementById('ais-cancel-preset-btn');
    if (cancelPresetBtn) cancelPresetBtn.addEventListener('click', function () { app.closePresetForm(); });

    var savePresetBtn = document.getElementById('ais-save-preset-btn');
    if (savePresetBtn) savePresetBtn.addEventListener('click', function () { app.savePresetFromForm(); });

    var presetsList = document.getElementById('ais-presets-list');
    if (presetsList) {
      presetsList.addEventListener('click', function (e) {
        var renameGrpBtn = e.target.closest('[data-rename-group]');
        if (renameGrpBtn) {
          e.stopPropagation();
          app.renamePresetGroup(renameGrpBtn.getAttribute('data-rename-group'));
          return;
        }
        var delGrpBtn = e.target.closest('[data-del-group]');
        if (delGrpBtn) {
          e.stopPropagation();
          app.deletePresetGroup(delGrpBtn.getAttribute('data-del-group'));
          return;
        }
        var toggleGrpEl = e.target.closest('[data-toggle-group]');
        if (toggleGrpEl) {
          app.togglePresetGroupCollapse(toggleGrpEl.getAttribute('data-toggle-group'));
          return;
        }
        var editBtn = e.target.closest('[data-edit-preset]');
        if (editBtn) {
          e.stopPropagation();
          app.openPresetForm(editBtn.getAttribute('data-edit-preset'));
          return;
        }
        var delBtn = e.target.closest('[data-del-preset]');
        if (delBtn) {
          e.stopPropagation();
          app.deletePreset(delBtn.getAttribute('data-del-preset'));
          return;
        }
        var item = e.target.closest('[data-preset-id]');
        if (item) {
          app.applyPreset(item.getAttribute('data-preset-id'));
        }
      });

      presetsList.addEventListener('contextmenu', function (e) {
        var item = e.target.closest('.ais-preset-item[data-preset-id]');
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof app.openPresetContextMenu === 'function') {
          app.openPresetContextMenu(item.getAttribute('data-preset-id'), e.clientX, e.clientY);
        }
      });

      presetsList.addEventListener('scroll', function () {
        if (typeof app.closePresetContextMenu === 'function') app.closePresetContextMenu();
      });

      document.addEventListener('pointerdown', function (e) {
        var menu = document.getElementById('ais-preset-ctx-menu');
        if (menu && !menu.hidden && !menu.contains(e.target)) {
          if (typeof app.closePresetContextMenu === 'function') app.closePresetContextMenu();
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && typeof app.closePresetContextMenu === 'function') {
          app.closePresetContextMenu();
        }
      });

      var _draggingPresetId = null;
      function _clearDragHighlights() {
        var targets = presetsList.querySelectorAll('.ais-preset-group.is-drop-target');
        for (var i = 0; i < targets.length; i++) targets[i].classList.remove('is-drop-target');
      }

      presetsList.addEventListener('dragstart', function (e) {
        var item = e.target.closest('.ais-preset-item[data-preset-id]');
        if (!item) return;
        _draggingPresetId = item.getAttribute('data-preset-id');
        if (!_draggingPresetId) return;
        item.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', _draggingPresetId); } catch (_) {}
        }
      });

      presetsList.addEventListener('dragover', function (e) {
        if (!_draggingPresetId) return;
        var grp = e.target.closest('.ais-preset-group[data-group-id]');
        if (!grp) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        if (!grp.classList.contains('is-drop-target')) {
          _clearDragHighlights();
          grp.classList.add('is-drop-target');
        }
      });

      presetsList.addEventListener('dragleave', function (e) {
        var grp = e.target.closest('.ais-preset-group[data-group-id]');
        if (grp && (!e.relatedTarget || !grp.contains(e.relatedTarget))) {
          grp.classList.remove('is-drop-target');
        }
      });

      presetsList.addEventListener('drop', function (e) {
        var grp = e.target.closest('.ais-preset-group[data-group-id]');
        var presetId = _draggingPresetId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
        _clearDragHighlights();
        _draggingPresetId = null;
        if (!grp || !presetId) return;
        e.preventDefault();
        var targetGroupId = grp.getAttribute('data-group-id') || '';
        if (typeof app.movePresetToGroup === 'function') {
          app.movePresetToGroup(presetId, targetGroupId);
        }
      });

      presetsList.addEventListener('dragend', function () {
        _draggingPresetId = null;
        _clearDragHighlights();
        var dragging = presetsList.querySelectorAll('.ais-preset-item.is-dragging');
        for (var i = 0; i < dragging.length; i++) dragging[i].classList.remove('is-dragging');
      });
    }

    var histList = document.getElementById('ais-history-list');
    if (histList) {
      histList.addEventListener('click', function (e) {
        var delBtn = e.target.closest('[data-del-history]');
        if (delBtn) {
          e.stopPropagation();
          var delIdx = parseInt(delBtn.getAttribute('data-del-history'), 10);
          if (!isNaN(delIdx) && typeof app.deleteHistoryItem === 'function') {
            app.deleteHistoryItem(delIdx);
          }
          return;
        }
        var item = e.target.closest('[data-history-idx]');
        if (item) {
          app.restoreHistory(parseInt(item.getAttribute('data-history-idx'), 10));
        }
      });
    }

    var histSearch = document.getElementById('ais-history-search');
    if (histSearch) {
      histSearch.addEventListener('input', function () {
        if (typeof app.filterHistory === 'function') app.filterHistory(histSearch.value);
      });
    }

    var clearHistBtn = document.getElementById('ais-clear-history-btn');
    if (clearHistBtn) clearHistBtn.addEventListener('click', function () { app.clearHistory(); });

    var toggleSysBtn = document.getElementById('ais-toggle-sys-btn');
    var sysPanel = document.getElementById('ais-sys-panel');
    if (toggleSysBtn && sysPanel) {
      toggleSysBtn.addEventListener('click', function () {
        var next = !sysPanel.classList.contains('visible');
        sysPanel.classList.toggle('visible', next);
        toggleSysBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      });
    }

    var scopeSel = document.getElementById('ais-sys-scope-select');
    if (scopeSel) {
      scopeSel.addEventListener('change', function () { app.syncSysPromptField(); });
    }

    var manageSysBtn = document.getElementById('ais-manage-sys-btn');
    if (manageSysBtn) {
      manageSysBtn.addEventListener('click', function () {
        if (typeof global.openSystemPromptManager === 'function') {
          var targetScope = scopeSel ? scopeSel.value : 'global';
          global.openSystemPromptManager({
            toolId: targetScope,
            onChange: function () { app.syncSysPromptField(); }
          });
        }
      });
    }

    var sysInput = document.getElementById('ais-sys-prompt-input');
    if (sysInput) {
      var sysTimer = null;
      sysInput.addEventListener('input', function () {
        var cfg = app.getConfig();
        var scope = scopeSel ? scopeSel.value : 'global';
        if (scope === 'global') {
          cfg.systemPrompt = sysInput.value;
        } else {
          cfg.toolOverrides = cfg.toolOverrides || {};
          cfg.toolOverrides[scope] = cfg.toolOverrides[scope] || {};
          cfg.toolOverrides[scope].systemPrompt = sysInput.value;
        }
        clearTimeout(sysTimer);
        sysTimer = setTimeout(function () { app.saveConfig(); }, 250);
      });
    }

    var resetSysBtn = document.getElementById('ais-reset-sys-btn');
    if (resetSysBtn) {
      resetSysBtn.addEventListener('click', function () {
        var cfg = app.getConfig();
        var scope = scopeSel ? scopeSel.value : 'global';
        if (scope === 'global') {
          cfg.systemPrompt = '';
        } else if (cfg.toolOverrides && cfg.toolOverrides[scope]) {
          cfg.toolOverrides[scope].systemPrompt = '';
        }
        app.syncSysPromptField();
        app.saveConfig();
      });
    }

    var addCtxBtn = document.getElementById('ais-add-ctx-btn');
    var ctxBox = document.getElementById('ais-context-box');
    var ctxIn = document.getElementById('ais-context-input');
    if (addCtxBtn && ctxBox) {
      addCtxBtn.addEventListener('click', function () {
        ctxBox.classList.toggle('visible');
        if (ctxBox.classList.contains('visible') && ctxIn) ctxIn.focus();
      });
    }

    var clearCtxBtn = document.getElementById('ais-clear-ctx-btn');
    if (clearCtxBtn && ctxBox && ctxIn) {
      clearCtxBtn.addEventListener('click', function () {
        ctxIn.value = '';
        ctxBox.classList.remove('visible');
        if (typeof app.clearContextSource === 'function') app.clearContextSource();
        if (typeof app.updateInputWordCount === 'function') app.updateInputWordCount();
      });
    }
    if (ctxIn) {
      ctxIn.addEventListener('input', function () {
        if (typeof app.updateInputWordCount === 'function') app.updateInputWordCount();
      });
    }

    async function handleContextFile(file) {
      if (!file) return;
      if (global.AiStudioMedia && (global.AiStudioMedia.isImageFile(file) || global.AiStudioMedia.isAudioFile(file))) {
        await global.AiStudioMedia.attachFile(file);
        return;
      }
      if (!global.AiStudioContext) return;
      var res = await global.AiStudioContext.extractTextFromFile(file);
      if (!res || !res.ok) {
        if (typeof global.showToast === 'function') {
          global.showToast((res && res.error) || 'Could not read text from this file.', true);
        }
        return;
      }
      if (res.handledAsMedia) return;
      if (typeof app.setContextFromSource === 'function') {
        app.setContextFromSource(res.text, res.name, res.truncated, res.maxChars);
      }
    }

    var pickAppDocBtn = document.getElementById('ais-pick-app-doc-btn');
    if (pickAppDocBtn) {
      pickAppDocBtn.addEventListener('click', function () {
        if (global.AiStudioContext && typeof global.AiStudioContext.openAppDocPickerModal === 'function') {
          global.AiStudioContext.openAppDocPickerModal({
            onSelect: function (res) {
              if (res && res.ok && typeof app.setContextFromSource === 'function') {
                app.setContextFromSource(res.text, res.name, res.truncated, res.maxChars);
              }
            }
          });
        }
      });
    }

    var pickSchemaBtn = document.getElementById('ais-pick-schema-btn');
    if (pickSchemaBtn) {
      pickSchemaBtn.addEventListener('click', function () {
        if (global.AiStudioMentions && typeof global.AiStudioMentions.openSchemaPicker === 'function') {
          global.AiStudioMentions.openSchemaPicker(pickSchemaBtn);
        }
      });
    }

    var browseCtxBtn = document.getElementById('ais-browse-ctx-file-btn');
    var ctxFileInput = document.getElementById('ais-ctx-file-input');
    if (browseCtxBtn && ctxFileInput) {
      browseCtxBtn.addEventListener('click', function () {
        ctxFileInput.click();
      });
      ctxFileInput.addEventListener('change', function () {
        var f = ctxFileInput.files && ctxFileInput.files[0];
        if (f) handleContextFile(f);
        ctxFileInput.value = '';
      });
    }

    var promptCard = document.getElementById('ais-prompt-card');
    if (promptCard) {
      var dragDepth = 0;
      var hasFiles = function (dt) {
        if (!dt || !dt.types) return false;
        return Array.prototype.indexOf.call(dt.types, 'Files') !== -1;
      };
      promptCard.addEventListener('dragenter', function (e) {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        dragDepth++;
        promptCard.classList.add('is-dragover');
      });
      promptCard.addEventListener('dragover', function (e) {
        if (!hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });
      promptCard.addEventListener('dragleave', function (e) {
        if (!hasFiles(e.dataTransfer)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) promptCard.classList.remove('is-dragover');
      });
      promptCard.addEventListener('drop', function (e) {
        dragDepth = 0;
        promptCard.classList.remove('is-dragover');
        if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
        e.preventDefault();
        handleContextFile(e.dataTransfer.files[0]);
      });
    }

    var varSel = document.getElementById('ais-variation-select');
    if (varSel) {
      varSel.addEventListener('change', function () {
        var cfg = app.getConfig();
        cfg.variationMode = varSel.value;
        app.saveConfig();
      });
    }

    var reasoningChk = document.getElementById('ais-reasoning-chk');
    if (reasoningChk) {
      reasoningChk.addEventListener('change', function () {
        var cfg = app.getConfig();
        cfg.enableThinking = Boolean(reasoningChk.checked);
        app.saveConfig();
      });
    }

    var wordLimitChk = document.getElementById('ais-word-limit-chk');
    var unlimitedWordsChk = document.getElementById('ais-unlimited-words-chk');
    if (wordLimitChk && unlimitedWordsChk) {
      wordLimitChk.addEventListener('change', function () {
        if (wordLimitChk.checked && unlimitedWordsChk.checked) {
          unlimitedWordsChk.checked = false;
          var cfg = app.getConfig();
          cfg.unlimitedWords = false;
          app.saveConfig();
        }
        if (typeof app.syncMainWordLimitState === 'function') app.syncMainWordLimitState();
      });
      unlimitedWordsChk.addEventListener('change', function () {
        if (unlimitedWordsChk.checked && wordLimitChk.checked) {
          wordLimitChk.checked = false;
        }
        var cfg = app.getConfig();
        cfg.unlimitedWords = Boolean(unlimitedWordsChk.checked);
        app.saveConfig();
        if (typeof app.syncMainWordLimitState === 'function') app.syncMainWordLimitState();
      });
    }

    var presetWordLimitChk = document.getElementById('ais-preset-word-limit-chk');
    var presetUnlimitedWordsChk = document.getElementById('ais-preset-unlimited-words-chk');
    if (presetWordLimitChk && presetUnlimitedWordsChk) {
      presetWordLimitChk.addEventListener('change', function () {
        if (presetWordLimitChk.checked && presetUnlimitedWordsChk.checked) {
          presetUnlimitedWordsChk.checked = false;
        }
        if (typeof app.syncPresetWordLimitState === 'function') app.syncPresetWordLimitState();
      });
      presetUnlimitedWordsChk.addEventListener('change', function () {
        if (presetUnlimitedWordsChk.checked && presetWordLimitChk.checked) {
          presetWordLimitChk.checked = false;
        }
        if (typeof app.syncPresetWordLimitState === 'function') app.syncPresetWordLimitState();
      });
    }

    var rawHtmlChk = document.getElementById('ais-raw-html-chk');
    if (rawHtmlChk) {
      rawHtmlChk.addEventListener('change', function () {
        var popRawChk = document.getElementById('ais-mention-raw-html-chk');
        if (popRawChk) popRawChk.checked = Boolean(rawHtmlChk.checked);
        var cfg = app.getConfig();
        cfg.readRawHtml = Boolean(rawHtmlChk.checked);
        app.saveConfig();
        if (global.AiStudioMentions && typeof global.AiStudioMentions.refreshHtmlAttachments === 'function') {
          global.AiStudioMentions.refreshHtmlAttachments();
        }
      });
    }

    var qIn = document.getElementById('ais-question-input');
    if (qIn) {
      qIn.addEventListener('input', function () {
        if (typeof app.updateInputWordCount === 'function') app.updateInputWordCount();
      });
      qIn.addEventListener('keydown', function (e) {
        if (global.AiStudioMentions && global.AiStudioMentions.isOpen()) return;
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          app.runGeneration();
        }
      });
    }

    var runBtn = document.getElementById('ais-run-btn');
    if (runBtn) runBtn.addEventListener('click', function () { app.runGeneration(); });

    var stopBtn = document.getElementById('ais-stop-btn');
    if (stopBtn) stopBtn.addEventListener('click', function () { if (global.SlmService) global.SlmService.abort(); });

    var contBtn = document.getElementById('ais-continue-btn');
    if (contBtn) contBtn.addEventListener('click', function () { app.continueGeneration(); });

    var useCtxBtn = document.getElementById('ais-use-as-ctx-btn');
    if (useCtxBtn) useCtxBtn.addEventListener('click', function () { app.useAnswerAsInput(); });

    var copyBtn = document.getElementById('ais-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', function () { app.copyAnswer(); });

    var answerContent = document.getElementById('ais-answer-content');
    if (answerContent) {
      answerContent.addEventListener('scroll', function () {
        if (typeof app.onAnswerScroll === 'function') app.onAnswerScroll(answerContent);
      }, { passive: true });
      answerContent.addEventListener('click', function (e) {
        var codeCopyBtn = e.target.closest('.ais-code-copy-btn');
        if (codeCopyBtn) {
          var block = codeCopyBtn.closest('.ais-code-block');
          var codeEl = block ? block.querySelector('pre code') : null;
          if (codeEl && typeof app.copyRawText === 'function') {
            app.copyRawText(codeEl.textContent || '');
          }
          return;
        }
        var editMsgBtn = e.target.closest('[data-edit-msg-idx]');
        if (editMsgBtn) {
          var eIdx = parseInt(editMsgBtn.getAttribute('data-edit-msg-idx'), 10);
          if (!isNaN(eIdx) && typeof app.openMessageEditor === 'function') {
            app.openMessageEditor(eIdx);
          }
          return;
        }
        var cancelEditBtn = e.target.closest('[data-cancel-edit-msg]');
        if (cancelEditBtn) {
          var cIdx = parseInt(cancelEditBtn.getAttribute('data-cancel-edit-msg'), 10);
          if (!isNaN(cIdx) && typeof app.cancelMessageEdit === 'function') {
            app.cancelMessageEdit(cIdx);
          }
          return;
        }
        var saveEditBtn = e.target.closest('[data-save-edit-msg]');
        if (saveEditBtn) {
          var svIdx = parseInt(saveEditBtn.getAttribute('data-save-edit-msg'), 10);
          if (!isNaN(svIdx) && typeof app.submitMessageEdit === 'function') {
            app.submitMessageEdit(svIdx);
          }
          return;
        }
        var speakMsgBtn = e.target.closest('[data-speak-msg-idx]');
        if (speakMsgBtn) {
          var sIdx = parseInt(speakMsgBtn.getAttribute('data-speak-msg-idx'), 10);
          if (!isNaN(sIdx) && typeof app.speakMessage === 'function') {
            app.speakMessage(sIdx);
          }
          return;
        }
        var msgCopyBtn = e.target.closest('[data-copy-msg-idx]');
        if (!msgCopyBtn) return;
        var idx = parseInt(msgCopyBtn.getAttribute('data-copy-msg-idx'), 10);
        if (isNaN(idx) || typeof app.copyMessage !== 'function') return;
        app.copyMessage(idx).then(function (ok) {
          if (!ok) return;
          var img = msgCopyBtn.querySelector('img');
          if (img) img.src = '../assets/icons/check.svg';
          msgCopyBtn.classList.add('is-copied');
          if (msgCopyBtn._copyTimer) clearTimeout(msgCopyBtn._copyTimer);
          msgCopyBtn._copyTimer = setTimeout(function () {
            if (img) img.src = '../assets/icons/copy.svg';
            msgCopyBtn.classList.remove('is-copied');
            msgCopyBtn._copyTimer = null;
          }, 1400);
        });
      });

      answerContent.addEventListener('input', function (e) {
        var ta = e.target && e.target.closest ? e.target.closest('.ais-msg-edit-input') : null;
        if (!ta) return;
        ta.style.height = 'auto';
        ta.style.height = Math.min(220, Math.max(54, ta.scrollHeight)) + 'px';
      });

      answerContent.addEventListener('keydown', function (e) {
        var ta = e.target && e.target.closest ? e.target.closest('.ais-msg-edit-input') : null;
        if (!ta) return;
        var idx = parseInt(ta.getAttribute('data-edit-input-idx'), 10);
        if (isNaN(idx)) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof app.cancelMessageEdit === 'function') app.cancelMessageEdit(idx);
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          if (typeof app.submitMessageEdit === 'function') app.submitMessageEdit(idx);
        }
      });
    }

    var boardBtn = document.getElementById('ais-send-board-btn');
    if (boardBtn) boardBtn.addEventListener('click', function () { app.sendToBoard(); });

    var boardNodesBtn = document.getElementById('ais-send-board-nodes-btn');
    if (boardNodesBtn) boardNodesBtn.addEventListener('click', function () { app.sendToBoardNodes(); });

    var docBtn = document.getElementById('ais-send-doc-btn');
    if (docBtn) docBtn.addEventListener('click', function () { app.sendToDocEditor(); });

    var exportBtn = document.getElementById('ais-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', function () { app.exportAnswer(); });

    var saveChatBtn = document.getElementById('ais-save-chat-btn');
    if (saveChatBtn) saveChatBtn.addEventListener('click', function () {
      if (typeof app.saveConversation === 'function') app.saveConversation();
    });

    var followBtn = document.getElementById('ais-followup-btn');
    if (followBtn) followBtn.addEventListener('click', function () {
      app.sendFollowUp();
      if (followIn) followIn.style.height = 'auto';
    });

    var followIn = document.getElementById('ais-followup-input');
    if (followIn) {
      followIn.addEventListener('input', function () {
        followIn.style.height = 'auto';
        followIn.style.height = Math.min(120, followIn.scrollHeight) + 'px';
      });
      followIn.addEventListener('keydown', function (e) {
        if (global.AiStudioMentions && global.AiStudioMentions.isOpen()) return;
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          app.sendFollowUp();
          followIn.style.height = 'auto';
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (global.AiStudioMentions && global.AiStudioMentions.isOpen()) {
          global.AiStudioMentions.close();
          return;
        }
        if (global.SlmService && typeof global.SlmService.abort === 'function') {
          global.SlmService.abort();
        }
        if (global.TtsService && global.TtsService.isSpeaking()) {
          global.TtsService.stop();
        }
        if (global.AiStudioVoice && typeof global.AiStudioVoice.stopListening === 'function') {
          global.AiStudioVoice.stopListening();
        }
      }
    });

    var newChatBtn = document.getElementById('ais-new-chat-btn');
    if (newChatBtn) newChatBtn.addEventListener('click', function () { app.clearChat(); });

    // ── Text-to-Speech Answer Read Aloud & Studio Tab ──────────────────────
    var speakAnsBtn = document.getElementById('ais-speak-btn');
    if (speakAnsBtn) {
      speakAnsBtn.addEventListener('click', function () {
        if (!global.TtsService) return;
        if (global.TtsService.isSpeaking()) {
          global.TtsService.stop();
          return;
        }
        var txt = (typeof app.getLastAnswerText === 'function' ? app.getLastAnswerText() : '') || '';
        txt = String(txt).trim();
        if (!txt) {
          var ansEl = document.getElementById('ais-answer-content');
          var bubbles = ansEl ? ansEl.querySelectorAll('.ais-chat-bubble.assistant') : null;
          var targetEl = (bubbles && bubbles.length) ? bubbles[bubbles.length - 1] : ansEl;
          txt = targetEl ? (targetEl.innerText || targetEl.textContent || '').trim() : '';
        }
        if (!txt) return;
        global.TtsService.speak(txt).then(function (res) {
          if (res && !res.ok && res.error && typeof global.showToast === 'function') {
            global.showToast(res.error, true);
          }
        });
      });
      if (global.AiStudioVoice && typeof global.AiStudioVoice.init === 'function') {
        global.AiStudioVoice.init();
      }
    }

    var ttsVoicesBtn = document.getElementById('ais-tts-voices-btn');
    if (ttsVoicesBtn) {
      ttsVoicesBtn.addEventListener('click', function () {
        if (typeof global.openTtsModelModal === 'function') global.openTtsModelModal();
      });
    }

    if (global.AiStudioChatMenu && typeof global.AiStudioChatMenu.init === 'function') {
      global.AiStudioChatMenu.init();
    }

    if (global.AiStudioMentions && typeof global.AiStudioMentions.init === 'function') {
      global.AiStudioMentions.init();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof global.initHamburger === 'function') global.initHamburger();
    bindEvents();
    if (global.AiStudioApp && typeof global.AiStudioApp.init === 'function') {
      global.AiStudioApp.init();
    }
    if (global.AiStudioTranslate && typeof global.AiStudioTranslate.init === 'function') {
      global.AiStudioTranslate.init();
    }
  });
})(typeof window !== 'undefined' ? window : this);
