// Grade Sheet "Copy as Picture (WebP)" export module
// Renders Grade Sheet HTML exports to high-DPI WebP images and copies them to the clipboard.

(function () {
  'use strict';

  function _ensureHtml2CanvasLoaded() {
    if (typeof window.html2canvas === 'function') return Promise.resolve(window.html2canvas);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-gs-html2canvas="1"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.html2canvas), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load html2canvas.js')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = '../modules/html2canvas.js';
      script.dataset.gsHtml2canvas = '1';
      script.onload = () => {
        if (typeof window.html2canvas === 'function') resolve(window.html2canvas);
        else reject(new Error('html2canvas did not initialize'));
      };
      script.onerror = () => reject(new Error('Failed to load html2canvas.js'));
      document.head.appendChild(script);
    });
  }

  function _canvasToBlob(canvas, mimeType, quality) {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
      } catch (_) {
        resolve(null);
      }
    });
  }

  function _loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode captured image'));
      img.src = dataUrl;
    });
  }

  async function _renderHtmlViaElectronCapture(html, width) {
    const res = await Desktop.captureHtmlImage({ html, width });
    if (!res || !res.ok || !res.dataUrl) {
      throw new Error((res && res.error) || 'Offscreen capture failed');
    }
    const img = await _loadImageFromDataUrl(res.dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || res.width || width;
    canvas.height = img.naturalHeight || res.height || 900;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const webpBlob = await _canvasToBlob(canvas, 'image/webp', 0.92);
    const pngBlob = await _canvasToBlob(canvas, 'image/png');
    return {
      webpBlob,
      pngBlob,
      pngDataUrl: res.dataUrl,
      width: canvas.width,
      height: canvas.height
    };
  }

  async function _renderHtmlViaHtml2Canvas(html, width) {
    const h2c = await _ensureHtml2CanvasLoaded();
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-99999px';
    iframe.style.top = '0';
    iframe.style.width = `${width}px`;
    iframe.style.height = '900px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    try {
      await new Promise((resolve) => {
        iframe.onload = () => resolve();
        iframe.srcdoc = html;
      });
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) throw new Error('Unable to access offscreen report document');
      try {
        if (doc.fonts && doc.fonts.ready) {
          await Promise.race([doc.fonts.ready, new Promise(r => setTimeout(r, 1200))]);
        }
      } catch (_) {}

      const targetWidth = Math.max(width, doc.documentElement.scrollWidth || 0);
      const targetHeight = Math.max(200, doc.documentElement.scrollHeight || 0);
      iframe.style.width = `${targetWidth}px`;
      iframe.style.height = `${targetHeight}px`;

      const canvas = await h2c(doc.body, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        width: targetWidth,
        windowWidth: targetWidth
      });

      const webpBlob = await _canvasToBlob(canvas, 'image/webp', 0.92);
      const pngBlob = await _canvasToBlob(canvas, 'image/png');
      const pngDataUrl = canvas.toDataURL('image/png');
      return {
        webpBlob,
        pngBlob,
        pngDataUrl,
        width: canvas.width,
        height: canvas.height
      };
    } finally {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }
  }

  async function renderHtmlToWebpPicture(html, options = {}) {
    const width = Number(options.width) || 1100;
    if (window.Desktop && Desktop.isElectron() && typeof Desktop.captureHtmlImage === 'function') {
      return _renderHtmlViaElectronCapture(html, width);
    }
    return _renderHtmlViaHtml2Canvas(html, width);
  }

  async function writeWebpPictureToClipboard(rendered) {
    if (!rendered) return false;
    const { webpBlob, pngBlob, pngDataUrl } = rendered;

    // 1. Try standard Async Clipboard API with image/webp (and image/png if supported for broad paste compatibility)
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function') {
      const supportsWebp = typeof ClipboardItem.supports === 'function'
        ? ClipboardItem.supports('image/webp')
        : true;

      if (supportsWebp && webpBlob && webpBlob.type === 'image/webp') {
        try {
          const itemPayload = { 'image/webp': webpBlob };
          if (pngBlob && (!ClipboardItem.supports || ClipboardItem.supports('image/png'))) {
            itemPayload['image/png'] = pngBlob;
          }
          await navigator.clipboard.write([new ClipboardItem(itemPayload)]);
          return true;
        } catch (_) {
          // Retry with pure image/webp in case multi-type ClipboardItem was rejected
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/webp': webpBlob })]);
            return true;
          } catch (__) {
            // Fall through to native / PNG fallback
          }
        }
      }
    }

    // 2. Electron native clipboard fallback
    if (window.Desktop && Desktop.isElectron() && typeof Desktop.clipboardWriteImage === 'function' && pngDataUrl) {
      const ok = await Desktop.clipboardWriteImage(pngDataUrl);
      if (ok) return true;
    }

    // 3. Web PNG ClipboardItem fallback
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function' && pngBlob) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return true;
      } catch (_) {}
    }

    return false;
  }

  async function copyHtmlAsWebpPicture(html, options = {}) {
    if (!html) return false;
    const copyingMsg = (typeof t === 'function' && t('gsCopyingPicture')) || 'Rendering picture...';
    const successMsg = (typeof t === 'function' && t('gsCopyPictureSuccess')) || 'Copied grade sheet picture (WebP) to clipboard';
    const failedMsg = (typeof t === 'function' && t('gsCopyPictureFailed')) || 'Could not copy picture to clipboard';

    if (typeof showToast === 'function') showToast(copyingMsg);
    try {
      const rendered = await renderHtmlToWebpPicture(html, options);
      const copied = await writeWebpPictureToClipboard(rendered);
      if (!copied) {
        if (typeof showToast === 'function') showToast(failedMsg, true);
        return false;
      }
      if (typeof showToast === 'function') showToast(successMsg);
      return true;
    } catch (err) {
      console.error('copyHtmlAsWebpPicture failed:', err);
      if (typeof showToast === 'function') showToast(failedMsg, true);
      return false;
    }
  }

  async function copyCurrentReportAsPicture() {
    if (typeof _currentActiveReport === 'undefined' || !_currentActiveReport) return false;
    const report = _currentActiveReport;
    let html = report.html;
    if (typeof report.rebuild === 'function' && typeof getReportOptions === 'function') {
      html = report.rebuild(getReportOptions());
      const teacherName = (typeof window.getAppTeacherName === 'function') ? window.getAppTeacherName() : '';
      const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s || ''));
      const footerHtml = `<footer class="exp-footer report-footer" style="margin-top:24px;padding-top:8px;border-top:1.5px solid #333333;display:flex;align-items:center;justify-content:space-between;font-size:10px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:0.04em;break-inside:avoid;page-break-inside:avoid;">
        <span class="exp-footer-left">${esc(report.title || 'Grade Report')} | Class Management Tools</span>
        ${teacherName ? `<span class="exp-footer-center" style="font-weight:700;color:#222;">${esc(teacherName)}</span>` : ''}
        <span class="exp-footer-right">Exported: ${new Date().toLocaleDateString()}</span>
      </footer>`;
      if (html && html.indexOf('exp-footer') === -1) {
        if (html.indexOf('</body>') !== -1) html = html.replace('</body>', footerHtml + '</body>');
        else html += footerHtml;
      }
    }
    if (window.ExportStylesService) {
      const sId = ExportStylesService.getSelectedStyle('gradeSheet');
      html = await ExportStylesService.injectStyleIntoHtml(html, sId, 'gradeSheet');
    }
    return copyHtmlAsWebpPicture(html, { width: report.isLandscape ? 1280 : 1020 });
  }

  async function copySemesterAsPicture(classObj, sem) {
    if (!classObj) return false;
    if (!sem && typeof pickSemesterForReport === 'function') {
      sem = await pickSemesterForReport();
    }
    if (!sem) return false;
    if (typeof ensureClassStructures === 'function') ensureClassStructures(classObj);
    const report = buildSemesterReportData(classObj, sem);
    let html = buildSemesterReportHtml(report);
    if (window.ExportStylesService) {
      const sId = ExportStylesService.getSelectedStyle('gradeSheet');
      html = await ExportStylesService.injectStyleIntoHtml(html, sId, 'gradeSheet');
    }
    return copyHtmlAsWebpPicture(html, { width: 1200 });
  }

  async function copyActiveTestAsPicture() {
    const classObj = typeof getActiveClass === 'function' ? getActiveClass() : null;
    if (!classObj || typeof appState === 'undefined' || !appState.activeTest) return false;
    const { semester: sem, testIndex } = appState.activeTest;
    const report = buildTestReportData(classObj, sem, testIndex);
    if (!report.students || report.students.length === 0) {
      if (typeof showAlert === 'function' && typeof t === 'function') {
        await showAlert(t('gsAlertNoStudentsCriteria'));
      }
      return false;
    }
    let html = buildTestReportHtml(report);
    if (window.ExportStylesService) {
      const sId = ExportStylesService.getSelectedStyle('gradeSheet');
      html = await ExportStylesService.injectStyleIntoHtml(html, sId, 'gradeSheet');
    }
    return copyHtmlAsWebpPicture(html, { width: 1100 });
  }

  async function copyCompareAsPicture() {
    if (typeof buildCompareClassesReportHtml !== 'function') return false;
    let html = buildCompareClassesReportHtml();
    if (window.ExportStylesService) {
      const sId = ExportStylesService.getSelectedStyle('gradeSheet');
      html = await ExportStylesService.injectStyleIntoHtml(html, sId, 'gradeSheet');
    }
    return copyHtmlAsWebpPicture(html, { width: 1280 });
  }

  window.renderHtmlToWebpPicture = renderHtmlToWebpPicture;
  window.copyHtmlAsWebpPicture = copyHtmlAsWebpPicture;
  window.copyCurrentReportAsPicture = copyCurrentReportAsPicture;
  window.copySemesterAsPicture = copySemesterAsPicture;
  window.copyActiveTestAsPicture = copyActiveTestAsPicture;
  window.copyCompareAsPicture = copyCompareAsPicture;
})();
