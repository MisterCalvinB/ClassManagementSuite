/* Shared Modal / Docked Side Panel / Floating / Detached OS Window controller.
 * Transforms existing modal overlays into 4 user-selectable modes:
 *   - modal    : original centered backdrop modal
 *   - docked   : right-docked non-blocking side drawer (resizable)
 *   - floating : in-page draggable/resizable floating panel
 *   - detached : separate native child BrowserWindow (with web window.open fallback)
 *
 * Preserves 100% of existing DOM IDs, closures, event listeners, and autosave.
 */
(function (global) {
  'use strict';

  if (global.SidePanelController) return;

  var VALID_MODES = ['modal', 'docked', 'floating'];
  var DEFAULT_MIN_WIDTH = 340;
  var DEFAULT_WIDTH = 520;
  var ICON_PREFIX = '../assets/icons/';

  var _apps = Object.create(null);
  var _detached = Object.create(null); // key: appId:panelId -> { popup, placeholder, panelEl, overlayEl, app, cfg, reattaching }
  var _cleanupBound = false;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v1 = global.i18n.t(key);
      if (v1 && v1 !== key) return v1;
    }
    if (typeof global.t === 'function') {
      var v2 = global.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback;
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _storageKeys(app) {
    var prefix = app.storagePrefix || ('cmt-sp-' + app.appId);
    return {
      mode: prefix + '-mode',
      width: prefix + '-width'
    };
  }

  function _loadMode(app) {
    var fallback = app.defaultMode && VALID_MODES.indexOf(app.defaultMode) !== -1
      ? app.defaultMode
      : 'docked';
    try {
      var raw = localStorage.getItem(_storageKeys(app).mode);
      if (raw && VALID_MODES.indexOf(raw) !== -1) return raw;
      return fallback;
    } catch (_) {
      return fallback;
    }
  }

  function _saveMode(app, mode) {
    if (VALID_MODES.indexOf(mode) === -1) return;
    try { localStorage.setItem(_storageKeys(app).mode, mode); } catch (_) {}
  }

  function _loadWidth(app) {
    var minW = app.minWidth || DEFAULT_MIN_WIDTH;
    var defW = app.defaultWidth || DEFAULT_WIDTH;
    try {
      var w = parseInt(localStorage.getItem(_storageKeys(app).width), 10);
      return Number.isFinite(w) && w >= minW ? w : defW;
    } catch (_) {
      return defW;
    }
  }

  function _saveWidth(app, w) {
    try { localStorage.setItem(_storageKeys(app).width, String(Math.round(w))); } catch (_) {}
  }

  function _applyWidth(app, px) {
    var minW = app.minWidth || DEFAULT_MIN_WIDTH;
    var maxW = Math.max(minW, Math.floor(window.innerWidth * 0.78));
    app._width = Math.max(minW, Math.min(maxW, px));
    document.documentElement.style.setProperty('--cmt-sp-width', app._width + 'px');
    // Keep Board CSS variable alias in sync
    if (app.appId === 'board') {
      document.documentElement.style.setProperty('--bsd-width', app._width + 'px');
    }
  }

  function _syncNavTop(app) {
    var selector = app.navSelector || '#app-nav, .app-header, header, .toolbar';
    var nav = document.querySelector(selector);
    var h = nav ? Math.round(nav.getBoundingClientRect().height) : 52;
    var topPx = Math.max(36, Math.min(120, h));
    document.documentElement.style.setProperty('--cmt-sp-top', topPx + 'px');
    if (app.appId === 'board') {
      document.documentElement.style.setProperty('--bsd-top', topPx + 'px');
    }
  }

  function _resolvePanelEl(ov, cfg) {
    if (!ov) return null;
    if (cfg.panelId) {
      var byId = document.getElementById(cfg.panelId);
      if (byId) return byId;
      // Check detached popups
      var dk = cfg._appId + ':' + cfg.id;
      if (_detached[dk]) return _detached[dk].panelEl;
    }
    if (cfg.panelSelector) {
      var found = ov.querySelector(cfg.panelSelector);
      if (found) return found;
    }
    return ov.firstElementChild || null;
  }

  function _isOverlayOpen(ov, cfg) {
    if (!ov) return false;
    var dk = cfg._appId + ':' + cfg.id;
    if (_detached[dk] && _detached[dk].popup && !_detached[dk].popup.closed) {
      return true;
    }
    if (typeof cfg.isOpen === 'function') {
      try { return !!cfg.isOpen(ov); } catch (_) {}
    }
    if (ov.hidden) return false;
    if (ov.getAttribute('aria-hidden') === 'true') return false;
    var cs = window.getComputedStyle(ov);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function _openPanelDefault(ov) {
    if (!ov) return;
    ov.hidden = false;
    ov.style.display = 'flex';
    ov.classList.add('active', 'open');
    ov.setAttribute('aria-hidden', 'false');
  }

  function _closePanelDefault(ov) {
    if (!ov) return;
    ov.hidden = true;
    ov.style.display = 'none';
    ov.classList.remove('active', 'open');
    ov.setAttribute('aria-hidden', 'true');
  }

  function _switchTo(app, targetId) {
    var target = null;
    for (var i = 0; i < app.panels.length; i++) {
      var p = app.panels[i];
      if (p.id === targetId) {
        target = p;
      } else {
        var oOv = document.getElementById(p.overlayId);
        var dk = app.appId + ':' + p.id;
        if (_detached[dk]) {
          if (app._mode === 'docked') reattach(app.appId, p.id, true);
        } else if (_isOverlayOpen(oOv, p)) {
          if (typeof p.closeFn === 'function') p.closeFn(oOv);
          else _closePanelDefault(oOv);
        }
      }
    }
    if (target) {
      var tKey = app.appId + ':' + target.id;
      if (_detached[tKey] && _detached[tKey].popup && !_detached[tKey].popup.closed) {
        try { _detached[tKey].popup.focus(); } catch (_) {}
        return;
      }
      var tOv = document.getElementById(target.overlayId);
      if (!_isOverlayOpen(tOv, target)) {
        if (typeof target.openFn === 'function') target.openFn(tOv);
        else _openPanelDefault(tOv);
      }
    }
  }

  function _applyModeToApp(app) {
    var mode = app._mode;
    app.panels.forEach(function (cfg) {
      var ov = document.getElementById(cfg.overlayId);
      var panel = _resolvePanelEl(ov, cfg);
      if (!ov || !panel) return;
      ov.classList.remove('cmt-sp-mode-modal', 'cmt-sp-mode-docked', 'cmt-sp-mode-floating');
      ov.classList.add('cmt-sp-mode-' + mode);
      if (mode !== 'floating') {
        panel.style.transform = '';
      }
      var sel = panel.querySelector('.cmt-sp-mode-select');
      if (sel && sel.value !== mode) sel.value = mode;
      var hdr = panel.querySelector(cfg.headerSelector || '.modal-header');
      if (hdr) hdr.classList.toggle('cmt-sp-drag-handle', mode === 'floating');
    });
  }

  function setMode(appId, mode) {
    var app = _apps[appId];
    if (!app || VALID_MODES.indexOf(mode) === -1) return;
    app._mode = mode;
    _saveMode(app, mode);
    _applyModeToApp(app);
    if (mode !== 'modal') {
      document.body.style.overflow = '';
    }
  }

  function toggleMode(appId) {
    var app = _apps[appId];
    if (!app) return;
    var next = app._mode === 'docked' ? 'floating' : (app._mode === 'floating' ? 'modal' : 'docked');
    setMode(appId, next);
  }

  function _cloneStylesToPopup(popupDoc) {
    try {
      var base = popupDoc.createElement('base');
      base.href = document.location.href;
      popupDoc.head.appendChild(base);
    } catch (_) {}

    // Mirror html attributes (data-theme, classes, lang)
    try {
      var srcHtml = document.documentElement;
      var dstHtml = popupDoc.documentElement;
      for (var i = 0; i < srcHtml.attributes.length; i++) {
        var attr = srcHtml.attributes[i];
        dstHtml.setAttribute(attr.name, attr.value);
      }
      if (srcHtml.style && srcHtml.style.cssText) {
        dstHtml.style.cssText = srcHtml.style.cssText;
      }
    } catch (_) {}

    // Clone stylesheets and inline styles in document order
    var nodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
    for (var j = 0; j < nodes.length; j++) {
      try {
        popupDoc.head.appendChild(nodes[j].cloneNode(true));
      } catch (_) {}
    }

    // Ensure side-panel.css is present even if loaded dynamically
    if (!popupDoc.querySelector('link[href*="side-panel.css"]')) {
      try {
        var spLink = popupDoc.createElement('link');
        spLink.rel = 'stylesheet';
        spLink.href = '../css/side-panel.css';
        popupDoc.head.appendChild(spLink);
      } catch (_) {}
    }
  }

  function _ensureGlobalCleanup() {
    if (_cleanupBound) return;
    _cleanupBound = true;
    window.addEventListener('beforeunload', function () {
      Object.keys(_detached).forEach(function (k) {
        var rec = _detached[k];
        if (rec && rec.popup && !rec.popup.closed) {
          try { rec.popup.close(); } catch (_) {}
        }
      });
    });
  }

  function detach(appId, panelId) {
    var app = _apps[appId];
    if (!app) return false;
    var cfg = app.panels.find(function (p) { return p.id === panelId; });
    if (!cfg) return false;
    var key = appId + ':' + panelId;
    if (_detached[key] && _detached[key].popup && !_detached[key].popup.closed) {
      try { _detached[key].popup.focus(); } catch (_) {}
      return true;
    }

    var ov = document.getElementById(cfg.overlayId);
    var panelEl = _resolvePanelEl(ov, cfg);
    if (!ov || !panelEl) return false;

    // Make sure panel is open before detaching
    if (!_isOverlayOpen(ov, cfg)) {
      if (typeof cfg.openFn === 'function') cfg.openFn(ov);
      else _openPanelDefault(ov);
    }

    var w = Math.max(400, Math.min(960, Math.round(panelEl.getBoundingClientRect().width || app._width || DEFAULT_WIDTH)));
    var h = Math.max(420, Math.min(window.screen.availHeight - 60, Math.round(panelEl.getBoundingClientRect().height || 700)));
    var left = Math.max(0, Math.round(window.screenX + window.outerWidth - w - 24));
    var top = Math.max(0, Math.round(window.screenY + 60));
    var frameName = 'cmt-panel:' + appId.replace(/[^a-z0-9_-]/gi, '') + ':' + panelId.replace(/[^a-z0-9_-]/gi, '');
    var features = 'popup=yes,width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',resizable=yes,scrollbars=yes';

    var popup = null;
    try {
      popup = window.open('about:blank', frameName, features);
    } catch (_) {
      popup = null;
    }

    if (!popup) {
      setMode(appId, 'floating');
      _toast(_t('spPopupBlocked', 'Popup blocked by browser; switched to floating mode'), true);
      return false;
    }

    _ensureGlobalCleanup();

    var pDoc = popup.document;
    pDoc.open();
    pDoc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + _esc(_t(cfg.labelKey, cfg.fallbackLabel || panelId)) + '</title></head><body class="cmt-sp-detached-body"></body></html>');
    pDoc.close();

    _cloneStylesToPopup(pDoc);

    // Top bar inside detached window
    var topbar = pDoc.createElement('div');
    topbar.className = 'cmt-sp-detached-topbar';
    if (cfg.icon) {
      var ic = pDoc.createElement('img');
      ic.className = 'cmt-sp-topbar-icon';
      ic.src = cfg.icon;
      ic.alt = '';
      topbar.appendChild(ic);
    }
    var titleEl = pDoc.createElement('div');
    titleEl.className = 'cmt-sp-detached-title';
    titleEl.textContent = _t(cfg.labelKey, cfg.fallbackLabel || panelId);
    topbar.appendChild(titleEl);

    var redockBtn = pDoc.createElement('button');
    redockBtn.type = 'button';
    redockBtn.className = 'cmt-sp-redock-btn';
    var rdIcon = pDoc.createElement('img');
    rdIcon.src = ICON_PREFIX + 'layout.svg';
    rdIcon.alt = '';
    var rdLabel = pDoc.createElement('span');
    rdLabel.textContent = _t('spReattach', 'Re-dock');
    redockBtn.appendChild(rdIcon);
    redockBtn.appendChild(rdLabel);
    redockBtn.addEventListener('click', function () {
      reattach(appId, panelId, false);
    });
    topbar.appendChild(redockBtn);

    var host = pDoc.createElement('div');
    host.className = 'cmt-sp-detached-host';
    pDoc.body.appendChild(topbar);
    pDoc.body.appendChild(host);

    // Leave a comment placeholder inside the opener overlay
    var placeholder = document.createComment('cmt-sp-placeholder:' + key);
    if (panelEl.parentNode) {
      panelEl.parentNode.insertBefore(placeholder, panelEl);
    }

    // Move live panel DOM node to detached window
    panelEl.style.transform = '';
    host.appendChild(panelEl);
    ov.classList.add('cmt-sp-is-detached');
    document.body.style.overflow = '';

    var rec = {
      popup: popup,
      placeholder: placeholder,
      panelEl: panelEl,
      overlayEl: ov,
      app: app,
      cfg: cfg,
      reattaching: false
    };
    _detached[key] = rec;

    var onPopupUnload = function () {
      if (rec.reattaching) return;
      reattach(appId, panelId, true);
    };
    popup.addEventListener('beforeunload', onPopupUnload);
    popup.addEventListener('pagehide', onPopupUnload);

    return true;
  }

  function reattach(appId, panelId, shouldClose) {
    var key = appId + ':' + panelId;
    var rec = _detached[key];
    if (!rec || rec.reattaching) return false;
    rec.reattaching = true;
    delete _detached[key];

    try {
      if (rec.placeholder && rec.placeholder.parentNode) {
        rec.placeholder.parentNode.insertBefore(rec.panelEl, rec.placeholder);
        rec.placeholder.parentNode.removeChild(rec.placeholder);
      } else if (rec.overlayEl) {
        rec.overlayEl.appendChild(rec.panelEl);
      }
    } catch (_) {}

    if (rec.overlayEl) {
      rec.overlayEl.classList.remove('cmt-sp-is-detached');
    }

    try {
      if (rec.popup && !rec.popup.closed) {
        rec.popup.close();
      }
    } catch (_) {}

    _applyModeToApp(rec.app);

    if (shouldClose) {
      if (typeof rec.cfg.closeFn === 'function') rec.cfg.closeFn(rec.overlayEl);
      else _closePanelDefault(rec.overlayEl);
    }
    return true;
  }

  function isDetached(panelIdOrKey) {
    if (_detached[panelIdOrKey]) return true;
    var keys = Object.keys(_detached);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].slice(-panelIdOrKey.length - 1) === ':' + panelIdOrKey) return true;
    }
    return false;
  }

  function getEl(id) {
    var el = document.getElementById(id);
    if (el) return el;
    var keys = Object.keys(_detached);
    for (var i = 0; i < keys.length; i++) {
      var rec = _detached[keys[i]];
      if (rec && rec.popup && !rec.popup.closed && rec.popup.document) {
        var found = rec.popup.document.getElementById(id);
        if (found) return found;
      }
    }
    return null;
  }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _attachResizeHandle(app, panel) {
    if (panel.querySelector('.cmt-sp-resize-handle')) return;
    var handle = document.createElement('div');
    handle.className = 'cmt-sp-resize-handle';
    handle.title = _t('spResizeHelp', 'Drag to resize panel');
    panel.appendChild(handle);

    var rafId = null;
    var nextWidth = app._width;

    handle.addEventListener('pointerdown', function (e) {
      if (app._mode !== 'docked') return;
      e.preventDefault();
      e.stopPropagation();
      handle.classList.add('is-resizing');
      var startX = e.clientX;
      var startWidth = panel.getBoundingClientRect().width || app._width;

      function onMove(ev) {
        nextWidth = startWidth + (startX - ev.clientX);
        if (rafId) return;
        rafId = requestAnimationFrame(function () {
          rafId = null;
          _applyWidth(app, nextWidth);
        });
      }

      function onUp() {
        handle.classList.remove('is-resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        _applyWidth(app, nextWidth);
        _saveWidth(app, app._width);
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function _attachDragToHeader(app, panel, header) {
    var tx = 0;
    var ty = 0;
    var rafId = null;

    header.addEventListener('pointerdown', function (e) {
      if (app._mode !== 'floating') return;
      if (e.target.closest('button, input, select, textarea, a, .cmt-sp-controls, .cmt-sp-switch-strip')) return;
      e.preventDefault();
      var startX = e.clientX;
      var startY = e.clientY;
      var baseTx = tx;
      var baseTy = ty;

      function onMove(ev) {
        tx = baseTx + (ev.clientX - startX);
        ty = baseTy + (ev.clientY - startY);
        if (rafId) return;
        rafId = requestAnimationFrame(function () {
          rafId = null;
          panel.style.transform = 'translate3d(' + Math.round(tx) + 'px,' + Math.round(ty) + 'px,0)';
        });
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        panel.style.transform = 'translate3d(' + Math.round(tx) + 'px,' + Math.round(ty) + 'px,0)';
        app._dragState = { tx: tx, ty: ty };
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function _decoratePanel(app, cfg) {
    var ov = document.getElementById(cfg.overlayId);
    var panel = _resolvePanelEl(ov, cfg);
    if (!ov || !panel) return;

    ov.classList.add('cmt-sp-overlay', 'cmt-sp-mode-' + app._mode);
    panel.classList.add('cmt-sp-panel');
    _attachResizeHandle(app, panel);

    if (panel.querySelector('.cmt-sp-controls')) return;

    var header = panel.querySelector(cfg.headerSelector || '.modal-header');
    if (!header) {
      header = document.createElement('div');
      header.className = 'cmt-sp-auto-bar';
      var tSpan = document.createElement('span');
      tSpan.className = 'cmt-sp-auto-title';
      tSpan.textContent = _t(cfg.labelKey, cfg.fallbackLabel || cfg.id);
      header.appendChild(tSpan);
      panel.insertBefore(header, panel.firstChild);
    }

    var controls = document.createElement('div');
    controls.className = 'cmt-sp-controls';

    // Tab switcher strip when multiple panels belong to the same group
    if (app.panels.length > 1 && app.showSwitchStrip !== false) {
      var strip = document.createElement('div');
      strip.className = 'cmt-sp-switch-strip';
      strip.setAttribute('role', 'tablist');

      app.panels.forEach(function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cmt-sp-switch-btn' + (item.id === cfg.id ? ' active' : '');
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', item.id === cfg.id ? 'true' : 'false');
        if (item.icon) {
          var img = document.createElement('img');
          img.src = item.icon;
          img.alt = '';
          btn.appendChild(img);
        }
        var span = document.createElement('span');
        span.textContent = _t(item.labelKey, item.fallbackLabel || item.id);
        btn.appendChild(span);
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (item.id !== cfg.id) _switchTo(app, item.id);
        });
        strip.appendChild(btn);
      });
      controls.appendChild(strip);
    }

    // 3 in-page mode selector: Modal / Dock / Float
    var modeSel = document.createElement('select');
    modeSel.className = 'cmt-sp-mode-select';
    modeSel.setAttribute('aria-label', _t('spToggleModeHelp', 'Switch panel display mode'));
    modeSel.title = _t('spToggleModeHelp', 'Switch between Modal, Docked, and Floating modes');
    var modeOpts = [
      { value: 'docked', label: _t('spDock', 'Dock') },
      { value: 'floating', label: _t('spFloat', 'Float') },
      { value: 'modal', label: _t('spModal', 'Modal') }
    ];
    modeOpts.forEach(function (mo) {
      var opt = document.createElement('option');
      opt.value = mo.value;
      opt.textContent = mo.label;
      if (app._mode === mo.value) opt.selected = true;
      modeSel.appendChild(opt);
    });
    modeSel.addEventListener('change', function (e) {
      e.stopPropagation();
      setMode(app.appId, modeSel.value);
    });
    modeSel.addEventListener('click', function (e) { e.stopPropagation(); });
    controls.appendChild(modeSel);

    // 4th option: Detach into separate OS window
    var detachBtn = document.createElement('button');
    detachBtn.type = 'button';
    detachBtn.className = 'cmt-sp-detach-btn';
    detachBtn.title = _t('spDetachHelp', 'Open this panel in a separate window');
    var dImg = document.createElement('img');
    dImg.src = ICON_PREFIX + 'external-link.svg';
    dImg.alt = '';
    var dSpan = document.createElement('span');
    dSpan.textContent = _t('spDetach', 'Detach');
    detachBtn.appendChild(dImg);
    detachBtn.appendChild(dSpan);
    detachBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      detach(app.appId, cfg.id);
    });
    controls.appendChild(detachBtn);

    // Insert just before close button (or its header actions wrapper) when inside a header element
    var closeBtn = header.querySelector('button[aria-label="Close"], .bc-ie-close-btn, .modal-close, .close-modal, .td-modal-close, .slm-modal-close-btn');
    var anchor = closeBtn;
    while (anchor && anchor.parentNode && anchor.parentNode !== header) {
      anchor = anchor.parentNode;
    }
    if (!anchor) {
      anchor = header.querySelector('.mdb-modal-hd-actions');
    }
    if (anchor && anchor.parentNode === header) {
      header.insertBefore(controls, anchor);
    } else {
      header.appendChild(controls);
    }

    _attachDragToHeader(app, panel, header);

    // Keep background interactive in docked/floating modes and avoid stacking docked siblings
    if (typeof MutationObserver !== 'undefined') {
      var wasOpen = _isOverlayOpen(ov, cfg);
      new MutationObserver(function () {
        var nowOpen = _isOverlayOpen(ov, cfg);
        if (nowOpen && !wasOpen) {
          _syncNavTop(app);
          if (app._mode !== 'modal') {
            document.body.style.overflow = '';
          }
          if (app._mode === 'docked') {
            app.panels.forEach(function (other) {
              if (other.id !== cfg.id) {
                var oOv = document.getElementById(other.overlayId);
                if (_isOverlayOpen(oOv, other) && !isDetached(app.appId + ':' + other.id)) {
                  if (typeof other.closeFn === 'function') other.closeFn(oOv);
                  else _closePanelDefault(oOv);
                }
              }
            });
          }
        }
        wasOpen = nowOpen;
      }).observe(ov, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden', 'hidden'] });
    }
  }

  function _initApp(app) {
    _syncNavTop(app);
    _applyWidth(app, app._width);
    app.panels.forEach(function (cfg) {
      _decoratePanel(app, cfg);
    });
    _applyModeToApp(app);
  }

  function register(config) {
    if (!config || !config.appId || !Array.isArray(config.panels)) return null;
    var app = {
      appId: config.appId,
      storagePrefix: config.storagePrefix || ('cmt-sp-' + config.appId),
      navSelector: config.navSelector || null,
      minWidth: config.minWidth || DEFAULT_MIN_WIDTH,
      defaultWidth: config.defaultWidth || DEFAULT_WIDTH,
      defaultMode: config.defaultMode || 'docked',
      showSwitchStrip: config.showSwitchStrip !== false,
      panels: config.panels.map(function (p) {
        var copy = Object.assign({}, p);
        copy._appId = config.appId;
        return copy;
      }),
      _mode: 'docked',
      _width: DEFAULT_WIDTH,
      _dragState: null
    };
    app._mode = _loadMode(app);
    app._width = _loadWidth(app);
    _apps[app.appId] = app;

    var run = function () { _initApp(app); };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }

    window.addEventListener('resize', function () {
      _syncNavTop(app);
      _applyWidth(app, app._width);
    });

    return {
      open: function (panelId) { _switchTo(app, panelId); },
      setMode: function (mode) { setMode(app.appId, mode); },
      toggleMode: function () { toggleMode(app.appId); },
      getMode: function () { return app._mode; },
      setWidth: function (w) { _applyWidth(app, w); _saveWidth(app, app._width); },
      getDragState: function () { return app._dragState; },
      detach: function (panelId) { return detach(app.appId, panelId); },
      reattach: function (panelId, close) { return reattach(app.appId, panelId, close); }
    };
  }

  global.SidePanelController = {
    register: register,
    open: function (appId, panelId) { if (_apps[appId]) _switchTo(_apps[appId], panelId); },
    setMode: setMode,
    toggleMode: toggleMode,
    getMode: function (appId) { return _apps[appId] ? _apps[appId]._mode : 'modal'; },
    setWidth: function (appId, w) { if (_apps[appId]) { _applyWidth(_apps[appId], w); _saveWidth(_apps[appId], _apps[appId]._width); } },
    detach: detach,
    reattach: reattach,
    isDetached: isDetached,
    getEl: getEl
  };
})(window);
