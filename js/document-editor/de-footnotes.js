/**
 * js/document-editor/de-footnotes.js
 * First-class footnotes engine for Document Editor.
 * - Standard Markdown footnotes ([^id] + [^id]: definition, multi-line continuations, repeated refs)
 * - Semantic HTML footnote insertion, parsing, and synchronization
 * - Shared rendering/merging helper used by Word Gloss footnotes mode
 * - Interactive Insert & Manage Footnotes modal (4-mode SidePanelController compatible)
 * - Preview click-to-jump navigation between inline refs and footnote entries
 */
(function (global) {
  'use strict';

  const DEF_START_RE = /^\[\^([^\]\s]+)\]:\s*(.*)$/;
  const REF_RE = /\[\^([^\]\s]+)\](?!:)/g;

  function _t(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof global.t === 'function') {
        const v2 = global.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _safeId(raw) {
    return String(raw || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '-');
  }

  function _getDocType() {
    if (typeof currentDocType !== 'undefined' && currentDocType) return currentDocType;
    return 'md';
  }

  function _getEditor() {
    if (typeof mdEditor !== 'undefined' && mdEditor) return mdEditor;
    return null;
  }

  function _toast(msg, isError) {
    if (typeof showToast === 'function') showToast(msg, !!isError);
  }

  function _backrefHtml(refDomId, labelNum) {
    const backLabel = _esc(_t('deFnBackToRef', 'Back to reference') + ' ' + labelNum);
    return '<a href="#' + _esc(refDomId) + '" class="de-fn-backref" role="doc-backlink" aria-label="' + backLabel + '" title="' + backLabel + '"><span class="de-fn-backref-glyph" aria-hidden="true">^</span></a>';
  }

  /**
   * Extract Markdown footnote definitions while preserving line numbers
   * by replacing extracted definition lines with blank lines.
   */
  function extractMarkdownDefinitions(rawText) {
    const text = String(rawText || '');
    const lines = text.split(/\r?\n/);
    const outLines = [];
    const defs = new Map(); // id -> { id, text, lineNumber, endLineNumber }
    let inFence = false;
    let fenceMarker = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fenceMatch = line.match(/^(\s*)(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[2][0];
        if (!inFence) {
          inFence = true;
          fenceMarker = marker;
        } else if (marker === fenceMarker) {
          inFence = false;
          fenceMarker = '';
        }
        outLines.push(line);
        continue;
      }

      if (!inFence) {
        const m = line.match(DEF_START_RE);
        if (m) {
          const id = m[1].trim();
          const bodyParts = [m[2] || ''];
          const startLine = i + 1;
          let endLine = startLine;
          outLines.push('');

          // Capture indented continuation lines (2+ spaces or tab)
          while (i + 1 < lines.length) {
            const nextLine = lines[i + 1];
            if (/^(?: {2,}|\t)(.*)$/.test(nextLine)) {
              i++;
              bodyParts.push(nextLine.replace(/^(?: {2,4}|\t)/, ''));
              endLine = i + 1;
              outLines.push('');
            } else if (nextLine.trim() === '' && i + 2 < lines.length && /^(?: {2,}|\t)/.test(lines[i + 2])) {
              i++;
              bodyParts.push('');
              endLine = i + 1;
              outLines.push('');
            } else {
              break;
            }
          }

          defs.set(id, {
            id,
            text: bodyParts.join('\n').trim(),
            lineNumber: startLine,
            endLineNumber: endLine
          });
          continue;
        }
      }

      outLines.push(line);
    }

    return {
      cleanedMarkdown: outLines.join('\n'),
      defs
    };
  }

  /**
   * Replace [^id] references inside rendered HTML (skipping code/pre/script/style/katex).
   */
  function _replaceRefsInHtml(html, defs) {
    const template = document.createElement('template');
    template.innerHTML = html;

    const SKIP_TAGS = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA', 'SVG']);
    const order = []; // unique ids in order of first appearance
    const numById = new Map(); // id -> display number (1-based)
    const countById = new Map(); // id -> ref occurrence count

    function shouldSkip(node) {
      let el = node.parentElement;
      while (el) {
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (el.classList && (el.classList.contains('katex') || el.classList.contains('math-display'))) return true;
        el = el.parentElement;
      }
      return false;
    }

    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (cur.nodeValue && cur.nodeValue.indexOf('[^') !== -1 && !shouldSkip(cur)) {
        textNodes.push(cur);
      }
    }

    for (let n = 0; n < textNodes.length; n++) {
      const node = textNodes[n];
      const text = node.nodeValue;
      REF_RE.lastIndex = 0;
      let match;
      let lastIdx = 0;
      let changed = false;
      const frag = document.createDocumentFragment();

      while ((match = REF_RE.exec(text)) !== null) {
        const id = match[1].trim();
        if (!id) continue;
        changed = true;
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        }

        const safe = _safeId(id);
        const sup = document.createElement('sup');

        if (defs.has(id)) {
          if (!numById.has(id)) {
            order.push(id);
            numById.set(id, order.length);
          }
          const num = numById.get(id);
          const occ = (countById.get(id) || 0) + 1;
          countById.set(id, occ);

          const refDomId = occ === 1 ? 'fnref-' + safe : 'fnref-' + safe + '-' + occ;
          sup.className = 'de-fn-ref';
          sup.setAttribute('data-fn-id', id);
          sup.setAttribute('data-fn-source', 'manual');

          const a = document.createElement('a');
          a.id = refDomId;
          a.href = '#fn-' + safe;
          a.setAttribute('role', 'doc-noteref');
          a.textContent = String(num);
          sup.appendChild(a);
        } else {
          sup.className = 'de-fn-ref de-fn-missing';
          sup.setAttribute('data-fn-id', id);
          sup.setAttribute('title', _t('deFnMissingTitle', 'Missing footnote definition'));
          sup.textContent = '[?' + id + ']';
        }

        frag.appendChild(sup);
        lastIdx = match.index + match[0].length;
      }

      if (changed) {
        if (lastIdx < text.length) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
        node.parentNode.replaceChild(frag, node);
      }
    }

    return {
      html: template.innerHTML,
      order,
      numById,
      countById
    };
  }

  function _renderInlineFootnoteBody(text) {
    const raw = String(text || '');
    if (typeof marked !== 'undefined' && typeof marked.parseInline === 'function') {
      try {
        return marked.parseInline(raw);
      } catch (_) {}
    }
    return _esc(raw);
  }

  function buildFootnotesSectionHtml(order, defs) {
    if (!order || order.length === 0) return '';
    const items = order.map((id, idx) => {
      const def = defs.get(id);
      if (!def) return '';
      const safe = _safeId(id);
      const num = idx + 1;
      const bodyHtml = _renderInlineFootnoteBody(def.text);
      return '<li id="fn-' + _esc(safe) + '" data-fn-id="' + _esc(id) + '" data-fn-source="manual">' +
        '<span class="de-fn-body">' + bodyHtml + '</span> ' +
        _backrefHtml('fnref-' + safe, num) +
        '</li>';
    }).filter(Boolean).join('\n');

    if (!items) return '';
    return '\n<section class="de-footnotes" role="doc-endnotes">\n' +
      '<hr class="de-footnotes-sep">\n' +
      '<ol class="de-fn-list">\n' + items + '\n</ol>\n' +
      '</section>\n';
  }

  /**
   * Parse Markdown source with footnote support using the configured marked instance.
   */
  function parseMarkdown(rawText) {
    const src = String(rawText || '');
    if (typeof marked === 'undefined' || typeof marked.parse !== 'function') return src;
    if (src.indexOf('[^') === -1) return marked.parse(src);

    const extracted = extractMarkdownDefinitions(src);
    const parsedHtml = marked.parse(extracted.cleanedMarkdown);
    const replaced = _replaceRefsInHtml(parsedHtml, extracted.defs);
    const sectionHtml = buildFootnotesSectionHtml(replaced.order, extracted.defs);
    return replaced.html + sectionHtml;
  }

  /**
   * Ensure a <section class="de-footnotes"><ol class="de-fn-list"> exists inside rootEl,
   * append additional footnote entries (e.g. from Word Gloss), and renumber all rendered
   * footnotes sequentially in document order so manual + gloss footnotes share one list.
   */
  function appendFootnoteEntries(rootEl, entries) {
    if (!rootEl || !Array.isArray(entries) || entries.length === 0) return;

    let section = rootEl.querySelector(':scope > section.de-footnotes') || rootEl.querySelector('section.de-footnotes');
    let list;
    if (!section) {
      section = document.createElement('section');
      section.className = 'de-footnotes';
      section.setAttribute('role', 'doc-endnotes');

      const sep = document.createElement('hr');
      sep.className = 'de-footnotes-sep';
      section.appendChild(sep);

      list = document.createElement('ol');
      list.className = 'de-fn-list';
      section.appendChild(list);
      rootEl.appendChild(section);
    } else {
      list = section.querySelector('ol.de-fn-list');
      if (!list) {
        list = document.createElement('ol');
        list.className = 'de-fn-list';
        section.appendChild(list);
      }
    }

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.id) continue;
      const safe = _safeId(entry.id);
      if (list.querySelector('li[data-fn-id="' + CSS.escape(entry.id) + '"]')) continue;

      const li = document.createElement('li');
      li.id = 'fn-' + safe;
      li.setAttribute('data-fn-id', entry.id);
      li.setAttribute('data-fn-source', entry.source || 'gloss');
      if (entry.glossWord) li.setAttribute('data-gloss-word', entry.glossWord);

      const body = document.createElement('span');
      body.className = 'de-fn-body';
      if (entry.html != null) {
        body.innerHTML = entry.html;
      } else {
        body.textContent = String(entry.text || '');
      }
      li.appendChild(body);
      li.appendChild(document.createTextNode(' '));

      const back = document.createElement('a');
      back.className = 'de-fn-backref';
      back.href = '#fnref-' + safe;
      back.setAttribute('role', 'doc-backlink');
      back.innerHTML = '<span class="de-fn-backref-glyph" aria-hidden="true">^</span>';
      li.appendChild(back);

      list.appendChild(li);
    }

    renumberRenderedFootnotes(rootEl);
  }

  /**
   * Renumber all rendered .de-fn-ref elements and reorder/sync <ol class="de-fn-list">
   * items according to first appearance in rootEl.
   */
  function renumberRenderedFootnotes(rootEl) {
    if (!rootEl) return;
    const section = rootEl.querySelector('section.de-footnotes');
    const list = section ? section.querySelector('ol.de-fn-list') : null;
    if (!list) return;

    const liById = new Map();
    Array.from(list.querySelectorAll('li[data-fn-id]')).forEach(li => {
      liById.set(li.getAttribute('data-fn-id'), li);
    });

    const refs = Array.from(rootEl.querySelectorAll('sup.de-fn-ref[data-fn-id]'))
      .filter(sup => !sup.classList.contains('de-fn-missing') && !section.contains(sup));

    const order = [];
    const numById = new Map();
    const occById = new Map();

    refs.forEach(sup => {
      const id = sup.getAttribute('data-fn-id');
      if (!liById.has(id)) return;
      if (!numById.has(id)) {
        order.push(id);
        numById.set(id, order.length);
      }
      const num = numById.get(id);
      const occ = (occById.get(id) || 0) + 1;
      occById.set(id, occ);
      const a = sup.querySelector('a');
      if (a) {
        const safe = _safeId(id);
        a.id = occ === 1 ? 'fnref-' + safe : 'fnref-' + safe + '-' + occ;
        a.href = '#fn-' + safe;
        a.textContent = String(num);
      }
    });

    // Reorder list items to match document appearance
    const appended = new Set();
    order.forEach(id => {
      const li = liById.get(id);
      if (li) {
        const num = numById.get(id);
        li.setAttribute('value', String(num));
        list.appendChild(li);
        appended.add(id);
        const back = li.querySelector('.de-fn-backref');
        if (back) {
          const lbl = _t('deFnBackToRef', 'Back to reference') + ' ' + num;
          back.setAttribute('aria-label', lbl);
          back.setAttribute('title', lbl);
        }
      }
    });
    // Keep any unreferenced items at the bottom
    let tailNum = order.length;
    liById.forEach((li, id) => {
      if (!appended.has(id)) {
        tailNum++;
        li.setAttribute('value', String(tailNum));
        list.appendChild(li);
      }
    });
  }

  /**
   * List footnotes present in the editor source (Markdown or HTML).
   */
  function listFootnotes(content, docType) {
    const type = docType || _getDocType();
    const raw = String(content || '');
    const items = [];

    if (type === 'html') {
      const tpl = document.createElement('template');
      tpl.innerHTML = raw;
      const lines = raw.split(/\r?\n/);
      const findLine = (needle) => {
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].indexOf(needle) !== -1) return i + 1;
        }
        return 0;
      };
      const liEls = Array.from(tpl.content.querySelectorAll('section.de-footnotes li[data-fn-id], section.de-footnotes li[id^="fn-"]'));
      liEls.forEach((li, idx) => {
        const id = li.getAttribute('data-fn-id') || String(li.id || '').replace(/^fn-/, '');
        const bodyEl = li.querySelector('.de-fn-body') || li;
        const text = (bodyEl.textContent || '').replace(/\^\s*$/, '').trim();
        const refs = tpl.content.querySelectorAll('sup.de-fn-ref[data-fn-id="' + CSS.escape(id) + '"]');
        items.push({
          id,
          number: idx + 1,
          text,
          refCount: refs.length,
          refLine: findLine('data-fn-id="' + id + '"'),
          defLine: findLine('id="fn-' + _safeId(id) + '"')
        });
      });
      return items;
    }

    // Markdown mode
    const extracted = extractMarkdownDefinitions(raw);
    const lines = raw.split(/\r?\n/);
    const refLinesById = new Map();
    const refCounts = new Map();

    let inFence = false;
    let fenceMarker = '';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fm = line.match(/^(\s*)(`{3,}|~{3,})/);
      if (fm) {
        if (!inFence) { inFence = true; fenceMarker = fm[2][0]; }
        else if (fm[2][0] === fenceMarker) { inFence = false; fenceMarker = ''; }
        continue;
      }
      if (inFence || DEF_START_RE.test(line)) continue;
      REF_RE.lastIndex = 0;
      let m;
      while ((m = REF_RE.exec(line)) !== null) {
        const id = m[1].trim();
        if (!refLinesById.has(id)) refLinesById.set(id, i + 1);
        refCounts.set(id, (refCounts.get(id) || 0) + 1);
      }
    }

    let idx = 0;
    const seen = new Set();
    refLinesById.forEach((lineNum, id) => {
      seen.add(id);
      const def = extracted.defs.get(id);
      items.push({
        id,
        number: ++idx,
        text: def ? def.text : '',
        missingDef: !def,
        refCount: refCounts.get(id) || 0,
        refLine: lineNum,
        defLine: def ? def.lineNumber : 0
      });
    });

    extracted.defs.forEach((def, id) => {
      if (seen.has(id)) return;
      items.push({
        id,
        number: ++idx,
        text: def.text,
        missingDef: false,
        refCount: 0,
        refLine: 0,
        defLine: def.lineNumber
      });
    });

    return items;
  }

  function getNextFootnoteId(content, docType) {
    const existing = new Set(listFootnotes(content, docType).map(f => String(f.id)));
    let n = 1;
    while (existing.has(String(n))) n++;
    return String(n);
  }

  function insertFootnote(rawId, rawText) {
    const editor = _getEditor();
    if (!editor) return false;
    const model = editor.getModel();
    if (!model) return false;

    const docType = _getDocType();
    const content = model.getValue();
    const id = String(rawId || getNextFootnoteId(content, docType)).trim().replace(/\s+/g, '-');
    const text = String(rawText || '').trim();
    if (!id) return false;

    const pos = editor.getPosition() || { lineNumber: 1, column: 1 };
    const sel = editor.getSelection();
    const insertRange = sel && !sel.isEmpty()
      ? { startLineNumber: sel.endLineNumber, startColumn: sel.endColumn, endLineNumber: sel.endLineNumber, endColumn: sel.endColumn }
      : { startLineNumber: pos.lineNumber, startColumn: pos.column, endLineNumber: pos.lineNumber, endColumn: pos.column };

    if (docType === 'html') {
      const safe = _safeId(id);
      const nextNum = listFootnotes(content, 'html').length + 1;
      const refMarkup = '<sup class="de-fn-ref" data-fn-id="' + _esc(id) + '" data-fn-source="manual"><a id="fnref-' + _esc(safe) + '" href="#fn-' + _esc(safe) + '" role="doc-noteref">' + nextNum + '</a></sup>';
      const liMarkup = '    <li id="fn-' + _esc(safe) + '" data-fn-id="' + _esc(id) + '" data-fn-source="manual"><span class="de-fn-body">' + _esc(text) + '</span> ' + _backrefHtml('fnref-' + safe, nextNum) + '</li>';

      let updated = content;
      const offset = model.getOffsetAt({ lineNumber: insertRange.startLineNumber, column: insertRange.startColumn });
      updated = updated.slice(0, offset) + refMarkup + updated.slice(offset);

      if (updated.indexOf('id="fn-' + safe + '"') === -1) {
        if (/<ol\b[^>]*class="[^"]*\bde-fn-list\b[^"]*"[^>]*>/i.test(updated)) {
          updated = updated.replace(/(<ol\b[^>]*class="[^"]*\bde-fn-list\b[^"]*"[^>]*>[\s\S]*?)(<\/ol>)/i, '$1' + liMarkup + '\n  $2');
        } else {
          const sectionBlock = '\n<section class="de-footnotes" role="doc-endnotes">\n  <hr class="de-footnotes-sep">\n  <ol class="de-fn-list">\n' + liMarkup + '\n  </ol>\n</section>\n';
          if (/<\/body>/i.test(updated)) {
            updated = updated.replace(/<\/body>/i, sectionBlock + '</body>');
          } else {
            updated = updated.trimEnd() + '\n' + sectionBlock;
          }
        }
      }

      editor.pushUndoStop();
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: updated }], () => null);
      editor.pushUndoStop();
    } else {
      // Markdown mode
      const refToken = '[^' + id + ']';
      const defLine = '[^' + id + ']: ' + text;
      const hasDef = new RegExp('^\\[\\^' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\]:', 'm').test(content);

      const ops = [{ range: insertRange, text: refToken }];
      if (!hasDef) {
        const lastLine = model.getLineCount();
        const lastCol = model.getLineMaxColumn(lastLine);
        const endsWithNewline = content.endsWith('\n');
        const hasFnBlock = /^\[\^[^\]]+\]:/m.test(content);
        const prefix = hasFnBlock ? (endsWithNewline ? '' : '\n') : (endsWithNewline ? '\n' : '\n\n');
        ops.push({
          range: { startLineNumber: lastLine, startColumn: lastCol, endLineNumber: lastLine, endColumn: lastCol },
          text: prefix + defLine + '\n'
        });
      }

      editor.pushUndoStop();
      editor.executeEdits('de-footnotes-insert', ops);
      editor.pushUndoStop();
    }

    _toast(_t('deFnInsertedToast', 'Footnote inserted'));
    if (typeof scheduleRender === 'function') scheduleRender();
    return true;
  }

  function renumberMarkdownFootnotes() {
    const editor = _getEditor();
    if (!editor || _getDocType() !== 'md') return false;
    const model = editor.getModel();
    if (!model) return false;

    const raw = model.getValue();
    const extracted = extractMarkdownDefinitions(raw);
    const idMap = new Map();
    let counter = 0;

    let inFence = false;
    let fenceMarker = '';
    const bodyLines = extracted.cleanedMarkdown.split(/\r?\n/);
    const rewrittenBody = bodyLines.map(line => {
      const fm = line.match(/^(\s*)(`{3,}|~{3,})/);
      if (fm) {
        if (!inFence) { inFence = true; fenceMarker = fm[2][0]; }
        else if (fm[2][0] === fenceMarker) { inFence = false; fenceMarker = ''; }
        return line;
      }
      if (inFence) return line;
      return line.replace(REF_RE, (full, oldId) => {
        const id = oldId.trim();
        if (!idMap.has(id)) {
          idMap.set(id, String(++counter));
        }
        return '[^' + idMap.get(id) + ']';
      });
    });

    // Trim trailing blank lines before appending sorted definitions
    while (rewrittenBody.length > 0 && rewrittenBody[rewrittenBody.length - 1].trim() === '') {
      rewrittenBody.pop();
    }

    const newDefs = [];
    idMap.forEach((newId, oldId) => {
      const def = extracted.defs.get(oldId);
      if (def) {
        const body = def.text.split('\n').map((ln, idx) => idx === 0 ? ln : '    ' + ln).join('\n');
        newDefs.push('[^' + newId + ']: ' + body);
      }
    });
    // Preserve unreferenced definitions at the end
    extracted.defs.forEach((def, oldId) => {
      if (idMap.has(oldId)) return;
      const newId = String(++counter);
      const body = def.text.split('\n').map((ln, idx) => idx === 0 ? ln : '    ' + ln).join('\n');
      newDefs.push('[^' + newId + ']: ' + body);
    });

    const nextText = newDefs.length > 0
      ? rewrittenBody.join('\n') + '\n\n' + newDefs.join('\n') + '\n'
      : rewrittenBody.join('\n') + '\n';

    editor.pushUndoStop();
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: nextText }], () => null);
    editor.pushUndoStop();

    _toast(_t('deFnRenumberedToast', 'Footnotes renumbered'));
    if (typeof scheduleRender === 'function') scheduleRender();
    return true;
  }

  async function deleteFootnote(id) {
    const editor = _getEditor();
    if (!editor || !id) return false;
    const msg = _t('deFnDeleteConfirm', 'Delete footnote "{id}" and its references?').replace('{id}', id);
    if (typeof showConfirm === 'function') {
      const ok = await showConfirm(msg);
      if (!ok) return false;
    }

    const model = editor.getModel();
    if (!model) return false;
    const docType = _getDocType();
    const raw = model.getValue();
    let updated = raw;

    if (docType === 'html') {
      const tpl = document.createElement('template');
      tpl.innerHTML = raw;
      tpl.content.querySelectorAll('sup.de-fn-ref[data-fn-id="' + CSS.escape(id) + '"]').forEach(el => el.remove());
      tpl.content.querySelectorAll('section.de-footnotes li[data-fn-id="' + CSS.escape(id) + '"]').forEach(el => el.remove());
      const sec = tpl.content.querySelector('section.de-footnotes');
      if (sec && !sec.querySelector('li')) sec.remove();
      updated = tpl.innerHTML;
    } else {
      const extracted = extractMarkdownDefinitions(raw);
      extracted.defs.delete(id);
      const escId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const refRe = new RegExp('\\[\\^' + escId + '\\](?!:)', 'g');
      const bodyLines = extracted.cleanedMarkdown.split(/\r?\n/).map(ln => ln.replace(refRe, ''));
      while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1].trim() === '') bodyLines.pop();
      const defLines = [];
      extracted.defs.forEach((def, defId) => {
        const body = def.text.split('\n').map((ln, idx) => idx === 0 ? ln : '    ' + ln).join('\n');
        defLines.push('[^' + defId + ']: ' + body);
      });
      updated = defLines.length > 0
        ? bodyLines.join('\n') + '\n\n' + defLines.join('\n') + '\n'
        : bodyLines.join('\n') + '\n';
    }

    editor.pushUndoStop();
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: updated }], () => null);
    editor.pushUndoStop();

    _toast(_t('deFnDeletedToast', 'Footnote deleted'));
    renderModalList();
    if (typeof scheduleRender === 'function') scheduleRender();
    return true;
  }

  function jumpToLine(lineNumber) {
    const editor = _getEditor();
    if (!editor || !lineNumber) return;
    editor.revealLineInCenter(lineNumber);
    editor.setPosition({ lineNumber, column: 1 });
    editor.focus();
  }

  function _flashElement(el) {
    if (!el) return;
    el.classList.remove('de-fn-highlight');
    void el.offsetWidth;
    el.classList.add('de-fn-highlight');
    setTimeout(() => {
      if (el) el.classList.remove('de-fn-highlight');
    }, 1500);
  }

  function wirePreviewNavigation() {
    const preview = document.getElementById('preview-content');
    if (!preview || preview._deFnNavWired) return;
    preview._deFnNavWired = true;

    preview.addEventListener('click', (e) => {
      const link = e.target && e.target.closest ? e.target.closest('.de-fn-ref a, .de-fn-backref') : null;
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (!href.startsWith('#')) return;
      const targetId = href.slice(1);
      const target = preview.querySelector('#' + CSS.escape(targetId));
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      _flashElement(target);
    });
  }

  function renderModalList() {
    const listEl = document.getElementById('de-fn-modal-list');
    const idInput = document.getElementById('de-fn-id-input');
    const renumBtn = document.getElementById('btn-de-fn-renumber');
    if (!listEl) return;

    const editor = _getEditor();
    const content = editor ? editor.getValue() : '';
    const docType = _getDocType();
    const items = listFootnotes(content, docType);

    if (idInput && document.activeElement !== idInput) {
      idInput.value = getNextFootnoteId(content, docType);
    }
    if (renumBtn) {
      renumBtn.hidden = docType !== 'md';
      renumBtn.disabled = items.length === 0;
    }

    if (items.length === 0) {
      listEl.innerHTML = '<div class="de-fn-empty">' + _esc(_t('deFnEmpty', 'No footnotes in this document yet.')) + '</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    items.forEach(item => {
      const row = document.createElement('div');
      row.className = 'de-fn-item' + (item.missingDef ? ' is-missing' : '');

      const head = document.createElement('div');
      head.className = 'de-fn-item-head';

      const badge = document.createElement('span');
      badge.className = 'de-fn-item-badge';
      badge.textContent = '[^' + item.id + ']';
      head.appendChild(badge);

      const refs = document.createElement('span');
      refs.className = 'de-fn-item-refs';
      refs.textContent = _t('deFnRefsCount', '{n} ref(s)').replace('{n}', String(item.refCount));
      head.appendChild(refs);

      const actions = document.createElement('div');
      actions.className = 'de-fn-item-actions';

      if (item.refLine) {
        const jRef = document.createElement('button');
        jRef.type = 'button';
        jRef.className = 'de-fn-mini-btn';
        jRef.textContent = _t('deFnJumpRef', 'Ref');
        jRef.addEventListener('click', () => jumpToLine(item.refLine));
        actions.appendChild(jRef);
      }
      if (item.defLine) {
        const jDef = document.createElement('button');
        jDef.type = 'button';
        jDef.className = 'de-fn-mini-btn';
        jDef.textContent = _t('deFnJumpDef', 'Def');
        jDef.addEventListener('click', () => jumpToLine(item.defLine));
        actions.appendChild(jDef);
      }
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'de-fn-mini-btn is-danger';
      delBtn.textContent = _t('deFnDelete', 'Delete');
      delBtn.addEventListener('click', () => deleteFootnote(item.id));
      actions.appendChild(delBtn);

      head.appendChild(actions);
      row.appendChild(head);

      const preview = document.createElement('div');
      preview.className = 'de-fn-item-text';
      preview.textContent = item.missingDef
        ? _t('deFnMissingTitle', 'Missing footnote definition')
        : (item.text || '—');
      row.appendChild(preview);

      frag.appendChild(row);
    });

    listEl.innerHTML = '';
    listEl.appendChild(frag);
  }

  function wireModal() {
    const modal = document.getElementById('de-footnotes-modal');
    if (!modal || modal._deFnWired) return;
    modal._deFnWired = true;

    const closeBtn = document.getElementById('btn-de-fn-close');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const insertBtn = document.getElementById('btn-de-fn-insert');
    if (insertBtn) {
      insertBtn.addEventListener('click', () => {
        const idInput = document.getElementById('de-fn-id-input');
        const textInput = document.getElementById('de-fn-text-input');
        const id = idInput ? idInput.value.trim() : '';
        const text = textInput ? textInput.value.trim() : '';
        if (insertFootnote(id, text)) {
          if (textInput) textInput.value = '';
          renderModalList();
        }
      });
    }

    const renumBtn = document.getElementById('btn-de-fn-renumber');
    if (renumBtn) {
      renumBtn.addEventListener('click', () => {
        if (renumberMarkdownFootnotes()) renderModalList();
      });
    }

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    wirePreviewNavigation();
  }

  function openModal() {
    const modal = document.getElementById('de-footnotes-modal');
    if (!modal) return;
    wireModal();
    modal.hidden = false;
    renderModalList();
    const textInput = document.getElementById('de-fn-text-input');
    if (textInput) setTimeout(() => textInput.focus(), 40);
  }

  function closeModal() {
    const modal = document.getElementById('de-footnotes-modal');
    if (modal) modal.hidden = true;
  }

  global.DeFootnotes = {
    extractMarkdownDefinitions,
    parseMarkdown,
    buildFootnotesSectionHtml,
    appendFootnoteEntries,
    renumberRenderedFootnotes,
    listFootnotes,
    getNextFootnoteId,
    insertFootnote,
    renumberMarkdownFootnotes,
    deleteFootnote,
    jumpToLine,
    openModal,
    closeModal,
    renderModalList,
    wireModal,
    wirePreviewNavigation
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireModal);
  } else {
    wireModal();
  }
})(typeof window !== 'undefined' ? window : this);
