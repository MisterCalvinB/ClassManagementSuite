(function () {
  'use strict';

  var _previewSeq = 0;

  function _tt(key, fallback) {
    if (window.i18n && typeof window.i18n.t === 'function') {
      var v = window.i18n.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function _norm(p) {
    return String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  }

  function _isInspectorOpen() {
    var ws = document.getElementById('fmBrowseWorkspace');
    return !!(ws && ws.classList.contains('has-inspector'));
  }

  function _setInspectorOpen(open) {
    var ws = document.getElementById('fmBrowseWorkspace');
    var btn = document.getElementById('browseInspectorBtn');
    if (ws) ws.classList.toggle('has-inspector', !!open);
    if (btn) btn.classList.toggle('is-active', !!open);
    try {
      localStorage.setItem('cmt-fm-inspector', open ? '1' : '0');
    } catch (_) {}
    if (open) window.fmRenderInspector();
  }

  function _navigateBrowse(path) {
    if (typeof window.browseTarget !== 'undefined') window.browseTarget = 'user';
    var targetSel = document.getElementById('browseTarget');
    if (targetSel && targetSel.value !== 'user') targetSel.value = 'user';
    if (typeof window.browsePath !== 'undefined') window.browsePath = _norm(path);
    if (typeof window.fmClearSelection === 'function') window.fmClearSelection();
    if (typeof window.renderBrowse === 'function') window.renderBrowse();
    if (typeof window.renderBreadcrumb === 'function') window.renderBreadcrumb();
  }

  window.fmRenderBrowseSidebar = function () {
    var placesEl = document.getElementById('fmQuickPlacesList');
    var treeEl = document.getElementById('fmFolderTreeList');
    if (!placesEl || !treeEl) return;

    var curPath = _norm(typeof window.browsePath !== 'undefined' ? window.browsePath : '');
    var curTarget = typeof window.browseTarget !== 'undefined' ? window.browseTarget : 'user';

    var places = [
      { path: '', label: _tt('fmTargetUser', 'User Data'), icon: '../assets/icons/storage.svg' },
      { path: 'mindmaps', label: _tt('fmTargetMindmaps', 'Constellation Maps'), icon: '../assets/icons/nodes.svg' },
      { path: 'document-editor/docs', label: _tt('fmTargetDocEditor', 'Doc Editor'), icon: '../assets/icons/file-text.svg' },
      { path: 'lessons', label: _tt('fmTargetLessons', 'Lesson Plans'), icon: '../assets/icons/book.svg' },
      { path: 'grades', label: _tt('fmTargetGrades', 'Grades'), icon: '../assets/icons/grade-sheet.svg' },
      { path: 'to-print', label: _tt('fmTargetToPrint', 'Print Folder'), icon: '../assets/icons/printer.svg' }
    ];

    if (Array.isArray(window.fmExportRoots)) {
      window.fmExportRoots.forEach(function (root) {
        if (!root || !root.folderName) return;
        places.push({
          path: _norm(root.folderName),
          label: root.label || root.folderName,
          icon: '../assets/icons/folder-open.svg'
        });
      });
    }

    placesEl.textContent = '';
    places.forEach(function (pl) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isActive = curTarget === 'user' && (curPath === pl.path || (pl.path && curPath.startsWith(pl.path + '/')));
      if (pl.path === '' && curPath !== '') isActive = false;
      btn.className = 'fm-place-btn' + (isActive ? ' active' : '');

      var img = document.createElement('img');
      img.src = pl.icon;
      img.className = 'btn-icon';
      img.alt = '';
      btn.appendChild(img);

      var span = document.createElement('span');
      span.className = 'fm-place-label';
      span.textContent = pl.label;
      btn.appendChild(span);

      btn.addEventListener('click', function () {
        _navigateBrowse(pl.path);
      });
      placesEl.appendChild(btn);
    });

    // Build immediate folders at root or current directory
    var allFiles = Array.isArray(window.browseAllFiles) ? window.browseAllFiles : [];
    var folderCounts = {};
    var prefix = curPath ? curPath + '/' : '';
    allFiles.forEach(function (f) {
      var rel = _norm(f._browseRel || f.relativePath || f.filename || '');
      if (prefix && !rel.startsWith(prefix)) return;
      var rest = rel.slice(prefix.length);
      if (!rest) return;
      var slash = rest.indexOf('/');
      if (slash !== -1) {
        var folder = rest.slice(0, slash);
        folderCounts[folder] = (folderCounts[folder] || 0) + 1;
      } else if (f.isDirectory) {
        folderCounts[rest] = folderCounts[rest] || 0;
      }
    });

    var folders = Object.keys(folderCounts).sort(function (a, b) {
      return a.localeCompare(b);
    });

    treeEl.textContent = '';
    if (!folders.length) {
      var empty = document.createElement('div');
      empty.style.cssText = 'font-size:0.76rem;color:#64748b;padding:4px 6px;';
      empty.textContent = _tt('fmNoSubfolders', 'No subfolders here.');
      treeEl.appendChild(empty);
      return;
    }

    folders.forEach(function (folder) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fm-place-btn';

      var img = document.createElement('img');
      img.src = '../assets/icons/folder.svg';
      img.className = 'btn-icon';
      img.alt = '';
      btn.appendChild(img);

      var span = document.createElement('span');
      span.className = 'fm-place-label';
      var disp = typeof window.fmGetFolderDisplayName === 'function' && !curPath
        ? window.fmGetFolderDisplayName(folder, curTarget === 'user')
        : folder;
      span.textContent = disp;
      span.title = folder;
      btn.appendChild(span);

      var cnt = document.createElement('span');
      cnt.className = 'fm-tree-count';
      cnt.textContent = String(folderCounts[folder]);
      btn.appendChild(cnt);

      btn.addEventListener('click', function () {
        _navigateBrowse(prefix + folder);
      });
      treeEl.appendChild(btn);
    });
  };

  window.fmRenderInspector = async function () {
    var body = document.getElementById('fmInspectorBody');
    var titleEl = document.getElementById('fmInspectorTitle');
    if (!body || !titleEl || !_isInspectorOpen()) return;

    var seq = ++_previewSeq;
    var selected = typeof window.fmGetCurrentBrowseSelection === 'function'
      ? window.fmGetCurrentBrowseSelection()
      : [];

    if (!selected.length) {
      titleEl.textContent = _tt('fmInspectorTitle', 'Details');
      body.textContent = '';
      var empty = document.createElement('div');
      empty.className = 'fm-inspector-empty';
      empty.textContent = _tt('fmInspectorSelectHint', 'Select a file or folder to inspect details and preview.');
      body.appendChild(empty);
      return;
    }

    if (selected.length > 1) {
      titleEl.textContent = _tt('fmSelectedCount', '{count} selected').replace('{count}', String(selected.length));
      body.textContent = '';
      var multi = document.createElement('div');
      multi.className = 'fm-inspector-empty';
      multi.textContent = _tt('fmInspectorMultiHint', 'Multiple items selected. Use the selection bar to move, copy, or delete.');
      body.appendChild(multi);
      return;
    }

    var item = selected[0];
    var relPath = _norm(item.relativePath);
    var leaf = relPath.split('/').pop() || relPath;
    titleEl.textContent = leaf || _tt('fmInspectorTitle', 'Details');
    body.textContent = '';

    var allFiles = Array.isArray(window.browseAllFiles) ? window.browseAllFiles : [];
    var fileObj = allFiles.find(function (f) {
      return _norm(f.relativePath || f.filename) === relPath;
    });

    var meta = document.createElement('div');
    meta.className = 'fm-inspector-meta';

    function addMeta(label, val) {
      if (!val) return;
      var line = document.createElement('div');
      var b = document.createElement('strong');
      b.textContent = label + ': ';
      line.appendChild(b);
      line.appendChild(document.createTextNode(val));
      meta.appendChild(line);
    }

    addMeta(_tt('fmInspectorType', 'Type'), item.kind === 'folder' ? _tt('fmFolder', 'Folder') : (leaf.split('.').pop() || 'file').toUpperCase());
    addMeta(_tt('fmInspectorPath', 'Path'), relPath || '/');
    if (fileObj && fileObj.size) {
      addMeta(_tt('fmInspectorSize', 'Size'), (fileObj.size / 1024).toFixed(1) + ' KB');
    }
    if (fileObj && fileObj.mtimeMs && typeof window.formatDate === 'function') {
      addMeta(_tt('fmInspectorModified', 'Modified'), window.formatDate(fileObj.mtimeMs));
    }
    body.appendChild(meta);

    if (item.kind === 'file' && window.Desktop && Desktop.isElectron() && typeof Desktop.readByPath === 'function') {
      var ext = (leaf.split('.').pop() || '').toLowerCase();
      var isImg = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].indexOf(ext) !== -1;
      var isText = ['md', 'txt', 'html', 'css', 'js', 'json', 'csv'].indexOf(ext) !== -1;

      if (isImg) {
        var imgWrap = document.createElement('div');
        imgWrap.className = 'fm-inspector-preview';
        imgWrap.textContent = _tt('rfLoading', 'Loading…');
        body.appendChild(imgWrap);
        try {
          var imgRes = await Desktop.readByPath(item.target, relPath, { encoding: ext === 'svg' ? 'utf8' : 'base64' });
          if (seq !== _previewSeq) return;
          imgWrap.textContent = '';
          if (imgRes && imgRes.content) {
            var img = document.createElement('img');
            if (ext === 'svg') {
              img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(imgRes.content);
            } else {
              var mime = ext === 'jpg' ? 'jpeg' : ext;
              img.src = 'data:image/' + mime + ';base64,' + imgRes.content;
            }
            img.alt = leaf;
            imgWrap.appendChild(img);
          } else {
            imgWrap.textContent = _tt('fmInspectorNoPreview', 'Preview unavailable.');
          }
        } catch (_) {
          if (seq === _previewSeq) imgWrap.textContent = _tt('fmInspectorNoPreview', 'Preview unavailable.');
        }
      } else if (isText) {
        var txtWrap = document.createElement('div');
        txtWrap.className = 'fm-inspector-preview';
        txtWrap.textContent = _tt('rfLoading', 'Loading…');
        body.appendChild(txtWrap);
        try {
          var txtRes = await Desktop.readByPath(item.target, relPath, { encoding: 'utf8' });
          if (seq !== _previewSeq) return;
          txtWrap.textContent = '';
          if (txtRes && typeof txtRes.content === 'string') {
            var pre = document.createElement('pre');
            var snippet = txtRes.content.slice(0, 1800);
            if (txtRes.content.length > 1800) snippet += '\n…';
            pre.textContent = snippet;
            txtWrap.appendChild(pre);
          } else {
            txtWrap.textContent = _tt('fmInspectorNoPreview', 'Preview unavailable.');
          }
        } catch (_) {
          if (seq === _previewSeq) txtWrap.textContent = _tt('fmInspectorNoPreview', 'Preview unavailable.');
        }
      }
    }

    if (window.Desktop && Desktop.isElectron()) {
      var acts = document.createElement('div');
      acts.className = 'fm-inspector-actions';

      var locBtn = document.createElement('button');
      locBtn.type = 'button';
      locBtn.className = 'btn-action';
      locBtn.textContent = _tt('fmOpenLocation', 'Open location');
      locBtn.addEventListener('click', function () {
        Desktop.showInFolder(item.target, relPath);
      });
      acts.appendChild(locBtn);

      if (item.kind === 'file') {
        var sysBtn = document.createElement('button');
        sysBtn.type = 'button';
        sysBtn.className = 'btn-action';
        sysBtn.textContent = _tt('fmOpenInSystem', 'Open file in system');
        sysBtn.addEventListener('click', function () {
          Desktop.openNative(item.target, relPath);
        });
        acts.appendChild(sysBtn);
      }
      body.appendChild(acts);
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    var inspBtn = document.getElementById('browseInspectorBtn');
    var closeBtn = document.getElementById('fmInspectorCloseBtn');
    if (inspBtn) {
      inspBtn.addEventListener('click', function () {
        _setInspectorOpen(!_isInspectorOpen());
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        _setInspectorOpen(false);
      });
    }
    try {
      if (localStorage.getItem('cmt-fm-inspector') === '1') {
        _setInspectorOpen(true);
      }
    } catch (_) {}
  });
})();
