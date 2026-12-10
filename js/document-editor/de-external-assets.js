/**
 * DeExternalAssets - External CSS & JS linking, resolution, scoped preview injection,
 * and export/sandbox integration for Document Editor.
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

  function _normalizeSlashes(p) {
    return String(p || '').replace(/\\/g, '/').trim();
  }

  function _resolveRelativeSegments(baseDir, relPath) {
    const cleanRel = _normalizeSlashes(relPath);
    if (/^(https?:|data:|blob:|file:|\/|[a-zA-Z]:\/)/i.test(cleanRel)) {
      return cleanRel;
    }
    const baseParts = _normalizeSlashes(baseDir).split('/').filter(Boolean);
    const relParts = cleanRel.split('/').filter(Boolean);
    const out = baseParts.slice();
    for (let i = 0; i < relParts.length; i++) {
      const seg = relParts[i];
      if (seg === '.') continue;
      if (seg === '..') {
        if (out.length > 0) out.pop();
      } else {
        out.push(seg);
      }
    }
    return out.join('/');
  }

  function _makeRelativePath(fromDir, toPath) {
    const fromParts = _normalizeSlashes(fromDir).split('/').filter(Boolean);
    const toParts = _normalizeSlashes(toPath).split('/').filter(Boolean);
    let common = 0;
    while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
      common++;
    }
    const ups = new Array(fromParts.length - common).fill('..');
    const rest = toParts.slice(common);
    const joined = ups.concat(rest).join('/');
    return joined || (toParts[toParts.length - 1] || '');
  }

  function parseExternalAssetRefs(rawContent) {
    const src = String(rawContent || '');
    const cssRefs = [];
    const jsRefs = [];
    const seenCss = new Set();
    const seenJs = new Set();

    const linkRe = /<link\b([^>]*)>/gi;
    let m;
    while ((m = linkRe.exec(src)) !== null) {
      const attrs = m[1] || '';
      if (/data-cmt-/i.test(attrs)) continue;
      const relMatch = attrs.match(/\brel\s*=\s*["']([^"']*)["']/i);
      const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      const rel = relMatch ? relMatch[1].toLowerCase() : '';
      const href = hrefMatch[1].trim();
      if (!href) continue;
      if (rel.includes('stylesheet') || /\.css(?:[?#].*)?$/i.test(href)) {
        if (!seenCss.has(href)) {
          seenCss.add(href);
          cssRefs.push({ type: 'css', href, raw: m[0] });
        }
      }
    }

    const scriptRe = /<script\b([^>]*)>\s*<\/script>/gi;
    while ((m = scriptRe.exec(src)) !== null) {
      const attrs = m[1] || '';
      if (/data-cmt-inline-script/i.test(attrs)) continue;
      const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      if (!srcMatch) continue;
      const scriptSrc = srcMatch[1].trim();
      if (!scriptSrc) continue;
      if (!seenJs.has(scriptSrc)) {
        seenJs.add(scriptSrc);
        jsRefs.push({ type: 'js', href: scriptSrc, raw: m[0] });
      }
    }

    return { cssRefs, jsRefs };
  }

  async function resolveExternalAssetText(href, contextSubdir) {
    const clean = String(href || '').trim();
    if (!clean) return '';
    if (/^https?:\/\//i.test(clean)) return '';
    if (!global.Desktop || !global.Desktop.isElectron()) return '';

    try {
      if (clean.startsWith('@stylesheets/')) {
        const rel = clean.slice('@stylesheets/'.length);
        const r = await global.Desktop.readByPath('docEditorStylesheets', rel);
        return (r && r.ok && typeof r.content === 'string') ? r.content : '';
      }

      if (/^file:\/\//i.test(clean)) {
        let fsPath = decodeURIComponent(clean.replace(/^file:\/\/\/?/i, ''));
        if (/^[a-zA-Z]:/.test(fsPath) === false && fsPath.startsWith('/') === false) {
          fsPath = '/' + fsPath;
        }
        const r = await global.Desktop.readDiskFile(fsPath);
        return (r && r.ok && typeof r.content === 'string') ? r.content : '';
      }

      if (/^[a-zA-Z]:[\\/]/.test(clean) || clean.startsWith('/')) {
        const r = await global.Desktop.readDiskFile(clean);
        return (r && r.ok && typeof r.content === 'string') ? r.content : '';
      }

      const subdir = contextSubdir !== undefined ? contextSubdir : (global.currentDocSubdir || '');
      const resolvedRel = _resolveRelativeSegments(subdir, clean);
      const rDocs = await global.Desktop.readByPath('docEditorDocs', resolvedRel);
      if (rDocs && rDocs.ok && typeof rDocs.content === 'string') return rDocs.content;

      if (global.currentOpenedDiskPath) {
        const diskNorm = _normalizeSlashes(global.currentOpenedDiskPath);
        const idx = diskNorm.lastIndexOf('/');
        const diskDir = idx >= 0 ? diskNorm.slice(0, idx) : '';
        if (diskDir) {
          const absCandidate = diskDir + '/' + _normalizeSlashes(clean);
          const rDisk = await global.Desktop.readDiskFile(absCandidate);
          if (rDisk && rDisk.ok && typeof rDisk.content === 'string') return rDisk.content;
        }
      }
    } catch (_) {}
    return '';
  }

  async function resolveAllExternalCss(rawContent, contextSubdir) {
    const { cssRefs } = parseExternalAssetRefs(rawContent);
    if (!cssRefs.length) return '';
    const chunks = await Promise.all(cssRefs.map(async (ref) => {
      const text = await resolveExternalAssetText(ref.href, contextSubdir);
      if (!text || !text.trim()) return '';
      return '/* External CSS: ' + ref.href + ' */\n' + text.trim();
    }));
    return chunks.filter(Boolean).join('\n\n');
  }

  async function resolveAllExternalJs(rawContent, contextSubdir) {
    const { jsRefs } = parseExternalAssetRefs(rawContent);
    if (!jsRefs.length) return '';
    const chunks = await Promise.all(jsRefs.map(async (ref) => {
      const text = await resolveExternalAssetText(ref.href, contextSubdir);
      if (!text || !text.trim()) return '';
      return '// External JS: ' + ref.href + '\n' + text.trim();
    }));
    return chunks.filter(Boolean).join('\n\n');
  }

  function _ensureExternalStyleEl(id) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    return el;
  }

  let _previewSeq = 0;
  async function applyPreviewCss(rawContent) {
    const seq = ++_previewSeq;
    const rawCss = await resolveAllExternalCss(rawContent);
    if (seq !== _previewSeq) return;
    const styleEl = _ensureExternalStyleEl('external-css-style');
    if (typeof global.deBuildScopedPreviewCss === 'function') {
      styleEl.textContent = rawCss ? global.deBuildScopedPreviewCss(rawCss, '#preview-content') : '';
    } else {
      styleEl.textContent = '';
    }
    const fpEl = document.getElementById('full-preview-external-css');
    if (fpEl && typeof global.deBuildScopedPreviewCss === 'function') {
      fpEl.textContent = rawCss ? global.deBuildScopedPreviewCss(rawCss, '#full-preview-content') : '';
    }
  }

  function insertAssetTag(type, href) {
    if (!global.mdEditor || !href) return;
    const cleanHref = String(href).trim();
    if (!cleanHref) return;
    const current = global.mdEditor.getValue() || '';
    const { cssRefs, jsRefs } = parseExternalAssetRefs(current);
    const existing = (type === 'css' ? cssRefs : jsRefs).some(r => r.href === cleanHref);
    if (existing) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deExtAssetAlreadyLinked', 'Asset is already linked.'));
      }
      return;
    }

    const tag = type === 'css'
      ? `<link rel="stylesheet" href="${cleanHref}">`
      : `<script src="${cleanHref}"></script>`;

    let next = current;
    if (type === 'css') {
      if (/<\/head>/i.test(next)) {
        next = next.replace(/<\/head>/i, '  ' + tag + '\n</head>');
      } else {
        next = tag + '\n' + next;
      }
    } else {
      if (/<\/body>/i.test(next)) {
        next = next.replace(/<\/body>/i, '  ' + tag + '\n</body>');
      } else {
        next = next + (next && !next.endsWith('\n') ? '\n' : '') + tag + '\n';
      }
    }

    global.mdEditor.setValue(next);
    if (typeof global.renderPreview === 'function') global.renderPreview();
    renderModalList();
  }

  function removeAssetTag(type, href) {
    if (!global.mdEditor || !href) return;
    const current = global.mdEditor.getValue() || '';
    const escaped = String(href).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let next = current;
    if (type === 'css') {
      next = next.replace(new RegExp(`<link\\b[^>]*\\bhref\\s*=\\s*["']${escaped}["'][^>]*>\\s*\\r?\\n?`, 'gi'), '');
    } else {
      next = next.replace(new RegExp(`<script\\b[^>]*\\bsrc\\s*=\\s*["']${escaped}["'][^>]*>\\s*<\\/script>\\s*\\r?\\n?`, 'gi'), '');
    }
    if (next !== current) {
      global.mdEditor.setValue(next);
      if (typeof global.renderPreview === 'function') global.renderPreview();
      renderModalList();
    }
  }

  function renderModalList() {
    const listEl = document.getElementById('de-ext-assets-list');
    if (!listEl || !global.mdEditor) return;
    const raw = global.mdEditor.getValue() || '';
    const { cssRefs, jsRefs } = parseExternalAssetRefs(raw);
    const all = cssRefs.concat(jsRefs);

    if (!all.length) {
      listEl.innerHTML = `<div class="de-empty-hint">${_escHtml(_t('deExtAssetsEmpty', 'No external CSS or JS files linked yet.'))}</div>`;
      return;
    }

    listEl.innerHTML = all.map((item) => {
      const badgeClass = item.type === 'css' ? 'css' : 'js';
      const badgeText = item.type.toUpperCase();
      return `
        <div class="de-asset-row" data-type="${badgeClass}" data-href="${_escHtml(item.href)}">
          <span class="de-asset-badge ${badgeClass}">${badgeText}</span>
          <span class="de-asset-href" title="${_escHtml(item.href)}">${_escHtml(item.href)}</span>
          <button type="button" class="de-asset-remove-btn" data-remove-asset="1" title="${_escHtml(_t('btnDelete', 'Remove'))}">
            <img src="../assets/icons/trash.svg" class="btn-icon" alt="" />
          </button>
        </div>`;
    }).join('');
  }

  function openModal() {
    renderModalList();
    if (typeof global.showModal === 'function') {
      global.showModal('de-external-assets-modal');
    }
  }

  async function browseDocsAsset(assetType) {
    if (typeof global.deOpenFileBrowser !== 'function') return;
    const ext = assetType === 'js' ? ['.js'] : ['.css'];
    await global.deOpenFileBrowser({
      title: assetType === 'js'
        ? _t('deExtPickJsDocs', 'Link JS File from Documents')
        : _t('deExtPickCssDocs', 'Link CSS File from Documents'),
      target: 'docEditorDocs',
      currentPath: global.currentDocSubdir || '',
      extensions: ext,
      bundleMode: false,
      displayNameFn: global.deStylesheetBrowserDisplayName || (p => p),
      rootLabel: _t('deFileBrowserDocumentsRoot', 'Documents'),
      openButtonLabel: _t('deExtLinkBtn', 'Link'),
      onOpen: async (relativePath) => {
        if (typeof global.hideModal === 'function') global.hideModal('file-modal');
        const rel = global.currentDocSubdir
          ? _makeRelativePath(global.currentDocSubdir, relativePath)
          : relativePath;
        insertAssetTag(assetType, rel);
      }
    });
  }

  async function browseStylesheetsFolder() {
    if (typeof global.deOpenFileBrowser !== 'function') return;
    await global.deOpenFileBrowser({
      title: _t('deExtPickCssStylesheets', 'Link CSS from Stylesheets Library'),
      target: 'docEditorStylesheets',
      currentPath: '',
      extensions: ['.css'],
      bundleMode: false,
      displayNameFn: global.deStylesheetBrowserDisplayName || (p => p),
      rootLabel: _t('deExtStylesheetsRoot', 'Stylesheets'),
      openButtonLabel: _t('deExtLinkBtn', 'Link'),
      onOpen: async (relativePath) => {
        if (typeof global.hideModal === 'function') global.hideModal('file-modal');
        insertAssetTag('css', '@stylesheets/' + relativePath);
      }
    });
  }

  async function browseDiskAsset(assetType) {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deOpenFromDiskNoElectron', 'File import requires the desktop app.'), true);
      }
      return;
    }
    const r = await global.Desktop.pickAndReadFile([
      { name: assetType === 'js' ? 'JavaScript' : 'CSS Stylesheets', extensions: [assetType] },
      { name: _t('deAllFilesFilter', 'All Files'), extensions: ['*'] }
    ]);
    if (!r || r.canceled || !r.ok) return;
    const diskPath = _normalizeSlashes(r.path || r.filePath || '');
    if (!diskPath) return;
    const fileUrl = 'file:///' + diskPath.replace(/^\/+/, '');
    insertAssetTag(assetType, fileUrl);
  }

  function wireEvents() {
    const modal = document.getElementById('de-external-assets-modal');
    if (!modal || modal.dataset.wired) return;
    modal.dataset.wired = '1';

    const closeBtn = document.getElementById('de-ext-assets-close');
    if (closeBtn) closeBtn.addEventListener('click', () => global.hideModal('de-external-assets-modal'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) global.hideModal('de-external-assets-modal');
    });

    const listEl = document.getElementById('de-ext-assets-list');
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const rmBtn = e.target.closest('[data-remove-asset]');
        if (!rmBtn) return;
        const row = rmBtn.closest('.de-asset-row');
        if (!row) return;
        removeAssetTag(row.dataset.type, row.dataset.href);
      });
    }

    const addManualBtn = document.getElementById('btn-de-ext-add-manual');
    if (addManualBtn) {
      addManualBtn.addEventListener('click', () => {
        const typeEl = document.getElementById('de-ext-manual-type');
        const hrefEl = document.getElementById('de-ext-manual-href');
        const type = typeEl ? typeEl.value : 'css';
        const href = hrefEl ? hrefEl.value.trim() : '';
        if (!href) return;
        insertAssetTag(type, href);
        if (hrefEl) hrefEl.value = '';
      });
    }

    const pickCssDocs = document.getElementById('btn-de-ext-pick-css-docs');
    if (pickCssDocs) pickCssDocs.addEventListener('click', () => browseDocsAsset('css'));

    const pickCssLib = document.getElementById('btn-de-ext-pick-css-lib');
    if (pickCssLib) pickCssLib.addEventListener('click', () => browseStylesheetsFolder());

    const pickCssDisk = document.getElementById('btn-de-ext-pick-css-disk');
    if (pickCssDisk) pickCssDisk.addEventListener('click', () => browseDiskAsset('css'));

    const pickJsDocs = document.getElementById('btn-de-ext-pick-js-docs');
    if (pickJsDocs) pickJsDocs.addEventListener('click', () => browseDocsAsset('js'));

    const pickJsDisk = document.getElementById('btn-de-ext-pick-js-disk');
    if (pickJsDisk) pickJsDisk.addEventListener('click', () => browseDiskAsset('js'));
  }

  global.DeExternalAssets = {
    parseExternalAssetRefs,
    resolveExternalAssetText,
    resolveAllExternalCss,
    resolveAllExternalJs,
    applyPreviewCss,
    insertAssetTag,
    removeAssetTag,
    openModal,
    wireEvents
  };
})(window);
