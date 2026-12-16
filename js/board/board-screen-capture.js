/**
 * Class Management Tools — Board Desktop Overlay & Screen Region Capture
 * Integrates Desktop Annotation Mode and WebP Screen Region Capture into the Board canvas.
 */
(function (global) {
  'use strict';

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _toast(msg, isError) {
    if (typeof global.mdbToast === 'function') {
      global.mdbToast(msg, isError);
    } else if (typeof global.showToast === 'function') {
      global.showToast(msg, isError);
    }
  }

  function _insertWebpCaptureIntoBoard(payload) {
    if (!payload || !payload.dataUrl) return;
    var dataUrl = String(payload.dataUrl);
    var commaIdx = dataUrl.indexOf(',');
    var base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    var name = payload.name || ('capture-' + Date.now() + '.webp');
    var mime = payload.mimeType || 'image/webp';
    var attId = 'cap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);

    var att = {
      id: attId,
      kind: 'pics',
      name: name,
      mime: mime,
      relativePath: '',
      base64: base64,
      _cachedDataUrl: dataUrl
    };

    if (Array.isArray(global.conAttachments)) {
      global.conAttachments.push(att);
    }

    var boardEl = (typeof global.board === 'function') ? global.board() : document.getElementById('constellation-board');
    var cs = (typeof global.conGetCanvasSize === 'function')
      ? global.conGetCanvasSize()
      : { width: 2400, height: 1600 };

    var rawW = Math.max(80, Number(payload.width) || 360);
    var rawH = Math.max(60, Number(payload.height) || 240);
    var maxInitW = 560;
    var scale = rawW > maxInitW ? (maxInitW / rawW) : 1;
    var baseW = Math.round(rawW * scale);
    var baseH = Math.round(rawH * scale);

    var viewLeft = boardEl ? (boardEl.scrollLeft || 0) : 0;
    var viewTop = boardEl ? (boardEl.scrollTop || 0) : 0;
    var viewW = boardEl ? (boardEl.clientWidth || 800) : 800;
    var viewH = boardEl ? (boardEl.clientHeight || 600) : 600;

    var maxX = Math.max(12, cs.width - baseW - 12);
    var maxY = Math.max(12, cs.height - baseH - 12);
    var x = Math.max(12, Math.min(maxX, Math.round(viewLeft + (viewW - baseW) / 2)));
    var y = Math.max(12, Math.min(maxY, Math.round(viewTop + (viewH - baseH) / 2)));

    var item = {
      id: 'cmcap' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      kind: 'pics',
      attachmentId: att.id,
      name: att.name,
      mime: mime,
      relativePath: '',
      file: null,
      base64: base64,
      dataUrl: dataUrl,
      x: x,
      y: y,
      w: baseW,
      h: baseH
    };

    if (Array.isArray(global.conMediaItems)) {
      global.conMediaItems.push(item);
    }
    if (typeof global.conBuildMediaWidget === 'function') {
      global.conBuildMediaWidget(item);
    }
    if (typeof global.conRenderAttachmentsSummary === 'function') {
      global.conRenderAttachmentsSummary();
    }
    if (typeof global._conMirrorBroadcast === 'function') {
      global._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
    _toast(_t('board_capture_inserted', 'Captured region inserted onto Board.'));
  }

  async function _webFallbackCapture() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      _toast(_t('board_capture_unavailable', 'Screen capture is not available in this browser.'), true);
      return;
    }
    try {
      var stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      var video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      var canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach(function (t) { t.stop(); });
      var dataUrl = canvas.toDataURL('image/webp', 0.92);
      _insertWebpCaptureIntoBoard({
        dataUrl: dataUrl,
        mimeType: 'image/webp',
        width: Math.min(560, canvas.width),
        height: Math.round((Math.min(560, canvas.width) / Math.max(1, canvas.width)) * canvas.height),
        name: 'capture-' + Date.now() + '.webp'
      });
    } catch (_) {
      // User cancelled share prompt
    }
  }

  function _closeCapturePicker() {
    var overlay = document.getElementById('con-capture-source-overlay');
    if (overlay) overlay.classList.remove('active');
  }

  function _renderCaptureSection(parent, title, list) {
    if (!list.length) return;
    var sec = document.createElement('div');
    var hdr = document.createElement('div');
    hdr.className = 'con-capture-section-title';
    hdr.textContent = title;
    sec.appendChild(hdr);

    var grid = document.createElement('div');
    grid.className = 'con-capture-grid';
    list.forEach(function (src) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'con-capture-card';

      var img = document.createElement('img');
      img.className = 'con-capture-thumb';
      img.alt = src.name || '';
      if (src.thumbnail) img.src = src.thumbnail;
      btn.appendChild(img);

      var meta = document.createElement('div');
      meta.className = 'con-capture-card-meta';
      if (src.appIcon) {
        var icon = document.createElement('img');
        icon.className = 'con-capture-app-icon';
        icon.alt = '';
        icon.src = src.appIcon;
        meta.appendChild(icon);
      }
      var nameSpan = document.createElement('span');
      nameSpan.className = 'con-capture-card-name';
      nameSpan.textContent = src.name || src.id;
      meta.appendChild(nameSpan);
      btn.appendChild(meta);

      btn.addEventListener('click', async function () {
        _closeCapturePicker();
        var res = await global.electronApi.startScreenRegionCapture({
          fromOverlay: false,
          sourceId: src.id,
          hideBoard: String(src.id || '').startsWith('screen:')
        });
        if (res && !res.ok && res.error) {
          _toast(res.error, true);
        }
      });
      grid.appendChild(btn);
    });
    sec.appendChild(grid);
    parent.appendChild(sec);
  }

  async function _loadCaptureSources() {
    var body = document.getElementById('con-capture-source-body');
    if (!body) return;
    body.textContent = '';
    var loading = document.createElement('div');
    loading.className = 'con-capture-empty';
    loading.textContent = _t('conCaptureLoading', 'Loading screens and windows...');
    body.appendChild(loading);

    var res = (global.Desktop && typeof global.Desktop.getScreenSources === 'function')
      ? await global.Desktop.getScreenSources(['screen', 'window'])
      : await global.electronApi.getScreenSources({ types: ['screen', 'window'] });

    body.textContent = '';
    if (!res || !res.ok || !Array.isArray(res.sources) || !res.sources.length) {
      var empty = document.createElement('div');
      empty.className = 'con-capture-empty';
      empty.textContent = _t('conCaptureEmpty', 'No screens or windows found.');
      body.appendChild(empty);
      return;
    }

    var screens = res.sources.filter(function (s) { return String(s.id || '').startsWith('screen:'); });
    var windows = res.sources.filter(function (s) { return String(s.id || '').startsWith('window:') && !s.isSender; });
    _renderCaptureSection(body, _t('conCaptureScreens', 'Screens'), screens);
    _renderCaptureSection(body, _t('conCaptureWindows', 'Windows'), windows);
  }

  function _wireCapturePickerOnce() {
    var overlay = document.getElementById('con-capture-source-overlay');
    if (!overlay || overlay._capWired) return;
    overlay._capWired = true;
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) _closeCapturePicker();
    });
    var closeBtn = document.getElementById('con-capture-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', _closeCapturePicker);
    var refreshBtn = document.getElementById('con-capture-refresh-btn');
    if (refreshBtn) refreshBtn.addEventListener('click', _loadCaptureSources);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        _closeCapturePicker();
      }
    });
  }

  async function startScreenRegionCapture() {
    if (global.electronApi && global.electronApi.isElectron && typeof global.electronApi.startScreenRegionCapture === 'function') {
      var overlay = document.getElementById('con-capture-source-overlay');
      if (overlay) {
        _wireCapturePickerOnce();
        overlay.classList.add('active');
        await _loadCaptureSources();
        return;
      }
      var res = await global.electronApi.startScreenRegionCapture({ fromOverlay: false, hideBoard: true });
      if (res && !res.ok && res.error) {
        _toast(res.error, true);
      }
      return;
    }
    await _webFallbackCapture();
  }

  async function openDesktopOverlay() {
    if (global.electronApi && global.electronApi.isElectron && typeof global.electronApi.openDesktopOverlay === 'function') {
      var res = await global.electronApi.openDesktopOverlay({ minimizeBoard: true });
      if (res && !res.ok && res.error) {
        _toast(res.error, true);
      }
      return;
    }
    _toast(_t('board_overlay_electron_only', 'Desktop Annotation Mode requires the desktop Electron app.'), true);
  }

  var _unsubCapture = null;
  function init() {
    if (_unsubCapture) {
      try { _unsubCapture(); } catch (_) {}
      _unsubCapture = null;
    }
    if (global.electronApi && typeof global.electronApi.onBoardInsertCapture === 'function') {
      _unsubCapture = global.electronApi.onBoardInsertCapture(_insertWebpCaptureIntoBoard);
    }

    var capBtn = document.getElementById('con-tb-screen-capture-btn');
    if (capBtn) {
      capBtn.addEventListener('click', startScreenRegionCapture);
    }
    var toolsCapBtn = document.getElementById('con-tb-tools-capture-btn');
    if (toolsCapBtn) {
      toolsCapBtn.addEventListener('click', startScreenRegionCapture);
    }
    var overlayBtn = document.getElementById('con-desktop-overlay-btn');
    if (overlayBtn) {
      overlayBtn.addEventListener('click', openDesktopOverlay);
    }
    var toolsOverlayBtn = document.getElementById('con-tb-tools-overlay-btn');
    if (toolsOverlayBtn) {
      toolsOverlayBtn.addEventListener('click', openDesktopOverlay);
    }

    window.addEventListener('beforeunload', function () {
      if (_unsubCapture) {
        try { _unsubCapture(); } catch (_) {}
        _unsubCapture = null;
      }
    });
  }

  global.conStartScreenRegionCapture = startScreenRegionCapture;
  global.conOpenDesktopOverlay = openDesktopOverlay;
  global.conInsertCapturedWebp = _insertWebpCaptureIntoBoard;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
