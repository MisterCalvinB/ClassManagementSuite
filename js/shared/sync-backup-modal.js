/**
 * js/shared/sync-backup-modal.js
 * Shared Sync / Backup progress modal with a minimizable floating corner popover.
 * Light Neobrutalist UI, SVG-only icons, and in-place DOM updates (smooth-dom-sync).
 */
(function (global) {
  'use strict';

  var _styleInjected = false;
  var _domReady = false;
  var _state = {
    kind: 'sync',       // 'sync' | 'backup'
    status: 'idle',     // 'idle' | 'running' | 'success' | 'error' | 'conflicts'
    minimized: false,
    visible: false,
    location: '',
    size: null,
    onReviewConflicts: null
  };

  var _els = {};

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function getAssetsPrefix() {
    try {
      var p = (global.location && global.location.pathname) || '';
      return p.indexOf('/pages/') !== -1 || p.indexOf('\\pages\\') !== -1 ? '../assets/icons/' : 'assets/icons/';
    } catch (_) {
      return '../assets/icons/';
    }
  }

  function iconPath(name) {
    return getAssetsPrefix() + name;
  }

  function formatBytes(bytes) {
    var b = Number(bytes);
    if (!Number.isFinite(b) || b < 0) return '';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB';
    return (b / 1073741824).toFixed(2) + ' GB';
  }

  function openLocation(targetPath) {
    var p = targetPath || _state.location;
    if (!p) return;
    if (global.electronApi && typeof global.electronApi.showInFolder === 'function') {
      global.electronApi.showInFolder({ absolutePath: p }).catch(function () {});
    } else if (global.electronApi && typeof global.electronApi.openNative === 'function') {
      global.electronApi.openNative({ absolutePath: p }).catch(function () {});
    }
  }

  function injectStyles() {
    if (_styleInjected || !document.head) return;
    _styleInjected = true;
    var css = [
      '@keyframes cmtSbSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }',
      '@keyframes cmtSbIndeterminate { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }',
      '.cmt-sb-overlay { position: fixed; inset: 0; z-index: 10050; background: rgba(51,51,51,0.35); display: flex; align-items: center; justify-content: center; padding: 16px; opacity: 0; pointer-events: none; transition: opacity 0.18s ease; }',
      '.cmt-sb-overlay.open { opacity: 1; pointer-events: auto; }',
      '.cmt-sb-modal { width: 100%; max-width: 440px; background: #ffffff; border: 2px solid #333333; border-radius: 10px; box-shadow: 4px 4px 0 #555555; font-family: "Lexend", system-ui, sans-serif; color: #222222; overflow: hidden; transform: translateY(8px) scale(0.98); transition: transform 0.18s ease, opacity 0.18s ease; }',
      '.cmt-sb-overlay.open .cmt-sb-modal { transform: translateY(0) scale(1); }',
      '.cmt-sb-hdr { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; background: #f5f5f0; border-bottom: 2px solid #333333; }',
      '.cmt-sb-hdr-left { display: flex; align-items: center; gap: 10px; min-width: 0; }',
      '.cmt-sb-hdr-icon { width: 20px; height: 20px; flex-shrink: 0; }',
      '.cmt-sb-hdr-icon.spinning { animation: cmtSbSpin 1.1s linear infinite; }',
      '.cmt-sb-title { margin: 0; font-size: 0.98rem; font-weight: 700; color: #222222; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.cmt-sb-hdr-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }',
      '.cmt-sb-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; background: #ffffff; border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555; cursor: pointer; transition: transform 0.12s ease; }',
      '.cmt-sb-icon-btn:hover { transform: translate(-1px, -1px); }',
      '.cmt-sb-icon-btn:active { transform: translate(1px, 1px); }',
      '.cmt-sb-icon-btn img { width: 14px; height: 14px; pointer-events: none; }',
      '.cmt-sb-body { padding: 16px 14px; display: flex; flex-direction: column; gap: 10px; }',
      '.cmt-sb-detail { margin: 0; font-size: 0.86rem; color: #555555; word-break: break-word; }',
      '.cmt-sb-track { width: 100%; height: 10px; background: #e8e8e2; border: 2px solid #333333; border-radius: 6px; overflow: hidden; position: relative; }',
      '.cmt-sb-bar { height: 100%; width: 40%; background: #5b8fcc; border-radius: 3px; will-change: transform; }',
      '.cmt-sb-bar.running { animation: cmtSbIndeterminate 1.25s ease-in-out infinite; }',
      '.cmt-sb-bar.success { width: 100%; background: #6abf8e; animation: none; transform: none; }',
      '.cmt-sb-bar.error { width: 100%; background: #c96b6b; animation: none; transform: none; }',
      '.cmt-sb-bar.conflicts { width: 100%; background: #e2c96e; animation: none; transform: none; }',
      '.cmt-sb-msg { margin: 0; font-size: 0.88rem; font-weight: 500; color: #222222; line-height: 1.4; }',
      '.cmt-sb-msg.is-error { color: #a83b3b; }',
      '.cmt-sb-msg.is-success { color: #2b6e4a; }',
      '.cmt-sb-msg.is-conflicts { color: #7a5c00; }',
      '.cmt-sb-size { margin: 0; font-size: 0.82rem; font-weight: 600; color: #555555; }',
      '.cmt-sb-ftr { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 10px 14px; background: #f5f5f0; border-top: 2px solid #333333; flex-wrap: wrap; }',
      '.cmt-sb-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; font-family: inherit; font-size: 0.84rem; font-weight: 600; border: 2px solid #333333; border-radius: 6px; box-shadow: 2px 2px 0 #555555; cursor: pointer; background: #ffffff; color: #222222; transition: transform 0.12s ease; }',
      '.cmt-sb-btn:hover { transform: translate(-1px, -1px); }',
      '.cmt-sb-btn:active { transform: translate(1px, 1px); }',
      '.cmt-sb-btn-primary { background: #5b8fcc; color: #ffffff; }',
      '.cmt-sb-btn-warn { background: #e2c96e; color: #222222; }',
      '.cmt-sb-btn img { width: 14px; height: 14px; }',
      /* Floating corner popover */
      '.cmt-sb-popover { position: fixed; right: 20px; bottom: 20px; z-index: 10049; display: flex; align-items: center; gap: 10px; max-width: 340px; padding: 9px 12px; background: #ffffff; border: 2px solid #333333; border-radius: 10px; box-shadow: 3px 3px 0 #555555; font-family: "Lexend", system-ui, sans-serif; color: #222222; cursor: pointer; opacity: 0; pointer-events: none; transform: translateY(12px); transition: opacity 0.18s ease, transform 0.18s ease; }',
      '.cmt-sb-popover.open { opacity: 1; pointer-events: auto; transform: translateY(0); }',
      '.cmt-sb-popover.status-success { background: #f3fbf6; }',
      '.cmt-sb-popover.status-error { background: #fdf3f3; }',
      '.cmt-sb-popover.status-conflicts { background: #fdf9ea; }',
      '.cmt-sb-pop-icon { width: 18px; height: 18px; flex-shrink: 0; }',
      '.cmt-sb-pop-icon.spinning { animation: cmtSbSpin 1.1s linear infinite; }',
      '.cmt-sb-pop-info { display: flex; flex-direction: column; flex: 1; min-width: 0; }',
      '.cmt-sb-pop-text { font-size: 0.84rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.cmt-sb-pop-size { font-size: 0.74rem; font-weight: 500; color: #555555; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.cmt-sb-pop-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }',
      '.cmt-sb-pop-btn { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; background: #f5f5f0; border: 1.5px solid #333333; border-radius: 4px; cursor: pointer; }',
      '.cmt-sb-pop-btn img { width: 12px; height: 12px; pointer-events: none; }',
      '.cmt-sb-btn[hidden], .cmt-sb-icon-btn[hidden], .cmt-sb-pop-btn[hidden], .cmt-sb-detail[hidden], .cmt-sb-size[hidden], .cmt-sb-pop-size[hidden] { display: none !important; }'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'cmtSyncBackupModalStyle';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_domReady) return;
    if (!document.body) return;
    injectStyles();

    var overlay = document.createElement('div');
    overlay.id = 'cmtSyncBackupOverlay';
    overlay.className = 'cmt-sb-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'cmtSbTitle');

    overlay.innerHTML = [
      '<div class="cmt-sb-modal" id="cmtSbModal">',
      '  <div class="cmt-sb-hdr">',
      '    <div class="cmt-sb-hdr-left">',
      '      <img class="cmt-sb-hdr-icon" id="cmtSbHdrIcon" src="" alt="" />',
      '      <h3 class="cmt-sb-title" id="cmtSbTitle"></h3>',
      '    </div>',
      '    <div class="cmt-sb-hdr-actions">',
      '      <button type="button" class="cmt-sb-icon-btn" id="cmtSbMinIconBtn" title="" aria-label="">',
      '        <img src="' + iconPath('minimize.svg') + '" alt="" />',
      '      </button>',
      '      <button type="button" class="cmt-sb-icon-btn" id="cmtSbCloseIconBtn" title="" aria-label="">',
      '        <img src="' + iconPath('close.svg') + '" alt="" />',
      '      </button>',
      '    </div>',
      '  </div>',
      '  <div class="cmt-sb-body">',
      '    <p class="cmt-sb-detail" id="cmtSbDetail"></p>',
      '    <div class="cmt-sb-track"><div class="cmt-sb-bar" id="cmtSbBar"></div></div>',
      '    <p class="cmt-sb-msg" id="cmtSbMsg"></p>',
      '    <p class="cmt-sb-size" id="cmtSbSize" hidden></p>',
      '  </div>',
      '  <div class="cmt-sb-ftr">',
      '    <button type="button" class="cmt-sb-btn" id="cmtSbMinBtn">',
      '      <img src="' + iconPath('minimize.svg') + '" alt="" />',
      '      <span id="cmtSbMinBtnText"></span>',
      '    </button>',
      '    <button type="button" class="cmt-sb-btn" id="cmtSbOpenLocBtn" hidden>',
      '      <img src="' + iconPath('folder-open.svg') + '" alt="" />',
      '      <span id="cmtSbOpenLocBtnText"></span>',
      '    </button>',
      '    <button type="button" class="cmt-sb-btn cmt-sb-btn-warn" id="cmtSbConflictsBtn" hidden>',
      '      <img src="' + iconPath('warning.svg') + '" alt="" />',
      '      <span id="cmtSbConflictsBtnText"></span>',
      '    </button>',
      '    <button type="button" class="cmt-sb-btn cmt-sb-btn-primary" id="cmtSbCloseBtn" hidden></button>',
      '  </div>',
      '</div>'
    ].join('\n');

    var popover = document.createElement('div');
    popover.id = 'cmtSyncBackupPopover';
    popover.className = 'cmt-sb-popover';
    popover.setAttribute('role', 'status');
    popover.setAttribute('aria-live', 'polite');

    popover.innerHTML = [
      '<img class="cmt-sb-pop-icon" id="cmtSbPopIcon" src="" alt="" />',
      '<div class="cmt-sb-pop-info">',
      '  <span class="cmt-sb-pop-text" id="cmtSbPopText"></span>',
      '  <span class="cmt-sb-pop-size" id="cmtSbPopSize" hidden></span>',
      '</div>',
      '<div class="cmt-sb-pop-actions">',
      '  <button type="button" class="cmt-sb-pop-btn" id="cmtSbPopOpenLocBtn" title="" aria-label="" hidden>',
      '    <img src="' + iconPath('folder-open.svg') + '" alt="" />',
      '  </button>',
      '  <button type="button" class="cmt-sb-pop-btn" id="cmtSbPopExpandBtn" title="" aria-label="">',
      '    <img src="' + iconPath('maximize.svg') + '" alt="" />',
      '  </button>',
      '  <button type="button" class="cmt-sb-pop-btn" id="cmtSbPopDismissBtn" title="" aria-label="" hidden>',
      '    <img src="' + iconPath('close.svg') + '" alt="" />',
      '  </button>',
      '</div>'
    ].join('\n');

    document.body.appendChild(overlay);
    document.body.appendChild(popover);

    _els = {
      overlay: overlay,
      hdrIcon: overlay.querySelector('#cmtSbHdrIcon'),
      title: overlay.querySelector('#cmtSbTitle'),
      minIconBtn: overlay.querySelector('#cmtSbMinIconBtn'),
      closeIconBtn: overlay.querySelector('#cmtSbCloseIconBtn'),
      detail: overlay.querySelector('#cmtSbDetail'),
      bar: overlay.querySelector('#cmtSbBar'),
      msg: overlay.querySelector('#cmtSbMsg'),
      size: overlay.querySelector('#cmtSbSize'),
      minBtn: overlay.querySelector('#cmtSbMinBtn'),
      minBtnText: overlay.querySelector('#cmtSbMinBtnText'),
      openLocBtn: overlay.querySelector('#cmtSbOpenLocBtn'),
      openLocBtnText: overlay.querySelector('#cmtSbOpenLocBtnText'),
      conflictsBtn: overlay.querySelector('#cmtSbConflictsBtn'),
      conflictsBtnText: overlay.querySelector('#cmtSbConflictsBtnText'),
      closeBtn: overlay.querySelector('#cmtSbCloseBtn'),
      popover: popover,
      popIcon: popover.querySelector('#cmtSbPopIcon'),
      popText: popover.querySelector('#cmtSbPopText'),
      popSize: popover.querySelector('#cmtSbPopSize'),
      popOpenLocBtn: popover.querySelector('#cmtSbPopOpenLocBtn'),
      popExpandBtn: popover.querySelector('#cmtSbPopExpandBtn'),
      popDismissBtn: popover.querySelector('#cmtSbPopDismissBtn')
    };

    _els.minIconBtn.addEventListener('click', function () { minimize(); });
    _els.minBtn.addEventListener('click', function () { minimize(); });

    _els.closeIconBtn.addEventListener('click', function () {
      if (_state.status === 'running') {
        minimize();
      } else {
        close();
      }
    });
    _els.closeBtn.addEventListener('click', function () { close(); });

    _els.openLocBtn.addEventListener('click', function () { openLocation(); });

    _els.conflictsBtn.addEventListener('click', function () {
      var cb = _state.onReviewConflicts;
      close();
      if (typeof cb === 'function') cb();
    });

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) {
        if (_state.status === 'running') minimize();
        else close();
      }
    });

    popover.addEventListener('click', function (e) {
      if (e.target.closest && (e.target.closest('#cmtSbPopDismissBtn') || e.target.closest('#cmtSbPopOpenLocBtn'))) return;
      restore();
    });

    _els.popOpenLocBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      openLocation();
    });

    _els.popExpandBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      restore();
    });

    _els.popDismissBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      close();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _state.visible && !_state.minimized) {
        if (_state.status === 'running') minimize();
        else close();
      }
    });

    _domReady = true;
  }

  function applyIconsAndState(title, detail, message) {
    ensureDom();
    if (!_domReady) return;

    var isRunning = _state.status === 'running';
    var baseIcon = _state.kind === 'backup' ? 'zip.svg' : 'refresh.svg';
    var statusIcon = baseIcon;
    if (_state.status === 'success') statusIcon = 'check-circle.svg';
    else if (_state.status === 'error') statusIcon = 'error.svg';
    else if (_state.status === 'conflicts') statusIcon = 'warning.svg';

    _els.hdrIcon.src = iconPath(statusIcon);
    _els.hdrIcon.classList.toggle('spinning', isRunning);

    _els.popIcon.src = iconPath(statusIcon);
    _els.popIcon.classList.toggle('spinning', isRunning);

    if (title !== undefined) _els.title.textContent = title;
    if (detail !== undefined) {
      _els.detail.textContent = detail || '';
      _els.detail.hidden = !detail;
    }
    if (message !== undefined) {
      _els.msg.textContent = message || '';
      _els.msg.className = 'cmt-sb-msg'
        + (_state.status === 'error' ? ' is-error' : '')
        + (_state.status === 'success' ? ' is-success' : '')
        + (_state.status === 'conflicts' ? ' is-conflicts' : '');
    }

    _els.bar.className = 'cmt-sb-bar ' + _state.status;

    var minLabel = tr('sbModalMinimize', 'Minimize');
    var minWorkLabel = tr('sbModalMinimizeWork', 'Minimize & continue working');
    var closeLabel = tr('sbModalClose', 'Close');
    var restoreLabel = tr('sbModalRestore', 'Show details');
    var openLocLabel = tr('sbModalOpenLocation', 'Open location');
    var sizeLabel = tr('sbModalSize', 'Size');

    var formattedSize = (_state.size !== null && _state.size !== undefined) ? formatBytes(_state.size) : '';
    if (formattedSize && !isRunning) {
      _els.size.textContent = sizeLabel + ': ' + formattedSize;
      _els.size.hidden = false;
      _els.popSize.textContent = formattedSize;
      _els.popSize.hidden = false;
    } else {
      _els.size.textContent = '';
      _els.size.hidden = true;
      _els.popSize.textContent = '';
      _els.popSize.hidden = true;
    }

    var canOpenLoc = !!_state.location && !isRunning;

    _els.minIconBtn.title = minLabel;
    _els.minIconBtn.setAttribute('aria-label', minLabel);
    _els.closeIconBtn.title = isRunning ? minLabel : closeLabel;
    _els.closeIconBtn.setAttribute('aria-label', isRunning ? minLabel : closeLabel);
    _els.minBtnText.textContent = minWorkLabel;
    _els.openLocBtnText.textContent = openLocLabel;
    _els.closeBtn.textContent = closeLabel;
    _els.conflictsBtnText.textContent = tr('sbModalReviewConflicts', 'Review Conflicts');
    _els.popOpenLocBtn.title = openLocLabel;
    _els.popOpenLocBtn.setAttribute('aria-label', openLocLabel);
    _els.popExpandBtn.title = restoreLabel;
    _els.popExpandBtn.setAttribute('aria-label', restoreLabel);
    _els.popDismissBtn.title = closeLabel;
    _els.popDismissBtn.setAttribute('aria-label', closeLabel);

    _els.minBtn.hidden = !isRunning;
    _els.minIconBtn.hidden = !isRunning;
    _els.openLocBtn.hidden = !canOpenLoc;
    _els.closeBtn.hidden = isRunning;
    _els.conflictsBtn.hidden = !(_state.status === 'conflicts' && typeof _state.onReviewConflicts === 'function');
    _els.popOpenLocBtn.hidden = !canOpenLoc;
    _els.popDismissBtn.hidden = isRunning;

    _els.popover.classList.remove('status-success', 'status-error', 'status-conflicts');
    if (_state.status === 'success') _els.popover.classList.add('status-success');
    else if (_state.status === 'error') _els.popover.classList.add('status-error');
    else if (_state.status === 'conflicts') _els.popover.classList.add('status-conflicts');
  }

  function syncVisibility() {
    if (!_domReady) return;
    _els.overlay.classList.toggle('open', _state.visible && !_state.minimized);
    _els.popover.classList.toggle('open', _state.visible && _state.minimized);
  }

  function start(opts) {
    opts = opts || {};
    _state.kind = opts.kind === 'backup' ? 'backup' : 'sync';
    _state.status = 'running';
    _state.minimized = !!opts.startMinimized;
    _state.visible = true;
    _state.location = '';
    _state.size = null;
    _state.onReviewConflicts = null;

    var defaultTitle = _state.kind === 'backup'
      ? tr('sbModalBackupTitle', 'Creating Backup')
      : tr('sbModalSyncTitle', 'Synchronizing Data');
    var runningMsg = tr('sbModalRunning', 'Operation in progress...');
    var popRunningText = _state.kind === 'backup'
      ? tr('sbPopoverBackingUp', 'Backing up...')
      : tr('sbPopoverSyncing', 'Syncing...');

    applyIconsAndState(opts.title || defaultTitle, opts.detail || '', opts.message || runningMsg);
    if (_els.popText) _els.popText.textContent = opts.popoverText || popRunningText;
    syncVisibility();
  }

  function minimize() {
    if (!_state.visible) return;
    _state.minimized = true;
    syncVisibility();
  }

  function restore() {
    if (!_state.visible) return;
    _state.minimized = false;
    syncVisibility();
  }

  function finish(opts) {
    opts = opts || {};
    var status = opts.status || 'success';
    _state.status = status;
    _state.location = String(opts.location || opts.backupLocation || '').trim();
    _state.size = (opts.size !== undefined && opts.size !== null && Number.isFinite(Number(opts.size)))
      ? Number(opts.size)
      : null;
    _state.onReviewConflicts = typeof opts.onReviewConflicts === 'function' ? opts.onReviewConflicts : null;

    var fallbackTitle = status === 'error'
      ? tr('sbModalFailed', 'Operation Failed')
      : status === 'conflicts'
        ? tr('sbModalConflicts', 'Conflicts Found')
        : (_state.kind === 'backup' ? tr('sbModalBackupDone', 'Backup Complete') : tr('sbModalSyncDone', 'Sync Complete'));

    var title = opts.title || fallbackTitle;
    var message = opts.message || title;

    applyIconsAndState(title, undefined, message);
    if (_els.popText) _els.popText.textContent = opts.popoverText || title;
    syncVisibility();
  }

  function close() {
    _state.visible = false;
    _state.minimized = false;
    _state.status = 'idle';
    _state.location = '';
    _state.size = null;
    _state.onReviewConflicts = null;
    syncVisibility();
  }

  global.SyncBackupModal = {
    start: start,
    minimize: minimize,
    restore: restore,
    finish: finish,
    close: close,
    isOpen: function () { return _state.visible && !_state.minimized; },
    isMinimized: function () { return _state.visible && _state.minimized; }
  };
})(window);
