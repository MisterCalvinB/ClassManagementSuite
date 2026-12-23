/**
 * js/shared/pdf-table-mapper.js
 * Visual PDF Table Mapper modal for Import Studio.
 *
 * Lets users render a PDF page onto a <canvas> and interactively drag:
 * - Table crop box (4 edges / 4 corners)
 * - Vertical column dividers (add, drag, remove)
 * - Header line (first row / draggable header line / none)
 * - Optional manual horizontal row dividers (add, drag, remove)
 * - Multi-page range + skip repeated headers
 *
 * Outputs the standard ImportUtils parsed result contract:
 * { ok, headers, rows, rawRows, headerRowIdx, isPdf, pageCount, colCount }
 */
(function (global) {
  'use strict';

  function tt(key, fallback) {
    return (typeof global.t === 'function' ? global.t(key) : null) || fallback || key;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function iconBase() {
    return /\/pages\//.test(location.pathname) ? '../assets/icons/' : 'assets/icons/';
  }

  function convertPageItems(textContent, viewport, pdfjsLib) {
    var vw = viewport.width || 1;
    var vh = viewport.height || 1;
    var out = [];
    var items = (textContent && textContent.items) ? textContent.items : [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it.str !== 'string' || !it.str.trim()) continue;
      var tx = pdfjsLib.Util.transform(viewport.transform, it.transform);
      var fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(it.height * viewport.scale) || 10;
      var itemW = Math.max(2, (it.width || 0) * viewport.scale);
      var x = tx[4] / vw;
      var baselineY = tx[5] / vh;
      var h = fontHeight / vh;
      var y = baselineY - h * 0.82;
      out.push({
        x: clamp01(x),
        y: clamp01(y),
        w: Math.max(0.002, Math.min(1, itemW / vw)),
        h: Math.max(0.004, Math.min(0.2, h)),
        str: it.str
      });
    }
    return out;
  }

  function open(file, options) {
    return new Promise(function (resolve) {
      if (!file || !global.ImportUtils || typeof global.ImportUtils.ensurePdfjsLib !== 'function') {
        resolve(null);
        return;
      }

      var icons = iconBase();
      var pdfjsLib = null;
      var pdfDoc = null;
      var numPages = 1;
      var currentPage = 1;
      var zoom = 1;
      var fitScale = 1;
      var pageWidth = 600;
      var pageHeight = 800;
      var pageItemsCache = {};
      var allPagesLoaded = false;
      var dragState = null;
      var rafId = null;
      var previewTimer = null;
      var closed = false;

      var state = {
        bounds: { x1: 0.05, y1: 0.08, x2: 0.95, y2: 0.92 },
        colLines: [],
        rowLines: [],
        manualRows: false,
        headerMode: 'first',
        headerY: 0.16,
        skipRepeatedHeaders: true,
        pageRange: { from: 1, to: 1 }
      };

      // Build modal DOM once
      var backdrop = document.createElement('div');
      backdrop.className = 'ptm-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.innerHTML =
        '<div class="ptm-modal">' +
          '<div class="ptm-header">' +
            '<div class="ptm-title-wrap">' +
              '<span class="ptm-title-icon"><img src="' + icons + 'table.svg" alt=""></span>' +
              '<div>' +
                '<h3 class="ptm-title">' + esc(tt('pdfMapperTitle', 'Visual PDF Table Mapper')) + '</h3>' +
                '<div class="ptm-subtitle">' + esc(file.name || '') + '</div>' +
              '</div>' +
            '</div>' +
            '<button type="button" class="ptm-close-btn" id="ptm-btn-close" aria-label="' + esc(tt('close', 'Close')) + '">' +
              '<img src="' + icons + 'close.svg" alt="">' +
            '</button>' +
          '</div>' +
          '<div class="ptm-toolbar">' +
            '<div class="ptm-tool-group">' +
              '<button type="button" class="ptm-btn is-blue" id="ptm-btn-auto">' +
                '<img src="' + icons + 'sparkles.svg" alt=""><span>' + esc(tt('pdfMapperAutoDetect', 'Auto-detect')) + '</span>' +
              '</button>' +
              '<button type="button" class="ptm-btn is-red" id="ptm-btn-add-col">' +
                '<img src="' + icons + 'plus.svg" alt=""><span>' + esc(tt('pdfMapperAddCol', 'Add Column')) + '</span>' +
              '</button>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-manual-rows">' +
                '<img src="' + icons + 'grid.svg" alt=""><span>' + esc(tt('pdfMapperManualRows', 'Manual Rows')) + '</span>' +
              '</button>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-add-row" style="display:none;">' +
                '<img src="' + icons + 'plus.svg" alt=""><span>' + esc(tt('pdfMapperAddRow', 'Add Row')) + '</span>' +
              '</button>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-clear">' +
                '<img src="' + icons + 'trash.svg" alt=""><span>' + esc(tt('pdfMapperClearMarkers', 'Clear Lines')) + '</span>' +
              '</button>' +
              '<span class="ptm-sep"></span>' +
              '<label class="ptm-inline-label">' +
                '<span>' + esc(tt('pdfMapperHeaderLabel', 'Header:')) + '</span>' +
                '<select class="ptm-select" id="ptm-header-mode">' +
                  '<option value="first">' + esc(tt('pdfMapperHeaderFirst', 'First row')) + '</option>' +
                  '<option value="line">' + esc(tt('pdfMapperHeaderLine', 'Header line')) + '</option>' +
                  '<option value="none">' + esc(tt('pdfMapperNoHeader', 'No header')) + '</option>' +
                '</select>' +
              '</label>' +
            '</div>' +
            '<div class="ptm-tool-group">' +
              '<button type="button" class="ptm-btn" id="ptm-btn-prev" aria-label="Previous"><img src="' + icons + 'arrow-left.svg" alt=""></button>' +
              '<span class="ptm-page-status" id="ptm-page-status">1 / 1</span>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-next" aria-label="Next"><img src="' + icons + 'arrow-right.svg" alt=""></button>' +
              '<span class="ptm-sep"></span>' +
              '<label class="ptm-inline-label">' +
                '<span>' + esc(tt('pdfMapperPageRange', 'Pages:')) + '</span>' +
                '<input type="number" min="1" value="1" class="ptm-num-input" id="ptm-range-from">' +
                '<span>-</span>' +
                '<input type="number" min="1" value="1" class="ptm-num-input" id="ptm-range-to">' +
              '</label>' +
              '<label class="ptm-check-label">' +
                '<input type="checkbox" id="ptm-skip-repeated" checked>' +
                '<span>' + esc(tt('pdfMapperSkipRepeatedHeaders', 'Skip repeated headers')) + '</span>' +
              '</label>' +
              '<span class="ptm-sep"></span>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-zoom-out" aria-label="Zoom out"><img src="' + icons + 'zoom-out.svg" alt=""></button>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-zoom-fit">' + esc(tt('pdfMapperZoomFit', 'Fit')) + '</button>' +
              '<button type="button" class="ptm-btn" id="ptm-btn-zoom-in" aria-label="Zoom in"><img src="' + icons + 'zoom-in.svg" alt=""></button>' +
            '</div>' +
          '</div>' +
          '<div class="ptm-stage" id="ptm-stage">' +
            '<div class="ptm-canvas-wrap" id="ptm-canvas-wrap">' +
              '<canvas class="ptm-canvas" id="ptm-canvas"></canvas>' +
              '<div class="ptm-overlay" id="ptm-overlay"></div>' +
              '<div class="ptm-loading" id="ptm-loading">' + esc(tt('loading', 'Loading...')) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="ptm-preview-panel">' +
            '<div class="ptm-preview-head">' +
              '<span>' + esc(tt('pdfMapperPreviewTitle', 'Live Extraction Preview')) + '</span>' +
              '<span class="ptm-preview-stats" id="ptm-preview-stats"></span>' +
            '</div>' +
            '<div class="ptm-preview-scroll" id="ptm-preview-scroll"></div>' +
          '</div>' +
          '<div class="ptm-footer">' +
            '<span class="ptm-footer-hint">' + esc(tt('pdfMapperHint', 'Drag blue edges to crop table area. Double-click inside the table to add a column divider. Right-click a divider to remove it.')) + '</span>' +
            '<div class="ptm-footer-actions">' +
              '<button type="button" class="ptm-btn" id="ptm-btn-cancel">' + esc(tt('pdfMapperCancel', 'Cancel')) + '</button>' +
              '<button type="button" class="ptm-btn is-primary" id="ptm-btn-apply">' +
                '<img src="' + icons + 'check.svg" alt=""><span>' + esc(tt('pdfMapperApply', 'Apply Table')) + '</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      document.body.appendChild(backdrop);

      var stageEl = backdrop.querySelector('#ptm-stage');
      var canvasWrap = backdrop.querySelector('#ptm-canvas-wrap');
      var canvasEl = backdrop.querySelector('#ptm-canvas');
      var overlayEl = backdrop.querySelector('#ptm-overlay');
      var loadingEl = backdrop.querySelector('#ptm-loading');
      var previewScroll = backdrop.querySelector('#ptm-preview-scroll');
      var previewStats = backdrop.querySelector('#ptm-preview-stats');
      var pageStatusEl = backdrop.querySelector('#ptm-page-status');
      var rangeFromEl = backdrop.querySelector('#ptm-range-from');
      var rangeToEl = backdrop.querySelector('#ptm-range-to');
      var headerModeEl = backdrop.querySelector('#ptm-header-mode');
      var skipRepEl = backdrop.querySelector('#ptm-skip-repeated');
      var btnPrev = backdrop.querySelector('#ptm-btn-prev');
      var btnNext = backdrop.querySelector('#ptm-btn-next');
      var btnManualRows = backdrop.querySelector('#ptm-btn-manual-rows');
      var btnAddRow = backdrop.querySelector('#ptm-btn-add-row');

      // Persistent overlay scaffold (mutated in place — no teardown on drag)
      var maskTop = document.createElement('div'); maskTop.className = 'ptm-mask';
      var maskBot = document.createElement('div'); maskBot.className = 'ptm-mask';
      var maskLeft = document.createElement('div'); maskLeft.className = 'ptm-mask';
      var maskRight = document.createElement('div'); maskRight.className = 'ptm-mask';
      var cropBox = document.createElement('div'); cropBox.className = 'ptm-crop-box';

      function makeHandle(cls, kind) {
        var el = document.createElement('div');
        el.className = cls;
        el.setAttribute('data-drag', kind);
        cropBox.appendChild(el);
        return el;
      }
      makeHandle('ptm-edge-handle ptm-edge-top', 'edge-n');
      makeHandle('ptm-edge-handle ptm-edge-bottom', 'edge-s');
      makeHandle('ptm-edge-handle ptm-edge-left', 'edge-w');
      makeHandle('ptm-edge-handle ptm-edge-right', 'edge-e');
      makeHandle('ptm-corner-handle ptm-corner-nw', 'edge-nw');
      makeHandle('ptm-corner-handle ptm-corner-ne', 'edge-ne');
      makeHandle('ptm-corner-handle ptm-corner-sw', 'edge-sw');
      makeHandle('ptm-corner-handle ptm-corner-se', 'edge-se');

      var headerLineEl = document.createElement('div');
      headerLineEl.className = 'ptm-header-line';
      headerLineEl.setAttribute('data-drag', 'header-line');
      headerLineEl.innerHTML = '<div class="ptm-header-pill" data-drag="header-line">' + esc(tt('pdfMapperHeaderLine', 'Header line')) + '</div>';

      var colLayer = document.createElement('div');
      var rowLayer = document.createElement('div');

      overlayEl.appendChild(maskTop);
      overlayEl.appendChild(maskBot);
      overlayEl.appendChild(maskLeft);
      overlayEl.appendChild(maskRight);
      overlayEl.appendChild(cropBox);
      overlayEl.appendChild(rowLayer);
      overlayEl.appendChild(colLayer);
      overlayEl.appendChild(headerLineEl);

      function cleanup(result) {
        if (closed) return;
        closed = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (previewTimer) clearTimeout(previewTimer);
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        if (pdfDoc && typeof pdfDoc.destroy === 'function') {
          try { pdfDoc.destroy(); } catch (_) {}
        }
        resolve(result);
      }

      function onKeyDown(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          cleanup(null);
        }
      }

      function syncGeometry() {
        var w = pageWidth;
        var h = pageHeight;
        var b = state.bounds;
        var x1 = Math.round(b.x1 * w);
        var x2 = Math.round(b.x2 * w);
        var y1 = Math.round(b.y1 * h);
        var y2 = Math.round(b.y2 * h);

        // Dimming masks
        maskTop.style.cssText = 'left:0;top:0;width:' + w + 'px;height:' + y1 + 'px;';
        maskBot.style.cssText = 'left:0;top:' + y2 + 'px;width:' + w + 'px;height:' + (h - y2) + 'px;';
        maskLeft.style.cssText = 'left:0;top:' + y1 + 'px;width:' + x1 + 'px;height:' + (y2 - y1) + 'px;';
        maskRight.style.cssText = 'left:' + x2 + 'px;top:' + y1 + 'px;width:' + (w - x2) + 'px;height:' + (y2 - y1) + 'px;';

        cropBox.style.left = x1 + 'px';
        cropBox.style.top = y1 + 'px';
        cropBox.style.width = Math.max(10, x2 - x1) + 'px';
        cropBox.style.height = Math.max(10, y2 - y1) + 'px';

        // Header line
        if (state.headerMode === 'line') {
          headerLineEl.style.display = 'block';
          var hy = Math.round(clamp01(state.headerY) * h);
          headerLineEl.style.left = x1 + 'px';
          headerLineEl.style.width = Math.max(10, x2 - x1) + 'px';
          headerLineEl.style.top = hy + 'px';
        } else {
          headerLineEl.style.display = 'none';
        }

        // Update existing column lines in place
        var colNodes = colLayer.children;
        for (var i = 0; i < colNodes.length; i++) {
          var node = colNodes[i];
          var cx = state.colLines[i];
          if (typeof cx !== 'number') continue;
          node.style.left = Math.round(cx * w) + 'px';
          node.style.top = y1 + 'px';
          node.style.height = Math.max(10, y2 - y1) + 'px';
        }

        // Update existing row lines in place
        var rowNodes = rowLayer.children;
        for (var j = 0; j < rowNodes.length; j++) {
          var rNode = rowNodes[j];
          var ry = state.rowLines[j];
          if (typeof ry !== 'number') continue;
          rNode.style.display = state.manualRows ? 'block' : 'none';
          rNode.style.left = x1 + 'px';
          rNode.style.width = Math.max(10, x2 - x1) + 'px';
          rNode.style.top = Math.round(ry * h) + 'px';
        }
      }

      function rebuildMarkerNodes() {
        colLayer.innerHTML = '';
        state.colLines.sort(function (a, b) { return a - b; });
        state.colLines.forEach(function (_, idx) {
          var line = document.createElement('div');
          line.className = 'ptm-col-line';
          line.setAttribute('data-drag', 'col');
          line.setAttribute('data-idx', String(idx));
          var pill = document.createElement('div');
          pill.className = 'ptm-col-pill';
          pill.setAttribute('data-drag', 'col');
          pill.setAttribute('data-idx', String(idx));
          pill.innerHTML = '<span>C' + (idx + 1) + '</span>' +
            '<button type="button" class="ptm-line-del" data-del-col="' + idx + '" title="' + esc(tt('delete', 'Remove')) + '">' +
              '<img src="' + icons + 'close.svg" alt="">' +
            '</button>';
          line.appendChild(pill);
          colLayer.appendChild(line);
        });

        rowLayer.innerHTML = '';
        state.rowLines.sort(function (a, b) { return a - b; });
        state.rowLines.forEach(function (_, idx) {
          var rLine = document.createElement('div');
          rLine.className = 'ptm-row-line';
          rLine.setAttribute('data-drag', 'row');
          rLine.setAttribute('data-idx', String(idx));
          var rPill = document.createElement('div');
          rPill.className = 'ptm-row-pill';
          rPill.setAttribute('data-drag', 'row');
          rPill.setAttribute('data-idx', String(idx));
          rPill.innerHTML = '<span>R' + (idx + 1) + '</span>' +
            '<button type="button" class="ptm-line-del" data-del-row="' + idx + '" title="' + esc(tt('delete', 'Remove')) + '">' +
              '<img src="' + icons + 'close.svg" alt="">' +
            '</button>';
          rLine.appendChild(rPill);
          rowLayer.appendChild(rLine);
        });

        btnManualRows.classList.toggle('is-active', state.manualRows);
        btnAddRow.style.display = state.manualRows ? '' : 'none';
        syncGeometry();
      }

      function schedulePreview() {
        if (previewTimer) clearTimeout(previewTimer);
        previewTimer = setTimeout(updateLivePreview, 60);
      }

      function buildPageItemsList(onlyActiveIfUnloaded) {
        var list = [];
        for (var p = 1; p <= numPages; p++) {
          if (pageItemsCache[p]) {
            list.push({ pageNum: p, items: pageItemsCache[p] });
          } else if (!onlyActiveIfUnloaded) {
            list.push({ pageNum: p, items: [] });
          }
        }
        return list;
      }

      function updateLivePreview() {
        var activeOnly = !allPagesLoaded;
        var pages = pageItemsCache[currentPage]
          ? [{ pageNum: currentPage, items: pageItemsCache[currentPage] }]
          : buildPageItemsList(activeOnly);
        var previewMarkers = Object.assign({}, state, {
          pageRange: { from: currentPage, to: currentPage }
        });
        var res = global.ImportUtils.extractPdfTableWithMarkers(pages, previewMarkers);
        var rows = res.rows || [];
        var headers = res.headers || [];

        if (!rows.length && (!headers.length || (headers.length === 1 && headers[0] === 'Col 1'))) {
          previewStats.textContent = '0 rows';
          previewScroll.innerHTML = '<div class="ptm-preview-empty">' + esc(tt('pdfMapperPreviewEmpty', 'No text found inside the selected table area.')) + '</div>';
          return;
        }

        previewStats.textContent = res.colCount + ' cols | ' + rows.length + ' rows (page ' + currentPage + ')';
        var html = '<table class="ptm-preview-table"><thead><tr>';
        headers.forEach(function (h) {
          html += '<th>' + esc(h) + '</th>';
        });
        html += '</tr></thead><tbody>';
        var limit = Math.min(rows.length, 6);
        for (var r = 0; r < limit; r++) {
          html += '<tr>';
          for (var c = 0; c < headers.length; c++) {
            html += '<td>' + esc((rows[r] && rows[r][c]) || '') + '</td>';
          }
          html += '</tr>';
        }
        html += '</tbody></table>';
        previewScroll.innerHTML = html;
      }

      function onPointerDown(e) {
        var delCol = e.target.closest('[data-del-col]');
        if (delCol) {
          e.stopPropagation();
          var cIdx = parseInt(delCol.getAttribute('data-del-col'), 10);
          if (!isNaN(cIdx)) {
            state.colLines.splice(cIdx, 1);
            rebuildMarkerNodes();
            schedulePreview();
          }
          return;
        }
        var delRow = e.target.closest('[data-del-row]');
        if (delRow) {
          e.stopPropagation();
          var rIdx = parseInt(delRow.getAttribute('data-del-row'), 10);
          if (!isNaN(rIdx)) {
            state.rowLines.splice(rIdx, 1);
            rebuildMarkerNodes();
            schedulePreview();
          }
          return;
        }

        var target = e.target.closest('[data-drag]');
        if (!target) return;
        e.preventDefault();
        var kind = target.getAttribute('data-drag');
        var idx = parseInt(target.getAttribute('data-idx'), 10);
        dragState = { kind: kind, idx: isNaN(idx) ? -1 : idx };
        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
      }

      function applyDrag(clientX, clientY) {
        if (!dragState) return;
        var rect = overlayEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var nx = clamp01((clientX - rect.left) / rect.width);
        var ny = clamp01((clientY - rect.top) / rect.height);
        var b = state.bounds;
        var minGap = 0.03;

        if (dragState.kind === 'col' && dragState.idx >= 0) {
          state.colLines[dragState.idx] = Math.max(b.x1 + 0.01, Math.min(b.x2 - 0.01, nx));
        } else if (dragState.kind === 'row' && dragState.idx >= 0) {
          state.rowLines[dragState.idx] = Math.max(b.y1 + 0.01, Math.min(b.y2 - 0.01, ny));
        } else if (dragState.kind === 'header-line') {
          state.headerY = Math.max(b.y1 + 0.01, Math.min(b.y2 - 0.01, ny));
        } else {
          if (dragState.kind.indexOf('n') !== -1) b.y1 = Math.min(ny, b.y2 - minGap);
          if (dragState.kind.indexOf('s') !== -1) b.y2 = Math.max(ny, b.y1 + minGap);
          if (dragState.kind.indexOf('w') !== -1) b.x1 = Math.min(nx, b.x2 - minGap);
          if (dragState.kind.indexOf('e') !== -1) b.x2 = Math.max(nx, b.x1 + minGap);
        }
        syncGeometry();
        schedulePreview();
      }

      function onPointerMove(e) {
        if (!dragState) return;
        var cx = e.clientX;
        var cy = e.clientY;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function () {
          rafId = null;
          applyDrag(cx, cy);
        });
      }

      function onPointerUp(e) {
        if (!dragState) return;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        applyDrag(e.clientX, e.clientY);
        var needSort = (dragState.kind === 'col' || dragState.kind === 'row');
        dragState = null;
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        if (needSort) rebuildMarkerNodes();
        schedulePreview();
      }

      overlayEl.addEventListener('pointerdown', onPointerDown);
      overlayEl.addEventListener('contextmenu', function (e) {
        var col = e.target.closest('[data-drag="col"]');
        if (col) {
          e.preventDefault();
          var cIdx = parseInt(col.getAttribute('data-idx'), 10);
          if (!isNaN(cIdx)) {
            state.colLines.splice(cIdx, 1);
            rebuildMarkerNodes();
            schedulePreview();
          }
          return;
        }
        var row = e.target.closest('[data-drag="row"]');
        if (row) {
          e.preventDefault();
          var rIdx = parseInt(row.getAttribute('data-idx'), 10);
          if (!isNaN(rIdx)) {
            state.rowLines.splice(rIdx, 1);
            rebuildMarkerNodes();
            schedulePreview();
          }
        }
      });

      overlayEl.addEventListener('dblclick', function (e) {
        var rect = overlayEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var nx = clamp01((e.clientX - rect.left) / rect.width);
        var ny = clamp01((e.clientY - rect.top) / rect.height);
        if (nx <= state.bounds.x1 || nx >= state.bounds.x2 || ny <= state.bounds.y1 || ny >= state.bounds.y2) return;
        if (state.manualRows && e.shiftKey) {
          state.rowLines.push(ny);
        } else {
          state.colLines.push(nx);
        }
        rebuildMarkerNodes();
        schedulePreview();
      });

      async function getPageItems(pageNum) {
        if (pageItemsCache[pageNum]) return pageItemsCache[pageNum];
        var page = await pdfDoc.getPage(pageNum);
        var vp = page.getViewport({ scale: 1 });
        var tc = await page.getTextContent();
        var items = convertPageItems(tc, vp, pdfjsLib);
        pageItemsCache[pageNum] = items;
        return items;
      }

      async function renderPage(pageNum, seedAuto) {
        if (!pdfDoc || closed) return;
        loadingEl.style.display = 'flex';
        try {
          currentPage = Math.max(1, Math.min(numPages, pageNum));
          pageStatusEl.textContent = currentPage + ' / ' + numPages;
          btnPrev.disabled = currentPage <= 1;
          btnNext.disabled = currentPage >= numPages;

          var page = await pdfDoc.getPage(currentPage);
          var baseVp = page.getViewport({ scale: 1 });
          var availW = Math.max(360, (stageEl.clientWidth || 900) - 48);
          fitScale = availW / baseVp.width;
          var renderScale = Math.max(0.4, Math.min(3.5, fitScale * zoom));
          var vp = page.getViewport({ scale: renderScale });

          pageWidth = Math.round(vp.width);
          pageHeight = Math.round(vp.height);
          var dpr = Math.min(window.devicePixelRatio || 1, 2);

          canvasWrap.style.width = pageWidth + 'px';
          canvasWrap.style.height = pageHeight + 'px';
          canvasEl.style.width = pageWidth + 'px';
          canvasEl.style.height = pageHeight + 'px';
          canvasEl.width = Math.round(pageWidth * dpr);
          canvasEl.height = Math.round(pageHeight * dpr);

          var ctx = canvasEl.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;

          if (!pageItemsCache[currentPage]) {
            var tc = await page.getTextContent();
            pageItemsCache[currentPage] = convertPageItems(tc, vp, pdfjsLib);
          }

          if (seedAuto) {
            var auto = global.ImportUtils.autoDetectPdfMarkers(pageItemsCache[currentPage]);
            state.bounds = auto.bounds;
            state.colLines = auto.colLines;
            state.headerY = Math.min(state.bounds.y2 - 0.02, state.bounds.y1 + 0.045);
          }

          rebuildMarkerNodes();
          updateLivePreview();
        } finally {
          loadingEl.style.display = 'none';
        }
      }

      // Wire toolbar buttons
      backdrop.querySelector('#ptm-btn-close').addEventListener('click', function () { cleanup(null); });
      backdrop.querySelector('#ptm-btn-cancel').addEventListener('click', function () { cleanup(null); });
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) cleanup(null);
      });

      backdrop.querySelector('#ptm-btn-auto').addEventListener('click', function () {
        var items = pageItemsCache[currentPage] || [];
        var auto = global.ImportUtils.autoDetectPdfMarkers(items);
        state.bounds = auto.bounds;
        state.colLines = auto.colLines;
        state.headerY = Math.min(state.bounds.y2 - 0.02, state.bounds.y1 + 0.045);
        rebuildMarkerNodes();
        schedulePreview();
      });

      backdrop.querySelector('#ptm-btn-add-col').addEventListener('click', function () {
        var x1 = state.bounds.x1;
        var x2 = state.bounds.x2;
        var edges = [x1].concat(state.colLines.slice().sort(function (a, b) { return a - b; }), [x2]);
        var bestGap = 0;
        var bestMid = (x1 + x2) / 2;
        for (var i = 0; i < edges.length - 1; i++) {
          var gap = edges[i + 1] - edges[i];
          if (gap > bestGap) {
            bestGap = gap;
            bestMid = (edges[i] + edges[i + 1]) / 2;
          }
        }
        state.colLines.push(bestMid);
        rebuildMarkerNodes();
        schedulePreview();
      });

      btnManualRows.addEventListener('click', function () {
        state.manualRows = !state.manualRows;
        if (state.manualRows && !state.rowLines.length) {
          // Seed 3 evenly spaced row dividers inside body area
          var top = state.headerMode === 'line' ? state.headerY : state.bounds.y1;
          var span = state.bounds.y2 - top;
          if (span > 0.08) {
            state.rowLines = [top + span * 0.25, top + span * 0.5, top + span * 0.75];
          }
        }
        rebuildMarkerNodes();
        schedulePreview();
      });

      btnAddRow.addEventListener('click', function () {
        if (!state.manualRows) state.manualRows = true;
        var y1 = state.headerMode === 'line' ? state.headerY : state.bounds.y1;
        var y2 = state.bounds.y2;
        var edges = [y1].concat(state.rowLines.slice().sort(function (a, b) { return a - b; }), [y2]);
        var bestGap = 0;
        var bestMid = (y1 + y2) / 2;
        for (var i = 0; i < edges.length - 1; i++) {
          var gap = edges[i + 1] - edges[i];
          if (gap > bestGap) {
            bestGap = gap;
            bestMid = (edges[i] + edges[i + 1]) / 2;
          }
        }
        state.rowLines.push(bestMid);
        rebuildMarkerNodes();
        schedulePreview();
      });

      backdrop.querySelector('#ptm-btn-clear').addEventListener('click', function () {
        state.colLines = [];
        state.rowLines = [];
        rebuildMarkerNodes();
        schedulePreview();
      });

      headerModeEl.addEventListener('change', function () {
        state.headerMode = this.value;
        if (state.headerMode === 'line') {
          state.headerY = Math.max(state.bounds.y1 + 0.02, Math.min(state.bounds.y2 - 0.02, state.bounds.y1 + 0.045));
        }
        syncGeometry();
        schedulePreview();
      });

      skipRepEl.addEventListener('change', function () {
        state.skipRepeatedHeaders = this.checked;
        schedulePreview();
      });

      rangeFromEl.addEventListener('change', function () {
        var v = Math.max(1, Math.min(numPages, parseInt(this.value, 10) || 1));
        state.pageRange.from = v;
        this.value = String(v);
        if (state.pageRange.to < v) {
          state.pageRange.to = v;
          rangeToEl.value = String(v);
        }
      });

      rangeToEl.addEventListener('change', function () {
        var v = Math.max(state.pageRange.from, Math.min(numPages, parseInt(this.value, 10) || numPages));
        state.pageRange.to = v;
        this.value = String(v);
      });

      btnPrev.addEventListener('click', function () { if (currentPage > 1) renderPage(currentPage - 1, false); });
      btnNext.addEventListener('click', function () { if (currentPage < numPages) renderPage(currentPage + 1, false); });

      backdrop.querySelector('#ptm-btn-zoom-in').addEventListener('click', function () {
        zoom = Math.min(2.6, Math.round((zoom + 0.2) * 10) / 10);
        renderPage(currentPage, false);
      });
      backdrop.querySelector('#ptm-btn-zoom-out').addEventListener('click', function () {
        zoom = Math.max(0.5, Math.round((zoom - 0.2) * 10) / 10);
        renderPage(currentPage, false);
      });
      backdrop.querySelector('#ptm-btn-zoom-fit').addEventListener('click', function () {
        zoom = 1;
        renderPage(currentPage, false);
      });

      backdrop.querySelector('#ptm-btn-apply').addEventListener('click', async function () {
        loadingEl.style.display = 'flex';
        try {
          var pages = [];
          var fromP = Math.max(1, state.pageRange.from);
          var toP = Math.min(numPages, state.pageRange.to);
          for (var p = fromP; p <= toP; p++) {
            var items = await getPageItems(p);
            pages.push({ pageNum: p, items: items });
          }
          allPagesLoaded = (fromP === 1 && toP === numPages);
          var extracted = global.ImportUtils.extractPdfTableWithMarkers(pages, state);
          cleanup(extracted);
        } catch (err) {
          loadingEl.style.display = 'none';
          if (global.showToast) global.showToast(err && err.message ? err.message : String(err), true);
        }
      });

      document.addEventListener('keydown', onKeyDown);

      // Load PDF
      (async function () {
        try {
          pdfjsLib = await global.ImportUtils.ensurePdfjsLib();
          var ab = await file.arrayBuffer();
          var base = /\/pages\//.test(location.pathname) ? '../modules/' : 'modules/';
          pdfDoc = await pdfjsLib.getDocument({
            data: ab,
            standardFontDataUrl: new URL(base + 'standard_fonts/', location.href).href,
            cMapUrl: new URL(base + 'cmaps/', location.href).href,
            cMapPacked: true,
            wasmUrl: new URL(base + 'wasm/', location.href).href,
            disableFontFace: false,
            useSystemFonts: false
          }).promise;
          numPages = pdfDoc.numPages || 1;
          state.pageRange = { from: 1, to: numPages };
          rangeFromEl.max = String(numPages);
          rangeToEl.max = String(numPages);
          rangeToEl.value = String(numPages);
          await renderPage(1, true);
        } catch (err) {
          if (global.showToast) global.showToast(err && err.message ? err.message : String(err), true);
          cleanup(null);
        }
      })();
    });
  }

  global.PdfTableMapper = {
    open: open
  };
})(window);
