(function (root) {
  'use strict';

  var BOOK_EXTS = ['.epub', '.mobi', '.docx', '.odt', '.pdf', '.html', '.htm', '.xhtml', '.txt', '.md'];

  var _state = {
    files: [], // [{ relPath, name, folder, ext, size }]
    folders: [],
    expandedFolders: {},
    activeFolder: '',
    search: '',
    loading: false
  };

  function tr(key, fallback, vars) {
    var out = fallback !== undefined ? fallback : key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) out = v;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  async function fetchBookEntries() {
    if (!root.Desktop || typeof root.Desktop.isElectron !== 'function' || !root.Desktop.isElectron()) {
      return [];
    }
    var res = (typeof root.Desktop.listByPath === 'function')
      ? await root.Desktop.listByPath('customBooks', '', {
          extensions: BOOK_EXTS,
          recursive: true,
          includeDirectories: true
        })
      : await root.Desktop.listFiles('customBooks', { extensions: BOOK_EXTS });

    var raw = res && res.ok && Array.isArray(res.files) ? res.files : [];
    var out = [];
    raw.forEach(function (f) {
      if (!f || f.isDirectory) return;
      var relPath = String(f.relativePath || f.filename || f.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!relPath) return;
      var parts = relPath.split('/');
      var name = parts.pop();
      var folder = parts.join('/');
      var dotIdx = name.lastIndexOf('.');
      var ext = dotIdx !== -1 ? name.slice(dotIdx).toLowerCase() : '';
      out.push({
        relPath: relPath,
        name: name,
        folder: folder,
        ext: ext,
        size: Number(f.size) || 0
      });
    });

    out.sort(function (a, b) {
      if (a.folder !== b.folder) {
        if (!a.folder) return -1;
        if (!b.folder) return 1;
        return a.folder.localeCompare(b.folder);
      }
      return a.name.localeCompare(b.name);
    });
    return out;
  }

  async function countBooks() {
    try {
      var list = await fetchBookEntries();
      return list.length;
    } catch (_) {
      return 0;
    }
  }

  function setStandardViewsVisible(visible) {
    var ids = ['pills-row', 'filter-bar', 'table-wrap'];
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !visible);
    });
    var actionsRow = document.getElementById('actions-row');
    if (actionsRow) actionsRow.classList.toggle('hidden', !visible);
    var density = document.getElementById('mdb-density-toggle');
    if (density) density.classList.add('hidden');
    var pag = document.getElementById('pagination');
    if (pag) pag.classList.add('hidden');
  }

  function getFilteredFiles() {
    var q = _state.search.trim().toLowerCase();
    var folder = _state.activeFolder;
    return _state.files.filter(function (f) {
      if (folder === '/') {
        if (f.folder !== '') return false;
      } else if (folder) {
        if (f.folder !== folder && f.folder.indexOf(folder + '/') !== 0) return false;
      }
      if (q) {
        var hay = (f.name + ' ' + f.folder + ' ' + f.ext).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderPanelShell() {
    var panel = document.getElementById('books-library-panel');
    if (!panel) return;
    if (panel.dataset.shellReady === '1') return;
    panel.dataset.shellReady = '1';

    panel.innerHTML =
      '<div class="books-toolbar">' +
        '<div class="books-toolbar-left">' +
          '<div class="books-search-wrap" data-i18n-help="hhMdbBooksSearch" data-hover-help="' + esc(tr('hhMdbBooksSearch', 'Filter books and chapter files by name, folder, or extension.')) + '">' +
            '<img src="../assets/icons/search.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '<input type="text" id="books-search-input" class="books-search-input" placeholder="' + esc(tr('mdbBooksSearchPh', 'Search books & chapters…')) + '" />' +
          '</div>' +
          '<select id="books-folder-select" class="books-folder-select" data-i18n-help="hhMdbBooksFolder" data-hover-help="' + esc(tr('hhMdbBooksFolder', 'Filter the list to a specific book subfolder.')) + '"></select>' +
        '</div>' +
        '<div class="books-toolbar-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" id="books-import-btn" data-i18n-help="hhMdbBooksImport" data-hover-help="' + esc(tr('hhMdbBooksImport', 'Open the Import Tool to copy EPUB, PDF, Markdown, or text files into user/custom-data/books.')) + '">' +
            '<img src="../assets/icons/import.svg" class="btn-icon btn-icon-xs" alt="" /> ' +
            '<span>' + esc(tr('mdbBooksBtnImport', 'Import Books')) + '</span>' +
          '</button>' +
          '<button type="button" class="btn btn-primary btn-sm" id="books-split-local-btn" data-i18n-help="hhMdbBooksSplitLocal" data-hover-help="' + esc(tr('hhMdbBooksSplitLocal', 'Open an EPUB file from your computer in the Chapter Creator wizard.')) + '">' +
            '<img src="../assets/icons/split.svg" class="btn-icon btn-icon-xs" alt="" /> ' +
            '<span>' + esc(tr('mdbBooksBtnSplitEpub', 'Create EPUB Chapters…')) + '</span>' +
          '</button>' +
          '<input type="file" id="books-local-epub-input" accept=".epub" class="hidden" />' +
          '<button type="button" class="btn btn-secondary btn-sm" id="books-refresh-btn" data-i18n-help="hhMdbBooksRefresh" data-hover-help="' + esc(tr('hhMdbBooksRefresh', 'Reload the list of books from user/custom-data/books.')) + '">' +
            '<img src="../assets/icons/refresh.svg" class="btn-icon btn-icon-xs" alt="" />' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div id="books-list-wrap" class="books-list-wrap"></div>';

    var searchEl = document.getElementById('books-search-input');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        _state.search = searchEl.value || '';
        renderRows();
      });
    }

    var folderSel = document.getElementById('books-folder-select');
    if (folderSel) {
      folderSel.addEventListener('change', function () {
        _state.activeFolder = folderSel.value;
        renderRows();
      });
    }

    var importBtn = document.getElementById('books-import-btn');
    if (importBtn) {
      importBtn.addEventListener('click', function () {
        var page = 'import-tool.html?dest=books';
        if (root.Desktop && typeof root.Desktop.openTool === 'function') {
          root.Desktop.openTool(page);
        } else {
          window.location.href = page;
        }
      });
    }

    var splitLocalBtn = document.getElementById('books-split-local-btn');
    var localEpubInput = document.getElementById('books-local-epub-input');
    if (splitLocalBtn && localEpubInput) {
      splitLocalBtn.addEventListener('click', function () {
        localEpubInput.value = '';
        localEpubInput.click();
      });
      localEpubInput.addEventListener('change', async function () {
        var file = localEpubInput.files && localEpubInput.files[0];
        if (!file || !root.MdbEpubChapterCreator) return;
        var ab = await file.arrayBuffer();
        await root.MdbEpubChapterCreator.openWithBuffer(ab, file.name, '', async function (newFolder) {
          await refresh(newFolder);
        });
      });
    }

    var refreshBtn = document.getElementById('books-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () { refresh(); });
    }

    var listWrap = document.getElementById('books-list-wrap');
    if (listWrap) {
      listWrap.addEventListener('click', handleListClick);
      listWrap.addEventListener('contextmenu', handleListContextMenu);
      listWrap.addEventListener('scroll', closeContextMenu);
    }
    document.addEventListener('click', function (e) {
      var menu = document.getElementById('books-ctx-menu');
      if (menu && !menu.contains(e.target)) closeContextMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeContextMenu();
    });
    window.addEventListener('blur', closeContextMenu);
  }

  function renderFolderOptions() {
    var sel = document.getElementById('books-folder-select');
    if (!sel) return;
    var prev = _state.activeFolder;
    var html = '<option value="">' + esc(tr('mdbBooksAllFolders', 'All Folders')) + '</option>';
    html += '<option value="/">' + esc(tr('mdbBooksRootFolder', '/ (Root)')) + '</option>';
    _state.folders.forEach(function (f) {
      html += '<option value="' + esc(f) + '">' + esc(f) + '</option>';
    });
    sel.innerHTML = html;
    if (prev && (_state.folders.indexOf(prev) !== -1 || prev === '/')) {
      sel.value = prev;
    } else {
      sel.value = '';
      _state.activeFolder = '';
    }
  }

  function renderRows() {
    var wrap = document.getElementById('books-list-wrap');
    if (!wrap) return;

    var recCount = document.getElementById('rec-count');
    var filtered = getFilteredFiles();
    if (recCount) {
      recCount.textContent = tr('mdbBooksFileCount', '{count} files', { count: filtered.length });
    }

    if (_state.loading) {
      wrap.innerHTML = '<div class="center-msg"><span class="ld-inline"><span class="ld"></span>' + esc(tr('mdbLoading', 'Loading…')) + '</span></div>';
      return;
    }

    if (!filtered.length) {
      wrap.innerHTML =
        '<div class="books-empty-card">' +
          '<img src="../assets/icons/library.svg" class="books-empty-icon" alt="" />' +
          '<div class="books-empty-title">' + esc(tr('mdbBooksEmptyTitle', 'No books or chapters found')) + '</div>' +
          '<div class="books-empty-desc">' + esc(tr('mdbBooksEmptyDesc', 'Import EPUB, PDF, Markdown, or text files into user/custom-data/books, or split an EPUB into chapter .md files.')) + '</div>' +
        '</div>';
      return;
    }

    function buildFileRowHtml(f, isChild, isVisible) {
      var isEpub = f.ext === '.epub';
      var badgeCls = isEpub ? 'badge-epub' : (f.ext === '.md' ? 'badge-md' : 'badge-other');
      var folderHtml = isChild
        ? '<span class="books-child-indent"></span>'
        : '<span class="books-folder-root">/</span>';
      var rowCls = isChild ? ('books-child-row' + (isVisible ? '' : ' hidden')) : '';
      var folderAttr = isChild ? (' data-parent-folder="' + esc(f.folder) + '"') : '';

      return (
        '<tr class="' + rowCls + '" data-book-path="' + esc(f.relPath) + '"' + folderAttr + '>' +
          '<td class="books-col-folder">' + folderHtml + '</td>' +
          '<td class="books-col-name">' +
            '<img src="../assets/icons/' + (f.ext === '.md' ? 'file-text.svg' : 'book.svg') + '" class="btn-icon btn-icon-xs" alt="" /> ' +
            '<span class="books-file-name">' + esc(f.name) + '</span>' +
          '</td>' +
          '<td class="books-col-fmt"><span class="books-ext-badge ' + badgeCls + '">' + esc(f.ext.replace('.', '').toUpperCase()) + '</span>' +
            (isEpub ? ' <span class="books-dr-badge hidden" data-dr-badge-path="' + esc(f.relPath) + '" title="' + esc(tr('mdbBooksDrBadgeTitle', 'Contains embedded Distant Reading YAML')) + '">DR</span>' : '') +
          '</td>' +
          '<td class="books-col-size">' + esc(formatBytes(f.size)) + '</td>' +
          '<td class="books-col-actions">' +
            (isEpub
              ? '<button type="button" class="btn btn-secondary btn-xs" data-book-act="distant-reading" data-book-path="' + esc(f.relPath) + '" data-hover-help="' + esc(tr('hhMdbBooksRowDr', 'Open Distant Reading analysis for this EPUB and save results as YAML inside the book.')) + '">' +
                  '<img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" /> ' +
                  '<span>' + esc(tr('mdbBooksBtnDistantReading', 'Distant Reading')) + '</span>' +
                '</button>' +
                '<button type="button" class="btn btn-primary btn-xs" data-book-act="chapters" data-book-path="' + esc(f.relPath) + '" data-hover-help="' + esc(tr('hhMdbBooksRowChapters', 'Open the Chapter Creator wizard for this EPUB.')) + '">' +
                  '<img src="../assets/icons/split.svg" class="btn-icon btn-icon-xs" alt="" /> ' +
                  '<span>' + esc(tr('mdbBooksBtnChapters', 'Create Chapters')) + '</span>' +
                '</button>'
              : '') +
            '<button type="button" class="btn btn-secondary btn-xs" data-book-act="open" data-book-path="' + esc(f.relPath) + '" data-hover-help="' + esc(tr('hhMdbBooksRowOpen', 'Open this file in the Viewer or Document Editor.')) + '">' +
              '<img src="../assets/icons/' + (f.ext === '.md' ? 'document-editor.svg' : 'viewer.svg') + '" class="btn-icon btn-icon-xs" alt="" /> ' +
              '<span>' + esc(tr('mdbBooksBtnOpen', 'Open')) + '</span>' +
            '</button>' +
            '<button type="button" class="btn btn-danger btn-xs" data-book-act="delete" data-book-path="' + esc(f.relPath) + '" data-hover-help="' + esc(tr('hhMdbBooksRowDelete', 'Delete this file from custom-data/books.')) + '">' +
              '<img src="../assets/icons/delete.svg" class="btn-icon btn-icon-xs" alt="" />' +
            '</button>' +
          '</td>' +
        '</tr>'
      );
    }

    var rootFiles = [];
    var folderGroups = {};
    var folderOrder = [];
    filtered.forEach(function (f) {
      if (!f.folder) {
        rootFiles.push(f);
      } else {
        if (!folderGroups[f.folder]) {
          folderGroups[f.folder] = [];
          folderOrder.push(f.folder);
        }
        folderGroups[f.folder].push(f);
      }
    });

    var autoExpand = Boolean(_state.search.trim()) || Boolean(_state.activeFolder && _state.activeFolder !== '/');
    var rowsParts = [];

    rootFiles.forEach(function (f) {
      rowsParts.push(buildFileRowHtml(f, false, true));
    });

    folderOrder.forEach(function (folderName) {
      var items = folderGroups[folderName];
      var isExpanded = autoExpand || Boolean(_state.expandedFolders[folderName]);
      var totalSize = items.reduce(function (acc, it) { return acc + (Number(it.size) || 0); }, 0);
      var countLabel = tr('mdbBooksFileCount', '{count} files', { count: items.length });

      rowsParts.push(
        '<tr class="books-group-row' + (isExpanded ? '' : ' collapsed') + '" data-book-folder="' + esc(folderName) + '">' +
          '<td class="books-col-folder" colspan="2">' +
            '<img src="../assets/icons/chevron-down.svg" class="books-group-chevron" alt="" /> ' +
            '<img src="../assets/icons/' + (isExpanded ? 'folder-open.svg' : 'folder.svg') + '" class="btn-icon btn-icon-xs" alt="" /> ' +
            '<span class="books-folder-name">' + esc(folderName) + '</span> ' +
            '<span class="books-folder-count">' + esc(countLabel) + '</span>' +
          '</td>' +
          '<td class="books-col-fmt"><span class="books-ext-badge badge-md">DIR</span></td>' +
          '<td class="books-col-size">' + esc(formatBytes(totalSize)) + '</td>' +
          '<td class="books-col-actions"></td>' +
        '</tr>'
      );

      items.forEach(function (f) {
        rowsParts.push(buildFileRowHtml(f, true, isExpanded));
      });
    });

    var rowsHtml = rowsParts.join('');

    wrap.innerHTML =
      '<table class="books-table">' +
        '<thead>' +
          '<tr>' +
            '<th>' + esc(tr('mdbBooksColFolder', 'Folder')) + '</th>' +
            '<th>' + esc(tr('mdbBooksColFile', 'Book / Chapter')) + '</th>' +
            '<th>' + esc(tr('mdbBooksColFormat', 'Format')) + '</th>' +
            '<th>' + esc(tr('mdbBooksColSize', 'Size')) + '</th>' +
            '<th style="text-align:right">' + esc(tr('mdbBooksColActions', 'Actions')) + '</th>' +
          '</tr>' +
        '</thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';

    updateDrBadgesAsync(filtered);
  }

  var _drBadgeSeq = 0;
  var _drBadgeCache = {}; // relPath -> { size, hasYaml }
  async function updateDrBadgesAsync(files) {
    if (!root.EpubYamlService || !root.Desktop || typeof root.Desktop.isElectron !== 'function' || !root.Desktop.isElectron()) {
      return;
    }
    var seq = ++_drBadgeSeq;
    var epubs = (files || []).filter(function (f) { return f.ext === '.epub'; }).slice(0, 60);
    for (var i = 0; i < epubs.length; i++) {
      if (seq !== _drBadgeSeq) return;
      var ep = epubs[i];
      var cached = _drBadgeCache[ep.relPath];
      if (cached && cached.size === ep.size) {
        if (cached.hasYaml) {
          var cachedBadge = document.querySelector('.books-dr-badge[data-dr-badge-path="' + ep.relPath.replace(/"/g, '\\"') + '"]');
          if (cachedBadge) cachedBadge.classList.remove('hidden');
        }
        continue;
      }
      try {
        var ab = await root.EpubYamlService.readEpubBufferFromDesktop('customBooks', ep.relPath);
        if (seq !== _drBadgeSeq) return;
        var hasYaml = root.EpubYamlService.hasDistantReadingYaml(ab);
        _drBadgeCache[ep.relPath] = { size: ep.size, hasYaml: hasYaml };
        if (hasYaml) {
          var badge = document.querySelector('.books-dr-badge[data-dr-badge-path="' + ep.relPath.replace(/"/g, '\\"') + '"]');
          if (badge) badge.classList.remove('hidden');
        }
      } catch (_) {}
    }
  }

  async function handleListClick(e) {
    var groupRow = e.target.closest('tr.books-group-row');
    if (groupRow) {
      var folder = groupRow.getAttribute('data-book-folder') || '';
      if (!folder) return;
      var nextExpanded = groupRow.classList.contains('collapsed');
      _state.expandedFolders[folder] = nextExpanded;
      groupRow.classList.toggle('collapsed', !nextExpanded);
      var wrap = document.getElementById('books-list-wrap');
      if (wrap) {
        var children = wrap.querySelectorAll('tr.books-child-row');
        for (var i = 0; i < children.length; i++) {
          if (children[i].getAttribute('data-parent-folder') === folder) {
            children[i].classList.toggle('hidden', !nextExpanded);
          }
        }
      }
      return;
    }
    var btn = e.target.closest('button[data-book-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-book-act');
    var relPath = btn.getAttribute('data-book-path') || '';
    if (!relPath) return;
    await executeBookAction(act, relPath, '');
  }

  function closeContextMenu() {
    var menu = document.getElementById('books-ctx-menu');
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
  }

  function toggleFolderRow(folder) {
    if (!folder) return;
    var wrap = document.getElementById('books-list-wrap');
    if (!wrap) return;
    var groupRow = wrap.querySelector('tr.books-group-row[data-book-folder="' + folder.replace(/"/g, '\\"') + '"]');
    if (!groupRow) return;
    var nextExpanded = groupRow.classList.contains('collapsed');
    _state.expandedFolders[folder] = nextExpanded;
    groupRow.classList.toggle('collapsed', !nextExpanded);
    var children = wrap.querySelectorAll('tr.books-child-row');
    for (var i = 0; i < children.length; i++) {
      if (children[i].getAttribute('data-parent-folder') === folder) {
        children[i].classList.toggle('hidden', !nextExpanded);
      }
    }
  }

  function handleListContextMenu(e) {
    var fileRow = e.target.closest('tr[data-book-path]');
    var groupRow = e.target.closest('tr.books-group-row[data-book-folder]');
    if (!fileRow && !groupRow) return;
    e.preventDefault();
    closeContextMenu();

    var items = [];
    if (fileRow) {
      var relPath = fileRow.getAttribute('data-book-path') || '';
      var lower = relPath.toLowerCase();
      var isEpub = lower.endsWith('.epub');
      var isMd = lower.endsWith('.md');
      items.push({ act: 'open', relPath: relPath, icon: isMd ? 'document-editor.svg' : 'viewer.svg', label: tr('mdbBooksBtnOpen', 'Open') });
      if (isEpub) {
        items.push({ act: 'distant-reading', relPath: relPath, icon: 'links.svg', label: tr('mdbBooksBtnDistantReading', 'Distant Reading') });
        items.push({ act: 'chapters', relPath: relPath, icon: 'split.svg', label: tr('mdbBooksBtnChapters', 'Create Chapters') });
      }
      if (root.Desktop && typeof root.Desktop.renameByPath === 'function') {
        items.push({ act: 'rename', relPath: relPath, icon: 'edit.svg', label: tr('mdbBooksCtxRename', 'Rename…') });
      }
      if (root.Desktop && typeof root.Desktop.showInFolder === 'function') {
        items.push({ act: 'reveal', relPath: relPath, icon: 'folder-open.svg', label: tr('mdbBooksCtxReveal', 'Reveal in Folder') });
      }
      items.push({ sep: true });
      items.push({ act: 'delete', relPath: relPath, icon: 'delete.svg', label: tr('mdbBtnDelete', 'Delete'), danger: true });
    } else if (groupRow) {
      var folder = groupRow.getAttribute('data-book-folder') || '';
      var isCollapsed = groupRow.classList.contains('collapsed');
      items.push({
        act: 'toggle-folder',
        folder: folder,
        icon: 'chevron-down.svg',
        label: isCollapsed ? tr('mdbBooksCtxExpand', 'Expand Folder') : tr('mdbBooksCtxCollapse', 'Collapse Folder')
      });
      items.push({ act: 'filter-folder', folder: folder, icon: 'filter.svg', label: tr('mdbBooksCtxFilterFolder', 'Filter to Folder') });
      if (root.Desktop && typeof root.Desktop.openNative === 'function') {
        items.push({ act: 'open-folder', folder: folder, icon: 'folder-open.svg', label: tr('mdbBooksCtxOpenFolder', 'Open Folder') });
      }
    }

    var menu = document.createElement('div');
    menu.id = 'books-ctx-menu';
    menu.className = 'books-ctx-menu';
    menu.innerHTML = items.map(function (it) {
      if (it.sep) return '<div class="books-ctx-sep"></div>';
      return (
        '<button type="button" class="books-ctx-item' + (it.danger ? ' danger' : '') + '"' +
          ' data-ctx-act="' + esc(it.act) + '"' +
          (it.relPath ? ' data-ctx-path="' + esc(it.relPath) + '"' : '') +
          (it.folder ? ' data-ctx-folder="' + esc(it.folder) + '"' : '') + '>' +
          '<img src="../assets/icons/' + esc(it.icon) + '" class="btn-icon btn-icon-xs" alt="" /> ' +
          '<span>' + esc(it.label) + '</span>' +
        '</button>'
      );
    }).join('');

    document.body.appendChild(menu);
    var rect = menu.getBoundingClientRect();
    var left = Math.min(e.clientX, Math.max(8, window.innerWidth - rect.width - 8));
    var top = Math.min(e.clientY, Math.max(8, window.innerHeight - rect.height - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';

    menu.addEventListener('click', async function (ev) {
      var itemBtn = ev.target.closest('button[data-ctx-act]');
      if (!itemBtn) return;
      var act = itemBtn.getAttribute('data-ctx-act');
      var rPath = itemBtn.getAttribute('data-ctx-path') || '';
      var fName = itemBtn.getAttribute('data-ctx-folder') || '';
      closeContextMenu();
      await executeBookAction(act, rPath, fName);
    });
  }

  async function executeBookAction(act, relPath, folder) {
    if (act === 'toggle-folder') {
      toggleFolderRow(folder);
      return;
    }

    if (act === 'filter-folder') {
      _state.activeFolder = folder;
      renderFolderOptions();
      renderRows();
      return;
    }

    if (act === 'open-folder') {
      if (root.Desktop && typeof root.Desktop.openNative === 'function') {
        root.Desktop.openNative('customBooks', folder);
      }
      return;
    }

    if (act === 'reveal') {
      if (root.Desktop && typeof root.Desktop.showInFolder === 'function') {
        root.Desktop.showInFolder('customBooks', relPath);
      }
      return;
    }

    if (act === 'rename') {
      var oldName = relPath.split('/').pop();
      var newName = typeof root.showPrompt === 'function'
        ? await root.showPrompt(tr('mdbBooksRenamePrompt', 'Rename file:'), oldName)
        : null;
      if (!newName || newName.trim() === '' || newName.trim() === oldName) return;
      var cleanName = newName.trim().replace(/[\\/:*?"<>|]/g, '');
      if (!cleanName) return;
      var parts = relPath.split('/');
      parts.pop();
      var newRel = parts.length ? (parts.join('/') + '/' + cleanName) : cleanName;
      if (root.Desktop && typeof root.Desktop.renameByPath === 'function') {
        var rRes = await root.Desktop.renameByPath('customBooks', relPath, newRel);
        if (rRes && rRes.ok === false) {
          if (typeof root.showToast === 'function') root.showToast(rRes.error || 'Rename failed', true);
          return;
        }
        if (typeof root.showToast === 'function') {
          root.showToast(tr('mdbBooksRenamedToast', 'Renamed to "{name}".', { name: cleanName }));
        }
        await refresh();
      }
      return;
    }

    if (act === 'distant-reading') {
      if (root.MdbDistantReadingModal) {
        await root.MdbDistantReadingModal.openFromBook(relPath, async function () {
          await refresh();
        });
      }
      return;
    }

    if (act === 'chapters') {
      if (root.MdbEpubChapterCreator) {
        await root.MdbEpubChapterCreator.openFromBook(relPath, async function (newFolder) {
          await refresh(newFolder);
        });
      }
      return;
    }

    if (act === 'open') {
      var lower = relPath.toLowerCase();
      if (/\.(pdf|epub|png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(lower)) {
        var viewerUrl = 'viewer.html?openTarget=customBooks&openRelPath=' + encodeURIComponent(relPath);
        if (root.Desktop && typeof root.Desktop.openTool === 'function') root.Desktop.openTool(viewerUrl);
        else window.location.href = viewerUrl;
      } else if (/\.(md|markdown|html|htm|txt)$/i.test(lower)) {
        var editorUrl = 'document-editor.html?editTarget=customBooks&editRelPath=' + encodeURIComponent(relPath);
        if (root.Desktop && typeof root.Desktop.openTool === 'function') root.Desktop.openTool(editorUrl);
        else window.location.href = editorUrl;
      } else if (root.Desktop && typeof root.Desktop.openNative === 'function') {
        root.Desktop.openNative('customBooks', relPath);
      }
      return;
    }

    if (act === 'delete') {
      var fileName = relPath.split('/').pop();
      var msg = tr('mdbBooksConfirmDelete', 'Delete "{name}" from custom-data/books?', { name: fileName });
      var ok = typeof root.showConfirm === 'function' ? await root.showConfirm(msg) : false;
      if (!ok) return;
      if (root.Desktop && typeof root.Desktop.deleteByPath === 'function') {
        var res = await root.Desktop.deleteByPath('customBooks', relPath);
        if (res && res.ok === false) {
          if (typeof root.showToast === 'function') root.showToast(res.error || 'Delete failed', true);
          return;
        }
        if (typeof root.showToast === 'function') {
          root.showToast(tr('mdbBooksDeletedToast', 'Deleted "{name}".', { name: fileName }));
        }
        await refresh();
      }
    }
  }

  async function refresh(focusFolder) {
    _state.loading = true;
    renderRows();
    try {
      var files = await fetchBookEntries();
      _state.files = files;
      var folderSet = {};
      files.forEach(function (f) {
        if (f.folder) folderSet[f.folder] = true;
      });
      _state.folders = Object.keys(folderSet).sort();
      if (typeof focusFolder === 'string' && focusFolder && folderSet[focusFolder]) {
        _state.activeFolder = focusFolder;
      }
      if (root.S && root.S.counts) {
        root.S.counts.books = files.length;
        if (typeof root.updateSidebarCount === 'function') root.updateSidebarCount('books');
      }
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast('Could not list books: ' + err.message, true);
      }
    } finally {
      _state.loading = false;
      renderFolderOptions();
      renderRows();
    }
  }

  async function open() {
    setStandardViewsVisible(false);
    var panel = document.getElementById('books-library-panel');
    if (panel) panel.classList.remove('hidden');
    renderPanelShell();
    await refresh();
  }

  function hide() {
    var panel = document.getElementById('books-library-panel');
    if (panel) panel.classList.add('hidden');
    setStandardViewsVisible(true);
  }

  root.MdbBooksManager = {
    open: open,
    hide: hide,
    refresh: refresh,
    countBooks: countBooks
  };
})(window);
