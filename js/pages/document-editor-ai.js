/**
 * js/pages/document-editor-ai.js
 * Document Editor AI Studio Adapter using unified AiStudioPopover.
 */
(function (global) {
  'use strict';

  var _popoverInstance = null;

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

  function _notifyToast(msg, isError) {
    if (typeof global.showToast === 'function') global.showToast(msg, isError);
    else if (typeof global.mdbToast === 'function') global.mdbToast(msg, isError);
  }

  function _insertText(answerText, answerHtml, ctx, replace, closeCb) {
    if (!answerText) return;
    if (global.deAiEditorBridge) {
      var ok = false;
      if (replace && typeof global.deAiEditorBridge.replaceSelection === 'function') {
        ok = global.deAiEditorBridge.replaceSelection(answerText, answerHtml, ctx);
      } else if (typeof global.deAiEditorBridge.insertAnswer === 'function') {
        ok = global.deAiEditorBridge.insertAnswer(answerText, answerHtml, ctx);
      }
      if (ok) {
        _notifyToast(_t('deAiInsertedToast', 'Inserted into document'));
        if (typeof closeCb === 'function') closeCb();
        return;
      }
    }
    if (typeof global.insertTextAtCursor === 'function') {
      global.insertTextAtCursor(answerText);
      _notifyToast(_t('deAiInsertedToast', 'Inserted into document'));
      if (typeof closeCb === 'function') closeCb();
    }
  }

  function _ensurePopover() {
    if (_popoverInstance) return _popoverInstance;
    if (global.AiStudioPopover && typeof global.AiStudioPopover.create === 'function') {
      _popoverInstance = global.AiStudioPopover.create({
        toolId: 'document-editor',
        popoverId: 'de-ai-popover',
        resolveContext: function () {
          var ctx = (global.deAiEditorBridge && typeof global.deAiEditorBridge.getSelectionContext === 'function')
            ? (global.deAiEditorBridge.getSelectionContext() || {})
            : {};
          var selText = String(ctx.text || '').trim();
          var pills = [];
          var primaryWords = [];
          var textContext = '';
          if (selText) {
            var preview = selText.length > 36 ? (selText.slice(0, 34) + '…') : selText;
            pills.push({ label: preview, isNote: selText.indexOf(' ') !== -1 });
            if (selText.split(/\s+/).length <= 3) {
              primaryWords.push(selText);
              textContext = 'Selected word(s): "' + selText + '"';
            } else {
              textContext = 'Text:\n"""\n' + selText.slice(0, 1400) + '\n"""';
            }
          }
          return {
            text: selText,
            pills: pills,
            primaryWords: primaryWords,
            textContext: textContext,
            hasContext: Boolean(selText),
            anchorRect: ctx.rect || null
          };
        },
        secondaryAction: {
          label: _t('deAiReplaceSelection', 'Replace'),
          onClick: function (txt, html, ctx, closeCb) {
            _insertText(txt, html, ctx, true, closeCb);
          }
        },
        primaryAction: {
          label: _t('deAiInsertIntoDoc', 'Insert'),
          icon: '../assets/icons/document-editor.svg',
          onClick: function (txt, html, ctx, closeCb) {
            _insertText(txt, html, ctx, false, closeCb);
          }
        },
        toast: _notifyToast
      });
    }
    return _popoverInstance;
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      var ch = new BroadcastChannel('cmt-ai-studio');
      ch.addEventListener('message', function (e) {
        var msg = e && e.data;
        if (msg && msg.type === 'insert-to-doc-editor' && msg.text) {
          _insertText(msg.text, msg.text, null, false, null);
        }
      });
      if (typeof global.addEventListener === 'function') {
        global.addEventListener('beforeunload', function () {
          try { ch.close(); } catch (_) {}
        }, { once: true });
      }
    }
  } catch (_) {}

  global.deAiOpenPopover = function (options, anchorEl) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiDocumentEditor')) return;
    var inst = _ensurePopover();
    if (inst) inst.openPopover(options, anchorEl);
  };
  global.deAiClosePopover = function () {
    if (_popoverInstance) _popoverInstance.closePopover();
  };
  global.deAiAskQuestion = function () {
    if (_popoverInstance) _popoverInstance.askQuestion();
  };
})(typeof window !== 'undefined' ? window : this);
