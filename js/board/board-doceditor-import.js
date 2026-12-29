/* Board — Document Editor Picker for Import Text Modal */
(function (global) {
  'use strict';

  const IGNORED_DIRS = new Set([
    'history', 'node_modules', '.git', 'trash', 'backups', '.cache', '.system_generated'
  ]);
  const DOC_EXTENSIONS = ['.md', '.markdown', '.txt', '.html', '.htm'];

  let _currentPath = '';
  let _activeTarget = 'docEditorDocs';
  let _rawItems = [];
  let _recursiveCache = new Map();
  let _recursivePending = null;
  let _searchSeq = 0;
  let _filterText = '';
  let _loading = false;

  function _t(key, fallback) {
    if (typeof i18n !== 'undefined' && typeof i18n.t === 'function') {
      const val = i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _isElectron() {
    return !!(
      global.Desktop &&
      typeof Desktop.isElectron === 'function' &&
      Desktop.isElectron() &&
      typeof Desktop.listByPath === 'function' &&
      typeof Desktop.readByPath === 'function'
    );
  }

  function _setStatus(msg, isError) {
    const el = document.getElementById('ta-imp-doc-status');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-error', !!isError);
    el.style.display = msg ? '' : 'none';
  }

  function _updateBreadcrumbs() {
    const wrap = document.getElementById('ta-imp-doc-breadcrumbs');
    if (!wrap) return;
    wrap.textContent = '';

    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'ta-imp-doc-crumb';
    rootBtn.textContent = _t('taImpDocRootFolder', 'Documents');
    rootBtn.dataset.docPath = '';
    wrap.appendChild(rootBtn);

    if (_currentPath) {
      const parts = _currentPath.split('/').filter(Boolean);
      let acc = '';
      parts.forEach(part => {
        acc = acc ? (acc + '/' + part) : part;
        const sep = document.createElement('span');
        sep.className = 'ta-imp-doc-crumb-sep';
        sep.textContent = '/';
        wrap.appendChild(sep);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ta-imp-doc-crumb';
        btn.textContent = part;
        btn.dataset.docPath = acc;
        wrap.appendChild(btn);
      });
    }

    const upBtn = document.getElementById('ta-imp-doc-up-btn');
    if (upBtn) upBtn.disabled = !_currentPath;
  }

  function _isIgnoredPath(relPath) {
    const parts = String(relPath || '').replace(/\\/g, '/').split('/').filter(Boolean);
    return parts.some(function (seg) {
      return seg.startsWith('.') || IGNORED_DIRS.has(seg.toLowerCase());
    });
  }

  function _normalizeRelFromEntry(item, basePath) {
    const rawRel = (typeof item !== 'string' && item.relativePath)
      ? String(item.relativePath).replace(/\\/g, '/').replace(/^\/+/, '')
      : '';
    if (rawRel) {
      if (_activeTarget === 'user' && rawRel.toLowerCase().startsWith('doceditor/')) {
        return rawRel.slice('doceditor/'.length);
      }
      return rawRel;
    }
    const name = typeof item === 'string' ? item : (item.filename || item.name || '');
    if (!name) return '';
    return basePath ? (basePath + '/' + name) : name;
  }

  async function _ensureRecursiveItems() {
    const cacheKey = _activeTarget + '::' + _currentPath;
    if (_recursiveCache.has(cacheKey)) {
      return _recursiveCache.get(cacheKey);
    }

    const reqSeq = ++_searchSeq;
    _recursivePending = cacheKey;
    try {
      const target = _activeTarget === 'user' ? 'user' : 'docEditorDocs';
      const listPath = target === 'user'
        ? (_currentPath ? ('doceditor/' + _currentPath) : 'doceditor')
        : _currentPath;

      const res = await Desktop.listByPath(target, listPath, {
        extensions: DOC_EXTENSIONS,
        recursive: true,
        includeDirectories: false
      });
      const files = (res && Array.isArray(res.files)) ? res.files : (Array.isArray(res) ? res : []);
      const normalized = [];
      const seen = new Set();

      files.forEach(function (item) {
        if (!item) return;
        const isDir = !!(item.isDirectory || (typeof item !== 'string' && item.type === 'directory'));
        if (isDir) return;

        let rel = _normalizeRelFromEntry(item, _currentPath);
        if (!rel || _isIgnoredPath(rel)) return;
        const fileName = rel.split('/').pop() || '';
        if (!fileName || fileName.startsWith('.')) return;
        if (/\.(v\d{8}-\d{6}|tmp|bak)\./i.test(fileName)) return;

        if (_currentPath && !rel.startsWith(_currentPath + '/') && rel.indexOf('/') === -1) {
          rel = _currentPath + '/' + rel;
        }
        if (seen.has(rel)) return;
        seen.add(rel);

        const parts = rel.split('/');
        parts.pop();
        normalized.push({
          relPath: rel,
          fileName: fileName,
          folder: parts.join('/')
        });
      });

      normalized.sort(function (a, b) {
        return a.relPath.localeCompare(b.relPath, undefined, { sensitivity: 'base' });
      });
      _recursiveCache.set(cacheKey, normalized);
      return normalized;
    } catch (err) {
      console.warn('[Board] Recursive document search failed:', err);
      return [];
    } finally {
      if (_searchSeq === reqSeq) _recursivePending = null;
    }
  }

  function _appendDocRow(frag, fullRel, fileName, folderLabel) {
    const extMatch = fileName.match(/\.([^.]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const cleanTitle = fileName.replace(/\.(md|markdown|txt|html?)$/i, '');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ta-imp-doc-row ta-imp-doc-row-file';
    btn.dataset.action = 'file';
    btn.dataset.relPath = fullRel;
    btn.dataset.title = cleanTitle;
    btn.dataset.fileName = fileName;

    const icon = document.createElement('img');
    icon.src = '../assets/icons/document-editor.svg';
    icon.className = 'ta-imp-doc-row-icon';
    icon.alt = '';
    btn.appendChild(icon);

    const textWrap = document.createElement('span');
    textWrap.className = 'ta-imp-doc-row-text';

    const label = document.createElement('span');
    label.className = 'ta-imp-doc-row-name';
    label.textContent = cleanTitle;
    textWrap.appendChild(label);

    if (folderLabel) {
      const pathSpan = document.createElement('span');
      pathSpan.className = 'ta-imp-doc-row-path';
      pathSpan.textContent = folderLabel;
      textWrap.appendChild(pathSpan);
    }

    btn.appendChild(textWrap);

    if (ext) {
      const badge = document.createElement('span');
      badge.className = 'ta-imp-doc-row-ext';
      badge.textContent = '.' + ext;
      btn.appendChild(badge);
    }

    frag.appendChild(btn);
  }

  function _renderRecursiveResults(listEl, items, filter) {
    const matches = items.filter(function (doc) {
      return doc.fileName.toLowerCase().includes(filter) ||
        doc.folder.toLowerCase().includes(filter) ||
        doc.relPath.toLowerCase().includes(filter);
    });

    if (!matches.length) {
      listEl.innerHTML = '<div class="ta-imp-doc-empty">' +
        _esc(_t('taImpDocEmpty', 'No documents found in this folder.')) +
        '</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    matches.forEach(function (doc) {
      _appendDocRow(frag, doc.relPath, doc.fileName, doc.folder);
    });
    listEl.replaceChildren(frag);
  }

  function _renderList() {
    const listEl = document.getElementById('ta-imp-doc-list');
    if (!listEl) return;

    _updateBreadcrumbs();

    if (!_isElectron()) {
      listEl.innerHTML = '<div class="ta-imp-doc-empty">' +
        _esc(_t('taImpDocElectronOnly', 'Document Editor documents are available in the desktop app.')) +
        '</div>';
      return;
    }

    const filter = _filterText.toLowerCase().trim();
    if (filter) {
      const cacheKey = _activeTarget + '::' + _currentPath;
      if (_recursiveCache.has(cacheKey)) {
        _renderRecursiveResults(listEl, _recursiveCache.get(cacheKey), filter);
        return;
      }

      listEl.innerHTML = '<div class="ta-imp-doc-empty">' +
        _esc(_t('taImpDocLoading', 'Loading documents…')) +
        '</div>';

      const activeFilter = filter;
      const activeKey = cacheKey;
      _ensureRecursiveItems().then(function (items) {
        const currentFilter = _filterText.toLowerCase().trim();
        const currentKey = _activeTarget + '::' + _currentPath;
        if (currentFilter !== activeFilter || currentKey !== activeKey) return;
        const targetList = document.getElementById('ta-imp-doc-list');
        if (targetList) _renderRecursiveResults(targetList, items, currentFilter);
      });
      return;
    }

    const dirs = [];
    const docs = [];

    (_rawItems || []).forEach(item => {
      if (!item) return;
      const name = typeof item === 'string' ? item : (item.filename || item.name || '');
      if (!name || name.startsWith('.')) return;

      const isDir = !!(item.isDirectory || (typeof item !== 'string' && item.type === 'directory'));
      if (isDir) {
        if (IGNORED_DIRS.has(name.toLowerCase())) return;
        dirs.push({ name: name });
      } else {
        if (/\.(v\d{8}-\d{6}|tmp|bak)\./i.test(name)) return;
        docs.push({ name: name });
      }
    });

    dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    docs.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    if (!dirs.length && !docs.length) {
      listEl.innerHTML = '<div class="ta-imp-doc-empty">' +
        _esc(_t('taImpDocEmpty', 'No documents found in this folder.')) +
        '</div>';
      return;
    }

    const frag = document.createDocumentFragment();

    dirs.forEach(dir => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ta-imp-doc-row ta-imp-doc-row-folder';
      btn.dataset.action = 'folder';
      btn.dataset.name = dir.name;

      const icon = document.createElement('img');
      icon.src = '../assets/icons/folder.svg';
      icon.className = 'ta-imp-doc-row-icon';
      icon.alt = '';
      btn.appendChild(icon);

      const label = document.createElement('span');
      label.className = 'ta-imp-doc-row-name';
      label.textContent = dir.name;
      btn.appendChild(label);

      const badge = document.createElement('span');
      badge.className = 'ta-imp-doc-row-ext';
      badge.textContent = _t('taImpDocFolderBadge', 'Folder');
      btn.appendChild(badge);

      frag.appendChild(btn);
    });

    docs.forEach(doc => {
      const fullRel = _currentPath ? (_currentPath + '/' + doc.name) : doc.name;
      _appendDocRow(frag, fullRel, doc.name, '');
    });

    listEl.replaceChildren(frag);
  }

  async function _loadFolder(subPath) {
    _currentPath = String(subPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    _setStatus('', false);

    if (!_isElectron()) {
      _rawItems = [];
      _renderList();
      return;
    }

    const listEl = document.getElementById('ta-imp-doc-list');
    if (listEl) {
      listEl.innerHTML = '<div class="ta-imp-doc-empty">' +
        _esc(_t('taImpDocLoading', 'Loading documents…')) +
        '</div>';
    }

    _loading = true;
    try {
      let target = 'docEditorDocs';
      let res = await Desktop.listByPath(target, _currentPath, {
        extensions: DOC_EXTENSIONS,
        recursive: false,
        includeDirectories: true
      });
      let files = (res && Array.isArray(res.files)) ? res.files : (Array.isArray(res) ? res : []);

      if (files.length === 0 && (_activeTarget === 'user' || !_currentPath)) {
        const fbPath = _currentPath ? ('doceditor/' + _currentPath) : 'doceditor';
        const fb = await Desktop.listByPath('user', fbPath, {
          extensions: DOC_EXTENSIONS,
          recursive: false,
          includeDirectories: true
        });
        const fbFiles = (fb && Array.isArray(fb.files)) ? fb.files : (Array.isArray(fb) ? fb : []);
        if (fbFiles.length > 0) {
          target = 'user';
          files = fbFiles;
        }
      }

      _activeTarget = target;
      _rawItems = files;
    } catch (err) {
      console.warn('[Board] Could not list Document Editor files for import:', err);
      _rawItems = [];
      _setStatus(_t('taImpDocLoadError', 'Could not load Document Editor documents.'), true);
    } finally {
      _loading = false;
      _renderList();
    }
  }

  async function _selectDocument(relPath, title, fileName) {
    if (!relPath || _loading) return;
    if (!_isElectron()) return;

    const cleanRel = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
    const ta = document.getElementById('ta-imp-text');
    const titleEl = document.getElementById('ta-imp-title');
    const shortcutSelect = document.getElementById('ta-imp-book-shortcut');
    const fileInput = document.getElementById('ta-imp-file-input');

    _setStatus(_t('taImpDocLoading', 'Loading documents…'), false);
    if (shortcutSelect) shortcutSelect.value = '';
    if (fileInput) fileInput.value = '';
    if (ta) ta.value = _t('taImpDocLoading', 'Loading documents…');
    if (titleEl) titleEl.textContent = ' ' + (title || fileName || '');

    try {
      const target = _activeTarget === 'user' ? 'user' : 'docEditorDocs';
      const readPath = target === 'user' ? ('doceditor/' + cleanRel) : cleanRel;
      let res = await Desktop.readByPath(target, readPath, { encoding: 'utf8' });

      if ((!res || !res.ok || typeof res.content !== 'string') && target === 'docEditorDocs') {
        res = await Desktop.readByPath('user', 'doceditor/' + cleanRel, { encoding: 'utf8' });
      }

      if (!res || !res.ok || typeof res.content !== 'string') {
        throw new Error((res && res.error) ? res.error : _t('taImpDocReadError', 'Could not read document.'));
      }

      let content = res.content;
      if (/\.(html?)$/i.test(fileName || cleanRel) && typeof global.taImportHtmlToText === 'function') {
        content = global.taImportHtmlToText(content);
      }

      if (typeof global.taImportApplyText === 'function') {
        global.taImportApplyText(content, title || fileName || cleanRel, {
          bookId: 'doceditor:' + cleanRel
        });
      }

      taImportDocClose();
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err);
      console.warn('[Board] Could not load Document Editor document:', err);
      _setStatus(_t('taImpDocReadError', 'Could not read document.') + ' ' + msg, true);
      if (ta) ta.value = _t('taImpDocReadError', 'Could not read document.') + ' ' + msg;
    }
  }

  function taImportDocOpen() {
    const panel = document.getElementById('ta-imp-doc-panel');
    if (!panel) return;
    panel.hidden = false;
    panel.classList.add('is-open');

    const btn = document.getElementById('ta-imp-doceditor-btn');
    if (btn) btn.setAttribute('aria-expanded', 'true');

    const searchEl = document.getElementById('ta-imp-doc-search');
    if (searchEl) {
      searchEl.value = '';
      _filterText = '';
    }

    _recursiveCache.clear();
    _recursivePending = null;

    _loadFolder(_currentPath);
    if (searchEl) searchEl.focus();
  }

  function taImportDocClose() {
    const panel = document.getElementById('ta-imp-doc-panel');
    if (!panel) return;
    panel.hidden = true;
    panel.classList.remove('is-open');

    const btn = document.getElementById('ta-imp-doceditor-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    _setStatus('', false);
  }

  function taImportDocToggle() {
    const panel = document.getElementById('ta-imp-doc-panel');
    if (!panel) return;
    if (panel.hidden || !panel.classList.contains('is-open')) {
      taImportDocOpen();
    } else {
      taImportDocClose();
    }
  }

  function _bindEvents() {
    const openBtn = document.getElementById('ta-imp-doceditor-btn');
    if (openBtn && !openBtn._docImpBound) {
      openBtn._docImpBound = true;
      openBtn.addEventListener('click', taImportDocToggle);
    }

    const closeBtn = document.getElementById('ta-imp-doc-close-btn');
    if (closeBtn && !closeBtn._docImpBound) {
      closeBtn._docImpBound = true;
      closeBtn.addEventListener('click', taImportDocClose);
    }

    const upBtn = document.getElementById('ta-imp-doc-up-btn');
    if (upBtn && !upBtn._docImpBound) {
      upBtn._docImpBound = true;
      upBtn.addEventListener('click', function () {
        if (!_currentPath) return;
        const parts = _currentPath.split('/').filter(Boolean);
        parts.pop();
        _loadFolder(parts.join('/'));
      });
    }

    const searchEl = document.getElementById('ta-imp-doc-search');
    if (searchEl && !searchEl._docImpBound) {
      searchEl._docImpBound = true;
      let rafId = 0;
      searchEl.addEventListener('input', function () {
        _filterText = this.value || '';
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function () {
          rafId = 0;
          _renderList();
        });
      });
    }

    const breadcrumbsEl = document.getElementById('ta-imp-doc-breadcrumbs');
    if (breadcrumbsEl && !breadcrumbsEl._docImpBound) {
      breadcrumbsEl._docImpBound = true;
      breadcrumbsEl.addEventListener('click', function (e) {
        const crumb = e.target.closest('.ta-imp-doc-crumb');
        if (!crumb) return;
        _loadFolder(crumb.dataset.docPath || '');
      });
    }

    const listEl = document.getElementById('ta-imp-doc-list');
    if (listEl && !listEl._docImpBound) {
      listEl._docImpBound = true;
      listEl.addEventListener('click', function (e) {
        const row = e.target.closest('.ta-imp-doc-row');
        if (!row) return;
        if (row.dataset.action === 'folder') {
          const next = _currentPath ? (_currentPath + '/' + row.dataset.name) : row.dataset.name;
          _loadFolder(next);
        } else if (row.dataset.action === 'file') {
          _selectDocument(row.dataset.relPath, row.dataset.title, row.dataset.fileName);
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _bindEvents);
  } else {
    _bindEvents();
  }

  global.taImportDocOpen = taImportDocOpen;
  global.taImportDocClose = taImportDocClose;
  global.taImportDocToggle = taImportDocToggle;
})(window);
