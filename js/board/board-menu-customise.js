/**
 * Board Mini Action Menu Customisation
 * Lets users toggle visibility of items in:
 *   1. Note hover mini-actions bar (.wn-note-mini-actions)
 *   2. Node hover mini-actions (.con-node .con-emoji-dot, .con-node-preset-btn, etc.)
 *   3. Node right-click context menu icon/action rows (#con-ctx-menu)
 *
 * Uses a single injected <style id="bc-menu-visibility-style"> element for
 * zero-teardown live updates across all existing and newly created entities.
 * Stores only HIDDEN item ids in BOARD_CONFIG.menuVisibility so future buttons
 * default to visible (backward-compatible).
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'bc-menu-visibility-style';

  var NOTE_MINI_ITEMS = [
    { id: 'emoji', icon: '../assets/icons/emoji-smile.svg', labelKey: 'bcMenuItem_noteEmoji', fallback: 'Reaction emoji' },
    { id: 'blink', icon: '../assets/icons/blink.svg', labelKey: 'bcMenuItem_noteBlink', fallback: 'Blink / animate' },
    { id: 'hide', icon: '../assets/icons/mask.svg', labelKey: 'bcMenuItem_noteHide', fallback: 'Hide / reveal' },
    { id: 'fit-text', icon: '../assets/icons/fit-text.svg', labelKey: 'bcMenuItem_noteFitText', fallback: 'Fit text to box' },
    { id: 'fit-height', icon: '../assets/icons/fit-height.svg', labelKey: 'bcMenuItem_noteFitHeight', fallback: 'Fit height to text' },
    { id: 'lock-ratio', icon: '../assets/icons/aspect-ratio.svg', labelKey: 'bcMenuItem_noteLockRatio', fallback: 'Lock aspect ratio' },
    { id: 'lock', icon: '../assets/icons/lock.svg', labelKey: 'bcMenuItem_noteLock', fallback: 'Lock note' },
    { id: 'dictate', icon: '../assets/icons/mic.svg', labelKey: 'bcMenuItem_noteDictate', fallback: 'Dictate (speech to text)' },
    { id: 'speak', icon: '../assets/icons/volume.svg', labelKey: 'bcMenuItem_noteSpeak', fallback: 'Read aloud' },
    { id: 'translate', icon: '../assets/icons/globe.svg', labelKey: 'bcMenuItem_noteTranslate', fallback: 'Quick translate', devFeature: 'aiBoard' },
    { id: 'pos-highlight', icon: '../assets/icons/draw.svg', labelKey: 'bcMenuItem_notePosHighlight', fallback: 'Highlight POS' },
    { id: 'tr-sync', icon: '../assets/icons/refresh.svg', labelKey: 'bcMenuItem_noteTrSync', fallback: 'Translation sync', devFeature: 'aiBoard' },
    { id: 'katex', icon: '../assets/icons/info.svg', labelKey: 'bcMenuItem_noteKatex', fallback: 'Math (KaTeX) help' }
  ];

  var NODE_MINI_ITEMS = [
    { id: 'emoji', selector: '.con-node .con-emoji-dot', icon: '../assets/icons/emoji-smile.svg', labelKey: 'bcMenuItem_nodeMiniEmoji', fallback: 'Reaction emoji dot' },
    { id: 'preset', selector: '.con-node .con-node-preset-btn', icon: '../assets/icons/palette.svg', labelKey: 'bcMenuItem_nodeMiniPreset', fallback: 'Quick style preset' },
    { id: 'translate', selector: '.con-node .con-node-translate-btn', icon: '../assets/icons/globe.svg', labelKey: 'bcMenuItem_nodeMiniTranslate', fallback: 'Quick translate', devFeature: 'aiBoard' },
    { id: 'star', selector: '.con-node .con-node-star-btn', icon: '../assets/icons/star.svg', labelKey: 'bcMenuItem_nodeMiniStar', fallback: 'Star in database' },
    { id: 'note', selector: '.con-node .con-node-note-btn', icon: '../assets/icons/note.svg', labelKey: 'bcMenuItem_nodeMiniNote', fallback: 'Linked note toggle' }
  ];

  var NODE_VOCAB_ITEMS = [
    { id: 'syn', icon: '../assets/icons/syn.svg', labelKey: 'bcMenuItem_nodeSyn', fallback: 'Synonyms' },
    { id: 'ant', icon: '../assets/icons/ant.svg', labelKey: 'bcMenuItem_nodeAnt', fallback: 'Antonyms' },
    { id: 'def', icon: '../assets/icons/file-text.svg', labelKey: 'bcMenuItem_nodeDef', fallback: 'Definition (DEF)' },
    { id: 'ety', icon: '../assets/icons/book.svg', labelKey: 'bcMenuItem_nodeEty', fallback: 'Etymology (ETY)' },
    { id: 'trans', icon: '../assets/icons/french.svg', labelKey: 'bcMenuItem_nodeTrans', fallback: 'Translation (FR)' },
    { id: 'ipa', icon: '../assets/icons/ipa.svg', labelKey: 'bcMenuItem_nodeIpa', fallback: 'Pronunciation (IPA)' },
    { id: 'network', icon: '../assets/icons/network.svg', labelKey: 'bcMenuItem_nodeNetwork', fallback: 'Word network (NET)' },
    { id: 'ai-studio', icon: '../assets/icons/sparkles.svg', labelKey: 'bcMenuItem_nodeAiStudio', fallback: 'AI Studio', devFeature: 'aiBoard' },
    { id: 'speak', icon: '../assets/icons/volume.svg', labelKey: 'bcMenuItem_nodeSpeak', fallback: 'Read aloud' },
    { id: 'translate', icon: '../assets/icons/globe.svg', labelKey: 'bcMenuItem_nodeTranslate', fallback: 'Translate', devFeature: 'aiBoard' },
    { id: 'comp', icon: '../assets/icons/award.svg', labelKey: 'bcMenuItem_nodeComp', fallback: 'Competence tags' },
    { id: 'links', icon: '../assets/icons/links.svg', labelKey: 'bcMenuItem_nodeLinks', fallback: 'Links and tags' },
    { id: 'bookmark', icon: '../assets/icons/bookmark.svg', labelKey: 'bcMenuItem_nodeBookmark', fallback: 'Bookmark link' },
    { id: 'dict', icon: '../assets/icons/dictionary.svg', labelKey: 'bcMenuItem_nodeDict', fallback: 'Dictionary lookup' },
    { id: 'addconn', icon: '../assets/icons/plus.svg', labelKey: 'bcMenuItem_nodeAddConn', fallback: 'Add connected word' },
    { id: 'arrow-right', icon: '../assets/icons/arrow-right.svg', labelKey: 'bcMenuItem_nodeArrowRight', fallback: 'Arrow right (A to B)' },
    { id: 'arrow-left', icon: '../assets/icons/arrow-left.svg', labelKey: 'bcMenuItem_nodeArrowLeft', fallback: 'Arrow left (A from B)' },
    { id: 'arrow-both', icon: '../assets/icons/swap.svg', labelKey: 'bcMenuItem_nodeArrowBoth', fallback: 'Double arrow' }
  ];

  var NODE_ACTION_ITEMS = [
    { id: 'mask', icon: '../assets/icons/mask.svg', labelKey: 'bcMenuItem_nodeMask', fallback: 'Mask / hide word' },
    { id: 'add-note', icon: '../assets/icons/note.svg', labelKey: 'bcMenuItem_nodeAddNote', fallback: 'Add note' },
    { id: 'convert-note', icon: '../assets/icons/document-editor.svg', labelKey: 'bcMenuItem_nodeConvertNote', fallback: 'Convert to note' },
    { id: 'page', icon: '../assets/icons/page-number.svg', labelKey: 'bcMenuItem_nodePage', fallback: 'Page number' },
    { id: 'lock', icon: '../assets/icons/lock.svg', labelKey: 'bcMenuItem_nodeLock', fallback: 'Lock position' },
    { id: 'duplicate', icon: '../assets/icons/duplicate.svg', labelKey: 'bcMenuItem_nodeDuplicate', fallback: 'Duplicate' },
    { id: 'split', icon: '../assets/icons/split.svg', labelKey: 'bcMenuItem_nodeSplit', fallback: 'Split word' },
    { id: 'card', icon: '../assets/icons/word-card.svg', labelKey: 'bcMenuItem_nodeCard', fallback: 'Word card' },
    { id: 'dict-action', icon: '../assets/icons/dictionary.svg', labelKey: 'bcMenuItem_nodeDictAction', fallback: 'Dictionary action' },
    { id: 'ipa-kbd', icon: '../assets/icons/ipa-keyboard.svg', labelKey: 'bcMenuItem_nodeIpaKbd', fallback: 'IPA keyboard' },
    { id: 'lib', icon: '../assets/icons/library.svg', labelKey: 'bcMenuItem_nodeLib', fallback: 'Save to library' },
    { id: 'edit', icon: '../assets/icons/edit-word.svg', labelKey: 'bcMenuItem_nodeEdit', fallback: 'Edit word' },
    { id: 'blink', icon: '../assets/icons/blink.svg', labelKey: 'bcMenuItem_nodeBlink', fallback: 'Animate node' },
    { id: 'number', icon: '../assets/icons/number-badge.svg', labelKey: 'bcMenuItem_nodeNumber', fallback: 'Add number badge' },
    { id: 'clear-number', icon: '../assets/icons/clear-numbers.svg', labelKey: 'bcMenuItem_nodeClearNumber', fallback: 'Clear numbers' },
    { id: 'sort', icon: '../assets/icons/order.svg', labelKey: 'bcMenuItem_nodeSort', fallback: 'Sort selection' },
    { id: 'remove', icon: '../assets/icons/delete.svg', labelKey: 'bcMenuItem_nodeRemove', fallback: 'Remove word' }
  ];

  var NODE_MULTI_ITEMS = [
    { id: 'copy', icon: '../assets/icons/copy.svg', labelKey: 'bcMenuItem_multiCopy', fallback: 'Copy' },
    { id: 'cut', icon: '../assets/icons/scissors.svg', labelKey: 'bcMenuItem_multiCut', fallback: 'Cut' },
    { id: 'paste', icon: '../assets/icons/paste.svg', labelKey: 'bcMenuItem_multiPaste', fallback: 'Paste' },
    { id: 'multi-mask', icon: '../assets/icons/eye.svg', labelKey: 'bcMenuItem_multiMask', fallback: 'Hide / reveal all' },
    { id: 'conn-plain', icon: '../assets/icons/shape-line.svg', labelKey: 'bcMenuItem_multiConnPlain', fallback: 'Connect (plain link)' },
    { id: 'conn-forward', icon: '../assets/icons/arrow-right.svg', labelKey: 'bcMenuItem_multiConnForward', fallback: 'Connect (arrow)' },
    { id: 'conn-both', icon: '../assets/icons/swap.svg', labelKey: 'bcMenuItem_multiConnBoth', fallback: 'Connect (double arrow)' },
    { id: 'spread', icon: '../assets/icons/spread.svg', labelKey: 'bcMenuItem_multiSpread', fallback: 'Spread' },
    { id: 'compact', icon: '../assets/icons/compact.svg', labelKey: 'bcMenuItem_multiCompact', fallback: 'Compact' },
    { id: 'rotate90', icon: '../assets/icons/refresh.svg', labelKey: 'bcMenuItem_multiRotate90', fallback: 'Rotate 90 degrees' },
    { id: 'group', icon: '../assets/icons/group.svg', labelKey: 'bcMenuItem_multiGroup', fallback: 'Group' },
    { id: 'merge', icon: '../assets/icons/merge.svg', labelKey: 'bcMenuItem_multiMerge', fallback: 'Merge' },
    { id: 'multi-lib', icon: '../assets/icons/library.svg', labelKey: 'bcMenuItem_multiLib', fallback: 'Save selection to library' },
    { id: 'multi-ai-studio', icon: '../assets/icons/sparkles.svg', labelKey: 'bcMenuItem_multiAiStudio', fallback: 'AI Studio (selection)', devFeature: 'aiBoard' }
  ];

  var _CONN_IDS = ['addconn', 'arrow-right', 'arrow-left', 'arrow-both'];
  var _draft = { noteMini: [], nodeMini: [], nodeCtx: [] };
  var _devSubBound = false;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _isDevEnabled(featureKey) {
    if (!featureKey) return true;
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return !!global.DevFeatures.isEnabled(featureKey);
    }
    return true;
  }

  function _normalize(cfg) {
    var src = cfg && typeof cfg === 'object' ? cfg : {};
    return {
      noteMini: Array.isArray(src.noteMini) ? src.noteMini.filter(function (v) { return typeof v === 'string' && v; }) : [],
      nodeMini: Array.isArray(src.nodeMini) ? src.nodeMini.filter(function (v) { return typeof v === 'string' && v; }) : [],
      nodeCtx: Array.isArray(src.nodeCtx) ? src.nodeCtx.filter(function (v) { return typeof v === 'string' && v; }) : []
    };
  }

  function _escapeAttr(str) {
    return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function _ensureStyleEl() {
    var el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    return el;
  }

  function boardMenuCustomiseApply(menuVisibility) {
    var cfg = _normalize(menuVisibility);
    var styleEl = _ensureStyleEl();
    var rules = [];

    if (cfg.noteMini.length) {
      cfg.noteMini.forEach(function (id) {
        rules.push('.wn-note-mini-actions [data-action="' + _escapeAttr(id) + '"] { display: none !important; }');
      });
      var allNoteHidden = NOTE_MINI_ITEMS.every(function (item) {
        return cfg.noteMini.indexOf(item.id) !== -1 || !_isDevEnabled(item.devFeature);
      });
      if (allNoteHidden) {
        rules.push('.wn-note-mini-actions { display: none !important; }');
      }
    }

    NODE_MINI_ITEMS.forEach(function (item) {
      var hidden = cfg.nodeMini.indexOf(item.id) !== -1 || !_isDevEnabled(item.devFeature);
      if (hidden) {
        rules.push(item.selector + ' { display: none !important; }');
        if (item.id !== 'star') {
          rules.push('.con-node { --con-mini-w-' + item.id + ': 0px !important; }');
        }
      }
    });

    if (cfg.nodeCtx.length) {
      cfg.nodeCtx.forEach(function (id) {
        rules.push('#con-ctx-menu [data-menu-item="' + _escapeAttr(id) + '"] { display: none !important; }');
      });
      var allConnHidden = _CONN_IDS.every(function (id) { return cfg.nodeCtx.indexOf(id) !== -1; });
      if (allConnHidden) {
        rules.push('#con-ctx-relations-sep { display: none !important; }');
      }
    }

    var cssText = rules.join('\n');
    if (styleEl.textContent !== cssText) {
      styleEl.textContent = cssText;
    }
  }

  function _toggleItem(scope, id, visible) {
    var list = scope === 'noteMini' ? _draft.noteMini : (scope === 'nodeMini' ? _draft.nodeMini : _draft.nodeCtx);
    var idx = list.indexOf(id);
    if (visible && idx !== -1) {
      list.splice(idx, 1);
    } else if (!visible && idx === -1) {
      list.push(id);
    }
    boardMenuCustomiseApply(_draft);
    if (typeof global.boardCustomiseScheduleAutosave === 'function') {
      global.boardCustomiseScheduleAutosave('menu-visibility');
    }
  }

  function _renderGroup(containerId, items, scope, hiddenList) {
    var container = document.getElementById(containerId);
    if (!container) return;
    container.textContent = '';

    var hiddenSet = new Set(hiddenList);
    items.forEach(function (item) {
      if (item.devFeature && !_isDevEnabled(item.devFeature)) return;

      var label = document.createElement('label');
      label.className = 'bc-menu-check-item';
      var isVisible = !hiddenSet.has(item.id);
      if (!isVisible) label.classList.add('is-hidden');

      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = isVisible;
      chk.dataset.menuScope = scope;
      chk.dataset.menuId = item.id;
      chk.addEventListener('change', function () {
        var nowVisible = !!chk.checked;
        label.classList.toggle('is-hidden', !nowVisible);
        _toggleItem(scope, item.id, nowVisible);
      });

      var icon = document.createElement('img');
      icon.src = item.icon;
      icon.className = 'btn-icon bc-menu-check-icon';
      icon.alt = '';

      var txt = document.createElement('span');
      txt.className = 'bc-menu-check-label';
      txt.textContent = _t(item.labelKey, item.fallback);

      label.appendChild(chk);
      label.appendChild(icon);
      label.appendChild(txt);
      container.appendChild(label);
    });
  }

  function boardMenuCustomiseRender(menuVisibility) {
    var src = menuVisibility;
    if (!src && global.BOARD_CONFIG && global.BOARD_CONFIG.menuVisibility) {
      src = global.BOARD_CONFIG.menuVisibility;
    }
    _draft = _normalize(src);

    _renderGroup('bc-menu-note-mini-list', NOTE_MINI_ITEMS, 'noteMini', _draft.noteMini);
    _renderGroup('bc-menu-node-mini-list', NODE_MINI_ITEMS, 'nodeMini', _draft.nodeMini);
    _renderGroup('bc-menu-node-vocab-list', NODE_VOCAB_ITEMS, 'nodeCtx', _draft.nodeCtx);
    _renderGroup('bc-menu-node-actions-list', NODE_ACTION_ITEMS, 'nodeCtx', _draft.nodeCtx);
    _renderGroup('bc-menu-node-multi-list', NODE_MULTI_ITEMS, 'nodeCtx', _draft.nodeCtx);

    if (!_devSubBound && global.DevFeatures && typeof global.DevFeatures.onChange === 'function') {
      _devSubBound = true;
      global.DevFeatures.onChange(function () {
        boardMenuCustomiseApply(_draft);
        if (document.getElementById('bc-menu-note-mini-list')) {
          _renderGroup('bc-menu-note-mini-list', NOTE_MINI_ITEMS, 'noteMini', _draft.noteMini);
          _renderGroup('bc-menu-node-mini-list', NODE_MINI_ITEMS, 'nodeMini', _draft.nodeMini);
          _renderGroup('bc-menu-node-vocab-list', NODE_VOCAB_ITEMS, 'nodeCtx', _draft.nodeCtx);
          _renderGroup('bc-menu-node-actions-list', NODE_ACTION_ITEMS, 'nodeCtx', _draft.nodeCtx);
          _renderGroup('bc-menu-node-multi-list', NODE_MULTI_ITEMS, 'nodeCtx', _draft.nodeCtx);
        }
      });
    }
  }

  function boardMenuCustomiseSetAll(scope, visible) {
    if (scope === 'noteMini') {
      _draft.noteMini = visible ? [] : NOTE_MINI_ITEMS.map(function (i) { return i.id; });
    } else if (scope === 'nodeMini') {
      _draft.nodeMini = visible ? [] : NODE_MINI_ITEMS.map(function (i) { return i.id; });
    } else if (scope === 'nodeCtx') {
      _draft.nodeCtx = visible
        ? []
        : NODE_VOCAB_ITEMS.concat(NODE_ACTION_ITEMS, NODE_MULTI_ITEMS).map(function (i) { return i.id; });
    }
    boardMenuCustomiseRender(_draft);
    boardMenuCustomiseApply(_draft);
    if (typeof global.boardCustomiseScheduleAutosave === 'function') {
      global.boardCustomiseScheduleAutosave('menu-visibility');
    }
  }

  function boardMenuCustomiseCollect() {
    return {
      noteMini: _draft.noteMini.slice(),
      nodeMini: _draft.nodeMini.slice(),
      nodeCtx: _draft.nodeCtx.slice()
    };
  }

  function boardMenuCustomiseGetDefaults() {
    return { noteMini: [], nodeMini: [], nodeCtx: [] };
  }

  global.boardMenuCustomiseRender = boardMenuCustomiseRender;
  global.boardMenuCustomiseCollect = boardMenuCustomiseCollect;
  global.boardMenuCustomiseApply = boardMenuCustomiseApply;
  global.boardMenuCustomiseSetAll = boardMenuCustomiseSetAll;
  global.boardMenuCustomiseGetDefaults = boardMenuCustomiseGetDefaults;
})(typeof window !== 'undefined' ? window : this);
