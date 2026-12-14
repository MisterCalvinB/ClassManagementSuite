/**
 * js/pages/ai-studio-context.js
 * App document picker & dropped/browsed file text extraction for AI Studio context.
 */
(function (global) {
  'use strict';

  var MAX_CONTEXT_CHARS = 60000;
  var DOC_EXTS = ['.md', '.markdown', '.txt', '.html', '.htm'];
  var TEXT_EXTS = [
    '.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml',
    '.log', '.tex', '.typ', '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx',
    '.py', '.css', '.scss', '.sql', '.ini', '.cfg', '.conf', '.srt', '.vtt',
    '.sh', '.bat', '.ps1', '.r', '.java', '.c', '.cpp', '.h', '.cs', '.go', '.rs'
  ];

  var _pdfjsPromise = null;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _getExt(name) {
    var m = String(name || '').match(/(\.[^.\\/]+)$/);
    return m ? m[1].toLowerCase() : '';
  }

  function _capText(raw) {
    var text = String(raw || '').replace(/\r\n/g, '\n').trim();
    var truncated = false;
    if (text.length > MAX_CONTEXT_CHARS) {
      text = text.slice(0, MAX_CONTEXT_CHARS);
      truncated = true;
    }
    return { text: text, truncated: truncated };
  }

  function _htmlToPlainText(html) {
    try {
      var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      if (!doc || !doc.body) return String(html || '');
      var junk = doc.body.querySelectorAll('script, style, noscript, template');
      for (var i = 0; i < junk.length; i++) junk[i].remove();
      var raw = doc.body.innerText || doc.body.textContent || '';
      return raw.replace(/\n{3,}/g, '\n\n').trim();
    } catch (_) {
      return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  async function _ensurePdfjs() {
    if (global._aisPdfjsLib) return global._aisPdfjsLib;
    if (_pdfjsPromise) return _pdfjsPromise;
    _pdfjsPromise = (async function () {
      var mod = await import('../modules/pdf.min.mjs');
      if (mod && mod.GlobalWorkerOptions) {
        try {
          mod.GlobalWorkerOptions.workerSrc = new URL('../modules/pdf.worker.min.mjs', global.location.href).href;
        } catch (_) {}
      }
      global._aisPdfjsLib = mod;
      return mod;
    })();
    return _pdfjsPromise;
  }

  async function _extractPdfText(arrayBuffer) {
    var pdfjs = await _ensurePdfjs();
    var fontUrl = '../modules/standard_fonts/';
    var wasmUrl = '../modules/wasm/';
    try {
      fontUrl = new URL('../modules/standard_fonts/', global.location.href).href;
      wasmUrl = new URL('../modules/wasm/', global.location.href).href;
    } catch (_) {}
    var loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      standardFontDataUrl: fontUrl,
      wasmUrl: wasmUrl
    });
    var pdf = await loadingTask.promise;
    var pages = [];
    for (var p = 1; p <= pdf.numPages; p++) {
      var page = await pdf.getPage(p);
      var tc = await page.getTextContent();
      var items = (tc && Array.isArray(tc.items)) ? tc.items : [];
      var line = '';
      var pageLines = [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || typeof it.str !== 'string') continue;
        line += it.str;
        if (it.hasEOL) {
          pageLines.push(line.trimEnd());
          line = '';
        } else if (it.str && !/\s$/.test(it.str)) {
          line += ' ';
        }
      }
      if (line.trim()) pageLines.push(line.trimEnd());
      var pageTxt = pageLines.join('\n').trim();
      if (pageTxt) pages.push(pageTxt);
    }
    return pages.join('\n\n');
  }

  function _extractSpreadsheetText(arrayBuffer) {
    if (!global.XLSX) {
      throw new Error(_t('aisCtxReadError', 'Could not read text from this file.'));
    }
    var wb = global.XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
    var sheets = Array.isArray(wb.SheetNames) ? wb.SheetNames : [];
    var parts = [];
    for (var i = 0; i < sheets.length; i++) {
      var sName = sheets[i];
      var csv = global.XLSX.utils.sheet_to_csv(wb.Sheets[sName]).trim();
      if (csv) {
        parts.push((sheets.length > 1 ? '[' + sName + ']\n' : '') + csv);
      }
    }
    return parts.join('\n\n');
  }

  function _looksBinary(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer, 0, Math.min(arrayBuffer.byteLength, 4096));
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) return true;
    }
    return false;
  }

  async function extractTextFromFile(file) {
    if (!file) return { ok: false, error: _t('aisCtxReadError', 'Could not read text from this file.') };
    var name = file.name || 'file';
    var ext = _getExt(name);
    var mime = String(file.type || '').toLowerCase();
    try {
      var raw = '';
      if (ext === '.pdf' || mime === 'application/pdf') {
        raw = await _extractPdfText(await file.arrayBuffer());
      } else if (ext === '.xlsx' || ext === '.xls' || ext === '.ods') {
        raw = _extractSpreadsheetText(await file.arrayBuffer());
      } else if (ext === '.html' || ext === '.htm' || mime === 'text/html') {
        raw = _htmlToPlainText(await file.text());
      } else if (TEXT_EXTS.indexOf(ext) !== -1 || mime.indexOf('text/') === 0 || mime === 'application/json') {
        raw = await file.text();
      } else {
        var buf = await file.arrayBuffer();
        if (_looksBinary(buf)) {
          return { ok: false, error: _t('aisCtxReadError', 'Could not read text from this file.') };
        }
        raw = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      }

      var capped = _capText(raw);
      if (!capped.text) {
        return { ok: false, error: _t('aisCtxEmptyFile', 'No readable text found in this file.') };
      }
      return {
        ok: true,
        name: name,
        text: capped.text,
        truncated: capped.truncated,
        maxChars: MAX_CONTEXT_CHARS
      };
    } catch (err) {
      return {
        ok: false,
        error: (err && err.message) ? err.message : _t('aisCtxReadError', 'Could not read text from this file.')
      };
    }
  }

  async function listAppDocuments() {
    var desktop = global.Desktop;
    if (!desktop) return [];
    var dList = null;
    try {
      if (typeof desktop.listByPath === 'function') {
        dList = await desktop.listByPath('docEditorDocs', '', { recursive: true, extensions: DOC_EXTS }).catch(function () { return null; });
      }
      if (!dList || !Array.isArray(dList.files)) {
        if (typeof desktop.listFiles === 'function') {
          dList = await desktop.listFiles('docEditorDocs', { extensions: DOC_EXTS }).catch(function () { return null; });
        }
      }
    } catch (_) {}

    var rawFiles = (dList && Array.isArray(dList.files)) ? dList.files : (Array.isArray(dList) ? dList : []);
    var docs = [];
    for (var i = 0; i < rawFiles.length; i++) {
      var f = rawFiles[i];
      var relPath = typeof f === 'string' ? f : (f.relativePath || f.filename || f.name || '');
      var fname = typeof f === 'string' ? f.split(/[\\/]/).pop() : (f.filename || f.name || relPath.split(/[\\/]/).pop());
      if (!relPath || !fname || /\.(v\d{8}-\d{6}|tmp|bak)\./i.test(fname)) continue;
      var normRel = relPath.replace(/\\/g, '/');
      var slashIdx = normRel.lastIndexOf('/');
      var folder = slashIdx > 0 ? normRel.slice(0, slashIdx) : '';
      docs.push({
        name: fname,
        relPath: normRel,
        folder: folder,
        ext: _getExt(fname).replace('.', '') || 'md'
      });
    }
    docs.sort(function (a, b) {
      return a.relPath.localeCompare(b.relPath);
    });
    return docs;
  }

  async function readAppDocument(doc) {
    if (!doc || !global.Desktop) {
      return { ok: false, error: _t('aisCtxReadError', 'Could not read text from this file.') };
    }
    try {
      var res = null;
      if (typeof global.Desktop.readByPath === 'function') {
        res = await global.Desktop.readByPath('docEditorDocs', doc.relPath);
      } else if (typeof global.Desktop.readText === 'function') {
        res = await global.Desktop.readText('docEditorDocs', doc.name);
      }
      var content = (res && typeof res.content === 'string') ? res.content : (typeof res === 'string' ? res : '');
      if (!content && res && res.ok === false) {
        return { ok: false, error: res.error || _t('aisCtxReadError', 'Could not read text from this file.') };
      }
      var raw = (doc.ext === 'html' || doc.ext === 'htm') ? _htmlToPlainText(content) : content;
      var capped = _capText(raw);
      if (!capped.text) {
        return { ok: false, error: _t('aisCtxEmptyFile', 'No readable text found in this file.') };
      }
      return {
        ok: true,
        name: doc.name,
        text: capped.text,
        truncated: capped.truncated,
        maxChars: MAX_CONTEXT_CHARS
      };
    } catch (err) {
      return {
        ok: false,
        error: (err && err.message) ? err.message : _t('aisCtxReadError', 'Could not read text from this file.')
      };
    }
  }

  function _closeModal() {
    var existing = document.getElementById('ais-doc-picker-modal');
    if (existing) existing.remove();
  }

  async function openAppDocPickerModal(options) {
    var onSelect = options && typeof options.onSelect === 'function' ? options.onSelect : null;
    _closeModal();

    var backdrop = document.createElement('div');
    backdrop.id = 'ais-doc-picker-modal';
    backdrop.className = 'ais-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    var box = document.createElement('div');
    box.className = 'ais-modal-box';

    var head = document.createElement('div');
    head.className = 'ais-modal-head';
    var titleWrap = document.createElement('span');
    titleWrap.style.cssText = 'display:inline-flex;align-items:center;gap:8px;';
    var titleIcon = document.createElement('img');
    titleIcon.src = '../assets/icons/document-editor.svg';
    titleIcon.width = 16;
    titleIcon.height = 16;
    titleIcon.alt = '';
    var titleSpan = document.createElement('span');
    titleSpan.textContent = _t('aisDocPickerTitle', 'Select App Document');
    titleWrap.appendChild(titleIcon);
    titleWrap.appendChild(titleSpan);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ais-mini-btn';
    closeBtn.setAttribute('aria-label', _t('aisCancelBtn', 'Cancel'));
    var closeImg = document.createElement('img');
    closeImg.src = '../assets/icons/close.svg';
    closeImg.width = 12;
    closeImg.height = 12;
    closeImg.alt = '';
    closeBtn.appendChild(closeImg);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'ais-modal-body';

    var searchWrap = document.createElement('div');
    searchWrap.className = 'ais-doc-search-wrap';
    var searchIcon = document.createElement('img');
    searchIcon.src = '../assets/icons/search.svg';
    searchIcon.width = 14;
    searchIcon.height = 14;
    searchIcon.alt = '';
    var searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'ais-input';
    searchInput.placeholder = _t('aisDocPickerSearch', 'Filter documents…');
    searchWrap.appendChild(searchIcon);
    searchWrap.appendChild(searchInput);

    var listEl = document.createElement('div');
    listEl.className = 'ais-doc-picker-list';

    body.appendChild(searchWrap);
    body.appendChild(listEl);
    box.appendChild(head);
    box.appendChild(body);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onKeyDown);
        _closeModal();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    closeBtn.addEventListener('click', function () {
      document.removeEventListener('keydown', onKeyDown);
      _closeModal();
    });
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) {
        document.removeEventListener('keydown', onKeyDown);
        _closeModal();
      }
    });

    var docs = await listAppDocuments();

    function renderList(filter) {
      listEl.textContent = '';
      var q = String(filter || '').trim().toLowerCase();
      var filtered = q ? docs.filter(function (d) {
        return d.relPath.toLowerCase().indexOf(q) !== -1;
      }) : docs;
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'ais-doc-picker-empty';
        empty.textContent = _t('aisDocPickerEmpty', 'No saved Document Editor files found.');
        listEl.appendChild(empty);
        return;
      }
      filtered.forEach(function (doc) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ais-doc-item';

        var left = document.createElement('span');
        left.className = 'ais-doc-item-name';
        left.textContent = doc.name;
        if (doc.folder) {
          var folderSpan = document.createElement('span');
          folderSpan.className = 'ais-doc-item-folder';
          folderSpan.textContent = doc.folder;
          left.appendChild(folderSpan);
        }

        var badge = document.createElement('span');
        badge.className = 'ais-preset-meta';
        badge.textContent = doc.ext.toUpperCase();

        btn.appendChild(left);
        btn.appendChild(badge);
        btn.addEventListener('click', async function () {
          btn.disabled = true;
          var res = await readAppDocument(doc);
          btn.disabled = false;
          if (!res.ok) {
            if (typeof global.showToast === 'function') global.showToast(res.error, true);
            return;
          }
          document.removeEventListener('keydown', onKeyDown);
          _closeModal();
          if (onSelect) onSelect(res);
        });
        listEl.appendChild(btn);
      });
    }

    renderList('');
    searchInput.addEventListener('input', function () {
      renderList(searchInput.value);
    });
    searchInput.focus();
  }

  global.AiStudioContext = {
    extractTextFromFile: extractTextFromFile,
    listAppDocuments: listAppDocuments,
    readAppDocument: readAppDocument,
    openAppDocPickerModal: openAppDocPickerModal
  };
})(typeof window !== 'undefined' ? window : this);
