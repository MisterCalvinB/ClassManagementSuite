/* Document Editor — Live Clickable Outline / TOC Sidebar
 * Parses headings for Markdown, HTML, and Typst, jumps to line in Monaco,
 * and can insert a formatted Table of Contents at the cursor.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'cmt-de-outline-open';
  let _timer = null;
  let _wiredEditor = null;
  let _items = [];

  function _t(key, fallback) {
    if (typeof global.t === 'function') {
      const v = global.t(key);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      const v = global.i18n.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function _getEditor() {
    return (typeof mdEditor !== 'undefined' && mdEditor) ? mdEditor : global.mdEditor;
  }

  function _getDocType() {
    return (typeof currentDocType !== 'undefined') ? currentDocType : 'md';
  }

  function _parseHeadings(source, docType) {
    const text = String(source || '');
    const lines = text.split(/\r?\n/);
    const out = [];

    if (docType === 'html') {
      const re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
      let match;
      while ((match = re.exec(text)) !== null) {
        const level = parseInt(match[1], 10);
        const title = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (!title) continue;
        const line = text.slice(0, match.index).split(/\r?\n/).length;
        out.push({ level, title, line });
      }
      return out;
    }

    let inFence = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (docType === 'md' && /^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;

      if (docType === 'typ') {
        const tm = line.match(/^(=+)\s+(.+)$/);
        if (tm) {
          out.push({ level: Math.min(6, tm[1].length), title: tm[2].trim(), line: i + 1 });
        }
      } else {
        const mm = line.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?$/);
        if (mm) {
          out.push({ level: mm[1].length, title: mm[2].trim(), line: i + 1 });
        }
      }
    }
    return out;
  }

  function _slugify(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }

  function renderOutline() {
    const sidebar = document.getElementById('de-outline-sidebar');
    const list = document.getElementById('de-outline-list');
    if (!sidebar || !list || sidebar.hidden) return;

    const ed = _getEditor();
    const raw = (ed && typeof ed.getValue === 'function') ? ed.getValue() : '';
    const docType = _getDocType();
    _items = _parseHeadings(raw, docType);

    if (!_items.length) {
      list.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'de-outline-empty';
      empty.textContent = _t('deOutlineEmpty', 'No headings found. Add # headings to build an outline.');
      list.appendChild(empty);
      return;
    }

    const pos = (ed && typeof ed.getPosition === 'function') ? ed.getPosition() : null;
    const curLine = pos ? pos.lineNumber : 0;
    let activeIdx = -1;
    for (let i = 0; i < _items.length; i++) {
      if (_items[i].line <= curLine) activeIdx = i;
    }

    const frag = document.createDocumentFragment();
    _items.forEach(function (item, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'de-outline-item' + (idx === activeIdx ? ' is-active' : '');
      btn.setAttribute('data-level', String(item.level));
      btn.setAttribute('data-line', String(item.line));
      btn.title = item.title + ' (L' + item.line + ')';
      btn.textContent = item.title;
      frag.appendChild(btn);
    });
    list.textContent = '';
    list.appendChild(frag);
  }

  function _updateActiveByLine() {
    const sidebar = document.getElementById('de-outline-sidebar');
    const list = document.getElementById('de-outline-list');
    if (!sidebar || !list || sidebar.hidden || !_items.length) return;
    const ed = _getEditor();
    if (!ed || typeof ed.getPosition !== 'function') return;
    const pos = ed.getPosition();
    if (!pos) return;
    let activeIdx = -1;
    for (let i = 0; i < _items.length; i++) {
      if (_items[i].line <= pos.lineNumber) activeIdx = i;
    }
    const btns = list.querySelectorAll('.de-outline-item');
    btns.forEach(function (btn, idx) {
      btn.classList.toggle('is-active', idx === activeIdx);
    });
  }

  function jumpToLine(line) {
    const ed = _getEditor();
    if (!ed || !line) return;
    if (typeof ed.revealLineInCenter === 'function') ed.revealLineInCenter(line);
    if (typeof ed.setPosition === 'function') ed.setPosition({ lineNumber: line, column: 1 });
    if (typeof ed.focus === 'function') ed.focus();
    _updateActiveByLine();
  }

  function insertTocAtCursor() {
    const ed = _getEditor();
    const raw = (ed && typeof ed.getValue === 'function') ? ed.getValue() : '';
    const docType = _getDocType();
    const items = _parseHeadings(raw, docType);
    if (!items.length) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deOutlineEmpty', 'No headings found. Add # headings to build an outline.'), true);
      }
      return;
    }
    const tocTitle = _t('deOutlineTocHeading', 'Table of Contents');
    let snippet = '';
    if (docType === 'html') {
      snippet = '<nav class="doc-toc">\n  <h2>' + tocTitle + '</h2>\n  <ul>\n' +
        items.map(function (it) {
          return '    <li style="margin-left:' + ((it.level - 1) * 14) + 'px">' + it.title + '</li>';
        }).join('\n') +
        '\n  </ul>\n</nav>\n';
    } else if (docType === 'typ') {
      snippet = '#outline(title: "' + tocTitle + '")\n';
    } else {
      snippet = '## ' + tocTitle + '\n\n' +
        items.map(function (it) {
          const indent = '  '.repeat(Math.max(0, it.level - 1));
          return indent + '- [' + it.title + '](#' + _slugify(it.title) + ')';
        }).join('\n') + '\n';
    }
    if (typeof global.insertTextAtCursor === 'function') {
      global.insertTextAtCursor(snippet);
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deOutlineTocInserted', 'Table of Contents inserted'));
      }
    }
  }

  function setOpen(open) {
    const sidebar = document.getElementById('de-outline-sidebar');
    const btn = document.getElementById('btn-toggle-outline');
    if (!sidebar) return;
    sidebar.hidden = !open;
    if (btn) btn.classList.toggle('active', !!open);
    try { localStorage.setItem(STORAGE_KEY, open ? '1' : '0'); } catch (_) {}
    if (open) renderOutline();
  }

  function toggle() {
    const sidebar = document.getElementById('de-outline-sidebar');
    if (!sidebar) return;
    setOpen(sidebar.hidden);
  }

  function scheduleRender() {
    if (_timer) clearTimeout(_timer);
    _timer = setTimeout(function () {
      _timer = null;
      renderOutline();
    }, 200);
  }

  function attachToEditor() {
    const ed = _getEditor();
    if (!ed || ed === _wiredEditor) return;
    _wiredEditor = ed;
    if (typeof ed.onDidChangeModelContent === 'function') {
      ed.onDidChangeModelContent(scheduleRender);
    }
    if (typeof ed.onDidChangeCursorPosition === 'function') {
      ed.onDidChangeCursorPosition(_updateActiveByLine);
    }
    renderOutline();
  }

  function init() {
    const toggleBtn = document.getElementById('btn-toggle-outline');
    const closeBtn = document.getElementById('btn-outline-close');
    const tocBtn = document.getElementById('btn-outline-insert-toc');
    const list = document.getElementById('de-outline-list');

    if (toggleBtn) toggleBtn.addEventListener('click', toggle);
    if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); });
    if (tocBtn) tocBtn.addEventListener('click', insertTocAtCursor);
    if (list) {
      list.addEventListener('click', function (e) {
        const btn = e.target.closest('.de-outline-item');
        if (!btn) return;
        const line = parseInt(btn.getAttribute('data-line'), 10);
        if (line > 0) jumpToLine(line);
      });
    }

    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') {
        setOpen(true);
      }
    } catch (_) {}

    [150, 500, 1200, 2500].forEach(function (ms) {
      setTimeout(attachToEditor, ms);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.DeOutlinePanel = {
    toggle: toggle,
    setOpen: setOpen,
    render: renderOutline,
    insertToc: insertTocAtCursor,
    attachToEditor: attachToEditor
  };
})(typeof window !== 'undefined' ? window : this);
