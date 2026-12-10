/**
 * DeMergeSplit - Merge multiple documents (with CSS & JS) and Split a document
 * into parts (with optional external CSS/JS separation & Master Document generation).
 */
(function (global) {
  'use strict';

  function _t(key, fallback) {
    return (typeof global.t === 'function' ? global.t(key) : null) || fallback;
  }

  function _escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _slugify(text, fallback) {
    const clean = String(text || '')
      .replace(/<[^>]+>/g, '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return clean || fallback;
  }

  function _stripOuterHtml(html) {
    if (global.DeMasterDoc && typeof global.DeMasterDoc.stripOuterHtmlWrapper === 'function') {
      return global.DeMasterDoc.stripOuterHtmlWrapper(html);
    }
    const m = String(html || '').match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    return (m ? m[1] : String(html || '')).trim();
  }

  function _extractAllParts(rawContent) {
    let text = String(rawContent || '');
    const styles = [];
    const scripts = [];
    const extCss = [];
    const extJs = [];

    text = text.replace(/<link\b([^>]*)>\s*/gi, (full, attrs) => {
      if (/data-cmt-/i.test(attrs)) return '';
      const relM = attrs.match(/\brel\s*=\s*["']([^"']*)["']/i);
      const hrefM = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (hrefM && ((relM && relM[1].toLowerCase().includes('stylesheet')) || /\.css(?:[?#].*)?$/i.test(hrefM[1]))) {
        extCss.push(hrefM[1].trim());
        return '';
      }
      return full;
    });

    text = text.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>\s*/gi, (full, attrs, js) => {
      const srcM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      if (srcM) {
        extJs.push(srcM[1].trim());
        return '';
      }
      const cleaned = String(js || '').split('<\\' + '/script').join('<' + '/script').trim();
      if (cleaned) scripts.push(cleaned);
      return '';
    });

    text = text.replace(/<style\b[^>]*>([\s\S]*?)<\/style>\s*/gi, (_, css) => {
      const cleaned = String(css || '').trim();
      if (cleaned) styles.push(cleaned);
      return '';
    });

    return {
      body: text.trim(),
      css: styles.join('\n\n'),
      js: scripts.join('\n\n'),
      extCss,
      extJs
    };
  }

  // ── MERGE ENGINE ─────────────────────────────────────────
  const _mergeQueue = [];

  function mergeDocuments(sources, options = {}) {
    const insertPageBreak = options.insertPageBreak !== false;
    const isolateJs = options.isolateJs !== false;
    const hasHtmlSource = sources.some(s => s.docType === 'html' || (s.js && s.js.trim()));
    const outputFormat = options.outputFormat || (hasHtmlSource ? 'html' : 'md');

    const bodyParts = [];
    const cssParts = [];
    const jsParts = [];
    const seenExtCss = new Set();
    const seenExtJs = new Set();
    let firstLayoutBlock = '';

    sources.forEach((src, idx) => {
      const parts = _extractAllParts(src.content || '');
      if (src.extraCss && src.extraCss.trim()) {
        parts.css = [parts.css, src.extraCss.trim()].filter(Boolean).join('\n\n');
      }
      if (src.extraJs && src.extraJs.trim()) {
        parts.js = [parts.js, src.extraJs.trim()].filter(Boolean).join('\n\n');
      }

      parts.extCss.forEach(h => seenExtCss.add(h));
      parts.extJs.forEach(s => seenExtJs.add(s));

      // Preserve first layout block if present, strip from rest
      if (idx === 0 && typeof global.DE_LAYOUT_START === 'string') {
        const sIdx = parts.css.indexOf(global.DE_LAYOUT_START);
        const eIdx = parts.css.indexOf(global.DE_LAYOUT_END);
        if (sIdx !== -1 && eIdx > sIdx) {
          firstLayoutBlock = parts.css.slice(sIdx, eIdx + global.DE_LAYOUT_END.length);
        }
      }
      const userCss = typeof global.deStripManagedLayoutCss === 'function'
        ? global.deStripManagedLayoutCss(parts.css)
        : parts.css;
      if (userCss) {
        cssParts.push(`/* === Merged from: ${src.label} === */\n${userCss}`);
      }

      if (parts.js) {
        const wrapped = isolateJs
          ? `// === Merged from: ${src.label} ===\n(() => {\n${parts.js}\n})();`
          : `// === Merged from: ${src.label} ===\n${parts.js}`;
        jsParts.push(wrapped);
      }

      let body = parts.body;
      if (src.docType === 'html') {
        body = _stripOuterHtml(body);
      } else if (outputFormat === 'html' && typeof global.marked !== 'undefined') {
        body = global.marked.parse(body);
      }

      if (body.trim()) {
        bodyParts.push(body.trim());
      }
    });

    const separator = insertPageBreak
      ? (outputFormat === 'html' ? '\n\n<div class="de-page-break"></div>\n\n' : '\n\n<!-- page-break -->\n\n')
      : '\n\n';

    const extCssHeader = Array.from(seenExtCss).map(h => `<link rel="stylesheet" href="${h}">`).join('\n');
    const extJsFooter = Array.from(seenExtJs).map(s => `<script src="${s}"></script>`).join('\n');

    let finalBody = bodyParts.join(separator);
    if (extCssHeader) finalBody = extCssHeader + '\n\n' + finalBody;
    if (extJsFooter) finalBody = finalBody + '\n\n' + extJsFooter;

    const finalCss = [firstLayoutBlock, ...cssParts].filter(Boolean).join('\n\n');
    const finalJs = jsParts.join('\n\n');

    return {
      body: finalBody,
      css: finalCss,
      js: finalJs,
      docType: outputFormat
    };
  }

  function renderMergeList() {
    const listEl = document.getElementById('de-merge-list');
    if (!listEl) return;
    if (!_mergeQueue.length) {
      listEl.innerHTML = `<div class="de-empty-hint">${_escHtml(_t('deMergeEmptyHint', 'Add at least 2 documents to merge them together.'))}</div>`;
      return;
    }
    listEl.innerHTML = _mergeQueue.map((item, idx) => `
      <div class="de-master-row" data-merge-idx="${idx}">
        <span class="de-master-order">${idx + 1}</span>
        <span class="de-asset-badge ${item.docType === 'html' ? 'js' : 'css'}">${item.docType.toUpperCase()}</span>
        <span class="de-master-path" title="${_escHtml(item.label)}">${_escHtml(item.label)}</span>
        <div class="de-master-actions">
          <button type="button" class="de-mini-btn" data-merge-up="${idx}" ${idx === 0 ? 'disabled' : ''}>
            <img src="../assets/icons/arrow-up.svg" class="btn-icon" alt="" />
          </button>
          <button type="button" class="de-mini-btn" data-merge-down="${idx}" ${idx === _mergeQueue.length - 1 ? 'disabled' : ''}>
            <img src="../assets/icons/arrow-down.svg" class="btn-icon" alt="" />
          </button>
          <button type="button" class="de-mini-btn danger" data-merge-rm="${idx}">
            <img src="../assets/icons/trash.svg" class="btn-icon" alt="" />
          </button>
        </div>
      </div>`).join('');
  }

  async function addDocToMergeQueue() {
    if (typeof global.deOpenFileBrowser !== 'function') return;
    await global.deOpenFileBrowser({
      title: _t('deMergePickTitle', 'Add Document to Merge'),
      target: 'docEditorDocs',
      currentPath: global.currentDocSubdir || '',
      extensions: ['.md', '.html'],
      bundleMode: false,
      displayNameFn: global.deDocBrowserDisplayName || (p => p),
      rootLabel: _t('deFileBrowserDocumentsRoot', 'Documents'),
      openButtonLabel: _t('deMergeAddBtn', 'Add'),
      onOpen: async (relativePath) => {
        if (typeof global.hideModal === 'function') global.hideModal('file-modal');
        const r = await global.Desktop.readByPath('docEditorDocs', relativePath).catch(() => null);
        if (!r || !r.ok) {
          if (typeof global.showToast === 'function') global.showToast(_t('deLoadFailed', 'Could not read file'), true);
          return;
        }
        const docType = /\.html?$/i.test(relativePath) ? 'html' : 'md';
        _mergeQueue.push({
          label: relativePath,
          content: r.content || '',
          docType,
          extraCss: '',
          extraJs: ''
        });
        renderMergeList();
      }
    });
  }

  function addCurrentDocToMergeQueue() {
    if (!global.mdEditor) return;
    const raw = global.mdEditor.getValue() || '';
    const css = global.cssEditor ? global.cssEditor.getValue() : '';
    const js = global.scriptEditor ? global.scriptEditor.getValue() : '';
    const label = global.currentDocName || _t('deUntitled', 'Untitled');
    _mergeQueue.push({
      label: label + ' (' + _t('deMergeCurrentLabel', 'current') + ')',
      content: raw,
      docType: global.currentDocType === 'html' ? 'html' : 'md',
      extraCss: css,
      extraJs: js
    });
    renderMergeList();
  }

  function _readMergeOptions() {
    const fmtEl = document.getElementById('de-merge-format');
    const pbEl = document.getElementById('de-merge-pagebreak');
    const isoEl = document.getElementById('de-merge-isolate-js');
    return {
      outputFormat: fmtEl ? fmtEl.value : 'auto',
      insertPageBreak: pbEl ? pbEl.checked : true,
      isolateJs: isoEl ? isoEl.checked : true
    };
  }

  function executeMergeToEditor() {
    if (_mergeQueue.length < 2) {
      if (typeof global.showToast === 'function') global.showToast(_t('deMergeNeedTwo', 'Add at least 2 documents to merge.'), true);
      return;
    }
    const opts = _readMergeOptions();
    const res = mergeDocuments(_mergeQueue, {
      outputFormat: opts.outputFormat === 'auto' ? undefined : opts.outputFormat,
      insertPageBreak: opts.insertPageBreak,
      isolateJs: opts.isolateJs
    });

    if (typeof global.setDocType === 'function') global.setDocType(res.docType);
    if (global.mdEditor) global.mdEditor.setValue(res.body);
    if (typeof global.deSetCssEditorValue === 'function') {
      global.deSetCssEditorValue(res.css, true);
    } else if (global.cssEditor) {
      global.cssEditor.setValue(res.css);
    }
    if (typeof global.deSetScriptEditorValue === 'function') {
      global.deSetScriptEditorValue(res.js);
    } else if (global.scriptEditor) {
      global.scriptEditor.setValue(res.js);
    }

    global.currentDocName = null;
    global.currentEditTarget = null;
    global.currentEditRelPath = null;
    global.currentDocStoredInDocs = false;
    global.docModified = true;
    if (typeof global.updateDocIndicator === 'function') global.updateDocIndicator();
    if (typeof global.renderPreview === 'function') global.renderPreview();
    if (typeof global.hideModal === 'function') global.hideModal('de-merge-modal');
    if (typeof global.showToast === 'function') {
      global.showToast(_t('deMergeSuccessEditor', 'Documents merged into editor.'));
    }
  }

  async function executeMergeAndSave() {
    if (_mergeQueue.length < 2) {
      if (typeof global.showToast === 'function') global.showToast(_t('deMergeNeedTwo', 'Add at least 2 documents to merge.'), true);
      return;
    }
    executeMergeToEditor();
    if (typeof global.saveDocAs === 'function') {
      await global.saveDocAs();
    }
  }

  function openMergeModal() {
    renderMergeList();
    if (typeof global.showModal === 'function') global.showModal('de-merge-modal');
  }

  // ── SPLIT ENGINE ─────────────────────────────────────────
  let _splitChunks = [];

  function _detectHeadingChunks(rawText, docType, levelMode) {
    const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
    const chunks = [];
    let currentLines = [];
    let currentTitle = _t('deSplitIntroTitle', 'Introduction');
    let partIdx = 0;

    const isHeadingLine = (line) => {
      if (docType === 'html') {
        if (levelMode === 'h1') return line.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
        if (levelMode === 'h2') return line.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
        return line.match(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/i);
      }
      if (levelMode === 'h1') return line.match(/^#\s+(.+)$/);
      if (levelMode === 'h2') return line.match(/^##\s+(.+)$/);
      return line.match(/^#{1,2}\s+(.+)$/);
    };

    for (let i = 0; i < lines.length; i++) {
      const hm = isHeadingLine(lines[i]);
      if (hm && currentLines.join('\n').trim()) {
        partIdx++;
        chunks.push({
          index: partIdx,
          title: currentTitle,
          content: currentLines.join('\n').trim()
        });
        currentLines = [lines[i]];
        currentTitle = hm[1].replace(/<[^>]+>/g, '').trim() || `Part ${partIdx + 1}`;
      } else {
        if (hm && !currentLines.join('\n').trim()) {
          currentTitle = hm[1].replace(/<[^>]+>/g, '').trim() || currentTitle;
        }
        currentLines.push(lines[i]);
      }
    }

    if (currentLines.join('\n').trim()) {
      partIdx++;
      chunks.push({
        index: partIdx,
        title: currentTitle,
        content: currentLines.join('\n').trim()
      });
    }
    return chunks;
  }

  function _detectMarkerChunks(rawText) {
    const markerRe = /<!--\s*cmt:split(?:\s+name\s*=\s*["']([^"']+)["'])?\s*-->/gi;
    const src = String(rawText || '');
    const chunks = [];
    let lastIdx = 0;
    let partIdx = 0;
    let nextName = '';
    let m;

    while ((m = markerRe.exec(src)) !== null) {
      const slice = src.slice(lastIdx, m.index).trim();
      if (slice) {
        partIdx++;
        chunks.push({
          index: partIdx,
          title: nextName || `Part ${partIdx}`,
          content: slice
        });
      }
      nextName = m[1] ? m[1].trim() : '';
      lastIdx = m.index + m[0].length;
    }

    const tail = src.slice(lastIdx).trim();
    if (tail) {
      partIdx++;
      chunks.push({
        index: partIdx,
        title: nextName || `Part ${partIdx}`,
        content: tail
      });
    }
    return chunks;
  }

  function _detectPageBreakChunks(rawText) {
    const parts = String(rawText || '').split(/(?:<!--\s*page[-_ ]*break\s*-->|<div\s+class=["']de-page-break["']\s*>\s*<\/div>)/i);
    return parts
      .map(p => p.trim())
      .filter(Boolean)
      .map((content, i) => ({
        index: i + 1,
        title: `Page ${i + 1}`,
        content
      }));
  }

  function _detectSectionChunks(rawText) {
    const src = String(rawText || '');
    const secRe = /<(section|article)\b[^>]*>[\s\S]*?<\/\1>/gi;
    const matches = src.match(secRe);
    if (!matches || !matches.length) return [];
    return matches.map((block, i) => {
      const hm = block.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i);
      return {
        index: i + 1,
        title: hm ? hm[1].replace(/<[^>]+>/g, '').trim() : `Section ${i + 1}`,
        content: block.trim()
      };
    });
  }

  function analyzeSplit(rawText, docType, strategy) {
    const ext = docType === 'html' ? '.html' : '.md';
    let rawChunks = [];
    if (strategy === 'markers') {
      rawChunks = _detectMarkerChunks(rawText);
    } else if (strategy === 'pagebreak') {
      rawChunks = _detectPageBreakChunks(rawText);
    } else if (strategy === 'sections') {
      rawChunks = _detectSectionChunks(rawText);
    } else {
      rawChunks = _detectHeadingChunks(rawText, docType, strategy || 'h1');
    }

    const usedNames = new Set();
    return rawChunks.map((ch, idx) => {
      let base = _slugify(ch.title, `part-${idx + 1}`);
      let candidate = base + ext;
      let counter = 2;
      while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${base}-${counter++}${ext}`;
      }
      usedNames.add(candidate.toLowerCase());
      return {
        index: idx + 1,
        title: ch.title,
        filename: candidate,
        content: ch.content,
        included: true
      };
    });
  }

  function renderSplitPreview() {
    const listEl = document.getElementById('de-split-preview-list');
    const strategyEl = document.getElementById('de-split-strategy');
    if (!listEl || !global.mdEditor) return;

    const strategy = strategyEl ? strategyEl.value : 'h1';
    const raw = global.mdEditor.getValue() || '';
    const extracted = _extractAllParts(raw);
    _splitChunks = analyzeSplit(extracted.body, global.currentDocType || 'md', strategy);

    if (!_splitChunks.length) {
      listEl.innerHTML = `<div class="de-empty-hint">${_escHtml(_t('deSplitNoChunks', 'No split points found for the selected strategy.'))}</div>`;
      return;
    }

    listEl.innerHTML = _splitChunks.map((ch, idx) => `
      <div class="de-split-row" data-split-idx="${idx}">
        <input type="checkbox" class="de-split-chk" data-split-include="${idx}" ${ch.included ? 'checked' : ''}>
        <span class="de-master-order">${idx + 1}</span>
        <input type="text" class="de-split-filename" data-split-name="${idx}" value="${_escHtml(ch.filename)}">
        <span class="de-split-title" title="${_escHtml(ch.title)}">${_escHtml(ch.title)}</span>
      </div>`).join('');
  }

  async function executeSplit() {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      if (typeof global.showToast === 'function') global.showToast(_t('deSaveToFolderNoElectron', 'File export requires the desktop app.'), true);
      return;
    }

    const selected = _splitChunks.filter(c => c.included && c.filename.trim());
    if (!selected.length) {
      if (typeof global.showToast === 'function') global.showToast(_t('deSplitNeedOne', 'Select at least one part to export.'), true);
      return;
    }

    const folderInput = document.getElementById('de-split-folder');
    const targetFolder = (folderInput ? folderInput.value.trim() : '')
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '') || null;

    const extractCss = Boolean(document.getElementById('de-split-extract-css')?.checked);
    const extractJs = Boolean(document.getElementById('de-split-extract-js')?.checked);
    const createMaster = Boolean(document.getElementById('de-split-create-master')?.checked);

    const baseName = _slugify((global.currentDocName || 'document').replace(/\.(md|html|typ)$/i, ''), 'document');
    const raw = global.mdEditor ? (global.mdEditor.getValue() || '') : '';
    const extracted = _extractAllParts(raw);

    const rawCss = global.cssEditor ? global.cssEditor.getValue() : extracted.css;
    const cleanCss = typeof global.deStripManagedLayoutCss === 'function'
      ? global.deStripManagedLayoutCss(rawCss)
      : String(rawCss || '').trim();
    const cleanJs = (global.scriptEditor ? global.scriptEditor.getValue() : extracted.js).trim();

    let cssFilename = '';
    if (extractCss && cleanCss) {
      cssFilename = baseName + '.css';
      await global.Desktop.saveText('docEditorDocs', cssFilename, cleanCss, targetFolder);
    }

    let jsFilename = '';
    if (extractJs && cleanJs) {
      jsFilename = baseName + '.js';
      await global.Desktop.saveText('docEditorDocs', jsFilename, cleanJs, targetFolder);
    }

    const savedParts = [];
    for (let i = 0; i < selected.length; i++) {
      const part = selected[i];
      let partText = part.content;
      const headTags = [];
      if (cssFilename) headTags.push(`<link rel="stylesheet" href="${cssFilename}">`);
      extracted.extCss.forEach(h => headTags.push(`<link rel="stylesheet" href="${h}">`));

      const footTags = [];
      if (jsFilename) footTags.push(`<script src="${jsFilename}"></script>`);
      extracted.extJs.forEach(s => footTags.push(`<script src="${s}"></script>`));

      if (headTags.length) partText = headTags.join('\n') + '\n\n' + partText;
      if (footTags.length) partText = partText + '\n\n' + footTags.join('\n');

      const r = await global.Desktop.saveText('docEditorDocs', part.filename.trim(), partText, targetFolder);
      if (r && r.ok) savedParts.push(part.filename.trim());
    }

    let masterFilename = '';
    if (createMaster && savedParts.length) {
      const ext = (global.currentDocType === 'html') ? '.html' : '.md';
      masterFilename = `${baseName}-master${ext}`;
      const includes = savedParts.map(name => `<!-- cmt:include path="${name}" pagebreak="true" -->`).join('\n');
      let masterContent = includes;
      if (cssFilename) masterContent = `<link rel="stylesheet" href="${cssFilename}">\n\n` + masterContent;
      if (jsFilename) masterContent = masterContent + `\n\n<script src="${jsFilename}"></script>`;
      await global.Desktop.saveText('docEditorDocs', masterFilename, masterContent, targetFolder);
    }

    if (typeof global.hideModal === 'function') global.hideModal('de-split-modal');
    if (typeof global.showToast === 'function') {
      global.showToast((_t('deSplitSuccess', 'Split into {count} document(s).')).replace('{count}', String(savedParts.length)));
    }

    if (masterFilename && typeof global.loadDoc === 'function') {
      const masterRel = targetFolder ? `${targetFolder}/${masterFilename}` : masterFilename;
      if (typeof global.showConfirm === 'function') {
        const openNow = await global.showConfirm(_t('deSplitOpenMasterPrompt', 'Open the generated Master Document now?'));
        if (openNow) await global.loadDoc(masterRel);
      }
    }
  }

  function openSplitModal() {
    const raw = global.mdEditor ? (global.mdEditor.getValue() || '') : '';
    const strategyEl = document.getElementById('de-split-strategy');
    if (strategyEl) {
      if (/<!--\s*cmt:split\b/i.test(raw)) {
        strategyEl.value = 'markers';
      } else if (/<!--\s*page[-_ ]*break\s*-->|<div\s+class=["']de-page-break["']/i.test(raw)) {
        strategyEl.value = 'pagebreak';
      } else {
        strategyEl.value = 'h1';
      }
    }

    const folderEl = document.getElementById('de-split-folder');
    if (folderEl) {
      const base = _slugify((global.currentDocName || 'document').replace(/\.(md|html|typ)$/i, ''), 'document');
      const prefix = global.currentDocSubdir ? global.currentDocSubdir + '/' : '';
      folderEl.value = prefix + base + '-split';
    }

    renderSplitPreview();
    if (typeof global.showModal === 'function') global.showModal('de-split-modal');
  }

  function wireEvents() {
    const mergeModal = document.getElementById('de-merge-modal');
    if (mergeModal && !mergeModal.dataset.wired) {
      mergeModal.dataset.wired = '1';
      const closeBtn = document.getElementById('de-merge-close');
      if (closeBtn) closeBtn.addEventListener('click', () => global.hideModal('de-merge-modal'));
      mergeModal.addEventListener('click', (e) => {
        if (e.target === mergeModal) global.hideModal('de-merge-modal');
      });

      document.getElementById('btn-de-merge-add-doc')?.addEventListener('click', addDocToMergeQueue);
      document.getElementById('btn-de-merge-add-current')?.addEventListener('click', addCurrentDocToMergeQueue);
      document.getElementById('btn-de-merge-clear')?.addEventListener('click', () => {
        _mergeQueue.length = 0;
        renderMergeList();
      });
      document.getElementById('btn-de-merge-open')?.addEventListener('click', executeMergeToEditor);
      document.getElementById('btn-de-merge-save')?.addEventListener('click', executeMergeAndSave);

      document.getElementById('de-merge-list')?.addEventListener('click', (e) => {
        const up = e.target.closest('[data-merge-up]');
        if (up) {
          const i = parseInt(up.dataset.mergeUp, 10);
          if (i > 0) {
            const tmp = _mergeQueue[i - 1];
            _mergeQueue[i - 1] = _mergeQueue[i];
            _mergeQueue[i] = tmp;
            renderMergeList();
          }
          return;
        }
        const down = e.target.closest('[data-merge-down]');
        if (down) {
          const i = parseInt(down.dataset.mergeDown, 10);
          if (i < _mergeQueue.length - 1) {
            const tmp = _mergeQueue[i + 1];
            _mergeQueue[i + 1] = _mergeQueue[i];
            _mergeQueue[i] = tmp;
            renderMergeList();
          }
          return;
        }
        const rm = e.target.closest('[data-merge-rm]');
        if (rm) {
          const i = parseInt(rm.dataset.mergeRm, 10);
          _mergeQueue.splice(i, 1);
          renderMergeList();
        }
      });
    }

    const splitModal = document.getElementById('de-split-modal');
    if (splitModal && !splitModal.dataset.wired) {
      splitModal.dataset.wired = '1';
      const closeBtn = document.getElementById('de-split-close');
      if (closeBtn) closeBtn.addEventListener('click', () => global.hideModal('de-split-modal'));
      splitModal.addEventListener('click', (e) => {
        if (e.target === splitModal) global.hideModal('de-split-modal');
      });

      document.getElementById('de-split-strategy')?.addEventListener('change', renderSplitPreview);
      document.getElementById('btn-de-split-confirm')?.addEventListener('click', executeSplit);
      document.getElementById('btn-de-split-cancel')?.addEventListener('click', () => global.hideModal('de-split-modal'));

      const previewList = document.getElementById('de-split-preview-list');
      if (previewList) {
        previewList.addEventListener('change', (e) => {
          const chk = e.target.closest('[data-split-include]');
          if (chk) {
            const idx = parseInt(chk.dataset.splitInclude, 10);
            if (_splitChunks[idx]) _splitChunks[idx].included = chk.checked;
          }
        });
        previewList.addEventListener('input', (e) => {
          const inp = e.target.closest('[data-split-name]');
          if (inp) {
            const idx = parseInt(inp.dataset.splitName, 10);
            if (_splitChunks[idx]) _splitChunks[idx].filename = inp.value;
          }
        });
      }
    }
  }

  global.DeMergeSplit = {
    mergeDocuments,
    analyzeSplit,
    openMergeModal,
    openSplitModal,
    wireEvents
  };
})(window);
