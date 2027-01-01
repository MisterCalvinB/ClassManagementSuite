// ── PDF Export ────────────────────────────────────────────
function extractDocTitleFromContent() {
  const raw = mdEditor ? mdEditor.getValue() : '';
  if (!raw || !raw.trim()) return '';
  // Markdown: first line starting with #
  const mdMatch = raw.match(/^#\s+([^\n\r#]+)/m);
  if (mdMatch && mdMatch[1].trim()) {
    return mdMatch[1].trim().replace(/[/\\?%*:|"<>]/g, '_');
  }
  // HTML: first <h1>...</h1>
  const htmlMatch = raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (htmlMatch && htmlMatch[1].trim()) {
    const text = htmlMatch[1].replace(/<[^>]+>/g, '').trim();
    if (text) return text.replace(/[/\\?%*:|"<>]/g, '_');
  }
  // Typst: first = Heading
  const typMatch = raw.match(/^=\s+([^\n\r=]+)/m);
  if (typMatch && typMatch[1].trim()) {
    return typMatch[1].trim().replace(/[/\\?%*:|"<>]/g, '_');
  }
  return '';
}

function getPdfExportBaseName() {
  const rawName = currentDocName
    || (currentEditRelPath ? deBasename(currentEditRelPath) : null)
    || (currentOpenedDiskPath ? deBasename(currentOpenedDiskPath) : null);
  if (rawName) {
    const baseName = String(rawName).replace(/\.[^.]+$/i, '').trim();
    if (baseName) return baseName;
  }
  const fromContent = extractDocTitleFromContent();
  if (fromContent) return fromContent;
  return 'document';
}

function getPdfSameFolderTarget() {
  const filename = getPdfExportBaseName() + '.pdf';
  if (currentEditTarget && currentEditRelPath) {
    const relDir = deDirname(currentEditRelPath) || null;
    const label = relDir ? (currentEditTarget + ' / ' + relDir + ' / ' + filename) : (currentEditTarget + ' / ' + filename);
    return { available: true, target: currentEditTarget, subdir: relDir, filename, label };
  }
  if (currentOpenedDiskPath) {
    const absolutePath = deNativeSiblingPath(currentOpenedDiskPath, filename);
    return { available: !!absolutePath, target: null, subdir: null, filename, absolutePath, label: absolutePath };
  }
  if (currentDocStoredInDocs && currentDocName) {
    const relDir = currentDocSubdir || null;
    const rootLabel = t('deFileBrowserDocumentsRoot') || 'Documents';
    const label = relDir ? (rootLabel + ' / ' + relDir + ' / ' + filename) : (rootLabel + ' / ' + filename);
    return { available: true, target: 'docEditorDocs', subdir: relDir, filename, label };
  }
  return {
    available: false,
    target: null,
    subdir: null,
    filename,
    label: '',
    reason: t('deExportPdfSameFolderUnavailable') || 'Save the document in Documents or open a managed file to use the same-folder option.'
  };
}

function closePdfExportModal(choice = null) {
  hideModal('pdf-export-modal');
  const callback = pdfExportModalCallback;
  pdfExportModalCallback = null;
  if (callback) callback(choice);
}

function openPdfExportModal(sameFolderInfo) {
  const titleEl = document.getElementById('pdf-export-modal-title');
  const textEl = document.getElementById('pdf-export-modal-text');
  const hintEl = document.getElementById('pdf-export-same-folder-hint');
  const sameBtn = document.getElementById('btn-pdf-export-same-folder');
  const toPrintBtn = document.getElementById('btn-pdf-export-to-print');
  const pickerBtn = document.getElementById('btn-pdf-export-picker');
  const cancelBtn = document.getElementById('btn-pdf-export-cancel');

  titleEl.textContent = t('deExportPdfDestinationTitle') || 'Export PDF';
  textEl.textContent = t('deExportPdfDestinationPrompt') || 'Where do you want to save the PDF?';
  sameBtn.textContent = t('deExportPdfSameFolder') || 'Save in same folder';
  if (toPrintBtn) toPrintBtn.textContent = t('deExportPdfToPrintFolder') || 'Export to Print folder';
  pickerBtn.textContent = t('deExportPdfFilePicker') || 'Choose with file picker';
  cancelBtn.textContent = t('btnCancel') || 'Cancel';

  if (sameFolderInfo && sameFolderInfo.available) {
    sameBtn.disabled = false;
    sameBtn.style.opacity = '';
    sameBtn.style.cursor = '';
    hintEl.textContent = (t('deExportPdfSameFolderPath') || 'Same-folder PDF: ') + sameFolderInfo.label;
  } else {
    sameBtn.disabled = true;
    sameBtn.style.opacity = '.45';
    sameBtn.style.cursor = 'default';
    hintEl.textContent = (sameFolderInfo && sameFolderInfo.reason) || (t('deExportPdfSameFolderUnavailable') || 'Save the document in Documents or open a managed file to use the same-folder option.');
  }

  if (pdfExportModalCallback) pdfExportModalCallback(null);

  const customRootsContainer = document.getElementById('de-pdf-export-custom-roots');
  if (customRootsContainer && typeof window.cmtBindExportRootsInModal === 'function') {
    window.cmtBindExportRootsInModal(customRootsContainer, function (dest) {
      closePdfExportModal(dest);
    }, { compact: true, buttonClass: 'modal-btn', newBtnClass: 'modal-btn' });
  }

  return new Promise(resolve => {
    pdfExportModalCallback = resolve;
    showModal('pdf-export-modal');
    setTimeout(() => {
      if (sameFolderInfo && sameFolderInfo.available) sameBtn.focus();
      else pickerBtn.focus();
    }, 0);
  });
}

async function getEmbeddedLexendFontsCss() {
  const weights = [300, 400, 500, 600, 700];
  let css = '';
  for (const weight of weights) {
    try {
      const relPath = 'modules/lexend/lexend-latin-' + weight + '-normal.woff2';
      const r = await Desktop.readByPath('app', relPath, { encoding: 'base64' });
      if (r && r.ok && r.content) {
        css += '@font-face {\n font-family: \'Lexend\';\n font-weight: ' + weight + ';\n font-style: normal;\n src: url(\'data:font/woff2;base64,' + r.content + '\') format(\'woff2\');\n}\n';
      }
    } catch (e) {
      console.warn('Failed to embed Lexend font weight ' + weight, e);
    }
  }
  return css;
}

async function deBuildPrintDocumentHtml(overrideTitle = null, overrideBodyHtml = null) {
  const lexendFontsCss = await getEmbeddedLexendFontsCss();

  let katexCssLink = '';
  try {
    const r = await Desktop.resolvePath('app', 'modules/katex/dist/katex.min.css');
    if (r && r.path) {
      const fwd = r.path.replace(/\\/g, '/');
      const normalized = fwd.startsWith('/') ? fwd : '/' + fwd;
      katexCssLink = '<link rel="stylesheet" href="' + encodeURI('file://' + normalized) + '">';
    }
  } catch (e) { }

  const customCss = deStripManagedLayoutCss(cssEditor ? cssEditor.getValue() : '');
  const rawEditorText = mdEditor ? mdEditor.getValue() : '';
  const externalCss = (window.DeExternalAssets && typeof DeExternalAssets.resolveAllExternalCss === 'function')
    ? await DeExternalAssets.resolveAllExternalCss(rawEditorText)
    : '';
  let masterCss = '';
  if (window.DeMasterDoc && typeof DeMasterDoc.hasIncludes === 'function' && DeMasterDoc.hasIncludes(rawEditorText)) {
    const resolvedMaster = await DeMasterDoc.resolveDocument(rawEditorText, { docType: currentDocType });
    masterCss = resolvedMaster.combinedCss || '';
  }

  let previewContent = '';
  const previewEl = document.getElementById('preview-content');
  if (typeof overrideBodyHtml === 'string') {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = overrideBodyHtml;
    _deUnwrapPagedWrappers(wrapper);
    _deExpandPageBreakComments(wrapper);
    await fixPreviewImages(wrapper);
    if (window.DeWordGloss && typeof DeWordGloss.isEnabledForCurrentDoc === 'function' && DeWordGloss.isEnabledForCurrentDoc()) {
      const alreadyAnnotated = wrapper.querySelector('.cmt-gloss-word, .cmt-gloss-ruby');
      if (!alreadyAnnotated) {
        await DeWordGloss.annotateContainer(wrapper, { interactive: false });
      }
    }
    previewContent = wrapper.innerHTML;
  } else if (previewEl && previewEl.querySelector('.full-preview-pdf-pages')) {
    let raw = mdEditor ? mdEditor.getValue() : '';
    if (window.MailpostingService) {
      const ctx = (window.DeMiniDb && typeof DeMiniDb.resolvePreviewContext === 'function')
        ? DeMiniDb.resolvePreviewContext(mpState, false)
        : {
          activeStudent: (mpState.connectedClass && mpState.studentList.length > 0)
            ? (mpState.studentList[mpState.previewStudentIndex] || mpState.studentList[0])
            : {},
          activeClass: mpState.connectedClass || {},
          miniDbRecord: window.DeMiniDb ? DeMiniDb.getActiveRecordDict() : null
        };
      raw = MailpostingService.renderTemplate(raw, ctx.activeStudent, ctx.activeClass, {
        roster: mpState.studentRoster,
        students: mpState.studentList,
        isHtml: currentDocType === 'html',
        miniDbRecord: ctx.miniDbRecord
      });
    }
    const bodyHtml = currentDocType === 'html'
      ? raw
      : (typeof deParseMarkdownWithFootnotes === 'function' ? deParseMarkdownWithFootnotes(raw) : marked.parse(raw));
    const wrapper = document.createElement('div');
    wrapper.innerHTML = bodyHtml;
    _deExpandPageBreakComments(wrapper);
    await fixPreviewImages(wrapper);
    if (window.DeWordGloss && typeof DeWordGloss.isEnabledForCurrentDoc === 'function' && DeWordGloss.isEnabledForCurrentDoc()) {
      const alreadyAnnotated = wrapper.querySelector('.cmt-gloss-word, .cmt-gloss-ruby');
      if (!alreadyAnnotated) {
        await DeWordGloss.annotateContainer(wrapper, { interactive: false });
      }
    }
    previewContent = wrapper.innerHTML;
  } else if (previewEl && previewEl.classList.contains('paged-mode') && !(typeof pageLayout !== 'undefined' && pageLayout.footnotePlacement === 'page')) {
    const bodies = previewEl.querySelectorAll('.doc-page-body');
    if (bodies.length > 0) {
      const wrapper = document.createElement('div');
      bodies.forEach(b => {
        Array.from(b.childNodes).forEach(node => {
          wrapper.appendChild(node.cloneNode(true));
        });
      });
      wrapper.querySelectorAll('.de-preview-footer').forEach(el => el.remove());
      wrapper.querySelectorAll('.de-fp-ruler').forEach(el => el.remove());
      await fixPreviewImages(wrapper);
      previewContent = wrapper.innerHTML;
    } else {
      previewContent = previewEl.innerHTML;
    }
  } else if (previewEl) {
    const _previewClone = previewEl.cloneNode(true);
    _previewClone.querySelectorAll('.de-preview-footer').forEach(el => el.remove());
    _previewClone.querySelectorAll('.de-fp-ruler').forEach(el => el.remove());
    await fixPreviewImages(_previewClone);
    previewContent = _previewClone.innerHTML;
  }

  const m = pageLayout.margins;
  const dims = getPageDims();
  const marginCss = m.top + 'mm ' + m.right + 'mm ' + m.bottom + 'mm ' + m.left + 'mm';

  const pdfFontFamily = pageLayout.fontFamily || "'Segoe UI', system-ui, sans-serif";
  const pdfFontSize = (pageLayout.fontSize || 11) + 'pt';
  const defaultPreviewCss =
    '@page { size: ' + dims.w + 'mm ' + dims.h + 'mm; margin: ' + marginCss + '; }\n' +
    'body { margin: 0; padding: 0; background: #fff; }\n' +
    '.doc-preview { line-height: 1.65; color: #1a1a1a; font-size: ' + pdfFontSize + '; font-family: ' + pdfFontFamily + '; }\n' +
    '.doc-preview > :first-child { margin-top: 0; }\n' +
    '.doc-preview > :last-child { margin-bottom: 0; }\n' +
    '.doc-preview h1 { font-size: 2em; font-weight: 800; margin: .67em 0 .4em; padding-bottom: .3em; border-bottom: 2px solid #eee; }\n' +
    '.doc-preview h2 { font-size: 1.5em; font-weight: 700; margin: 1em 0 .4em; padding-bottom: .2em; border-bottom: 2px solid #111; }\n' +
    '.doc-preview h3 { font-size: 1.17em; font-weight: 700; margin: 1em 0 .4em; }\n' +
    '.doc-preview h4 { font-size: 1em; font-weight: 700; margin: .8em 0 .3em; }\n' +
    '.doc-preview h5, .doc-preview h6 { font-size: .9em; font-weight: 700; margin: .8em 0 .3em; color: #444; }\n' +
    '.doc-preview p { margin: 0 0 1em; }\n' +
    '.doc-preview ul, .doc-preview ol { padding-left: 2em; margin: 0 0 1em; }\n' +
    '.doc-preview li { margin: .25em 0; }\n' +
    '.doc-preview pre { background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 6px; padding: 16px; overflow-x: auto; margin: 0 0 1em; font-size: .88em; }\n' +
    '.doc-preview code { background: rgba(27,31,35,.07); padding: 2px 5px; border-radius: 3px; font-size: .9em; font-family: \'Consolas\',\'Courier New\',monospace; }\n' +
    '.doc-preview pre code { background: none; padding: 0; font-size: inherit; }\n' +
    '.doc-preview blockquote { border-left: 4px solid #dfe2e5; padding: 2px 16px; color: #6a737d; margin: 0 0 1em; }\n' +
    '.doc-preview table { border-collapse: collapse; width: 100%; margin: 0 0 1em; }\n' +
    '.doc-preview th, .doc-preview td { border: 1px solid #dfe2e5; padding: 8px 13px; }\n' +
    '.doc-preview th { background: #f6f8fa; font-weight: 700; }\n' +
    '.doc-preview tr:nth-child(even) td { background: #fafbfc; }\n' +
    '.doc-preview hr { border: none; border-top: 2px solid #eee; margin: 1.5em 0; }\n' +
    '.doc-preview a { color: #0366d6; text-decoration: none; }\n' +
    '.doc-preview .de-fn-ref { font-size: 0.72em; line-height: 0; vertical-align: super; margin-left: 1px; }\n' +
    '.doc-preview .de-fn-ref a { color: #2c5282; font-weight: 700; text-decoration: none; padding: 0 1px; }\n' +
    '.doc-preview .de-fn-missing { color: #c96b6b; font-weight: 700; }\n' +
    '.doc-preview .de-footnotes { margin-top: 2em; font-size: 0.85em; line-height: 1.45; color: #333; }\n' +
    '.doc-preview .de-footnotes-sep { border: none; border-top: 1px solid #999; width: 35%; margin: 0 0 0.65em; }\n' +
    '.doc-preview .de-fn-list { margin: 0; padding-left: 1.6em; }\n' +
    '.doc-preview .de-fn-list li { margin: 0.25em 0; break-inside: avoid; page-break-inside: avoid; }\n' +
    (Number(pageLayout.footnoteColumns) > 1
      ? '.doc-preview .de-footnotes:not(.doc-page-footnotes) .de-fn-list { column-count: ' + Math.min(3, Math.max(2, Number(pageLayout.footnoteColumns))) + '; column-gap: 1.8em; }\n'
      : '') +
    '.doc-preview .de-fn-backref { color: #5b8fcc; text-decoration: none; font-weight: 700; margin-left: 4px; font-size: 0.9em; }\n' +
    '.de-page-break, .page-break, .pagebreak, .cmt-page-break, .mailposting-page-break-hr { display: block; height: 0; margin: 0; padding: 0; border: none; page-break-after: always; break-after: page; }\n' +
    '.math-display { margin: 1em 0; overflow-x: auto; text-align: center; }\n' +
    (pageLayout.imageWidth && pageLayout.imageWidth !== 'auto'
      ? '.doc-preview img { width: ' + pageLayout.imageWidth + '; max-width: 100%; height: auto; border-radius: 4px; }\n'
      : '.doc-preview img { max-width: 100%; height: auto; border-radius: 4px; }\n');

  const pdfTitle = overrideTitle || getPdfExportBaseName() || 'Document';
  const glossExportCss = (window.DeWordGloss && typeof DeWordGloss.isEnabledForCurrentDoc === 'function' && DeWordGloss.isEnabledForCurrentDoc())
    ? DeWordGloss.buildExportCss()
    : '';
  const scopedCustomCss = deScopeCssForContainer(
    [externalCss, masterCss, customCss, glossExportCss].filter(Boolean).join('\n\n'),
    '.doc-preview'
  );
  const printRootResetCss =
    'html, body, body > .doc-preview { border: none !important; box-shadow: none !important; border-radius: 0 !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }';

  const html = '<!DOCTYPE html>\n<html>\n<head>\n<meta charset="UTF-8">\n' +
    '<title>' + escHtml(pdfTitle) + '</title>\n' +
    katexCssLink + '\n' +
    '<style>\n* { box-sizing: border-box; }\nhtml, body { margin: 0; padding: 0; }\n' +
    lexendFontsCss + '\n' +
    defaultPreviewCss + '\n' + scopedCustomCss + '\n' + printRootResetCss + '\n</style>\n' +
    '</head>\n<body>\n<div class="doc-preview">\n' + previewContent + '\n</div>\n</body>\n</html>';

  const pdfSize = pageLayout.size === 'Custom'
    ? { width: Math.round(pageLayout.customW * 1000), height: Math.round(pageLayout.customH * 1000) }
    : (pageLayout.orientation === 'landscape'
      ? { width: Math.round(getPageDims().w * 1000), height: Math.round(getPageDims().h * 1000) }
      : pageLayout.size);

  const pdfOptions = {
    landscape: pageLayout.orientation === 'landscape',
    pageSize: pdfSize,
    margins: { top: 0, bottom: 0, left: 0, right: 0 }, // Electron 41+: zero browser-imposed PDF margins; use @page margin from generated CSS
    marginsType: 1,
    preferCSSPageSize: true
  };

  const hasPageNums = pageLayout.pageNumbers;
  const hasFooter = pageLayout.footer && (pageLayout.footerText || '').trim();
  const hasHeader = pageLayout.header && (pageLayout.headerText || '').trim();
  const hasWatermark = pageLayout.watermark && (pageLayout.watermarkText || '').trim();
  if (hasWatermark) {
    const safeWm = pageLayout.watermarkText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    previewContent = '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0;">' +
      '<span style="font-size:48pt;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:rgba(51,51,51,0.08);transform:rotate(-32deg);white-space:nowrap;">' +
      safeWm + '</span></div>\n' + previewContent;
  }
  if (hasPageNums || hasFooter || hasHeader) {
    const font = (pageLayout.fontFamily || 'Segoe UI').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
    const ml = pageLayout.margins.left + 'mm';
    const mr = pageLayout.margins.right + 'mm';
    let rows = '';
    if (hasFooter) {
      const fa = pageLayout.footerAlign || 'center';
      const faStyle = fa === 'left' ? 'text-align:left;padding-left:' + ml
        : fa === 'right' ? 'text-align:right;padding-right:' + mr
          : 'text-align:center';
      const safeText = pageLayout.footerText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      rows += '<div style="width:100%;' + faStyle + '">' + safeText + '</div>';
    }
    if (hasPageNums) {
      const pos = pageLayout.pageNumbersPos || 'center';
      const paStyle = pos === 'left' ? 'text-align:left;padding-left:' + ml
        : pos === 'right' ? 'text-align:right;padding-right:' + mr
          : 'text-align:center';
      rows += '<div style="width:100%;' + paStyle + '"><span class="pageNumber"></span></div>';
    }
    let headerHtml = '<span></span>';
    if (hasHeader) {
      const ha = pageLayout.headerAlign || 'center';
      const haStyle = ha === 'left' ? 'text-align:left;padding-left:' + ml
        : ha === 'right' ? 'text-align:right;padding-right:' + mr
          : 'text-align:center';
      const safeHeader = pageLayout.headerText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      headerHtml = '<div style="width:100%;font-size:8pt;color:#888;font-family:' + font + ',Arial,sans-serif;' + haStyle + '">' + safeHeader + '</div>';
    }
    pdfOptions.displayHeaderFooter = true;
    pdfOptions.headerTemplate = headerHtml;
    pdfOptions.footerTemplate = rows
      ? '<div style="width:100%;font-size:8pt;color:#888;font-family:' + font + ',Arial,sans-serif">' + rows + '</div>'
      : '<span></span>';
  }

  return { html, pdfOptions, previewContent };
}

async function exportPdf() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deExportPdfNoElectron') || 'PDF export requires the Electron desktop app.', true);
    return;
  }

  // Capture current popup values even if inputs haven't blurred yet.
  deSyncPageLayoutFromControls();
  deSyncCssEditorWithLayout(true);
  applyPageLayoutToPreview();
  updatePreviewFooter();

  const sameFolderInfo = getPdfSameFolderTarget();
  const destination = await openPdfExportModal(sameFolderInfo);
  if (!destination) return;

  const pdfBaseTitle = getPdfExportBaseName();
  let resolvedPdfName = (destination === 'same-folder' && sameFolderInfo && sameFolderInfo.available)
    ? (sameFolderInfo.filename || (pdfBaseTitle + '.pdf'))
    : (pdfBaseTitle + '.pdf');
  let resolvedAbsPath = (destination === 'same-folder' && sameFolderInfo && sameFolderInfo.available)
    ? (sameFolderInfo.absolutePath || '')
    : '';

  const isManagedDest = window.cmtIsManagedExportDest ? window.cmtIsManagedExportDest(destination) : (destination === 'to-print');
  const managedTarget = window.cmtResolveExportTarget ? window.cmtResolveExportTarget(destination) : (destination === 'to-print' ? 'toPrint' : null);

  if (window.resolveExportFilenameConflict && (isManagedDest || (destination === 'same-folder' && sameFolderInfo && sameFolderInfo.available))) {
    const conflictReq = isManagedDest
      ? { filename: resolvedPdfName, target: managedTarget }
      : (resolvedAbsPath
        ? { filename: resolvedPdfName, absolutePath: resolvedAbsPath }
        : { filename: resolvedPdfName, target: sameFolderInfo.target, subdir: sameFolderInfo.subdir });
    const conflictRes = await window.resolveExportFilenameConflict(conflictReq);
    if (!conflictRes || conflictRes.canceled) return;
    if (conflictRes.filename && conflictRes.filename !== resolvedPdfName) {
      resolvedPdfName = conflictRes.filename;
      if (resolvedAbsPath) {
        const sep = resolvedAbsPath.indexOf('\\') !== -1 ? '\\' : '/';
        const norm = resolvedAbsPath.replace(/\\/g, '/');
        const idx = norm.lastIndexOf('/');
        const dir = idx > 0 ? resolvedAbsPath.slice(0, idx) : '';
        resolvedAbsPath = dir ? (dir + sep + resolvedPdfName) : resolvedPdfName;
      }
    }
  }

  showToast(t('deExportPdfPreparing') || 'Preparing PDF…');

  if (currentDocType === 'typ') {
    if (!window.TypstService) {
      showToast('Typst service is not available.', true);
      return;
    }
    try {
      const raw = mdEditor ? mdEditor.getValue() : '';
      const pdfTitle = resolvedPdfName.replace(/\.pdf$/i, '');
      const pdfBytes = await TypstService.compileToPdf(raw, { title: pdfTitle });
      const defaultName = resolvedPdfName;

      let result = null;
      if (destination === 'same-folder' && sameFolderInfo && sameFolderInfo.available) {
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        result = await Desktop.saveBlob(sameFolderInfo.target, resolvedPdfName, blob, sameFolderInfo.subdir);
        if (result && !result.name) result.name = resolvedPdfName;
      } else if (isManagedDest && managedTarget) {
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        result = await Desktop.saveBlob(managedTarget, defaultName, blob);
        if (result && !result.name) result.name = defaultName;
      } else {
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < pdfBytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, pdfBytes.subarray(i, i + chunkSize));
        }
        result = await Desktop.saveToDisk({
          title: t('deExportPdfDestinationTitle') || 'Export PDF',
          defaultPath: defaultName,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
          content: btoa(binary),
          encoding: 'base64'
        });
      }

      if (result && !result.ok && !result.canceled) {
        showToast((t('deExportPdfFailed') || 'PDF export failed: ') + (result.error || 'unknown'), true);
      } else if (result && result.ok) {
        showToast(
          destination === 'same-folder'
            ? ((t('deExportPdfSameFolderSuccess') || 'PDF saved in the same folder: ') + (result.name || resolvedPdfName))
            : destination === 'to-print'
              ? ((t('deExportPdfToPrintSuccess') || 'PDF saved to Print folder: ') + (result.name || defaultName))
              : (t('deExportPdfSuccess') || 'PDF exported')
        );
        if (window.showExportSuccessPopup && result.path) {
          showExportSuccessPopup(result.path, result.name || defaultName);
        }
      }
    } catch (err) {
      showToast((t('deExportPdfFailed') || 'PDF export failed: ') + (err.message || String(err)), true);
    }
    return;
  }

  const pdfBaseName = resolvedPdfName.replace(/\.pdf$/i, '');
  const { html, pdfOptions } = await deBuildPrintDocumentHtml(pdfBaseName);

  const defaultName = resolvedPdfName;
  const request = { html, defaultName, title: pdfBaseName, pdfOptions };
  if (destination === 'same-folder' && sameFolderInfo && sameFolderInfo.available) {
    if (resolvedAbsPath) {
      request.absolutePath = resolvedAbsPath;
    } else {
      request.target = sameFolderInfo.target;
      request.subdir = sameFolderInfo.subdir;
      request.filename = resolvedPdfName;
    }
  } else if (isManagedDest && managedTarget) {
    request.target = managedTarget;
    request.filename = defaultName;
  }
  const result = await Desktop.printPdf(request);
  if (result && !result.ok && !result.canceled) {
    showToast((t('deExportPdfFailed') || 'PDF export failed: ') + (result.error || 'unknown'), true);
  } else if (result && result.ok) {
    showToast(
      destination === 'same-folder'
        ? ((t('deExportPdfSameFolderSuccess') || 'PDF saved in the same folder: ') + (sameFolderInfo.filename || defaultName))
        : destination === 'to-print'
          ? ((t('deExportPdfToPrintSuccess') || 'PDF saved to Print folder: ') + (result.name || defaultName))
          : (t('deExportPdfSuccess') || 'PDF exported')
    );
    if (window.showExportSuccessPopup && result.path) {
      showExportSuccessPopup(result.path, result.name || defaultName);
    }
  }
}

function extractDocxStylesFromCss(css) {
  if (!css || !css.trim()) return {};
  const cleanCss = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(cleanCss)) !== null) {
    const sels = m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const props = {};
    for (const decl of m[2].split(';')) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const k = decl.slice(0, idx).trim().toLowerCase();
      const v = decl.slice(idx + 1).trim().replace(/\s*!important\s*$/, '').trim();
      if (k && v) props[k] = v;
    }
    rules.push({ sels, props });
  }
  function collectFor(targets) {
    const merged = {};
    const set = new Set(targets.map(t => t.toLowerCase()));
    for (const r of rules) {
      if (r.sels.some(s => set.has(s))) Object.assign(merged, r.props);
    }
    return merged;
  }
  const base = Object.assign({}, collectFor(['body']), collectFor(['p']), collectFor(['.doc-preview']));
  const toPtStr = (val, refPt) => {
    if (!val) return null;
    const s = String(val).trim().toLowerCase();
    const n = parseFloat(s);
    if (isNaN(n)) return null;
    if (s.endsWith('em') || s.endsWith('rem')) return (n * refPt).toFixed(2).replace(/\.00$/, '') + 'pt';
    if (s.endsWith('px')) return (n * 0.75).toFixed(2).replace(/\.00$/, '') + 'pt';
    if (s.endsWith('pt')) return n + 'pt';
    return val;
  };
  const basePt = parseFloat(toPtStr(base['font-size'], 12)) || (typeof currentPageLayout !== 'undefined' && parseFloat(currentPageLayout.fontSize)) || 12;
  const headings = {};
  for (let i = 1; i <= 6; i++) {
    const h = collectFor(['h' + i]);
    if (Object.keys(h).length) {
      headings[i] = {
        color: h.color || null,
        fontFamily: h['font-family'] || null,
        fontSize: toPtStr(h['font-size'], basePt) || null,
        borderBottomColor: (h['border-bottom'] || h['border-bottom-color'] || '').match(/(#[0-9a-f]{3,8}|rgba?\([^)]+\)|[a-z]+)$/i)?.[1] || null,
        textAlign: h['text-align'] || null
      };
    }
  }
  const bq = collectFor(['blockquote']);
  const tbl = collectFor(['table', 'td', 'th']);
  const th = collectFor(['th', 'thead th']);
  const code = collectFor(['pre', 'code']);
  const link = collectFor(['a']);
  const hr = collectFor(['hr']);
  const borderCol = (val) => (val || '').match(/(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i)?.[1] || null;
  return {
    fontFamily: base['font-family'] || null,
    color: base.color || null,
    lineHeight: base['line-height'] || null,
    fontSize: base['font-size'] || null,
    backgroundColor: base['background-color'] || null,
    headings,
    blockquote: {
      color: bq.color || null,
      backgroundColor: bq['background-color'] || bq.background || null,
      borderColor: borderCol(bq['border-left'] || bq['border-left-color'])
    },
    table: {
      thBg: th['background-color'] || th.background || null,
      thColor: th.color || null,
      borderColor: borderCol(tbl.border || tbl['border-color'] || th.border)
    },
    code: {
      bg: code['background-color'] || code.background || null,
      color: code.color || null,
      fontFamily: code['font-family'] || null
    },
    link: { color: link.color || null },
    hr: { color: borderCol(hr['border-top'] || hr['border-bottom'] || hr.border || hr['background-color']) }
  };
}

function deBuildExportBlocksFromHtml(rawSource) {
  const pc = document.getElementById('preview-content');
  let root = null;
  let isLiveDom = false;
  if (pc && pc.innerHTML && pc.innerHTML.trim()) {
    root = pc;
    isLiveDom = true;
  } else {
    let html = '';
    if (currentDocType === 'html') {
      const extracted = deExtractStyleBlocks(rawSource || '');
      html = extracted.content || '';
    } else {
      html = (typeof deParseMarkdownWithFootnotes === 'function')
        ? deParseMarkdownWithFootnotes(rawSource || '')
        : ((typeof marked !== 'undefined' && marked.parse) ? marked.parse(rawSource || '') : (rawSource || ''));
    }
    const doc = new DOMParser().parseFromString('<div id="de-exp-root">' + html + '</div>', 'text/html');
    root = doc.getElementById('de-exp-root');
  }
  if (!root) return [];

  const baseFontPt = (typeof currentPageLayout !== 'undefined' && parseFloat(currentPageLayout.fontSize)) || 12;
  const counters = {};

  function cssColorToHex(val) {
    if (!val) return null;
    const s = String(val).trim().toLowerCase();
    if (s === 'transparent' || s === 'none' || s === 'inherit' || s === 'initial') return null;
    if (s.startsWith('#')) {
      if (s.length === 4) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return s.slice(0, 7);
    }
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (!m) return null;
    const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (a <= 0.01) return null;
    const blend = (c) => Math.round(parseFloat(c) * a + 255 * (1 - a));
    const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return '#' + toHex(blend(m[1])) + toHex(blend(m[2])) + toHex(blend(m[3]));
  }

  function pxToPt(pxStr) {
    const n = parseFloat(pxStr);
    if (isNaN(n) || Math.abs(n) < 0.05) return 0;
    return Math.round(n * 0.75 * 100) / 100;
  }

  function applyCounters(el) {
    if (!isLiveDom || !el || el.nodeType !== 1) return '';
    const cs = getComputedStyle(el);
    const beforeCs = getComputedStyle(el, '::before');

    const parseCounterOps = (str, isReset) => {
      if (!str || str === 'none') return;
      const parts = str.trim().split(/\s+/);
      for (let i = 0; i < parts.length; i++) {
        const name = parts[i];
        if (!name || /^-?\d+$/.test(name)) continue;
        const nextVal = parts[i + 1] && /^-?\d+$/.test(parts[i + 1]) ? parseInt(parts[++i], 10) : (isReset ? 0 : 1);
        if (isReset) counters[name] = nextVal;
        else counters[name] = (counters[name] || 0) + nextVal;
      }
    };
    parseCounterOps(cs.counterReset, true);
    parseCounterOps(cs.counterIncrement, false);
    parseCounterOps(beforeCs.counterIncrement, false);

    const rawContent = beforeCs.content;
    if (!rawContent || rawContent === 'none' || rawContent === 'normal' || rawContent === '""' || rawContent === "''") return '';
    // Evaluate counter(name) expressions and strip CSS string quotes
    let resolved = '';
    const tokenRe = /counter\(\s*([a-zA-Z0-9_-]+)(?:\s*,\s*[^)]+)?\s*\)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
    let tm;
    while ((tm = tokenRe.exec(rawContent)) !== null) {
      if (tm[1]) {
        resolved += String(counters[tm[1]] ?? 0);
      } else {
        const lit = (tm[2] !== undefined ? tm[2] : tm[3] || '')
          .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
          .replace(/\\(.)/g, '$1');
        resolved += lit;
      }
    }
    return resolved;
  }

  if (isLiveDom) {
    applyCounters(root);
  }

  function getCs(el) {
    return isLiveDom && el && el.nodeType === 1 ? getComputedStyle(el) : null;
  }

  function isPageBreakEl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'pbr') return true;
    const cls = (el.className || '').toString();
    const st = (el.getAttribute('style') || '').toLowerCase();
    if (cls.includes('page-break') || cls.includes('pagebreak') ||
      /page-break-(before|after)\s*:\s*always/.test(st) || /break-(before|after)\s*:\s*page/.test(st)) {
      return true;
    }
    const cs = getCs(el);
    return !!(cs && (cs.pageBreakBefore === 'always' || cs.breakBefore === 'page'));
  }

  function parseInlineStyle(el, inherited) {
    const st = Object.assign({}, inherited || {});
    if (!el || el.nodeType !== 1) return st;
    const tag = el.tagName.toLowerCase();
    if (tag === 'strong' || tag === 'b') st.bold = true;
    if (tag === 'em' || tag === 'i') st.italic = true;
    if (tag === 'u' || tag === 'ins') st.underline = true;
    if (tag === 's' || tag === 'del' || tag === 'strike') st.strike = true;
    if (tag === 'code' || tag === 'kbd' || tag === 'samp') st.code = true;
    if (tag === 'sup') st.sup = true;
    if (tag === 'sub') st.sub = true;
    if (tag === 'mark') st.bg = '#fff59d';

    const cs = getCs(el);
    if (cs) {
      const fw = parseInt(cs.fontWeight, 10);
      if (cs.fontWeight === 'bold' || (!isNaN(fw) && fw >= 600)) st.bold = true;
      if (cs.fontStyle === 'italic') st.italic = true;
      const td = cs.textDecorationLine || cs.textDecoration || '';
      if (td.includes('underline')) st.underline = true;
      if (td.includes('line-through')) st.strike = true;
      const colHex = cssColorToHex(cs.color);
      if (colHex && colHex !== '#222222' && colHex !== '#000000') st.color = colHex;
      const fsPt = pxToPt(cs.fontSize);
      if (fsPt > 0 && Math.abs(fsPt - baseFontPt) > 0.4) st.fontSize = fsPt + 'pt';
    }

    const s = el.style;
    if (s) {
      if (s.fontWeight && (s.fontWeight === 'bold' || parseInt(s.fontWeight, 10) >= 600)) st.bold = true;
      if (s.fontStyle === 'italic') st.italic = true;
      if (s.textDecoration && s.textDecoration.includes('underline')) st.underline = true;
      if (s.textDecoration && s.textDecoration.includes('line-through')) st.strike = true;
      if (s.color) st.color = cssColorToHex(s.color) || s.color;
      if (s.backgroundColor) st.bg = cssColorToHex(s.backgroundColor) || s.backgroundColor;
      if (s.fontFamily) st.font = s.fontFamily;
      if (s.fontSize) st.fontSize = s.fontSize;
    }
    return st;
  }

  function normalizeInlineText(t, preserveWs) {
    if (!t) return '';
    if (preserveWs) return t;
    return t.replace(/[\r\n\t ]+/g, ' ');
  }

  function trimRuns(runs) {
    if (!runs.length) return runs;
    const out = runs.map(r => Object.assign({}, r));
    while (out.length && out[0].type === 'text') {
      out[0].text = out[0].text.replace(/^\s+/, '');
      if (!out[0].text) out.shift();
      else break;
    }
    while (out.length && out[out.length - 1].type === 'text') {
      out[out.length - 1].text = out[out.length - 1].text.replace(/\s+$/, '');
      if (!out[out.length - 1].text) out.pop();
      else break;
    }
    return out;
  }

  function collectRuns(node, inherited, preserveWs = false, skipSelfCounters = true) {
    const runs = [];
    if (!node) return runs;
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) {
        const t = normalizeInlineText(ch.nodeValue, preserveWs);
        if (t) runs.push(Object.assign({ type: 'text', text: t }, inherited || {}));
      } else if (ch.nodeType === 1) {
        const tag = ch.tagName.toLowerCase();
        if (tag === 'style' || tag === 'script') continue;
        if (tag === 'br') { runs.push({ type: 'br' }); continue; }
        if (tag === 'img') {
          runs.push({
            type: 'image',
            src: ch.getAttribute('src') || '',
            alt: ch.getAttribute('alt') || '',
            width: ch.getAttribute('width') || ch.style.width || '',
            height: ch.getAttribute('height') || ch.style.height || ''
          });
          continue;
        }
        const beforeText = applyCounters(ch);
        const nextStyle = parseInlineStyle(ch, inherited);
        if (tag === 'a') {
          const href = ch.getAttribute('href') || '#';
          const linkRuns = collectRuns(ch, nextStyle, preserveWs, true);
          if (beforeText) linkRuns.unshift(Object.assign({ type: 'text', text: beforeText }, nextStyle));
          runs.push({ type: 'link', href, runs: linkRuns });
          continue;
        }
        if (beforeText) runs.push(Object.assign({ type: 'text', text: beforeText }, nextStyle));
        runs.push(...collectRuns(ch, nextStyle, preserveWs, true));
      }
    }
    return runs;
  }

  function blockAlign(el) {
    const cs = getCs(el);
    const a = (el?.style?.textAlign) || el?.getAttribute?.('align') || (cs ? cs.textAlign : null);
    if (!a || a === 'start') return null;
    return a;
  }

  function extractBlockBoxStyle(el) {
    const cs = getCs(el);
    if (!cs) return {};
    const box = {};
    const bg = cssColorToHex(cs.backgroundColor);
    if (bg && bg !== '#ffffff') box.bg = bg;
    const bbw = pxToPt(cs.borderBottomWidth);
    if (bbw > 0 && cs.borderBottomStyle && cs.borderBottomStyle !== 'none') {
      box.borderBottom = {
        widthPt: bbw,
        style: cs.borderBottomStyle,
        color: cssColorToHex(cs.borderBottomColor) || '#888888'
      };
    }
    const mt = pxToPt(cs.marginTop);
    const mb = pxToPt(cs.marginBottom);
    const ml = pxToPt(cs.marginLeft);
    const mr = pxToPt(cs.marginRight);
    if (mt > 0) box.marginTop = mt;
    if (mb > 0) box.marginBottom = mb;
    if (ml > 0) box.marginLeft = ml;
    if (mr > 0) box.marginRight = mr;
    const pt = pxToPt(cs.paddingTop);
    const pb = pxToPt(cs.paddingBottom);
    const pl = pxToPt(cs.paddingLeft);
    if (pt > 0 || pb > 0 || pl > 0) box.padding = { top: pt, bottom: pb, left: pl };
    return box;
  }

  const BLOCK_TAGS = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'hr', 'ul', 'ol', 'table', 'section', 'article', 'header', 'footer', 'main', 'page', 'pbr', 'instruction', 'question', 'item', 'nbline', 'line']);

  function isBlockElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName.toLowerCase();
    if (BLOCK_TAGS.has(tag)) return true;
    const cs = getCs(el);
    return !!(cs && (cs.display === 'block' || cs.display === 'flex' || cs.display === 'grid' || cs.display === 'table' || cs.display === 'list-item'));
  }

  function hasBlockChildren(el) {
    for (const ch of el.children) {
      const tag = ch.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script') continue;
      if (isBlockElement(ch)) return true;
    }
    return false;
  }

  function collectListItems(container, inherited) {
    const items = [];
    for (const ch of container.children) {
      const tag = ch.tagName.toLowerCase();
      if (tag === 'li') {
        const liStyle = parseInlineStyle(ch, inherited);
        const subLists = [];
        const clone = ch.cloneNode(true);
        Array.from(clone.children).forEach(c => {
          const ct = c.tagName.toLowerCase();
          if (ct === 'ul' || ct === 'ol') { subLists.push(c); c.remove(); }
        });
        // Collect runs from live ch excluding nested ul/ol so computed styles work!
        const runs = [];
        for (const lc of ch.childNodes) {
          if (lc.nodeType === 3) {
            const t = normalizeInlineText(lc.nodeValue, false);
            if (t) runs.push(Object.assign({ type: 'text', text: t }, liStyle));
          } else if (lc.nodeType === 1) {
            const lct = lc.tagName.toLowerCase();
            if (lct === 'ul' || lct === 'ol') continue;
            if (lct === 'br') { runs.push({ type: 'br' }); continue; }
            const nextSt = parseInlineStyle(lc, liStyle);
            runs.push(...collectRuns(lc, nextSt, false, true));
          }
        }
        const parsedSubLists = subLists.map(sl => parseListEl(sl, liStyle));
        items.push({ runs: trimRuns(runs), lists: parsedSubLists, children: parsedSubLists });
      } else if (tag !== 'ul' && tag !== 'ol') {
        // Handle wrappers like <b><li>...</li></b>
        items.push(...collectListItems(ch, parseInlineStyle(ch, inherited)));
      }
    }
    return items;
  }

  function parseListEl(listEl, inherited) {
    const cs = getCs(listEl);
    const listStyle = parseInlineStyle(listEl, inherited);
    let bulletChar = null;
    if (cs && cs.listStyleType) {
      const lst = cs.listStyleType.trim();
      if (lst.startsWith('"') || lst.startsWith("'")) {
        bulletChar = lst.slice(1, -1).replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).trim();
      }
    }
    return {
      type: 'list',
      ordered: listEl.tagName.toLowerCase() === 'ol',
      bulletChar,
      items: collectListItems(listEl, listStyle)
    };
  }

  function walkBlocks(container) {
    const blocks = [];
    let inlineBuf = [];
    let inlineFlexGroup = [];

    function flushInlineFlex() {
      if (inlineFlexGroup.length >= 2) {
        const cells = inlineFlexGroup.map(el => ({
          align: blockAlign(el),
          runs: trimRuns(collectRuns(el, parseInlineStyle(el)))
        }));
        blocks.push({ type: 'table', borderless: true, header: [], rows: [cells] });
        inlineFlexGroup = [];
        return true;
      }
      if (inlineFlexGroup.length === 1) {
        const el = inlineFlexGroup[0];
        inlineBuf.push(...collectRuns(el, parseInlineStyle(el)));
        inlineFlexGroup = [];
      }
      return false;
    }

    function flushInline() {
      flushInlineFlex();
      const trimmed = trimRuns(inlineBuf);
      const nonWs = trimmed.some(r => r.type !== 'text' || r.text.trim() !== '');
      if (nonWs) blocks.push({ type: 'paragraph', runs: trimmed });
      inlineBuf = [];
    }

    for (const ch of container.childNodes) {
      if (ch.nodeType === 8) {
        if (/page-?break/i.test(ch.nodeValue || '')) { flushInline(); blocks.push({ type: 'pagebreak' }); }
        continue;
      }
      if (ch.nodeType === 3) {
        const t = normalizeInlineText(ch.nodeValue, false);
        if (t) {
          if (inlineFlexGroup.length && t.trim() === '') continue;
          flushInlineFlex();
          inlineBuf.push({ type: 'text', text: t });
        }
        continue;
      }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script' || ch.classList?.contains('de-fp-ruler')) continue;

      const hasPageBreak = isPageBreakEl(ch);
      if (hasPageBreak) {
        flushInline();
        blocks.push({ type: 'pagebreak' });
        if (tag === 'pbr' || (ch.children.length === 0 && ch.textContent.trim() === '')) continue;
      }

      const cs = getCs(ch);
      if (cs && (cs.display === 'inline-flex' || cs.display === 'inline-block') && cs.width && cs.width !== 'auto' && !isBlockElement(ch)) {
        if (!inlineBuf.some(r => r.type !== 'text' || r.text.trim() !== '')) {
          inlineBuf = [];
          inlineFlexGroup.push(ch);
          continue;
        }
      }

      if (/^h[1-6]$/.test(tag)) {
        flushInline();
        const d = parseInt(tag[1], 10);
        const beforeText = applyCounters(ch);
        const hRuns = collectRuns(ch, parseInlineStyle(ch));
        if (beforeText) hRuns.unshift(Object.assign({ type: 'text', text: beforeText }, parseInlineStyle(ch)));
        blocks.push({ type: 'heading', depth: d, level: d, align: blockAlign(ch), runs: trimRuns(hRuns) });
      } else if (tag === 'p') {
        flushInline();
        const beforeText = applyCounters(ch);
        const pStyle = parseInlineStyle(ch);
        const runs = collectRuns(ch, pStyle);
        if (beforeText) runs.unshift(Object.assign({ type: 'text', text: beforeText }, pStyle));
        const trimmed = trimRuns(runs);
        if (trimmed.length || ch.innerHTML.trim() === '') {
          blocks.push(Object.assign({ type: 'paragraph', align: blockAlign(ch), runs: trimmed }, extractBlockBoxStyle(ch)));
        }
      } else if (tag === 'blockquote') {
        flushInline();
        blocks.push({ type: 'blockquote', blocks: walkBlocks(ch) });
      } else if (tag === 'pre') {
        flushInline();
        blocks.push({ type: 'code', text: ch.textContent || '' });
      } else if (tag === 'hr') {
        flushInline();
        blocks.push({ type: 'hr' });
      } else if (tag === 'ul' || tag === 'ol') {
        flushInline();
        blocks.push(parseListEl(ch));
      } else if (tag === 'table') {
        flushInline();
        const header = [];
        const rows = [];
        const theadTrs = Array.from(ch.querySelectorAll('thead > tr'));
        const tbodyTrs = Array.from(ch.querySelectorAll('tbody > tr'));
        const directTrs = Array.from(ch.children).filter(c => c.tagName.toLowerCase() === 'tr');
        const allTrs = theadTrs.length || tbodyTrs.length ? [...theadTrs, ...tbodyTrs] : directTrs;
        allTrs.forEach((tr, idx) => {
          const cells = Array.from(tr.children).filter(c => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td');
          const mapped = cells.map(c => ({
            align: blockAlign(c),
            bg: cssColorToHex(getCs(c)?.backgroundColor || c.style?.backgroundColor) || null,
            runs: trimRuns(collectRuns(c, parseInlineStyle(c)))
          }));
          if (idx === 0 && (theadTrs.length > 0 || cells.every(c => c.tagName.toLowerCase() === 'th'))) {
            header.push(...mapped);
          } else {
            rows.push(mapped);
          }
        });
        blocks.push({ type: 'table', header, rows });
      } else if (isBlockElement(ch)) {
        flushInline();
        const beforeText = applyCounters(ch);
        if (hasBlockChildren(ch)) {
          if (beforeText) {
            const st = parseInlineStyle(ch);
            blocks.push(Object.assign({ type: 'paragraph', align: blockAlign(ch), runs: [{ type: 'text', text: beforeText, ...st }] }, extractBlockBoxStyle(ch)));
          }
          blocks.push(...walkBlocks(ch));
        } else {
          const st = parseInlineStyle(ch);
          const box = extractBlockBoxStyle(ch);
          const runs = collectRuns(ch, st);
          if (beforeText) runs.unshift(Object.assign({ type: 'text', text: beforeText }, st));
          const trimmed = trimRuns(runs);
          if (trimmed.length || box.borderBottom || box.bg) {
            blocks.push(Object.assign({ type: 'paragraph', align: blockAlign(ch), runs: trimmed }, box));
          }
        }
      } else {
        flushInlineFlex();
        const beforeText = applyCounters(ch);
        const nextSt = parseInlineStyle(ch);
        if (beforeText) inlineBuf.push(Object.assign({ type: 'text', text: beforeText }, nextSt));
        inlineBuf.push(...collectRuns(ch, nextSt));
      }
    }
    flushInline();
    return blocks;
  }
  return walkBlocks(root);
}

async function collectDocxImages(markdown) {
  if (!window.Desktop || !Desktop.isElectron() || !markdown) return {};
  const map = {};
  const mdRegex = /!\[[^\]]*\]\(([^)\s"']+)/g;
  const htmlRegex = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi;
  const sources = new Set();
  let m;
  while ((m = mdRegex.exec(markdown)) !== null) {
    if (m[1]) sources.add(m[1]);
  }
  while ((m = htmlRegex.exec(markdown)) !== null) {
    if (m[1]) sources.add(m[1]);
  }

  for (const src of sources) {
    if (!src || src.startsWith('http://') || src.startsWith('https://')) continue;
    if (map[src]) continue;
    try {
      let base64Data = '';
      let mime = 'image/png';

      if (src.startsWith('data:')) {
        const match = src.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          mime = match[1];
          base64Data = match[2];
        } else {
          const comma = src.indexOf(',');
          if (comma !== -1) base64Data = src.slice(comma + 1);
        }
      } else {
        const relativePath = decodeURIComponent(src.replace(/\?.*$/, ''));
        const filename = relativePath.split('/').pop() || '';
        const ext = (filename.split('.').pop() || 'png').toLowerCase();
        mime = IMAGE_MIME_MAP[ext] || 'image/png';

        let r = await Desktop.readByPath('docEditorDocs', relativePath, { encoding: 'base64' });
        if ((!r || !r.ok || !r.content) && currentDocSubdir && !relativePath.startsWith(currentDocSubdir + '/')) {
          r = await Desktop.readByPath('docEditorDocs', currentDocSubdir + '/' + relativePath, { encoding: 'base64' });
        }
        if (r && r.content) {
          base64Data = r.content;
        }
      }

      if (base64Data) {
        const dataUrl = 'data:' + mime + ';base64,' + base64Data;
        const dims = await new Promise(resolve => {
          const img = new Image();
          img.onload = () => resolve({ width: img.naturalWidth || 600, height: img.naturalHeight || 400 });
          img.onerror = () => resolve({ width: 600, height: 400 });
          img.src = dataUrl;
        });
        map[src] = { data: base64Data, width: dims.width, height: dims.height };
      }
    } catch (e) { }
  }
  return map;
}

async function exportDocx() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast('DOCX export requires the Electron desktop app.', true);
    return;
  }
  deSyncPageLayoutFromControls();
  deSyncCssEditorWithLayout(true);
  showToast('Preparing DOCX…');
  const markdown = mdEditor.getValue();
  const blocks = deBuildExportBlocksFromHtml(markdown);
  const [cssStyles, images] = await Promise.all([
    Promise.resolve(extractDocxStylesFromCss(cssEditor ? cssEditor.getValue() : '')),
    collectDocxImages(markdown)
  ]);
  const result = await Desktop.exportDocx({
    markdown,
    blocks,
    styles: cssStyles,
    defaultName: currentDocName || 'document',
    fontFamily: cssStyles.fontFamily || pageLayout.fontFamily,
    fontSize: cssStyles.fontSize || pageLayout.fontSize,
    color: cssStyles.color || null,
    lineHeight: cssStyles.lineHeight || null,
    margins: pageLayout.margins,
    size: pageLayout.size,
    customW: pageLayout.customW,
    customH: pageLayout.customH,
    orientation: pageLayout.orientation,
    imageWidth: pageLayout.imageWidth || 'auto',
    pageNumbers: !!pageLayout.pageNumbers,
    pageNumbersPos: pageLayout.pageNumbersPos || 'center',
    footer: !!pageLayout.footer,
    footerText: pageLayout.footerText || '',
    footerAlign: pageLayout.footerAlign || 'center',
    images
  });
  if (result && result.ok) {
    showToast('DOCX exported');
    if (window.showExportSuccessPopup && result.path) {
      showExportSuccessPopup(result.path, result.name || ((currentDocName || 'document') + '.docx'));
    }
  } else if (result && !result.ok && !result.canceled) {
    showToast('DOCX export failed: ' + (result.error || 'unknown'), true);
  }
}

async function exportOdt() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deOdtRequiresElectron') || 'ODT export requires the Electron desktop app.', true);
    return;
  }
  showToast(t('dePreparingOdt') || 'Preparing ODT…');
  const payload = await deBuildOdtExportPayload();
  const result = await Desktop.exportOdt(payload);
  if (result && result.ok) {
    showToast(t('deOdtExported') || 'ODT exported successfully');
    if (window.showExportSuccessPopup && result.path) {
      showExportSuccessPopup(result.path, result.name || ((currentDocName || 'document') + '.odt'));
    }
  } else if (result && !result.ok && !result.canceled) {
    showToast((t('deOdtFailed') || 'ODT export failed: ') + (result.error || 'unknown'), true);
  }
}

function _deGuessEpubTitle(rawSource) {
  const src = String(rawSource || '');
  if (currentDocType === 'html') {
    const h1 = src.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1 && h1[1]) {
      const cleaned = h1[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (cleaned) return cleaned;
    }
  } else {
    const mdH1 = src.match(/^\s*#\s+(.+?)\s*$/m);
    if (mdH1 && mdH1[1]) return mdH1[1].trim();
  }
  return String(currentDocName || 'document').replace(/\.(md|html|htm|typ|odt)$/i, '').trim() || 'document';
}

function openEpubExportModal() {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deEpubRequiresElectron') || 'EPUB export requires the Electron desktop app.', true);
    return;
  }
  const titleEl = document.getElementById('epub-meta-title');
  const authorEl = document.getElementById('epub-meta-author');
  const langEl = document.getElementById('epub-meta-lang');
  const splitEl = document.getElementById('epub-meta-split');
  const raw = mdEditor ? mdEditor.getValue() : '';
  if (titleEl) titleEl.value = _deGuessEpubTitle(raw);
  if (authorEl) {
    try {
      authorEl.value = localStorage.getItem('cmt-de-epub-author') || '';
    } catch (e) { authorEl.value = ''; }
  }
  if (langEl) {
    const appLang = (window.i18n && typeof i18n.getLang === 'function') ? i18n.getLang() : 'en';
    langEl.value = ['en', 'fr', 'de', 'it'].includes(appLang) ? appLang : 'en';
  }
  if (splitEl) {
    try {
      const savedSplit = localStorage.getItem('cmt-de-epub-split');
      if (['h1', 'h2', 'none'].includes(savedSplit)) splitEl.value = savedSplit;
    } catch (e) { }
  }
  showModal('epub-export-modal');
  if (titleEl) setTimeout(() => titleEl.focus(), 40);
}

async function exportEpub(meta) {
  if (!window.Desktop || !Desktop.isElectron()) {
    showToast(t('deEpubRequiresElectron') || 'EPUB export requires the Electron desktop app.', true);
    return;
  }
  const opts = meta || {};
  const title = String(opts.title || currentDocName || 'document').trim() || 'document';
  const author = String(opts.author || '').trim();
  const language = String(opts.language || 'en').trim() || 'en';
  const splitMode = ['h1', 'h2', 'none'].includes(opts.splitMode) ? opts.splitMode : 'h2';
  try {
    localStorage.setItem('cmt-de-epub-author', author);
    localStorage.setItem('cmt-de-epub-split', splitMode);
  } catch (e) { }

  hideModal('epub-export-modal');
  showToast(t('dePreparingEpub') || 'Preparing EPUB…');
  try {
    const raw = mdEditor ? mdEditor.getValue() : '';
    const html = currentDocType === 'html'
      ? raw
      : (typeof deParseMarkdownWithFootnotes === 'function'
        ? deParseMarkdownWithFootnotes(raw)
        : ((typeof marked !== 'undefined' && marked.parse) ? marked.parse(raw) : raw));
    const images = await collectDocxImages(raw);
    const customCss = (cssEditor && typeof cssEditor.getValue === 'function') ? cssEditor.getValue() : '';
    const result = await Desktop.exportEpub({
      html,
      title,
      author,
      language,
      splitMode,
      css: customCss,
      images,
      defaultName: currentDocName || title || 'document'
    });
    if (result && result.ok) {
      showToast(t('deEpubExported') || 'EPUB exported successfully.');
      if (window.showExportSuccessPopup && result.path) {
        showExportSuccessPopup(result.path, result.name || (title + '.epub'));
      }
    } else if (result && !result.ok && !result.canceled) {
      showToast((t('deEpubFailed') || 'EPUB export failed: ') + (result.error || 'unknown'), true);
    }
  } catch (err) {
    showToast((t('deEpubFailed') || 'EPUB export failed: ') + (err && err.message ? err.message : String(err)), true);
  }
}

function _deGetSpeechSourceText() {
  if (typeof mdEditor !== 'undefined' && mdEditor && typeof mdEditor.getModel === 'function') {
    var model = mdEditor.getModel();
    var sel = typeof mdEditor.getSelection === 'function' ? mdEditor.getSelection() : null;
    if (model && sel && !sel.isEmpty()) {
      var selectedText = model.getValueInRange(sel);
      if (selectedText && selectedText.trim()) return selectedText.trim();
    }
  }
  if (typeof window.getSelection === 'function') {
    var winSel = window.getSelection();
    var winText = winSel ? String(winSel.toString() || '').trim() : '';
    if (winText) return winText;
  }
  if (window.deAiEditorBridge && typeof window.deAiEditorBridge.getSelectionContext === 'function') {
    var ctx = window.deAiEditorBridge.getSelectionContext();
    if (ctx && ctx.text && String(ctx.text).trim()) return String(ctx.text).trim();
  }
  if (typeof mdEditor !== 'undefined' && mdEditor && typeof mdEditor.getValue === 'function') {
    var full = mdEditor.getValue();
    if (full && full.trim()) return full.trim();
  }
  return '';
}

function deReadAloud() {
  if (!window.TtsService) return;
  if (window.TtsService.isSpeaking()) {
    window.TtsService.stop();
    return;
  }
  var text = _deGetSpeechSourceText();
  if (!text || !text.trim()) {
    showToast((t('deEmptyDocSpeech') || 'Nothing to read aloud.'), true);
    return;
  }
  window.TtsService.speak(text).then(function (res) {
    if (res && !res.ok && res.error) {
      showToast(res.error, true);
    }
  });
}

async function exportAudioWav() {
  if (!window.TtsService) return;
  var text = _deGetSpeechSourceText();
  if (!text || !text.trim()) {
    showToast((t('deEmptyDocSpeech') || 'Nothing to export as audio.'), true);
    return;
  }
  showToast((t('deAudioExporting') || 'Synthesizing audio...'));
  var res = await window.TtsService.synthesizeToWav(text);
  if (!res || !res.ok || !res.blob) {
    showToast((t('deAudioExportFailed') || 'Audio export failed: ') + ((res && res.error) || 'unknown'), true);
    return;
  }
  var base = String((typeof currentDocName !== 'undefined' && currentDocName) || 'document')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  var fileName = base + '.wav';

  if (window.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.saveBlob === 'function') {
    var saved = await Desktop.saveBlob('exports', fileName, res.blob);
    var savedPath = typeof saved === 'string' ? saved : (saved && saved.path);
    if (savedPath) {
      showToast(t('deAudioExported') || 'Audio exported successfully');
      if (window.showExportSuccessPopup) showExportSuccessPopup(savedPath, fileName);
      return;
    }
  }
  // Browser fallback download
  var url = URL.createObjectURL(res.blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  showToast(t('deAudioExported') || 'Audio exported successfully');
}

