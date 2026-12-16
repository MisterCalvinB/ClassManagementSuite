(function () {
  'use strict';

  var canvas = document.getElementById('overlay-canvas');
  var ctx = canvas.getContext('2d');
  var toolbar = document.getElementById('overlay-toolbar');
  var dragHandle = document.getElementById('overlay-drag-handle');

  var state = {
    tool: 'pen',
    color: '#1f2937',
    size: 4,
    drawing: false,
    strokes: [],
    currentStroke: null,
    rafPending: false,
    hoveringToolbar: false,
    pickerOpen: false
  };

  function resizeCanvas() {
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawAll();
  }

  function drawStroke(s) {
    if (!s || !s.points || s.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = s.size * 2.5;
    } else if (s.tool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.36;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size * 3.2;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
    }

    ctx.beginPath();
    var pts = s.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01);
    } else {
      for (var i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function redrawAll() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (var i = 0; i < state.strokes.length; i++) {
      drawStroke(state.strokes[i]);
    }
    if (state.currentStroke) {
      drawStroke(state.currentStroke);
    }
  }

  function scheduleRedraw() {
    if (state.rafPending) return;
    state.rafPending = true;
    requestAnimationFrame(function () {
      state.rafPending = false;
      redrawAll();
    });
  }

  function syncPassthrough() {
    var shouldPass = state.tool === 'cursor' && !state.hoveringToolbar && !state.pickerOpen;
    document.body.classList.toggle('is-passthrough', state.tool === 'cursor' && !state.pickerOpen);
    if (window.Desktop && typeof window.Desktop.setOverlayPassthrough === 'function') {
      window.Desktop.setOverlayPassthrough(shouldPass);
    } else if (window.electronApi && typeof window.electronApi.setOverlayPassthrough === 'function') {
      window.electronApi.setOverlayPassthrough({ ignore: shouldPass });
    }
  }

  function setTool(tool) {
    state.tool = tool;
    var btns = toolbar.querySelectorAll('[data-tool]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', btns[i].getAttribute('data-tool') === tool);
    }
    syncPassthrough();
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (state.tool === 'cursor' || e.button !== 0) return;
    state.drawing = true;
    canvas.setPointerCapture(e.pointerId);
    state.currentStroke = {
      tool: state.tool,
      color: state.color,
      size: state.size,
      points: [{ x: e.clientX, y: e.clientY }]
    };
    scheduleRedraw();
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!state.drawing || !state.currentStroke) return;
    state.currentStroke.points.push({ x: e.clientX, y: e.clientY });
    scheduleRedraw();
  });

  function finishStroke(e) {
    if (!state.drawing) return;
    state.drawing = false;
    if (e && typeof e.pointerId === 'number' && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (state.currentStroke) {
      state.strokes.push(state.currentStroke);
      state.currentStroke = null;
      redrawAll();
    }
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  toolbar.addEventListener('mouseenter', function () {
    state.hoveringToolbar = true;
    syncPassthrough();
  });
  toolbar.addEventListener('mouseleave', function () {
    state.hoveringToolbar = false;
    syncPassthrough();
  });

  toolbar.addEventListener('click', function (e) {
    var toolBtn = e.target.closest('[data-tool]');
    if (toolBtn) {
      setTool(toolBtn.getAttribute('data-tool'));
      return;
    }
    var swatch = e.target.closest('[data-color]');
    if (swatch) {
      state.color = swatch.getAttribute('data-color');
      var allSwatches = toolbar.querySelectorAll('[data-color]');
      for (var i = 0; i < allSwatches.length; i++) {
        allSwatches[i].classList.toggle('is-active', allSwatches[i] === swatch);
      }
      if (state.tool === 'cursor' || state.tool === 'eraser') setTool('pen');
      return;
    }
    var sizeBtn = e.target.closest('[data-size]');
    if (sizeBtn) {
      state.size = Number(sizeBtn.getAttribute('data-size')) || 4;
      var allSizes = toolbar.querySelectorAll('[data-size]');
      for (var j = 0; j < allSizes.length; j++) {
        allSizes[j].classList.toggle('is-active', allSizes[j] === sizeBtn);
      }
    }
  });

  document.getElementById('btn-overlay-undo').addEventListener('click', function () {
    if (state.strokes.length) {
      state.strokes.pop();
      redrawAll();
    }
  });

  document.getElementById('btn-overlay-clear').addEventListener('click', function () {
    state.strokes = [];
    redrawAll();
  });

  document.getElementById('btn-overlay-return').addEventListener('click', function () {
    if (window.electronApi && typeof window.electronApi.closeDesktopOverlay === 'function') {
      window.electronApi.closeDesktopOverlay();
    } else {
      window.close();
    }
  });

  var captureBackdrop = document.getElementById('overlay-capture-backdrop');
  var captureBody = document.getElementById('overlay-capture-body');

  function _t(key, fallback) {
    if (window.i18n && typeof window.i18n.t === 'function') {
      var v = window.i18n.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function closeCapturePicker() {
    state.pickerOpen = false;
    if (captureBackdrop) captureBackdrop.classList.add('is-hidden');
    syncPassthrough();
  }

  function renderCaptureSection(title, list) {
    if (!list.length || !captureBody) return;
    var sec = document.createElement('div');
    var hdr = document.createElement('div');
    hdr.className = 'overlay-capture-sec-title';
    hdr.textContent = title;
    sec.appendChild(hdr);

    var grid = document.createElement('div');
    grid.className = 'overlay-capture-grid';
    list.forEach(function (src) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'overlay-capture-card';

      var img = document.createElement('img');
      img.className = 'overlay-capture-thumb';
      img.alt = src.name || '';
      if (src.thumbnail) img.src = src.thumbnail;
      btn.appendChild(img);

      var meta = document.createElement('div');
      meta.className = 'overlay-capture-meta';
      if (src.appIcon) {
        var icon = document.createElement('img');
        icon.className = 'overlay-capture-app-icon';
        icon.alt = '';
        icon.src = src.appIcon;
        meta.appendChild(icon);
      }
      var nameSpan = document.createElement('span');
      nameSpan.className = 'overlay-capture-name';
      nameSpan.textContent = src.name || src.id;
      meta.appendChild(nameSpan);
      btn.appendChild(meta);

      btn.addEventListener('click', function () {
        closeCapturePicker();
        toolbar.classList.add('is-hidden');
        window.electronApi.startScreenRegionCapture({
          fromOverlay: true,
          sourceId: src.id,
          hideBoard: false
        });
      });
      grid.appendChild(btn);
    });
    sec.appendChild(grid);
    captureBody.appendChild(sec);
  }

  async function loadCaptureSources() {
    if (!captureBody) return;
    captureBody.textContent = '';
    var loading = document.createElement('div');
    loading.className = 'overlay-capture-empty';
    loading.textContent = _t('conCaptureLoading', 'Loading screens and windows...');
    captureBody.appendChild(loading);

    var res = (window.Desktop && typeof window.Desktop.getScreenSources === 'function')
      ? await window.Desktop.getScreenSources(['screen', 'window'])
      : await window.electronApi.getScreenSources({ types: ['screen', 'window'] });

    captureBody.textContent = '';
    if (!res || !res.ok || !Array.isArray(res.sources) || !res.sources.length) {
      var empty = document.createElement('div');
      empty.className = 'overlay-capture-empty';
      empty.textContent = _t('conCaptureEmpty', 'No screens or windows found.');
      captureBody.appendChild(empty);
      return;
    }

    var screens = res.sources.filter(function (s) { return String(s.id || '').startsWith('screen:'); });
    var windows = res.sources.filter(function (s) { return String(s.id || '').startsWith('window:') && !s.isSender; });
    renderCaptureSection(_t('conCaptureScreens', 'Screens'), screens);
    renderCaptureSection(_t('conCaptureWindows', 'Windows'), windows);
  }

  document.getElementById('btn-overlay-capture').addEventListener('click', function () {
    if (!window.electronApi || typeof window.electronApi.startScreenRegionCapture !== 'function') return;
    state.pickerOpen = true;
    syncPassthrough();
    if (captureBackdrop) captureBackdrop.classList.remove('is-hidden');
    loadCaptureSources();
  });

  if (captureBackdrop) {
    captureBackdrop.addEventListener('click', function (e) {
      if (e.target === captureBackdrop) closeCapturePicker();
    });
  }
  var capCloseBtn = document.getElementById('overlay-capture-close');
  if (capCloseBtn) capCloseBtn.addEventListener('click', closeCapturePicker);
  var capRefreshBtn = document.getElementById('overlay-capture-refresh');
  if (capRefreshBtn) capRefreshBtn.addEventListener('click', loadCaptureSources);

  if (window.electronApi && typeof window.electronApi.onOverlayCaptureDone === 'function') {
    window.electronApi.onOverlayCaptureDone(function () {
      toolbar.classList.remove('is-hidden');
      syncPassthrough();
    });
  }

  // Draggable toolbar positioning
  var draggingToolbar = false;
  var tbStartX = 0;
  var tbStartY = 0;
  var tbOrigLeft = 0;
  var tbOrigTop = 0;

  dragHandle.addEventListener('pointerdown', function (e) {
    draggingToolbar = true;
    dragHandle.setPointerCapture(e.pointerId);
    var rect = toolbar.getBoundingClientRect();
    toolbar.style.left = rect.left + 'px';
    toolbar.style.top = rect.top + 'px';
    toolbar.style.bottom = 'auto';
    toolbar.style.transform = 'none';
    tbStartX = e.clientX;
    tbStartY = e.clientY;
    tbOrigLeft = rect.left;
    tbOrigTop = rect.top;
  });

  dragHandle.addEventListener('pointermove', function (e) {
    if (!draggingToolbar) return;
    var nextLeft = Math.max(8, Math.min(window.innerWidth - toolbar.offsetWidth - 8, tbOrigLeft + (e.clientX - tbStartX)));
    var nextTop = Math.max(8, Math.min(window.innerHeight - toolbar.offsetHeight - 8, tbOrigTop + (e.clientY - tbStartY)));
    toolbar.style.left = nextLeft + 'px';
    toolbar.style.top = nextTop + 'px';
  });

  dragHandle.addEventListener('pointerup', function (e) {
    if (!draggingToolbar) return;
    draggingToolbar = false;
    if (dragHandle.hasPointerCapture(e.pointerId)) {
      dragHandle.releasePointerCapture(e.pointerId);
    }
  });

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (state.pickerOpen) {
        closeCapturePicker();
        return;
      }
      if (window.electronApi && typeof window.electronApi.closeDesktopOverlay === 'function') {
        window.electronApi.closeDesktopOverlay();
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (state.strokes.length) {
        state.strokes.pop();
        redrawAll();
      }
    }
  });

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  if (window.i18n && typeof window.i18n.init === 'function') {
    window.i18n.init(['board']).then(function () {
      if (typeof window.i18n.apply === 'function') window.i18n.apply(document);
    }).catch(function () {});
  }
})();
