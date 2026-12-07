/**
 * js/css-studio/css-studio-detach.js
 * Detachable always-on-top Element Inspector window for CSS Studio,
 * synchronized with the main CSS Studio window via BroadcastChannel.
 */
(function (global) {
  'use strict';

  var params = new URLSearchParams(global.location.search || '');
  var detachPanel = params.get('detach'); // 'inspector' | null
  var isDetached = detachPanel === 'inspector';

  var sessionId = isDetached
    ? (params.get('sessionId') || 'default')
    : (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7));

  var channel = (typeof BroadcastChannel !== 'undefined')
    ? new BroadcastChannel('cmt-cs-detach-' + sessionId)
    : null;

  var _inspectorOut = false;
  var _remoteCss = '';
  var _remoteIsCustom = false;
  var _cssRaf = 0;

  function tr(key, fallback) {
    try {
      if (typeof global.t === 'function') {
        var v = global.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback;
  }

  function setMainDetachedState(isOut) {
    if (isDetached) return;
    _inspectorOut = !!isOut;
    document.body.classList.toggle('cs-inspector-detached', _inspectorOut);
    var btn = document.getElementById('csInspDetachBtn');
    if (btn) btn.classList.toggle('active', _inspectorOut);
  }

  function applyDetachedBodyClasses() {
    if (!isDetached) return;
    document.body.classList.add('cs-detached-inspector');
    document.title = tr('deInspTitle', 'Inspector') + ' — ' + tr('cssStudioTitle', 'CSS Studio');
  }

  function sendInitState() {
    if (!channel || isDetached) return;
    var app = global.CssStudioApp;
    var insp = global.CssStudioInspector;
    channel.postMessage({
      type: 'init-state',
      css: app && typeof app.getCurrentCss === 'function' ? app.getCurrentCss() : '',
      isCustom: app && typeof app.isCustom === 'function' ? app.isCustom() : false,
      snapshot: insp && typeof insp.getSnapshot === 'function' ? insp.getSnapshot() : null
    });
  }

  if (channel) {
    channel.addEventListener('message', function (ev) {
      var msg = ev.data;
      if (!msg || typeof msg !== 'object') return;

      if (!isDetached) {
        if (msg.type === 'hello') {
          setMainDetachedState(true);
          sendInitState();
        } else if (msg.type === 'bye') {
          setMainDetachedState(false);
        } else if (msg.type === 'css-update' && typeof msg.css === 'string') {
          var app = global.CssStudioApp;
          if (app && typeof app.applyCssChange === 'function') {
            app.applyCssChange(msg.css, 'detach-inspector');
          }
        } else if (msg.type === 'jump-to-css') {
          var app2 = global.CssStudioApp;
          if (app2 && typeof app2.switchEditorMode === 'function') {
            app2.switchEditorMode('code');
            setTimeout(function () {
              if (global.CssStudioEditor) {
                if (Array.isArray(msg.rules) && msg.rules.length) {
                  global.CssStudioEditor.highlightRules(msg.rules);
                }
                global.CssStudioEditor.revealLine(msg.line || 1);
              }
            }, 50);
          }
        } else if (msg.type === 'clear-selection') {
          if (global.CssStudioInspector && typeof global.CssStudioInspector.clearSelection === 'function') {
            global.CssStudioInspector.clearSelection();
          }
        } else if (msg.type === 'select-ancestor') {
          if (global.CssStudioInspector && typeof global.CssStudioInspector.selectAncestorByDistance === 'function') {
            global.CssStudioInspector.selectAncestorByDistance(msg.distance);
          }
        }
      } else {
        if (msg.type === 'init-state') {
          _remoteCss = typeof msg.css === 'string' ? msg.css : '';
          _remoteIsCustom = !!msg.isCustom;
          if (global.CssStudioInspector && typeof global.CssStudioInspector.applyRemoteState === 'function') {
            global.CssStudioInspector.applyRemoteState(msg.snapshot || null);
          }
        } else if (msg.type === 'css-update') {
          _remoteCss = typeof msg.css === 'string' ? msg.css : '';
          if (typeof msg.isCustom === 'boolean') _remoteIsCustom = msg.isCustom;
          if (global.CssStudioInspector && typeof global.CssStudioInspector.refreshFromCss === 'function') {
            global.CssStudioInspector.refreshFromCss();
          }
        } else if (msg.type === 'theme-meta') {
          if (typeof msg.isCustom === 'boolean') _remoteIsCustom = msg.isCustom;
        } else if (msg.type === 'inspector-select') {
          if (typeof msg.css === 'string') _remoteCss = msg.css;
          if (typeof msg.isCustom === 'boolean') _remoteIsCustom = msg.isCustom;
          if (global.CssStudioInspector && typeof global.CssStudioInspector.applyRemoteState === 'function') {
            global.CssStudioInspector.applyRemoteState(msg.snapshot || null);
          }
        }
      }
    });
  }

  function openDetachedInspector() {
    if (isDetached) return;
    var reuseId = 'cs-detach-inspector-' + sessionId;
    if (global.electronApi && typeof global.electronApi.openHtml === 'function') {
      global.electronApi.openHtml({
        file: 'css-studio.html',
        query: { detach: 'inspector', sessionId: sessionId },
        width: 370,
        height: 440,
        alwaysOnTop: true,
        reuseId: reuseId
      });
    } else {
      var url = 'css-studio.html?detach=inspector&sessionId=' + encodeURIComponent(sessionId);
      global.open(url, reuseId, 'width=370,height=440');
    }
    setMainDetachedState(true);
  }

  function redockAndClose() {
    if (!isDetached) return;
    if (channel) {
      try { channel.postMessage({ type: 'bye' }); } catch (_) {}
    }
    global.close();
  }

  function notifyCssChanged(cssText, isCustomFlag) {
    if (!channel) return;
    if (!isDetached && !_inspectorOut) return;
    if (_cssRaf) cancelAnimationFrame(_cssRaf);
    _cssRaf = requestAnimationFrame(function () {
      _cssRaf = 0;
      try {
        channel.postMessage({
          type: 'css-update',
          css: String(cssText || ''),
          isCustom: typeof isCustomFlag === 'boolean' ? isCustomFlag : undefined
        });
      } catch (_) {}
    });
  }

  function notifyThemeMeta(isCustomFlag) {
    if (!channel || isDetached || !_inspectorOut) return;
    try {
      channel.postMessage({ type: 'theme-meta', isCustom: !!isCustomFlag });
    } catch (_) {}
  }

  function notifyInspectorSelect(snapshot, cssText, isCustomFlag) {
    if (!channel || isDetached || !_inspectorOut) return;
    try {
      channel.postMessage({
        type: 'inspector-select',
        snapshot: snapshot || null,
        css: typeof cssText === 'string' ? cssText : undefined,
        isCustom: typeof isCustomFlag === 'boolean' ? isCustomFlag : undefined
      });
    } catch (_) {}
  }

  function notifyJumpToCss(line, rules) {
    if (!channel || !isDetached) return;
    try {
      channel.postMessage({ type: 'jump-to-css', line: line || 1, rules: rules || [] });
    } catch (_) {}
  }

  function notifyClearSelection() {
    if (!channel || !isDetached) return;
    try {
      channel.postMessage({ type: 'clear-selection' });
    } catch (_) {}
  }

  function sendSelectAncestor(distance) {
    if (!channel || !isDetached) return;
    try {
      channel.postMessage({ type: 'select-ancestor', distance: distance });
    } catch (_) {}
  }

  function initDetachedWindow() {
    if (!isDetached) return;
    applyDetachedBodyClasses();
    if (channel) {
      try { channel.postMessage({ type: 'hello' }); } catch (_) {}
    }
    global.addEventListener('beforeunload', function () {
      if (channel) {
        try { channel.postMessage({ type: 'bye' }); } catch (_) {}
      }
    });
  }

  global.CssStudioDetach = {
    isDetached: function () { return isDetached; },
    isInspectorOut: function () { return _inspectorOut; },
    getRemoteCss: function () { return _remoteCss; },
    setRemoteCss: function (css) { _remoteCss = String(css || ''); },
    isRemoteCustom: function () { return _remoteIsCustom; },
    openDetachedInspector: openDetachedInspector,
    redockAndClose: redockAndClose,
    initDetachedWindow: initDetachedWindow,
    notifyCssChanged: notifyCssChanged,
    notifyThemeMeta: notifyThemeMeta,
    notifyInspectorSelect: notifyInspectorSelect,
    notifyJumpToCss: notifyJumpToCss,
    notifyClearSelection: notifyClearSelection,
    sendSelectAncestor: sendSelectAncestor
  };
})(window);
