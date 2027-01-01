// ── Page Layout ───────────────────────────────────────────
const PAGE_SIZES = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A5: { w: 148, h: 210 },
  Letter: { w: 216, h: 279 },
  Legal: { w: 216, h: 356 },
};

const MARGIN_PRESETS = {
  Normal: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  Narrow: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
  Wide: { top: 25.4, right: 38.1, bottom: 25.4, left: 38.1 },
  Minimal: { top: 10, right: 10, bottom: 10, left: 10 },
  None: { top: 0, right: 0, bottom: 0, left: 0 },
};

const DEFAULT_PAGE_LAYOUT = {
  orientation: 'portrait',
  size: 'A4',
  customW: 210,
  customH: 297,
  margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  fontFamily: "'Segoe UI', system-ui, sans-serif",
  fontSize: 11,
  pageNumbers: false,
  pageNumbersPos: 'center',
  footer: false,
  footerText: '',
  footerAlign: 'center',
  header: false,
  headerText: '',
  headerAlign: 'center',
  watermark: false,
  watermarkText: '',
  imageWidth: 'auto',
  footnotePlacement: 'end',
  footnoteColumns: 1
};

try {
  const _s = (window.Desktop && typeof Desktop.getPdfExportSettings === 'function')
    ? Desktop.getPdfExportSettings()
    : ((typeof getPdfExportSettings === 'function') ? getPdfExportSettings() : null);
  if (_s) {
    if (_s.pageSize) DEFAULT_PAGE_LAYOUT.size = _s.pageSize;
    if (_s.orientation) DEFAULT_PAGE_LAYOUT.orientation = _s.orientation;
  }
} catch (_) {}

let pageLayout = deCloneDefaultPageLayout();
let editorLayoutDefaults = deCloneDefaultPageLayout();

function resetPageLayout() {
  const defaults = deClonePageLayout(editorLayoutDefaults);
  Object.assign(pageLayout, defaults);
  pageLayout.margins = { ...defaults.margins };
}

function getPageDims() {
  let w, h;
  if (pageLayout.size === 'Custom') {
    w = pageLayout.customW;
    h = pageLayout.customH;
  } else {
    const d = PAGE_SIZES[pageLayout.size] || PAGE_SIZES.A4;
    w = d.w; h = d.h;
  }
  return pageLayout.orientation === 'landscape' ? { w: h, h: w } : { w, h };
}

function updatePreviewFooter() {
  const container = document.getElementById('preview-content');
  if (!container || container.classList.contains('paged-mode')) return;
  const existing = container.querySelector('.de-preview-footer');
  if (existing) existing.remove();
  const existingHeader = container.querySelector('.de-preview-header');
  if (existingHeader) existingHeader.remove();
  const existingWm = container.querySelector('.de-preview-watermark');
  if (existingWm) existingWm.remove();
  if (pageLayout.watermark && (pageLayout.watermarkText || '').trim()) {
    const wm = document.createElement('div');
    wm.className = 'de-preview-watermark';
    const wmSpan = document.createElement('span');
    wmSpan.textContent = pageLayout.watermarkText;
    wm.appendChild(wmSpan);
    container.insertBefore(wm, container.firstChild);
  }
  if (pageLayout.header && (pageLayout.headerText || '').trim()) {
    const hel = document.createElement('div');
    hel.className = 'de-preview-header';
    hel.style.textAlign = pageLayout.headerAlign || 'center';
    hel.textContent = pageLayout.headerText;
    container.insertBefore(hel, container.firstChild);
  }
  if (pageLayout.footer && (pageLayout.footerText || '').trim()) {
    const el = document.createElement('div');
    el.className = 'de-preview-footer';
    el.style.textAlign = pageLayout.footerAlign || 'center';
    el.textContent = pageLayout.footerText;
    container.appendChild(el);
  }
}

function applyPageLayoutToPreview() {
  const MM2PX = 3.7795;
  const PT2PX = 1.3333;
  const dims = getPageDims();
  const m = pageLayout.margins;
  const ff = pageLayout.fontFamily || "'Segoe UI', system-ui, sans-serif";
  const fs = (pageLayout.fontSize || 11) * PT2PX;
  const imgW = pageLayout.imageWidth || 'auto';
  const imgCss = imgW === 'auto'
    ? '.doc-preview img, .doc-page-body img { max-width: 100%; height: auto; }\n'
    : '.doc-preview img, .doc-page-body img { width: ' + imgW + '; max-width: 100%; height: auto; }\n';

  const pageWPx = dims.w * MM2PX;
  const pageHPx = dims.h * MM2PX;
  const padTopPx = m.top * MM2PX;
  const padRightPx = m.right * MM2PX;
  const padBottomPx = m.bottom * MM2PX;
  const padLeftPx = m.left * MM2PX;

  document.getElementById('page-layout-style').textContent =
    ':root {\n' +
    ' --page-w: ' + pageWPx + 'px;\n' +
    ' --page-h: ' + pageHPx + 'px;\n' +
    ' --page-pad-top: ' + padTopPx + 'px;\n' +
    ' --page-pad-right: ' + padRightPx + 'px;\n' +
    ' --page-pad-bottom: ' + padBottomPx + 'px;\n' +
    ' --page-pad-left: ' + padLeftPx + 'px;\n' +
    ' --page-font-family: ' + ff + ';\n' +
    ' --page-font-size: ' + fs + 'px;\n' +
    '}\n' +
    '.doc-preview:not(.paged-mode) {\n' +
    ' max-width: ' + pageWPx + 'px !important;\n' +
    ' padding: ' + padTopPx + 'px ' + padRightPx + 'px ' + padBottomPx + 'px ' + padLeftPx + 'px !important;\n' +
    ' font-family: ' + ff + ';\n' +
    ' font-size: ' + fs + 'px;\n' +
    '}\n' +
    '.doc-page-sheet {\n' +
    ' width: ' + pageWPx + 'px;\n' +
    ' min-height: ' + pageHPx + 'px;\n' +
    ' max-height: ' + pageHPx + 'px;\n' +
    '}\n' +
    '.doc-page-body {\n' +
    ' padding: ' + padTopPx + 'px ' + padRightPx + 'px ' + padBottomPx + 'px ' + padLeftPx + 'px !important;\n' +
    ' font-family: ' + ff + ';\n' +
    ' font-size: ' + fs + 'px;\n' +
    '}\n' +
    imgCss;

  if (currentDocType !== 'typ') {
    renderPreview();
  }
}

function deSyncPageLayoutFromControls() {
  const getEl = id => document.getElementById(id);
  const sizeEl = getEl('pl-size');
  if (!sizeEl) return;

  pageLayout.orientation = getEl('pl-landscape') && getEl('pl-landscape').classList.contains('active')
    ? 'landscape'
    : 'portrait';
  pageLayout.size = sizeEl.value || pageLayout.size;
  pageLayout.customW = parseFloat(getEl('pl-custom-w') && getEl('pl-custom-w').value) || pageLayout.customW;
  pageLayout.customH = parseFloat(getEl('pl-custom-h') && getEl('pl-custom-h').value) || pageLayout.customH;
  pageLayout.margins.top = parseFloat(getEl('pl-mt') && getEl('pl-mt').value) || 0;
  pageLayout.margins.right = parseFloat(getEl('pl-mr') && getEl('pl-mr').value) || 0;
  pageLayout.margins.bottom = parseFloat(getEl('pl-mb') && getEl('pl-mb').value) || 0;
  pageLayout.margins.left = parseFloat(getEl('pl-ml') && getEl('pl-ml').value) || 0;
  pageLayout.fontFamily = (getEl('pl-font-family') && getEl('pl-font-family').value) || pageLayout.fontFamily;
  pageLayout.fontSize = parseFloat(getEl('pl-font-size') && getEl('pl-font-size').value) || pageLayout.fontSize;
  pageLayout.imageWidth = (getEl('pl-image-width') && getEl('pl-image-width').value) || pageLayout.imageWidth;
  pageLayout.pageNumbers = !!(getEl('pl-page-numbers') && getEl('pl-page-numbers').checked);
  pageLayout.pageNumbersPos = (getEl('pl-page-numbers-pos') && getEl('pl-page-numbers-pos').value) || pageLayout.pageNumbersPos;
  pageLayout.footer = !!(getEl('pl-footer') && getEl('pl-footer').checked);
  pageLayout.footerText = (getEl('pl-footer-text') && getEl('pl-footer-text').value) || '';
  pageLayout.footerAlign = getEl('pl-footer-left') && getEl('pl-footer-left').classList.contains('active')
    ? 'left'
    : (getEl('pl-footer-right') && getEl('pl-footer-right').classList.contains('active') ? 'right' : 'center');
  pageLayout.header = !!(getEl('pl-header') && getEl('pl-header').checked);
  pageLayout.headerText = (getEl('pl-header-text') && getEl('pl-header-text').value) || '';
  pageLayout.headerAlign = getEl('pl-header-left') && getEl('pl-header-left').classList.contains('active')
    ? 'left'
    : (getEl('pl-header-right') && getEl('pl-header-right').classList.contains('active') ? 'right' : 'center');
  pageLayout.watermark = !!(getEl('pl-watermark') && getEl('pl-watermark').checked);
  pageLayout.watermarkText = (getEl('pl-watermark-text') && getEl('pl-watermark-text').value) || '';
  const fnPlaceVal = getEl('pl-footnote-placement') && getEl('pl-footnote-placement').value;
  pageLayout.footnotePlacement = fnPlaceVal === 'page' ? 'page' : 'end';
  const fnColsVal = parseInt(getEl('pl-footnote-columns') && getEl('pl-footnote-columns').value, 10);
  pageLayout.footnoteColumns = [1, 2, 3].includes(fnColsVal) ? fnColsVal : 1;
}

/**
 * Walk a container's child nodes and replace HTML comment nodes whose
 * text matches "pagebreak" / "page-break" with a real element so the
 * pagination logic can detect them. Works for both MD and HTML modes.
 */
function _deExpandPageBreakComments(container) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
  const commentsToReplace = [];
  let node;
  while ((node = walker.nextNode())) {
    const text = (node.textContent || '').trim().toLowerCase();
    if (/^page[-_ ]*break$/i.test(text)) {
      commentsToReplace.push(node);
    }
  }

  commentsToReplace.forEach(commentNode => {
    if (!commentNode.parentNode) return;
    const el = document.createElement('div');
    el.className = 'de-page-break';

    const parent = commentNode.parentNode;
    // If the comment is wrapped in a paragraph and it is the only text content of that paragraph,
    // replace the whole paragraph to prevent empty paragraph layout issues.
    if (parent.tagName === 'P' && parent.textContent.trim() === '') {
      if (parent.parentNode) {
        parent.parentNode.replaceChild(el, parent);
      }
    } else {
      parent.replaceChild(el, commentNode);
    }
  });
}

function _deUnwrapPagedWrappers(root) {
  if (!root) return;
  root.querySelectorAll('.doc-page-header, .doc-page-footer, .de-page-break-divider, .de-preview-footer, .de-fp-ruler')
    .forEach(el => el.remove());
  let wrapper;
  while ((wrapper = root.querySelector('.doc-page-sheet, .doc-page-body, .doc-page-content'))) {
    const parent = wrapper.parentNode;
    if (!parent) break;
    while (wrapper.firstChild) {
      parent.insertBefore(wrapper.firstChild, wrapper);
    }
    wrapper.remove();
  }
}

async function deRenderPagedPreview(container, html) {
  if (!container) return 1;

  const seq = (container._dePagedSeq = (container._dePagedSeq || 0) + 1);
  container.classList.add('doc-pages-container', 'paged-mode');
  container.innerHTML = '';

  const MM2PX = 3.7795;
  const dims = getPageDims();
  const pageWPx = Math.round(dims.w * MM2PX);
  const pageHPx = Math.round(dims.h * MM2PX);
  const m = pageLayout.margins;
  const padTop = Math.round(m.top * MM2PX);
  const padRight = Math.round(m.right * MM2PX);
  const padBottom = Math.round(m.bottom * MM2PX);
  const padLeft = Math.round(m.left * MM2PX);

  // Usable content height inside the page sheet
  const usableH = Math.max(100, pageHPx - padTop - padBottom);

  // Parse HTML in sandbox
  const sandbox = document.createElement('div');
  sandbox.innerHTML = html || '<p><br></p>';
  _deUnwrapPagedWrappers(sandbox);
  if (container.id && typeof deScopeCssForContainer === 'function') {
    sandbox.querySelectorAll('style').forEach(styleEl => {
      styleEl.textContent = deScopeCssForContainer(styleEl.textContent || '', '#' + container.id);
    });
  }
  _deExpandPageBreakComments(sandbox);
  _deHoistNestedPageBreaks(sandbox);
  await fixPreviewImages(sandbox);
  if (container._dePagedSeq !== seq) return 1;
  container.innerHTML = '';

  const pageFootnotesMode = pageLayout.footnotePlacement === 'page';
  const fnCols = [1, 2, 3].includes(Number(pageLayout.footnoteColumns)) ? Number(pageLayout.footnoteColumns) : 1;
  const pageFootnoteDefs = new Map();
  if (pageFootnotesMode) {
    sandbox.querySelectorAll('section.de-footnotes').forEach(sec => {
      sec.querySelectorAll('ol.de-fn-list > li[data-fn-id]').forEach(li => {
        const fid = li.getAttribute('data-fn-id');
        if (fid && !pageFootnoteDefs.has(fid)) {
          pageFootnoteDefs.set(fid, li.cloneNode(true));
        }
      });
      sec.remove();
    });
  } else {
    sandbox.querySelectorAll('section.de-footnotes').forEach(sec => {
      sec.classList.toggle('de-fn-cols-2', fnCols === 2);
      sec.classList.toggle('de-fn-cols-3', fnCols === 3);
    });
  }

  // Group inline children into block elements
  const blocks = [];
  let inlineBuffer = [];
  const flushInline = () => {
    if (inlineBuffer.length > 0) {
      const p = document.createElement('p');
      inlineBuffer.forEach(n => p.appendChild(n));
      blocks.push(p);
      inlineBuffer = [];
    }
  };

  Array.from(sandbox.childNodes).forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent.trim().length > 0) {
        inlineBuffer.push(node);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toUpperCase();
      const isInline = ['SPAN', 'A', 'STRONG', 'EM', 'B', 'I', 'U', 'SMALL', 'CODE'].includes(tag);
      if (isInline && !node.classList.contains('math-display')) {
        inlineBuffer.push(node);
      } else {
        flushInline();
        blocks.push(node);
      }
    }
  });
  flushInline();

  if (blocks.length === 0) {
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    blocks.push(p);
  }

  function createSheet(pageNum) {
    const sheet = document.createElement('div');
    sheet.className = 'doc-page-sheet';
    sheet.setAttribute('data-page', String(pageNum));
    sheet.style.width = pageWPx + 'px';
    sheet.style.height = pageHPx + 'px';
    sheet.style.minHeight = pageHPx + 'px';
    sheet.style.maxHeight = pageHPx + 'px';

    const body = document.createElement('div');
    body.className = 'doc-page-body';
    body.style.padding = `${padTop}px ${padRight}px ${padBottom}px ${padLeft}px`;

    const content = document.createElement('div');
    content.className = 'doc-page-content';
    body.appendChild(content);

    let fnWrap = null;
    let fnList = null;
    if (pageFootnotesMode) {
      fnWrap = document.createElement('section');
      fnWrap.className = 'de-footnotes doc-page-footnotes';
      fnWrap.setAttribute('role', 'doc-endnotes');
      fnWrap.hidden = true;
      const fnSep = document.createElement('hr');
      fnSep.className = 'de-footnotes-sep';
      fnWrap.appendChild(fnSep);
      fnList = document.createElement('ol');
      fnList.className = 'de-fn-list';
      fnWrap.appendChild(fnList);
      body.appendChild(fnWrap);
    }

    sheet.appendChild(body);

    if (pageLayout.footer || pageLayout.pageNumbers) {
      const footer = document.createElement('div');
      footer.className = 'doc-page-footer';
      footer.style.paddingLeft = padLeft + 'px';
      footer.style.paddingRight = padRight + 'px';
      footer.style.height = Math.max(padBottom, 24) + 'px';

      const textEl = document.createElement('span');
      textEl.className = 'doc-page-footer-text';
      if (pageLayout.footer && pageLayout.footerText) {
        textEl.textContent = pageLayout.footerText;
        textEl.style.textAlign = pageLayout.footerAlign || 'center';
      }

      const numEl = document.createElement('span');
      numEl.className = 'doc-page-footer-num';
      numEl.setAttribute('data-page-index', String(pageNum));

      const pos = pageLayout.pageNumbersPos || 'center';
      if (pos === 'left') {
        if (pageLayout.pageNumbers) footer.appendChild(numEl);
        footer.appendChild(textEl);
      } else if (pos === 'right') {
        footer.appendChild(textEl);
        if (pageLayout.pageNumbers) footer.appendChild(numEl);
      } else {
        const spacer1 = document.createElement('span');
        spacer1.style.width = '30px';
        footer.appendChild(spacer1);
        if (pageLayout.pageNumbers) footer.appendChild(numEl);
        else footer.appendChild(textEl);
        const spacer2 = document.createElement('span');
        spacer2.style.width = '30px';
        footer.appendChild(spacer2);
      }
      sheet.appendChild(footer);
    }

    return { sheet, body, content, fnWrap, fnList, fnIds: new Set() };
  }

  function _attachPageFootnotes(sheetObj, el) {
    if (!pageFootnotesMode || !sheetObj || !sheetObj.fnList || !el || !el.querySelectorAll) return [];
    const added = [];
    const refs = el.querySelectorAll('sup.de-fn-ref[data-fn-id]');
    refs.forEach(ref => {
      const fid = ref.getAttribute('data-fn-id');
      if (!fid || sheetObj.fnIds.has(fid) || !pageFootnoteDefs.has(fid)) return;
      const clone = pageFootnoteDefs.get(fid).cloneNode(true);
      const a = ref.querySelector('a');
      const num = a ? parseInt(a.textContent, 10) : NaN;
      if (Number.isFinite(num)) clone.setAttribute('value', String(num));
      sheetObj.fnList.appendChild(clone);
      sheetObj.fnIds.add(fid);
      sheetObj.fnWrap.hidden = false;
      added.push({ fid, node: clone });
    });
    return added;
  }

  function _detachPageFootnotes(sheetObj, added) {
    if (!sheetObj || !added || !added.length) return;
    added.forEach(item => {
      if (item.node && item.node.parentNode) item.node.parentNode.removeChild(item.node);
      sheetObj.fnIds.delete(item.fid);
    });
    if (sheetObj.fnWrap) sheetObj.fnWrap.hidden = sheetObj.fnIds.size === 0;
  }

  function _sheetUsedHeight(sheetObj) {
    const cH = sheetObj.content ? sheetObj.content.offsetHeight : 0;
    const fH = (sheetObj.fnWrap && !sheetObj.fnWrap.hidden) ? sheetObj.fnWrap.offsetHeight : 0;
    return cH + fH;
  }

  const sheets = [];
  let currentSheet = createSheet(1);
  sheets.push(currentSheet);
  container.appendChild(currentSheet.sheet);

  for (let i = 0; i < blocks.length; i++) {
    const el = blocks[i];

    // Check for manual page break
    if (_deIsManualPageBreak(el)) {
      if (currentSheet.content.childNodes.length > 0) {
        const divider = document.createElement('div');
        divider.className = 'de-page-break-divider';
        divider.innerHTML = '<span>PAGE BREAK</span>';
        container.appendChild(divider);
        currentSheet = createSheet(sheets.length + 1);
        sheets.push(currentSheet);
        container.appendChild(currentSheet.sheet);
      }
      continue;
    }

    currentSheet.content.appendChild(el);
    let addedFns = _attachPageFootnotes(currentSheet, el);

    const isBrk = v => /^(always|page|left|right)$/.test(v || '');
    const elCs = window.getComputedStyle(el);
    // CSS break-before / page-break-before
    if ((isBrk(elCs.breakBefore) || isBrk(elCs.pageBreakBefore)) && currentSheet.content.children.length > 1) {
      _detachPageFootnotes(currentSheet, addedFns);
      currentSheet.content.removeChild(el);
      currentSheet = createSheet(sheets.length + 1);
      sheets.push(currentSheet);
      container.appendChild(currentSheet.sheet);
      currentSheet.content.appendChild(el);
      addedFns = _attachPageFootnotes(currentSheet, el);
    }
    const forceBreakAfter = isBrk(elCs.breakAfter) || isBrk(elCs.pageBreakAfter);

    // Split tables across pages by rows (matches print-to-PDF), unless break-inside: avoid
    const avoidInside = /avoid/.test(elCs.breakInside || '') || /avoid/.test(elCs.pageBreakInside || '');
    if (el.tagName === 'TABLE' && !avoidInside && el.tBodies.length === 1 &&
      el.tBodies[0].rows.length > 1 && currentSheet.content.offsetHeight > usableH) {
      const rows = Array.from(el.tBodies[0].rows);
      rows.forEach(r => r.remove());
      let curTable = el;
      let curBody = el.tBodies[0];
      for (const row of rows) {
        curBody.appendChild(row);
        if (currentSheet.content.offsetHeight <= usableH) continue;
        if (curBody.rows.length === 1 && currentSheet.content.children.length > 1 && curTable === el) {
          // Not even header + first row fits: move the whole table (with preceding heading)
          currentSheet.content.removeChild(curTable);
          const lastEl2 = currentSheet.content.lastElementChild;
          let hd = null;
          if (lastEl2 && /^H[1-6]$/.test(lastEl2.tagName) && currentSheet.content.children.length > 1) {
            hd = lastEl2;
            currentSheet.content.removeChild(hd);
          }
          currentSheet = createSheet(sheets.length + 1);
          sheets.push(currentSheet);
          container.appendChild(currentSheet.sheet);
          if (hd) currentSheet.content.appendChild(hd);
          currentSheet.content.appendChild(curTable);
          continue;
        }
        if (curBody.rows.length > 1) {
          curBody.removeChild(row);
          currentSheet = createSheet(sheets.length + 1);
          sheets.push(currentSheet);
          container.appendChild(currentSheet.sheet);
          const next = el.cloneNode(false);
          Array.from(el.children).forEach(ch => {
            if (ch.tagName === 'COLGROUP' || ch.tagName === 'THEAD') next.appendChild(ch.cloneNode(true));
          });
          next.removeAttribute('data-source-line');
          curBody = document.createElement('tbody');
          next.appendChild(curBody);
          curBody.appendChild(row);
          currentSheet.content.appendChild(next);
          curTable = next;
        }
      }
      if (forceBreakAfter && i < blocks.length - 1) {
        currentSheet = createSheet(sheets.length + 1);
        sheets.push(currentSheet);
        container.appendChild(currentSheet.sheet);
      }
      continue;
    }

    // Check overflow against usable height (including bottom-of-page footnotes if enabled)
    if (_sheetUsedHeight(currentSheet) > usableH) {
      if (currentSheet.content.childNodes.length === 1) {
        // First item on sheet is larger than usable height; keep it to prevent infinite loop
        continue;
      }

      // Move this element (and its newly attached page footnotes) to the next sheet
      _detachPageFootnotes(currentSheet, addedFns);
      currentSheet.content.removeChild(el);

      // Keep with next: if the last remaining element is a heading (H1-H6)
      // and there is at least one other element before it, move heading together
      const lastEl = currentSheet.content.lastElementChild;
      const isHeading = lastEl && ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(lastEl.tagName.toUpperCase());
      let orphanHeading = null;
      if (isHeading && currentSheet.content.children.length > 1) {
        orphanHeading = lastEl;
        currentSheet.content.removeChild(orphanHeading);
      }

      currentSheet = createSheet(sheets.length + 1);
      sheets.push(currentSheet);
      container.appendChild(currentSheet.sheet);

      if (orphanHeading) {
        currentSheet.content.appendChild(orphanHeading);
      }
      currentSheet.content.appendChild(el);
      _attachPageFootnotes(currentSheet, el);
    }
    if (forceBreakAfter && i < blocks.length - 1) {
      currentSheet = createSheet(sheets.length + 1);
      sheets.push(currentSheet);
      container.appendChild(currentSheet.sheet);
    }
  }

  // Update page numbers: "Page X of N"
  const totalPages = sheets.length;
  container.querySelectorAll('.doc-page-footer-num').forEach(numEl => {
    const idx = numEl.getAttribute('data-page-index') || '1';
    numEl.textContent = 'Page ' + idx + ' / ' + totalPages;
  });

  return totalPages;
}

async function deEnsurePdfjsLib() {
  if (!window._dePdfjsLib) {
    const mod = await import(new URL('../modules/pdf.min.mjs', location.href).href);
    mod.GlobalWorkerOptions.workerSrc = new URL('../modules/pdf.worker.min.mjs', location.href).href;
    window._dePdfjsLib = mod;
  }
  return window._dePdfjsLib;
}

async function showFullPreview() {
  const overlay = document.getElementById('full-preview-overlay');
  const content = document.getElementById('full-preview-content');

  const docTitle = getPdfExportBaseName() || (currentDocName ? currentDocName.replace(/\.(md|html|typ)$/i, '') : 'Untitled');
  document.getElementById('full-preview-bar-title').textContent = 'Preview — ' + docTitle;
  overlay.removeAttribute('hidden');

  const expBtn = document.getElementById('btn-full-preview-export');
  if (expBtn && !expBtn._hasClickListener) {
    expBtn._hasClickListener = true;
    expBtn.addEventListener('click', () => exportPdf());
  }

  // Option B1: Electron exact print preview with PDF.js
  if (window.Desktop && Desktop.isElectron()) {
    content.classList.add('doc-preview', 'paged-mode');
    content.innerHTML =
      '<div class="full-preview-loading">' +
      ' <div class="full-preview-spinner"></div>' +
      ' <div>Rendering high-fidelity print preview…</div>' +
      '</div>';

    try {
      const printData = await deBuildPrintDocumentHtml();
      const req = {
        html: printData.html,
        pdfOptions: printData.pdfOptions,
        previewOnly: true
      };

      const result = await Desktop.printPdf(req);
      if (result && result.ok && result.base64) {
        const pdfjsLib = await deEnsurePdfjsLib();
        const binaryStr = atob(result.base64);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }

        const pdfDoc = await pdfjsLib.getDocument({
          data: bytes,
          standardFontDataUrl: new URL('../modules/standard_fonts/', location.href).href,
          wasmUrl: new URL('../modules/wasm/', location.href).href,
          disableFontFace: false
        }).promise;

        content.innerHTML = '';
        const pagesWrapper = document.createElement('div');
        pagesWrapper.className = 'full-preview-pdf-pages';

        const dpr = Math.max(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          const page = await pdfDoc.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1.0 });
          const displayWidth = Math.min(unscaledViewport.width, 860);
          const scale = (displayWidth / unscaledViewport.width) * dpr;
          const viewport = page.getViewport({ scale });

          const canvasWrap = document.createElement('div');
          canvasWrap.className = 'full-preview-pdf-canvas-wrap';
          canvasWrap.style.width = displayWidth + 'px';

          const canvas = document.createElement('canvas');
          canvas.className = 'full-preview-pdf-canvas';
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = displayWidth + 'px';
          canvas.style.height = (unscaledViewport.height * (displayWidth / unscaledViewport.width)) + 'px';

          const ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport }).promise;

          canvasWrap.appendChild(canvas);
          pagesWrapper.appendChild(canvasWrap);
        }

        content.appendChild(pagesWrapper);
        document.getElementById('full-preview-bar-title').textContent =
          'Preview — ' + docTitle + ' (' + pdfDoc.numPages + ' page' + (pdfDoc.numPages !== 1 ? 's' : '') + ')';
        return;
      }
    } catch (err) {
      console.warn('PDF print preview fallback triggered:', err);
    }
  }

  // Fallback: render using DOM paginator
  const fpCssEl = document.getElementById('full-preview-custom-css');
  if (fpCssEl) fpCssEl.textContent = deBuildScopedPreviewCss(cssEditor ? cssEditor.getValue() : '', '#full-preview-content');
  const sourceHtml = document.getElementById('preview-content').innerHTML;
  const pageCount = await deRenderPagedPreview(content, sourceHtml);
  document.getElementById('full-preview-bar-title').textContent =
    'Preview — ' + docTitle + ' (' + pageCount + ' page' + (pageCount !== 1 ? 's' : '') + ')';
}

/** Legacy helper stub */
function deUpdatePageBreakRulers(content) {
  if (!content) return 1;
  const sheets = content.querySelectorAll('.doc-page-sheet, .full-preview-pdf-canvas-wrap');
  return sheets.length > 0 ? sheets.length : 1;
}

/** Hoist manual page-break elements nested inside <p> or simple wrapper blocks to top-level sandbox children */
function _deHoistNestedPageBreaks(sandbox) {
  if (!sandbox) return;
  const candidates = Array.from(sandbox.querySelectorAll('*')).filter(el => _deIsManualPageBreak(el));
  candidates.forEach(pb => {
    while (pb.parentNode && pb.parentNode !== sandbox) {
      const parent = pb.parentNode;
      const tag = parent.tagName ? parent.tagName.toUpperCase() : '';
      // Do not break apart tables or multi-column flex/grid containers
      if (['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH'].includes(tag)) break;
      const before = parent.cloneNode(false);
      const after = parent.cloneNode(false);
      before.removeAttribute('id');
      after.removeAttribute('id');
      let seenPb = false;
      Array.from(parent.childNodes).forEach(ch => {
        if (ch === pb) {
          seenPb = true;
        } else if (!seenPb) {
          before.appendChild(ch);
        } else {
          after.appendChild(ch);
        }
      });
      const grand = parent.parentNode;
      if (!grand) break;
      const hasBefore = before.textContent.trim().length > 0 || before.querySelector('img, svg, table, br, hr, canvas, video, iframe');
      const hasAfter = after.textContent.trim().length > 0 || after.querySelector('img, svg, table, br, hr, canvas, video, iframe');
      if (hasBefore) grand.insertBefore(before, parent);
      grand.insertBefore(pb, parent);
      if (hasAfter) grand.insertBefore(after, parent);
      grand.removeChild(parent);
    }
  });
}

/** Check if an element represents a manual page break */
function _deIsManualPageBreak(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.classList.contains('de-page-break') || el.classList.contains('page-break') ||
    el.classList.contains('pagebreak') || el.classList.contains('cmt-page-break') ||
    el.classList.contains('mailposting-page-break-hr')) return true;
  const s = el.style;
  if (s && (s.pageBreakAfter === 'always' || s.pageBreakBefore === 'always' ||
    s.breakAfter === 'page' || s.breakBefore === 'page')) {
    const hasContent = el.textContent.trim().length > 0 || !!el.querySelector('img, svg, table, canvas, video, iframe');
    if (!hasContent) return true;
  }
  if (el.dataset && el.dataset.pageBreak === 'after') {
    const hasContent = el.textContent.trim().length > 0 || !!el.querySelector('img, svg, table, canvas, video, iframe');
    if (!hasContent) return true;
  }
  return false;
}

function hideFullPreview() {
  document.getElementById('full-preview-overlay').setAttribute('hidden', '');
}

let _saveLayoutTimer = null;
function savePageLayout() {
  deSyncCssEditorWithLayout(true);
  if (!currentDocName || !window.Desktop || !Desktop.isElectron() || !currentDocStoredInDocs) return;
  clearTimeout(_saveLayoutTimer);
  _saveLayoutTimer = setTimeout(async () => {
    try {
      const r = await deSaveManagedDocSnapshot('docEditorDocs', currentDocName, currentDocSubdir || null);
      if (r && r.ok) {
        docModified = false;
        cssModified = false; scriptModified = false;
        updateDocIndicator();
        await deDeleteLegacyManagedArtifacts(currentDocName, currentDocSubdir || null);
      }
    } catch (e) { }
  }, 300);
}

function loadPageLayout() {
  deSyncCssEditorWithLayout(false);
}

function syncPopupToState() {
  document.getElementById('pl-portrait').classList.toggle('active', pageLayout.orientation === 'portrait');
  document.getElementById('pl-landscape').classList.toggle('active', pageLayout.orientation === 'landscape');
  document.getElementById('pl-size').value = pageLayout.size;
  const isCustom = pageLayout.size === 'Custom';
  document.getElementById('pl-custom-dims').style.display = isCustom ? 'flex' : 'none';
  document.getElementById('pl-custom-w').value = pageLayout.customW;
  document.getElementById('pl-custom-h').value = pageLayout.customH;
  document.getElementById('pl-mt').value = round1(pageLayout.margins.top);
  document.getElementById('pl-mr').value = round1(pageLayout.margins.right);
  document.getElementById('pl-mb').value = round1(pageLayout.margins.bottom);
  document.getElementById('pl-ml').value = round1(pageLayout.margins.left);
  const preset = deDetectMarginPreset(pageLayout.margins);
  document.getElementById('pl-margin-preset').value = preset || 'Custom';
  document.getElementById('pl-font-family').value = pageLayout.fontFamily || "'Segoe UI', system-ui, sans-serif";
  document.getElementById('pl-font-size').value = pageLayout.fontSize || 11;
  document.getElementById('pl-image-width').value = pageLayout.imageWidth || 'auto';
  document.getElementById('pl-page-numbers').checked = !!pageLayout.pageNumbers;
  document.getElementById('pl-page-numbers-pos').value = pageLayout.pageNumbersPos || 'center';
  document.getElementById('pl-page-numbers-pos-row').style.display = pageLayout.pageNumbers ? 'flex' : 'none';
  document.getElementById('pl-footer').checked = !!pageLayout.footer;
  document.getElementById('pl-footer-rows').style.display = pageLayout.footer ? 'flex' : 'none';
  document.getElementById('pl-footer-text').value = pageLayout.footerText || '';
  const fa = pageLayout.footerAlign || 'center';
  ['left', 'center', 'right'].forEach(a =>
    document.getElementById('pl-footer-' + a).classList.toggle('active', fa === a)
  );
  const plHeaderEl = document.getElementById('pl-header');
  if (plHeaderEl) {
    plHeaderEl.checked = !!pageLayout.header;
    const hRows = document.getElementById('pl-header-rows');
    if (hRows) hRows.style.display = pageLayout.header ? 'flex' : 'none';
    const hText = document.getElementById('pl-header-text');
    if (hText) hText.value = pageLayout.headerText || '';
    const ha = pageLayout.headerAlign || 'center';
    ['left', 'center', 'right'].forEach(a => {
      const b = document.getElementById('pl-header-' + a);
      if (b) b.classList.toggle('active', ha === a);
    });
  }
  const plWmEl = document.getElementById('pl-watermark');
  if (plWmEl) {
    plWmEl.checked = !!pageLayout.watermark;
    const wmRows = document.getElementById('pl-watermark-rows');
    if (wmRows) wmRows.style.display = pageLayout.watermark ? 'flex' : 'none';
    const wmText = document.getElementById('pl-watermark-text');
    if (wmText) wmText.value = pageLayout.watermarkText || '';
  }
  const plFnPlace = document.getElementById('pl-footnote-placement');
  if (plFnPlace) {
    plFnPlace.value = pageLayout.footnotePlacement === 'page' ? 'page' : 'end';
  }
  const plFnCols = document.getElementById('pl-footnote-columns');
  if (plFnCols) {
    plFnCols.value = String([1, 2, 3].includes(Number(pageLayout.footnoteColumns)) ? Number(pageLayout.footnoteColumns) : 1);
  }
  const plFnColsRow = document.getElementById('pl-footnote-columns-row');
  if (plFnColsRow) {
    plFnColsRow.style.display = pageLayout.footnotePlacement === 'page' ? 'none' : 'flex';
  }
}

function round1(v) { return Math.round(v * 10) / 10; }

function initPageLayoutPopup() {
  loadPageLayout();
  syncPopupToState();
  applyPageLayoutToPreview();

  const popup = document.getElementById('page-layout-popup');
  const plBtn = document.getElementById('btn-page-layout');

  function closePageLayoutPopup() {
    if (popup) popup.classList.remove('open');
    if (plBtn) plBtn.classList.remove('active');
  }

  plBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    const isOpen = popup.classList.toggle('open');
    plBtn.classList.toggle('active', isOpen);
    document.querySelectorAll('#app-nav .nav-group.open').forEach(g => {
      g.classList.remove('open');
      const trig = g.querySelector(':scope > .nav-btn');
      if (trig) trig.setAttribute('aria-expanded', 'false');
    });
    const docTypePop = document.getElementById('doc-type-popover');
    if (docTypePop) docTypePop.classList.remove('open');
    const docTypeBtn = document.getElementById('btn-doc-type');
    if (docTypeBtn) docTypeBtn.setAttribute('aria-expanded', 'false');
    const ccPop = document.getElementById('clean-code-popover');
    if (ccPop) ccPop.classList.remove('open');
    if (isOpen) {
      const rect = this.getBoundingClientRect();
      popup.style.left = Math.min(rect.left, window.innerWidth - 300) + 'px';
      popup.style.top = rect.bottom + 'px';
    }
  });
  document.getElementById('pl-close-btn').addEventListener('click', function (e) {
    e.stopPropagation();
    closePageLayoutPopup();
    plBtn.focus();
  });
  document.addEventListener('click', function (e) {
    if (popup && popup.classList.contains('open') && !e.target.closest('#page-layout-wrap')) {
      closePageLayoutPopup();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && popup && popup.classList.contains('open')) {
      closePageLayoutPopup();
      plBtn.focus();
    }
  });

  // Orientation buttons
  document.getElementById('pl-portrait').addEventListener('click', function () {
    pageLayout.orientation = 'portrait';
    syncPopupToState();
    applyPageLayoutToPreview();
    savePageLayout();
  });
  document.getElementById('pl-landscape').addEventListener('click', function () {
    pageLayout.orientation = 'landscape';
    syncPopupToState();
    applyPageLayoutToPreview();
    savePageLayout();
  });

  // Paper size select
  document.getElementById('pl-size').addEventListener('change', function () {
    pageLayout.size = this.value;
    if (this.value !== 'Custom' && PAGE_SIZES[this.value]) {
      pageLayout.customW = PAGE_SIZES[this.value].w;
      pageLayout.customH = PAGE_SIZES[this.value].h;
    }
    syncPopupToState();
    applyPageLayoutToPreview();
    savePageLayout();
  });

  // Custom dimensions
  function onCustomDim() {
    pageLayout.customW = parseFloat(document.getElementById('pl-custom-w').value) || 210;
    pageLayout.customH = parseFloat(document.getElementById('pl-custom-h').value) || 297;
    applyPageLayoutToPreview();
    savePageLayout();
  }
  document.getElementById('pl-custom-w').addEventListener('change', onCustomDim);
  document.getElementById('pl-custom-h').addEventListener('change', onCustomDim);

  // Margin preset
  document.getElementById('pl-margin-preset').addEventListener('change', function () {
    if (this.value === 'Custom') return;
    const p = MARGIN_PRESETS[this.value];
    if (p) {
      pageLayout.margins = { ...p };
      syncPopupToState();
      applyPageLayoutToPreview();
      savePageLayout();
    }
  });

  // Individual margin inputs
  function onMarginInput() {
    pageLayout.margins.top = parseFloat(document.getElementById('pl-mt').value) || 0;
    pageLayout.margins.right = parseFloat(document.getElementById('pl-mr').value) || 0;
    pageLayout.margins.bottom = parseFloat(document.getElementById('pl-mb').value) || 0;
    pageLayout.margins.left = parseFloat(document.getElementById('pl-ml').value) || 0;
    document.getElementById('pl-margin-preset').value = 'Custom';
    applyPageLayoutToPreview();
    savePageLayout();
  }
  ['pl-mt', 'pl-mr', 'pl-mb', 'pl-ml'].forEach(id =>
    document.getElementById(id).addEventListener('change', onMarginInput)
  );

  // Typography
  document.getElementById('pl-font-family').addEventListener('change', function () {
    pageLayout.fontFamily = this.value;
    applyPageLayoutToPreview();
    savePageLayout();
  });
  document.getElementById('pl-font-size').addEventListener('change', function () {
    pageLayout.fontSize = parseFloat(this.value) || 11;
    applyPageLayoutToPreview();
    savePageLayout();
  });

  document.getElementById('pl-image-width').addEventListener('change', function () {
    pageLayout.imageWidth = this.value;
    applyPageLayoutToPreview();
    savePageLayout();
  });

  // Page numbers
  document.getElementById('pl-page-numbers').addEventListener('change', function () {
    pageLayout.pageNumbers = this.checked;
    document.getElementById('pl-page-numbers-pos-row').style.display = this.checked ? 'flex' : 'none';
    savePageLayout();
  });
  document.getElementById('pl-page-numbers-pos').addEventListener('change', function () {
    pageLayout.pageNumbersPos = this.value;
    savePageLayout();
  });

  // Footer
  document.getElementById('pl-footer').addEventListener('change', function () {
    pageLayout.footer = this.checked;
    document.getElementById('pl-footer-rows').style.display = this.checked ? 'flex' : 'none';
    updatePreviewFooter();
    savePageLayout();
  });
  document.getElementById('pl-footer-text').addEventListener('input', function () {
    pageLayout.footerText = this.value;
    updatePreviewFooter();
    savePageLayout();
  });
  ['left', 'center', 'right'].forEach(a => {
    document.getElementById('pl-footer-' + a).addEventListener('click', function () {
      pageLayout.footerAlign = a;
      syncPopupToState();
      updatePreviewFooter();
      savePageLayout();
    });
  });

  // Header
  const plHeaderChk = document.getElementById('pl-header');
  if (plHeaderChk) {
    plHeaderChk.addEventListener('change', function () {
      pageLayout.header = this.checked;
      const rows = document.getElementById('pl-header-rows');
      if (rows) rows.style.display = this.checked ? 'flex' : 'none';
      updatePreviewFooter();
      savePageLayout();
    });
  }
  const plHeaderText = document.getElementById('pl-header-text');
  if (plHeaderText) {
    plHeaderText.addEventListener('input', function () {
      pageLayout.headerText = this.value;
      updatePreviewFooter();
      savePageLayout();
    });
  }
  ['left', 'center', 'right'].forEach(a => {
    const b = document.getElementById('pl-header-' + a);
    if (b) {
      b.addEventListener('click', function () {
        pageLayout.headerAlign = a;
        syncPopupToState();
        updatePreviewFooter();
        savePageLayout();
      });
    }
  });

  // Watermark
  const plWmChk = document.getElementById('pl-watermark');
  if (plWmChk) {
    plWmChk.addEventListener('change', function () {
      pageLayout.watermark = this.checked;
      const rows = document.getElementById('pl-watermark-rows');
      if (rows) rows.style.display = this.checked ? 'flex' : 'none';
      updatePreviewFooter();
      savePageLayout();
    });
  }
  const plWmText = document.getElementById('pl-watermark-text');
  if (plWmText) {
    plWmText.addEventListener('input', function () {
      pageLayout.watermarkText = this.value;
      updatePreviewFooter();
      savePageLayout();
    });
  }
  // Footnotes placement (end of document vs bottom of each page in preview)
  const plFnPlaceSel = document.getElementById('pl-footnote-placement');
  if (plFnPlaceSel) {
    plFnPlaceSel.addEventListener('change', function () {
      pageLayout.footnotePlacement = this.value === 'page' ? 'page' : 'end';
      const colsRow = document.getElementById('pl-footnote-columns-row');
      if (colsRow) colsRow.style.display = pageLayout.footnotePlacement === 'page' ? 'none' : 'flex';
      applyPageLayoutToPreview();
      if (typeof renderPreview === 'function') renderPreview();
      savePageLayout();
    });
  }
  const plFnColsSel = document.getElementById('pl-footnote-columns');
  if (plFnColsSel) {
    plFnColsSel.addEventListener('change', function () {
      const cols = parseInt(this.value, 10);
      pageLayout.footnoteColumns = [1, 2, 3].includes(cols) ? cols : 1;
      applyPageLayoutToPreview();
      if (typeof renderPreview === 'function') renderPreview();
      savePageLayout();
    });
  }
}

async function exportStandaloneHtml() {
  deSyncPageLayoutFromControls();
  deSyncCssEditorWithLayout(true);
  const baseName = (typeof getPdfExportBaseName === 'function' ? getPdfExportBaseName() : (currentDocName || 'document'))
    .replace(/\.(md|html|htm|typ|odt)$/i, '');
  const filename = baseName + '.html';
  const built = await deBuildPrintDocumentHtml(baseName);
  const html = built.html || '';
  if (window.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.saveToDisk === 'function') {
    const res = await Desktop.saveToDisk({
      title: t('deExportHtml') || 'Export HTML',
      defaultPath: filename,
      filters: [{ name: 'HTML Document', extensions: ['html', 'htm'] }],
      content: html,
      encoding: 'utf8'
    });
    if (res && res.ok) {
      showToast(t('deExportHtmlSuccess') || 'HTML exported');
      if (window.showExportSuccessPopup && res.path) showExportSuccessPopup(res.path, res.name || filename);
    } else if (res && !res.canceled) {
      showToast((t('deExportHtmlFailed') || 'HTML export failed: ') + (res.error || 'unknown'), true);
    }
    return;
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t('deExportHtmlSuccess') || 'HTML exported');
}

async function exportStandaloneMd() {
  const baseName = (typeof getPdfExportBaseName === 'function' ? getPdfExportBaseName() : (currentDocName || 'document'))
    .replace(/\.(md|html|htm|typ|odt)$/i, '');
  const filename = baseName + '.md';
  const content = (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor.getValue() : '';
  if (window.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.saveToDisk === 'function') {
    const res = await Desktop.saveToDisk({
      title: t('deExportMd') || 'Export Markdown',
      defaultPath: filename,
      filters: [{ name: 'Markdown Document', extensions: ['md'] }],
      content,
      encoding: 'utf8'
    });
    if (res && res.ok) {
      showToast(t('deExportMdSuccess') || 'Markdown exported');
      if (window.showExportSuccessPopup && res.path) showExportSuccessPopup(res.path, res.name || filename);
    } else if (res && !res.canceled) {
      showToast((t('deExportMdFailed') || 'Markdown export failed: ') + (res.error || 'unknown'), true);
    }
    return;
  }
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t('deExportMdSuccess') || 'Markdown exported');
}

async function printCurrentDocument() {
  if (typeof showFullPreview === 'function') {
    const overlay = document.getElementById('full-preview-overlay');
    if (overlay && overlay.hidden) showFullPreview();
  }
  setTimeout(() => {
    try { window.print(); } catch (e) {
      showToast((t('dePrintFailed') || 'Print failed: ') + (e.message || String(e)), true);
    }
  }, 150);
}

// ── Split pane drag ───────────────────────────────────────
function initSplitDivider() {
  const divider = document.getElementById('split-divider');
  const container = document.getElementById('main-split');
  let dragging = false;

  divider.addEventListener('mousedown', function (e) {
    e.preventDefault();
    dragging = true;
    divider.classList.add('dragging');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  });

  document.addEventListener('mousemove', function (e) {
    if (!dragging) return;
    const rect = container.getBoundingClientRect();
    const frac = Math.max(0.15, Math.min(0.85, (e.clientX - rect.left) / rect.width));
    splitFraction = frac;
    applySplit();
  });

  document.addEventListener('mouseup', function () {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove('dragging');
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    saveSplitState();
  });
}

function applySplit() {
  const ep = document.getElementById('editor-pane');
  const pp = document.getElementById('preview-pane');
  const sd = document.getElementById('split-divider');
  if (currentViewMode === 'code') {
    if (ep) {
      ep.style.display = 'flex';
      ep.style.flexDirection = 'column';
      ep.style.width = '100%';
      ep.style.flex = '1 1 100%';
    }
    if (pp) pp.style.display = 'none';
    if (sd) sd.style.display = 'none';
  } else if (currentViewMode === 'wysiwyg') {
    if (ep) ep.style.display = 'none';
    if (pp) {
      pp.style.display = 'flex';
      pp.style.flexDirection = 'column';
      pp.style.width = '100%';
      pp.style.flex = '1 1 100%';
    }
    if (sd) sd.style.display = 'none';
  } else {
    if (ep) {
      ep.style.display = 'flex';
      ep.style.flexDirection = 'column';
      ep.style.width = (splitFraction * 100) + '%';
      ep.style.flex = 'none';
    }
    if (pp) {
      pp.style.display = 'flex';
      pp.style.flexDirection = 'column';
      pp.style.width = ((1 - splitFraction) * 100) + '%';
      pp.style.flex = 'none';
    }
    if (sd) sd.style.display = 'block';
  }
  if (mdEditor && currentViewMode !== 'wysiwyg') {
    requestAnimationFrame(() => {
      mdEditor.layout();
    });
  }
}

