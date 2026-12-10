/**
 * DeMasterDoc - Master Document linking (<!-- cmt:include path="..." -->),
 * recursive resolution with cycle detection, and Master Document manager UI.
 */
(function (global) {
  'use strict';

  const INCLUDE_RE = /<!--\s*cmt:include\s+([^>]*?)-->/gi;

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

  function _resolveRel(baseDir, relPath) {
    const cleanRel = _normalizeSlashes(relPath);
    if (!cleanRel) return '';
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
    return ups.concat(rest).join('/') || (toParts[toParts.length - 1] || '');
  }

  function _parseAttrs(attrText) {
    const pathM = String(attrText || '').match(/\bpath\s*=\s*["']([^"']+)["']/i);
    const pbM = String(attrText || '').match(/\bpagebreak\s*=\s*["']([^"']+)["']/i);
    return {
      path: pathM ? pathM[1].trim() : '',
      pagebreak: pbM ? pbM[1].toLowerCase() === 'true' : false
    };
  }

  function hasIncludes(rawText) {
    if (!rawText) return false;
    INCLUDE_RE.lastIndex = 0;
    return INCLUDE_RE.test(String(rawText));
  }

  function parseIncludes(rawText) {
    const src = String(rawText || '');
    const items = [];
    INCLUDE_RE.lastIndex = 0;
    let m;
    while ((m = INCLUDE_RE.exec(src)) !== null) {
      const parsed = _parseAttrs(m[1]);
      if (!parsed.path) continue;
      items.push({
        path: parsed.path,
        pagebreak: parsed.pagebreak,
        raw: m[0],
        index: m.index
      });
    }
    return items;
  }

  function stripOuterHtmlWrapper(html) {
    let out = String(html || '');
    const bodyMatch = out.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      out = bodyMatch[1];
    } else {
      out = out
        .replace(/<!DOCTYPE[^>]*>\s*/gi, '')
        .replace(/<\/?html\b[^>]*>\s*/gi, '')
        .replace(/<head\b[^>]*>[\s\S]*?<\/head>\s*/gi, '');
    }
    return out.trim();
  }

  function _extractInlineParts(content) {
    let text = String(content || '');
    const styles = [];
    const scripts = [];

    text = text.replace(/<style\b[^>]*>([\s\S]*?)<\/style>\s*/gi, (_, css) => {
      const cleaned = typeof global.deStripManagedLayoutCss === 'function'
        ? global.deStripManagedLayoutCss(css)
        : String(css || '').trim();
      if (cleaned) styles.push(cleaned);
      return '';
    });

    text = text.replace(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>\s*/gi, (_, js) => {
      const cleaned = String(js || '').split('<\\' + '/script').join('<' + '/script').trim();
      if (cleaned) scripts.push(cleaned);
      return '';
    });

    // Strip external link/script tags from body after capturing them
    text = text.replace(/<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>\s*/gi, '');
    text = text.replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>\s*<\/script>\s*/gi, '');

    return {
      body: text.trim(),
      css: styles.join('\n\n'),
      js: scripts.join('\n\n')
    };
  }

  async function resolveDocument(rawText, options = {}) {
    const contextSubdir = options.contextSubdir !== undefined
      ? options.contextSubdir
      : (global.currentDocSubdir || '');
    const docType = options.docType || global.currentDocType || 'md';
    const visited = options.visited ? new Set(options.visited) : new Set();
    const depth = options.depth || 0;
    const warnings = [];
    const cssParts = [];
    const jsParts = [];

    if (depth === 0 && global.currentEditRelPath) {
      visited.add(_normalizeSlashes(global.currentEditRelPath).toLowerCase());
    }

    const src = String(rawText || '');
    if (!hasIncludes(src)) {
      const html = docType === 'html'
        ? src
        : (typeof global.marked !== 'undefined' ? global.marked.parse(src) : src);
      return { html, combinedCss: '', combinedJs: '', warnings, childCount: 0 };
    }

    if (depth >= 10) {
      warnings.push(_t('deMasterMaxDepth', 'Maximum include depth reached (10).'));
      const html = docType === 'html'
        ? src
        : (typeof global.marked !== 'undefined' ? global.marked.parse(src) : src);
      return { html, combinedCss: '', combinedJs: '', warnings, childCount: 0 };
    }

    let childCount = 0;
    const segments = [];
    let lastIndex = 0;
    INCLUDE_RE.lastIndex = 0;
    const matches = [];
    let m;
    while ((m = INCLUDE_RE.exec(src)) !== null) {
      matches.push({
        full: m[0],
        index: m.index,
        length: m[0].length,
        attrs: _parseAttrs(m[1])
      });
    }

    for (let i = 0; i < matches.length; i++) {
      const item = matches[i];
      const before = src.slice(lastIndex, item.index);
      if (before.trim()) {
        segments.push(docType === 'html'
          ? before
          : (typeof global.marked !== 'undefined' ? global.marked.parse(before) : before));
      }
      lastIndex = item.index + item.length;

      const incPath = item.attrs.path;
      if (!incPath) continue;
      const resolvedRel = _resolveRel(contextSubdir, incPath);
      const normKey = resolvedRel.toLowerCase();

      if (visited.has(normKey)) {
        const msg = (_t('deMasterCycleWarning', 'Circular include skipped: {path}')).replace('{path}', incPath);
        warnings.push(msg);
        segments.push(`<div class="de-master-warning">${_escHtml(msg)}</div>`);
        continue;
      }

      if (!global.Desktop || !global.Desktop.isElectron()) {
        const msg = (_t('deMasterNoElectron', 'Linked document requires desktop app: {path}')).replace('{path}', incPath);
        warnings.push(msg);
        segments.push(`<div class="de-master-warning">${_escHtml(msg)}</div>`);
        continue;
      }

      const r = await global.Desktop.readByPath('docEditorDocs', resolvedRel).catch(() => null);
      if (!r || !r.ok || typeof r.content !== 'string') {
        const msg = (_t('deMasterNotFound', 'Linked document not found: {path}')).replace('{path}', incPath);
        warnings.push(msg);
        segments.push(`<div class="de-master-warning">${_escHtml(msg)}</div>`);
        continue;
      }

      childCount++;
      const childSubdir = resolvedRel.includes('/') ? resolvedRel.slice(0, resolvedRel.lastIndexOf('/')) : '';
      const isChildHtml = /\.html?$/i.test(resolvedRel);
      const nextVisited = new Set(visited);
      nextVisited.add(normKey);

      if (global.DeExternalAssets) {
        const extCss = await global.DeExternalAssets.resolveAllExternalCss(r.content, childSubdir);
        if (extCss) cssParts.push(extCss);
        const extJs = await global.DeExternalAssets.resolveAllExternalJs(r.content, childSubdir);
        if (extJs) jsParts.push(extJs);
      }

      const extracted = _extractInlineParts(r.content);
      if (extracted.css) cssParts.push(`/* From: ${resolvedRel} */\n` + extracted.css);
      if (extracted.js) jsParts.push(`// From: ${resolvedRel}\n(() => {\n${extracted.js}\n})();`);

      const childBody = isChildHtml ? stripOuterHtmlWrapper(extracted.body) : extracted.body;
      const resolvedChild = await resolveDocument(childBody, {
        contextSubdir: childSubdir,
        docType: isChildHtml ? 'html' : 'md',
        visited: nextVisited,
        depth: depth + 1
      });

      if (resolvedChild.combinedCss) cssParts.push(resolvedChild.combinedCss);
      if (resolvedChild.combinedJs) jsParts.push(resolvedChild.combinedJs);
      if (resolvedChild.warnings.length) warnings.push(...resolvedChild.warnings);
      childCount += resolvedChild.childCount;

      segments.push(`<div class="de-master-section" data-master-source="${_escHtml(resolvedRel)}">\n${resolvedChild.html}\n</div>`);
      if (item.attrs.pagebreak && i < matches.length - 1) {
        segments.push('<div class="de-page-break"></div>');
      } else if (item.attrs.pagebreak && src.slice(lastIndex).trim()) {
        segments.push('<div class="de-page-break"></div>');
      }
    }

    const tail = src.slice(lastIndex);
    if (tail.trim()) {
      segments.push(docType === 'html'
        ? tail
        : (typeof global.marked !== 'undefined' ? global.marked.parse(tail) : tail));
    }

    return {
      html: segments.join('\n\n'),
      combinedCss: cssParts.filter(Boolean).join('\n\n'),
      combinedJs: jsParts.filter(Boolean).join('\n\n'),
      warnings,
      childCount
    };
  }

  function _replaceIncludesInEditor(transformFn) {
    if (!global.mdEditor) return;
    const raw = global.mdEditor.getValue() || '';
    const list = parseIncludes(raw);
    const updated = transformFn(list.slice(), raw);
    if (typeof updated === 'string' && updated !== raw) {
      global.mdEditor.setValue(updated);
      updateMasterBadge();
      if (typeof global.renderPreview === 'function') global.renderPreview();
      renderModalList();
    }
  }

  function _buildDirective(item) {
    return `<!-- cmt:include path="${item.path}" pagebreak="${item.pagebreak ? 'true' : 'false'}" -->`;
  }

  function updateMasterBadge() {
    const badge = document.getElementById('btn-de-master-badge');
    const label = document.getElementById('de-master-badge-label');
    if (!badge || !global.mdEditor) return;
    const items = parseIncludes(global.mdEditor.getValue() || '');
    if (items.length > 0) {
      badge.style.display = 'inline-flex';
      if (label) {
        label.textContent = (_t('deMasterBadgeLabel', 'Master: {count}')).replace('{count}', String(items.length));
      }
    } else {
      badge.style.display = 'none';
    }
  }

  function renderModalList() {
    const listEl = document.getElementById('de-master-doc-list');
    if (!listEl || !global.mdEditor) return;
    const items = parseIncludes(global.mdEditor.getValue() || '');
    if (!items.length) {
      listEl.innerHTML = `<div class="de-empty-hint">${_escHtml(_t('deMasterEmptyHint', 'No linked child documents yet. Click "Add Document…" to link one.'))}</div>`;
      return;
    }

    listEl.innerHTML = items.map((item, idx) => `
      <div class="de-master-row" data-idx="${idx}">
        <span class="de-master-order">${idx + 1}</span>
        <span class="de-master-path" title="${_escHtml(item.path)}">${_escHtml(item.path)}</span>
        <label class="de-master-pb-label" title="${_escHtml(_t('deMasterPageBreakAfter', 'Page break after'))}">
          <input type="checkbox" class="de-master-pb-chk" data-master-pb="${idx}" ${item.pagebreak ? 'checked' : ''}>
          <span>${_escHtml(_t('deMasterPageBreakShort', 'Page break'))}</span>
        </label>
        <div class="de-master-actions">
          <button type="button" class="de-mini-btn" data-master-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="${_escHtml(_t('deMoveUp', 'Move up'))}">
            <img src="../assets/icons/arrow-up.svg" class="btn-icon" alt="" />
          </button>
          <button type="button" class="de-mini-btn" data-master-down="${idx}" ${idx === items.length - 1 ? 'disabled' : ''} title="${_escHtml(_t('deMoveDown', 'Move down'))}">
            <img src="../assets/icons/arrow-down.svg" class="btn-icon" alt="" />
          </button>
          <button type="button" class="de-mini-btn" data-master-open="${idx}" title="${_escHtml(_t('deMasterOpenChild', 'Open in new window'))}">
            <img src="../assets/icons/external-link.svg" class="btn-icon" alt="" />
          </button>
          <button type="button" class="de-mini-btn danger" data-master-rm="${idx}" title="${_escHtml(_t('btnDelete', 'Remove'))}">
            <img src="../assets/icons/trash.svg" class="btn-icon" alt="" />
          </button>
        </div>
      </div>`).join('');
  }

  async function addChildDocument() {
    if (typeof global.deOpenFileBrowser !== 'function') return;
    await global.deOpenFileBrowser({
      title: _t('deMasterPickChildTitle', 'Link Document to Master'),
      target: 'docEditorDocs',
      currentPath: global.currentDocSubdir || '',
      extensions: ['.md', '.html'],
      bundleMode: false,
      displayNameFn: global.deDocBrowserDisplayName || (p => p),
      rootLabel: _t('deFileBrowserDocumentsRoot', 'Documents'),
      openButtonLabel: _t('deExtLinkBtn', 'Link'),
      onOpen: async (relativePath) => {
        if (typeof global.hideModal === 'function') global.hideModal('file-modal');
        const rel = global.currentDocSubdir
          ? _makeRelativePath(global.currentDocSubdir, relativePath)
          : relativePath;
        if (!global.mdEditor) return;
        const directive = _buildDirective({ path: rel, pagebreak: true });
        const cur = global.mdEditor.getValue() || '';
        const next = cur + (cur && !cur.endsWith('\n') ? '\n' : '') + directive + '\n';
        global.mdEditor.setValue(next);
        updateMasterBadge();
        if (typeof global.renderPreview === 'function') global.renderPreview();
        renderModalList();
      }
    });
  }

  function openModal() {
    renderModalList();
    if (typeof global.showModal === 'function') {
      global.showModal('de-master-doc-modal');
    }
  }

  function wireEvents() {
    const modal = document.getElementById('de-master-doc-modal');
    if (!modal || modal.dataset.wired) return;
    modal.dataset.wired = '1';

    const closeBtn = document.getElementById('de-master-doc-close');
    if (closeBtn) closeBtn.addEventListener('click', () => global.hideModal('de-master-doc-modal'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) global.hideModal('de-master-doc-modal');
    });

    const addBtn = document.getElementById('btn-de-master-add');
    if (addBtn) addBtn.addEventListener('click', addChildDocument);

    const refreshBtn = document.getElementById('btn-de-master-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        if (typeof global.renderPreview === 'function') global.renderPreview();
        if (typeof global.showToast === 'function') {
          global.showToast(_t('deMasterRefreshed', 'Master document preview refreshed.'));
        }
      });
    }

    const listEl = document.getElementById('de-master-doc-list');
    if (listEl) {
      listEl.addEventListener('change', (e) => {
        const chk = e.target.closest('[data-master-pb]');
        if (!chk) return;
        const idx = parseInt(chk.dataset.masterPb, 10);
        _replaceIncludesInEditor((list, raw) => {
          const target = list[idx];
          if (!target) return raw;
          target.pagebreak = chk.checked;
          return raw.replace(target.raw, _buildDirective(target));
        });
      });

      listEl.addEventListener('click', (e) => {
        const upBtn = e.target.closest('[data-master-up]');
        if (upBtn) {
          const idx = parseInt(upBtn.dataset.masterUp, 10);
          if (idx <= 0) return;
          _replaceIncludesInEditor((list, raw) => {
            const a = list[idx - 1];
            const b = list[idx];
            if (!a || !b) return raw;
            const dA = _buildDirective(a);
            const dB = _buildDirective(b);
            let out = raw.slice(0, a.index) + dB + raw.slice(a.index + a.raw.length, b.index) + dA + raw.slice(b.index + b.raw.length);
            return out;
          });
          return;
        }

        const downBtn = e.target.closest('[data-master-down]');
        if (downBtn) {
          const idx = parseInt(downBtn.dataset.masterDown, 10);
          _replaceIncludesInEditor((list, raw) => {
            const a = list[idx];
            const b = list[idx + 1];
            if (!a || !b) return raw;
            const dA = _buildDirective(a);
            const dB = _buildDirective(b);
            return raw.slice(0, a.index) + dB + raw.slice(a.index + a.raw.length, b.index) + dA + raw.slice(b.index + b.raw.length);
          });
          return;
        }

        const openBtn = e.target.closest('[data-master-open]');
        if (openBtn) {
          const idx = parseInt(openBtn.dataset.masterOpen, 10);
          const list = parseIncludes(global.mdEditor ? global.mdEditor.getValue() : '');
          const item = list[idx];
          if (!item) return;
          const resolved = _resolveRel(global.currentDocSubdir || '', item.path);
          if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.openHtml === 'function') {
            global.Desktop.openHtml({
              file: 'document-editor.html',
              query: { editTarget: 'docEditorDocs', editRelPath: resolved }
            });
          } else if (typeof global.loadDoc === 'function') {
            global.hideModal('de-master-doc-modal');
            global.loadDoc(resolved);
          }
          return;
        }

        const rmBtn = e.target.closest('[data-master-rm]');
        if (rmBtn) {
          const idx = parseInt(rmBtn.dataset.masterRm, 10);
          _replaceIncludesInEditor((list, raw) => {
            const target = list[idx];
            if (!target) return raw;
            return (raw.slice(0, target.index) + raw.slice(target.index + target.raw.length)).replace(/\n{3,}/g, '\n\n');
          });
        }
      });
    }
  }

  global.DeMasterDoc = {
    hasIncludes,
    parseIncludes,
    resolveDocument,
    stripOuterHtmlWrapper,
    updateMasterBadge,
    openModal,
    wireEvents
  };
})(window);
