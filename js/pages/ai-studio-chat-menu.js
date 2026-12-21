/**
 * js/pages/ai-studio-chat-menu.js
 * Right-click context menu for selected text in the AI Studio chat thread.
 * Lets users ask a question about, define, get an example for, explain, or copy the selection.
 */
(function (global) {
  'use strict';

  var _menuEl = null;
  var _selectedText = '';
  var _bound = false;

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

  function _truncate(str, max) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    return s.length > max ? (s.slice(0, max - 1) + '…') : s;
  }

  function _getSelectionInContainer(container) {
    if (!container || typeof global.getSelection !== 'function') return '';
    var sel = global.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    var text = String(sel.toString() || '').trim();
    if (!text) return '';
    var anchor = sel.anchorNode;
    var focus = sel.focusNode;
    var inside = (anchor && container.contains(anchor)) || (focus && container.contains(focus));
    return inside ? text : '';
  }

  function close() {
    if (global.SaveToDatabase && typeof global.SaveToDatabase.hideSubmenuNow === 'function') {
      global.SaveToDatabase.hideSubmenuNow();
    }
    if (_menuEl) _menuEl.hidden = true;
    _selectedText = '';
  }

  function _handleAction(action) {
    var text = _selectedText;
    close();
    if (!text) return;
    var app = global.AiStudioApp;
    if (!app) return;

    if (action === 'read-aloud') {
      if (global.TtsMiniPlayer && typeof global.TtsMiniPlayer.speak === 'function') {
        global.TtsMiniPlayer.speak(text);
      } else if (global.TtsService && typeof global.TtsService.speak === 'function') {
        global.TtsService.speak(text);
      }
      return;
    }

    if (action === 'copy') {
      if (typeof app.copyRawText === 'function') app.copyRawText(text);
      return;
    }

    if (action === 'ask') {
      var bar = document.getElementById('ais-followup-bar');
      var input = document.getElementById('ais-followup-input');
      if (bar) bar.hidden = false;
      if (input) {
        var template = _t('aisSelAskAboutPrompt', 'About "{text}": ');
        input.value = template.replace('{text}', _truncate(text, 120));
        input.disabled = false;
        input.style.height = 'auto';
        input.style.height = Math.min(120, input.scrollHeight) + 'px';
        input.focus();
        try {
          input.setSelectionRange(input.value.length, input.value.length);
        } catch (_) {}
      }
      return;
    }

    var promptText = '';
    if (action === 'define') {
      promptText = _t('aisSelDefinePrompt', 'Briefly define "{text}".').replace('{text}', text);
    } else if (action === 'example') {
      promptText = _t('aisSelExamplePrompt', 'Give one simple example sentence using "{text}".').replace('{text}', text);
    } else if (action === 'explain') {
      promptText = _t('aisSelExplainPrompt', 'Explain "{text}" in simple terms.').replace('{text}', text);
    }
    if (promptText && typeof app.sendFollowUp === 'function') {
      app.sendFollowUp(promptText);
    }
  }

  function _ensureMenu() {
    if (_menuEl) return _menuEl;
    var menu = document.createElement('div');
    menu.id = 'ais-chat-ctx-menu';
    menu.className = 'ais-ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    menu.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-chat-ctx-action]');
      if (!btn) return;
      _handleAction(btn.getAttribute('data-chat-ctx-action'));
    });
    document.body.appendChild(menu);
    _menuEl = menu;
    return menu;
  }

  function open(text, clientX, clientY) {
    var clean = String(text || '').trim();
    if (!clean) return;
    var menu = _ensureMenu();
    _selectedText = clean;
    var preview = _truncate(clean, 30);

    var html = [
      '<div class="ais-ctx-sublabel" title="' + _esc(clean) + '">"' + _esc(preview) + '"</div>',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="read-aloud"><img src="../assets/icons/volume.svg" alt="" /><span>' + _esc(_t('viewerReadAloud', 'Read Aloud')) + '</span></button>',
      '<div class="ais-ctx-sep"></div>',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="ask"><img src="../assets/icons/chat.svg" alt="" /><span>' + _esc(_t('aisSelAskAbout', 'Ask about this…')) + '</span></button>',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="define"><img src="../assets/icons/book.svg" alt="" /><span>' + _esc(_t('aisSelDefine', 'Define')) + '</span></button>',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="example"><img src="../assets/icons/sparkles.svg" alt="" /><span>' + _esc(_t('aisSelExample', 'Example sentence')) + '</span></button>',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="explain"><img src="../assets/icons/lightbulb.svg" alt="" /><span>' + _esc(_t('aisSelExplain', 'Explain simply')) + '</span></button>',
      '<div class="ais-ctx-sep"></div>',
      (global.SaveToDatabase && typeof global.SaveToDatabase.buildTriggerButtonHtml === 'function')
        ? global.SaveToDatabase.buildTriggerButtonHtml('ais-ctx-item') + '<div class="ais-ctx-sep"></div>'
        : '',
      '<button type="button" class="ais-ctx-item" data-chat-ctx-action="copy"><img src="../assets/icons/copy.svg" alt="" /><span>' + _esc(_t('boardAiCopyAnswer', 'Copy')) + '</span></button>'
    ];
    menu.innerHTML = html.join('');
    if (global.SaveToDatabase && typeof global.SaveToDatabase.wireTriggerButton === 'function') {
      global.SaveToDatabase.wireTriggerButton(menu, function () { return _selectedText; }, {
        onSelectType: function () { close(); }
      });
    }
    menu.hidden = false;

    var rect = menu.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth || 1024;
    var vh = global.innerHeight || document.documentElement.clientHeight || 768;
    var left = Math.max(8, Math.min(clientX, vw - rect.width - 8));
    var top = Math.max(8, Math.min(clientY, vh - rect.height - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function init() {
    if (_bound) return;
    var answerEl = document.getElementById('ais-answer-content');
    if (!answerEl) return;
    _bound = true;

    answerEl.addEventListener('contextmenu', function (e) {
      var selected = _getSelectionInContainer(answerEl);
      if (!selected) return;
      e.preventDefault();
      e.stopPropagation();
      open(selected, e.clientX, e.clientY);
    });

    answerEl.addEventListener('scroll', close, { passive: true });

    document.addEventListener('pointerdown', function (e) {
      var inSub = global.SaveToDatabase && typeof global.SaveToDatabase.isInsideSubmenu === 'function' && global.SaveToDatabase.isInsideSubmenu(e.target);
      if (_menuEl && !_menuEl.hidden && !_menuEl.contains(e.target) && !inSub) {
        close();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });

    global.addEventListener('resize', close);
    global.addEventListener('blur', close);
  }

  global.AiStudioChatMenu = {
    init: init,
    open: open,
    close: close
  };
})(typeof window !== 'undefined' ? window : this);
