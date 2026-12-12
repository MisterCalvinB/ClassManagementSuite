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

    var newPresetBtn = document.getElementById('ais-new-preset-btn');
    if (newPresetBtn) newPresetBtn.addEventListener('click', function () { app.openPresetForm(null); });

    var cancelPresetBtn = document.getElementById('ais-cancel-preset-btn');
    if (cancelPresetBtn) cancelPresetBtn.addEventListener('click', function () { app.closePresetForm(); });

    var savePresetBtn = document.getElementById('ais-save-preset-btn');
    if (savePresetBtn) savePresetBtn.addEventListener('click', function () { app.savePresetFromForm(); });

    var presetsList = document.getElementById('ais-presets-list');
    if (presetsList) {
      presetsList.addEventListener('click', function (e) {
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
    }

    var histList = document.getElementById('ais-history-list');
    if (histList) {
      histList.addEventListener('click', function (e) {
        var item = e.target.closest('[data-history-idx]');
        if (item) {
          app.restoreHistory(parseInt(item.getAttribute('data-history-idx'), 10));
        }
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
      });
    }

    var lenToggle = document.getElementById('ais-length-toggle');
    if (lenToggle) {
      lenToggle.addEventListener('click', function (e) {
        var btn = e.target.closest('.ais-toggle-btn');
        if (!btn) return;
        var len = btn.getAttribute('data-length') === 'long' ? 'long' : 'brief';
        app.setAnswerLength(len);
        Array.from(lenToggle.querySelectorAll('.ais-toggle-btn')).forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-length') === len);
        });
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

    var qIn = document.getElementById('ais-question-input');
    if (qIn) {
      qIn.addEventListener('keydown', function (e) {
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

    var boardBtn = document.getElementById('ais-send-board-btn');
    if (boardBtn) boardBtn.addEventListener('click', function () { app.sendToBoard(); });

    var boardNodesBtn = document.getElementById('ais-send-board-nodes-btn');
    if (boardNodesBtn) boardNodesBtn.addEventListener('click', function () { app.sendToBoardNodes(); });

    var docBtn = document.getElementById('ais-send-doc-btn');
    if (docBtn) docBtn.addEventListener('click', function () { app.sendToDocEditor(); });

    var exportBtn = document.getElementById('ais-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', function () { app.exportAnswer(); });

    var followBtn = document.getElementById('ais-followup-btn');
    if (followBtn) followBtn.addEventListener('click', function () { app.sendFollowUp(); });

    var followIn = document.getElementById('ais-followup-input');
    if (followIn) {
      followIn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          app.sendFollowUp();
        }
      });
    }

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
      if (global.TtsService && typeof global.TtsService.onStateChange === 'function') {
        global.TtsService.onStateChange(function (st) {
          var lbl = speakAnsBtn.querySelector('span');
          if (!lbl) return;
          var tr = global.i18n && typeof global.i18n.t === 'function' ? global.i18n.t : function (k) { return k; };
          lbl.textContent = (st === 'speaking' || st === 'synthesizing')
            ? (tr('aisTtsStopBtn') !== 'aisTtsStopBtn' ? tr('aisTtsStopBtn') : 'Stop')
            : (tr('ttsReadAloudBtn') !== 'ttsReadAloudBtn' ? tr('ttsReadAloudBtn') : 'Read aloud');
        });
      }
    }

    var ttsVoicesBtn = document.getElementById('ais-tts-voices-btn');
    if (ttsVoicesBtn) {
      ttsVoicesBtn.addEventListener('click', function () {
        if (typeof global.openTtsModelModal === 'function') global.openTtsModelModal();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof global.initHamburger === 'function') global.initHamburger();
    bindEvents();
    if (global.AiStudioApp && typeof global.AiStudioApp.init === 'function') {
      global.AiStudioApp.init();
    }
  });
})(typeof window !== 'undefined' ? window : this);
