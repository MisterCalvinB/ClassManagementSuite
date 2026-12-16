(function () {
  'use strict';

  var bgImg = document.getElementById('cropper-bg');
  var dimEl = document.getElementById('cropper-dim');
  var selEl = document.getElementById('cropper-selection');
  var dimsEl = document.getElementById('cropper-dims');

  var state = {
    dragging: false,
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    ready: false
  };

  function cancelCapture() {
    if (window.electronApi && typeof window.electronApi.cancelScreenRegionCapture === 'function') {
      window.electronApi.cancelScreenRegionCapture();
    } else {
      window.close();
    }
  }

  function updateSelectionBox() {
    var x = Math.min(state.startX, state.curX);
    var y = Math.min(state.startY, state.curY);
    var w = Math.abs(state.curX - state.startX);
    var h = Math.abs(state.curY - state.startY);
    selEl.style.left = x + 'px';
    selEl.style.top = y + 'px';
    selEl.style.width = w + 'px';
    selEl.style.height = h + 'px';
    dimsEl.textContent = Math.round(w) + ' x ' + Math.round(h);
  }

  function commitCrop(x, y, w, h) {
    if (!state.ready || !bgImg.naturalWidth || !bgImg.naturalHeight) {
      cancelCapture();
      return;
    }
    var imgRect = bgImg.getBoundingClientRect();
    var ix = Math.max(imgRect.left, x);
    var iy = Math.max(imgRect.top, y);
    var ix2 = Math.min(imgRect.right, x + w);
    var iy2 = Math.min(imgRect.bottom, y + h);
    var cw = ix2 - ix;
    var ch = iy2 - iy;
    if (cw < 8 || ch < 8) {
      cancelCapture();
      return;
    }

    var scaleX = bgImg.naturalWidth / Math.max(1, imgRect.width);
    var scaleY = bgImg.naturalHeight / Math.max(1, imgRect.height);

    var sx = Math.max(0, Math.round((ix - imgRect.left) * scaleX));
    var sy = Math.max(0, Math.round((iy - imgRect.top) * scaleY));
    var sw = Math.max(1, Math.round(cw * scaleX));
    var sh = Math.max(1, Math.round(ch * scaleY));

    var outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    var outCtx = outCanvas.getContext('2d');
    outCtx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, sw, sh);

    var dataUrl = outCanvas.toDataURL('image/webp', 0.92);
    if (window.electronApi && typeof window.electronApi.completeScreenRegionCapture === 'function') {
      window.electronApi.completeScreenRegionCapture({
        dataUrl: dataUrl,
        mimeType: 'image/webp',
        width: Math.round(cw),
        height: Math.round(ch),
        name: 'capture-' + Date.now() + '.webp'
      });
    } else {
      window.close();
    }
  }

  window.addEventListener('pointerdown', function (e) {
    if (e.button === 2) {
      cancelCapture();
      return;
    }
    if (e.button !== 0 || !state.ready) return;
    state.dragging = true;
    state.startX = e.clientX;
    state.startY = e.clientY;
    state.curX = e.clientX;
    state.curY = e.clientY;
    dimEl.style.display = 'none';
    selEl.classList.remove('is-hidden');
    updateSelectionBox();
  });

  window.addEventListener('pointermove', function (e) {
    if (!state.dragging) return;
    state.curX = e.clientX;
    state.curY = e.clientY;
    updateSelectionBox();
  });

  window.addEventListener('pointerup', function (e) {
    if (!state.dragging) return;
    state.dragging = false;
    state.curX = e.clientX;
    state.curY = e.clientY;
    var x = Math.min(state.startX, state.curX);
    var y = Math.min(state.startY, state.curY);
    var w = Math.abs(state.curX - state.startX);
    var h = Math.abs(state.curY - state.startY);
    if (w < 8 || h < 8) {
      cancelCapture();
      return;
    }
    commitCrop(x, y, w, h);
  });

  window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    cancelCapture();
  });

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      cancelCapture();
    }
  });

  async function init() {
    if (window.i18n && typeof window.i18n.init === 'function') {
      try {
        await window.i18n.init(['board']);
        if (typeof window.i18n.apply === 'function') window.i18n.apply(document);
      } catch (_) {}
    }
    if (!window.electronApi || typeof window.electronApi.getCropperImage !== 'function') {
      cancelCapture();
      return;
    }
    var res = await window.electronApi.getCropperImage();
    if (!res || !res.ok || !res.dataUrl) {
      cancelCapture();
      return;
    }
    if (res.isWindowSource) {
      document.body.classList.add('is-window-source');
    }
    bgImg.onload = function () {
      state.ready = true;
    };
    bgImg.src = res.dataUrl;
  }

  init();
})();
