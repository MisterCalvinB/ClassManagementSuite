/* Board — Floating / Docked Side Drawer controller for Customise, Search, and History.
 * Transforms the 3 existing overlays into non-blocking right-docked or draggable
 * floating drawers while preserving 100% of existing DOM IDs, listeners, and autosave.
 */
(function () {
  'use strict';

  var STORAGE_MODE_KEY = 'cmt-board-drawer-mode';
  var STORAGE_WIDTH_KEY = 'cmt-board-drawer-width';
  var MIN_WIDTH = 340;
  var DEFAULT_WIDTH = 520;

  var PANELS = [
    {
      id: 'customise',
      overlayId: 'board-customise-overlay',
      panelId: 'board-customise-modal',
      headerSelector: '.bc-header',
      icon: '../assets/icons/palette.svg',
      labelKey: 'bsdTabCustomise',
      fallbackLabel: 'Customise',
      openFn: function () { if (typeof window.boardCustomiseOpen === 'function') window.boardCustomiseOpen(window._bcActiveTab || 'nodes'); },
      closeFn: function () { if (typeof window.boardCustomiseClose === 'function') window.boardCustomiseClose(); }
    },
    {
      id: 'search',
      overlayId: 'search-modal-overlay',
      panelId: 'search-modal-dialog',
      headerSelector: '.search-modal-header',
      icon: '../assets/icons/search.svg',
      labelKey: 'bsdTabSearch',
      fallbackLabel: 'Search',
      openFn: function () {
        if (typeof window.openVocabSearchModal === 'function') window.openVocabSearchModal();
        else {
          var ov = document.getElementById('search-modal-overlay');
          if (ov) { ov.style.display = 'flex'; ov.classList.add('active'); ov.setAttribute('aria-hidden', 'false'); }
        }
      },
      closeFn: function () {
        if (typeof window.closeVocabSearchModal === 'function') window.closeVocabSearchModal();
        else {
          var ov = document.getElementById('search-modal-overlay');
          if (ov) { ov.style.display = 'none'; ov.classList.remove('active'); ov.setAttribute('aria-hidden', 'true'); }
        }
      }
    },
    {
      id: 'history',
      overlayId: 'history-modal-overlay',
      panelId: 'history-modal-dialog',
      headerSelector: '.history-modal-header',
      icon: '../assets/icons/history.svg',
      labelKey: 'bsdTabHistory',
      fallbackLabel: 'History',
      openFn: function () {
        if (typeof window.openHistoryModal === 'function') window.openHistoryModal();
        else {
          var ov = document.getElementById('history-modal-overlay');
          if (ov) { ov.style.display = 'flex'; ov.classList.add('active'); ov.setAttribute('aria-hidden', 'false'); }
        }
      },
      closeFn: function () {
        if (typeof window.closeHistoryModal === 'function') window.closeHistoryModal();
        else {
          var ov = document.getElementById('history-modal-overlay');
          if (ov) { ov.style.display = 'none'; ov.classList.remove('active'); ov.setAttribute('aria-hidden', 'true'); }
        }
      }
    }
  ];

  function _t(key, fallback) {
    if (typeof window.t === 'function') {
      var val = window.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _loadMode() {
    try { return localStorage.getItem(STORAGE_MODE_KEY) === 'floating' ? 'floating' : 'docked'; }
    catch (_) { return 'docked'; }
  }

  function _saveMode(mode) {
    try { localStorage.setItem(STORAGE_MODE_KEY, mode); } catch (_) {}
  }

  function _loadWidth() {
    try {
      var w = parseInt(localStorage.getItem(STORAGE_WIDTH_KEY), 10);
      return Number.isFinite(w) && w >= MIN_WIDTH ? w : DEFAULT_WIDTH;
    } catch (_) { return DEFAULT_WIDTH; }
  }

  function _saveWidth(w) {
    try { localStorage.setItem(STORAGE_WIDTH_KEY, String(Math.round(w))); } catch (_) {}
  }

  function _isOverlayOpen(ov) {
    if (!ov) return false;
    if (ov.id === 'history-modal-overlay' || ov.id === 'search-modal-overlay') {
      return ov.style.display !== 'none' && ov.getAttribute('aria-hidden') !== 'true';
    }
    return ov.classList.contains('active');
  }

  var _mode = _loadMode();
  var _width = _loadWidth();
  var _dragState = null;

  function _applyWidth(px) {
    var maxW = Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.78));
    _width = Math.max(MIN_WIDTH, Math.min(maxW, px));
    document.documentElement.style.setProperty('--bsd-width', _width + 'px');
  }

  function _syncNavTop() {
    var nav = document.getElementById('app-nav');
    var h = nav ? Math.round(nav.getBoundingClientRect().height) : 52;
    document.documentElement.style.setProperty('--bsd-top', Math.max(36, h) + 'px');
  }

  function _applyModeToAll() {
    var floating = _mode === 'floating';
    PANELS.forEach(function (cfg) {
      var ov = document.getElementById(cfg.overlayId);
      var panel = document.getElementById(cfg.panelId);
      if (!ov || !panel) return;
      ov.classList.toggle('bsd-floating', floating);
      if (!floating) {
        panel.style.transform = '';
      }
      var btn = panel.querySelector('.bsd-mode-btn');
      if (btn) {
        var span = btn.querySelector('span');
        if (span) span.textContent = floating ? _t('bsdDock', 'Dock') : _t('bsdFloat', 'Float');
        btn.setAttribute('aria-pressed', floating ? 'true' : 'false');
      }
      var hdr = panel.querySelector(cfg.headerSelector);
      if (hdr) hdr.classList.toggle('bsd-drag-handle', floating);
    });
  }

  function _toggleMode() {
    _mode = _mode === 'floating' ? 'docked' : 'floating';
    _saveMode(_mode);
    _applyModeToAll();
  }

  function _switchTo(targetId) {
    PANELS.forEach(function (cfg) {
      if (cfg.id !== targetId) {
        var ov = document.getElementById(cfg.overlayId);
        if (_isOverlayOpen(ov)) cfg.closeFn();
      }
    });
    var target = PANELS.find(function (p) { return p.id === targetId; });
    if (target) {
      var tOv = document.getElementById(target.overlayId);
      if (!_isOverlayOpen(tOv)) target.openFn();
    }
  }

  function _attachResizeHandle(panel) {
    if (panel.querySelector('.bsd-resize-handle')) return;
    var handle = document.createElement('div');
    handle.className = 'bsd-resize-handle';
    handle.title = 'Drag to resize drawer';
    panel.appendChild(handle);

    var rafId = null;
    var nextWidth = _width;

    handle.addEventListener('pointerdown', function (e) {
      if (_mode === 'floating') return;
      e.preventDefault();
      e.stopPropagation();
      handle.classList.add('is-resizing');
      var startX = e.clientX;
      var startWidth = panel.getBoundingClientRect().width || _width;

      function onMove(ev) {
        nextWidth = startWidth + (startX - ev.clientX);
        if (rafId) return;
        rafId = requestAnimationFrame(function () {
          rafId = null;
          _applyWidth(nextWidth);
        });
      }

      function onUp() {
        handle.classList.remove('is-resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        _applyWidth(nextWidth);
        _saveWidth(_width);
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function _attachDragToHeader(panel, header) {
    var tx = 0;
    var ty = 0;
    var rafId = null;

    header.addEventListener('pointerdown', function (e) {
      if (_mode !== 'floating') return;
      if (e.target.closest('button, input, select, textarea, a, .bsd-switch-strip')) return;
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
        _dragState = { tx: tx, ty: ty };
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function _decoratePanel(cfg) {
    var ov = document.getElementById(cfg.overlayId);
    var panel = document.getElementById(cfg.panelId);
    if (!ov || !panel) return;

    ov.classList.add('bsd-overlay');
    panel.classList.add('bsd-panel');
    _attachResizeHandle(panel);

    var header = panel.querySelector(cfg.headerSelector);
    if (!header || header.querySelector('.bsd-switch-strip')) return;

    var strip = document.createElement('div');
    strip.className = 'bsd-switch-strip';
    strip.setAttribute('role', 'tablist');

    PANELS.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bsd-switch-btn' + (item.id === cfg.id ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', item.id === cfg.id ? 'true' : 'false');
      var img = document.createElement('img');
      img.src = item.icon;
      img.alt = '';
      var span = document.createElement('span');
      span.textContent = _t(item.labelKey, item.fallbackLabel);
      btn.appendChild(img);
      btn.appendChild(span);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (item.id !== cfg.id) _switchTo(item.id);
      });
      strip.appendChild(btn);
    });

    var modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = 'bsd-mode-btn';
    modeBtn.dataset.hoverHelp = _t('bsdToggleModeHelp', 'Toggle between right-docked side drawer and floating window');
    var modeImg = document.createElement('img');
    modeImg.src = '../assets/icons/layout.svg';
    modeImg.alt = '';
    var modeSpan = document.createElement('span');
    modeSpan.textContent = _mode === 'floating' ? _t('bsdDock', 'Dock') : _t('bsdFloat', 'Float');
    modeBtn.appendChild(modeImg);
    modeBtn.appendChild(modeSpan);
    modeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      _toggleMode();
    });

    // Place controls just before the close button if present
    var closeBtn = header.querySelector('button[aria-label="Close"], .bc-ie-close-btn');
    if (closeBtn && closeBtn.parentNode === header) {
      header.insertBefore(strip, closeBtn);
      header.insertBefore(modeBtn, closeBtn);
    } else {
      header.appendChild(strip);
      header.appendChild(modeBtn);
    }

    _attachDragToHeader(panel, header);

    // Ensure non-blocking canvas: do NOT lock body scrolling when drawer opens
    if (typeof MutationObserver !== 'undefined') {
      var wasOpen = _isOverlayOpen(ov);
      new MutationObserver(function () {
        var nowOpen = _isOverlayOpen(ov);
        if (nowOpen && !wasOpen) {
          _syncNavTop();
          document.body.style.overflow = '';
          // Close other docked drawers so they don't stack
          if (_mode === 'docked') {
            PANELS.forEach(function (other) {
              if (other.id !== cfg.id) {
                var oOv = document.getElementById(other.overlayId);
                if (_isOverlayOpen(oOv)) other.closeFn();
              }
            });
          }
        }
        wasOpen = nowOpen;
      }).observe(ov, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] });
    }
  }

  function _init() {
    _syncNavTop();
    _applyWidth(_width);
    PANELS.forEach(_decoratePanel);
    _applyModeToAll();
    window.addEventListener('resize', function () {
      _syncNavTop();
      _applyWidth(_width);
    });
  }

  window.BoardSideDrawer = {
    open: _switchTo,
    toggleMode: _toggleMode,
    getMode: function () { return _mode; },
    setWidth: function (w) { _applyWidth(w); _saveWidth(_width); },
    getDragState: function () { return _dragState; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})();
