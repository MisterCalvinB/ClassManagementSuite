/**
 * js/shared/link-wizard.js
 * Guided 3-step Light Neobrutalist wizard to link files and resources to each other.
 * Uses LinksService as the single source of truth for URNs, links, and tags.
 */
(function (global) {
  'use strict';

  var _overlay = null;
  var _step = 1;
  var _items = [];
  var _loading = false;
  var _sourceItem = null;
  var _targetUrns = new Set();
  var _filterCat = 'all';
  var _search = '';
  var _sharedTag = '';
  var _meshLink = false;
  var _onComplete = null;
  var _saving = false;

  var CATEGORIES = [
    { id: 'all', key: 'ueCatAll', fallback: 'All' },
    { id: 'doc', key: 'ueCatDocs', fallback: 'Docs' },
    { id: 'board', key: 'ueCatBoards', fallback: 'Boards' },
    { id: 'lesson', key: 'ueCatLessons', fallback: 'Lessons' },
    { id: 'test', key: 'ueCatTests', fallback: 'Tests' },
    { id: 'planner', key: 'ueCatPlanner', fallback: 'Planner' },
    { id: 'gradesheet', key: 'ueCatGrades', fallback: 'Grades' }
  ];

  function tt(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key, fallback);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getIconPrefix() {
    var p = (global.location && global.location.pathname) ? global.location.pathname.replace(/\\/g, '/') : '';
    return p.indexOf('/pages/') !== -1 ? '../assets/icons/' : 'assets/icons/';
  }

  function normalizeCategory(type) {
    var t = String(type || '').toLowerCase();
    if (t === 'doc' || t === 'document' || t === 'file' || t === 'doc_section') return 'doc';
    if (t === 'board' || t === 'board-node' || t === 'board_node' || t === 'mindmap') return 'board';
    if (t === 'lesson') return 'lesson';
    if (t === 'test' || t === 'testbank' || t === 'exercise') return 'test';
    if (t === 'planner' || t === 'planner-entry' || t === 'slot') return 'planner';
    if (t === 'gradesheet' || t === 'grade' || t === 'eval' || t === 'evaluation') return 'gradesheet';
    return t || 'other';
  }

  function categoryLabel(cat) {
    var found = CATEGORIES.find(function (c) { return c.id === cat; });
    return found ? tt(found.key, found.fallback) : String(cat || 'Item').toUpperCase();
  }

  async function collectLinkableItems() {
    var map = new Map();
    var ls = global.LinksService;

    function addItem(item) {
      if (!item || !item.urn) return;
      var urn = ls && typeof ls.canonicalizeUrn === 'function' ? ls.canonicalizeUrn(item.urn) : item.urn;
      if (!urn) return;
      if (map.has(urn)) {
        var prev = map.get(urn);
        if (!prev.subtitle && item.subtitle) prev.subtitle = item.subtitle;
        if ((!prev.title || prev.title === urn) && item.title) prev.title = item.title;
        return;
      }
      var cat = normalizeCategory(item.type);
      map.set(urn, {
        urn: urn,
        type: item.type || cat,
        cat: cat,
        title: item.title || urn,
        subtitle: item.subtitle || '',
        meta: item.meta || null
      });
    }

    // 1. Registered entities from LinksService registry
    if (ls && typeof ls.loadRegistry === 'function') {
      try {
        var reg = await ls.loadRegistry();
        var entities = (reg && reg.entities) ? reg.entities : {};
        Object.keys(entities).forEach(function (urn) {
          var meta = entities[urn] || {};
          var parsed = typeof ls.parseUrn === 'function' ? ls.parseUrn(urn) : { type: 'doc', id: urn };
          var cat = normalizeCategory(parsed.type);
          if (cat === 'student' || cat === 'class' || cat === 'level') return;
          var title = meta.title || meta.label || meta.name || parsed.id || urn;
          var sub = meta.subtitle || meta.relativePath || meta.className || '';
          addItem({ urn: urn, type: parsed.type, title: title, subtitle: sub, meta: meta });
        });
      } catch (_) {}
    }

    // 2. Scan disk files when in Electron so untagged files can also be linked
    var desktop = global.Desktop;
    if (desktop && typeof desktop.isElectron === 'function' && desktop.isElectron() && typeof desktop.listByPath === 'function') {
      var scans = [
        { target: 'docEditorDocs', type: 'doc', ext: ['.md', '.html', '.htm', '.txt', '.pdf'], prefix: 'docEditorDocs/' },
        { target: 'constellations', type: 'board', ext: ['.js', '.json'], prefix: '' },
        { target: 'lessonPlans', type: 'lesson', ext: ['.json', '.js'], prefix: '' },
        { target: 'tests', type: 'test', ext: ['.json', '.js'], prefix: '' },
        { target: 'grades', type: 'gradesheet', ext: ['.json', '.js'], prefix: '' }
      ];
      await Promise.all(scans.map(async function (sc) {
        try {
          var res = await desktop.listByPath(sc.target, '', { recursive: true, extensions: sc.ext });
          var files = (res && Array.isArray(res.files)) ? res.files : [];
          files.forEach(function (f) {
            var rel = String(f.relativePath || f.filename || '').replace(/\\/g, '/');
            if (!rel) return;
            var name = f.filename || rel.split('/').pop() || rel;
            if (ls && sc.type === 'doc' && typeof ls.isDocumentVersionFile === 'function' && ls.isDocumentVersionFile(rel)) return;
            var urnId = sc.prefix + rel;
            var urn = (ls && typeof ls.makeUrn === 'function') ? ls.makeUrn(sc.type, urnId) : ('cmt:' + sc.type + ':' + urnId);
            addItem({
              urn: urn,
              type: sc.type,
              title: name,
              subtitle: rel !== name ? rel : sc.target,
              meta: { title: name, relativePath: rel, target: sc.target }
            });
          });
        } catch (_) {}
      }));
    }

    var list = Array.from(map.values());
    list.sort(function (a, b) {
      if (a.cat !== b.cat) return a.cat.localeCompare(b.cat);
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
    return list;
  }

  function getFilteredItems(excludeUrn) {
    var q = _search.trim().toLowerCase();
    return _items.filter(function (it) {
      if (excludeUrn && it.urn === excludeUrn) return false;
      if (_filterCat !== 'all' && it.cat !== _filterCat) return false;
      if (q) {
        var hay = (it.title + ' ' + it.subtitle + ' ' + it.urn + ' ' + it.cat).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function ensureOverlay() {
    if (_overlay) return _overlay;
    var iconBase = getIconPrefix();
    var el = document.createElement('div');
    el.id = 'cmt-link-wizard-overlay';
    el.innerHTML =
      '<div class="cmt-lw-card" role="dialog" aria-modal="true" aria-labelledby="cmt-lw-title">' +
        '<div class="cmt-lw-header">' +
          '<div>' +
            '<div class="cmt-lw-title-row">' +
              '<img src="' + iconBase + 'links.svg" alt="" />' +
              '<h2 class="cmt-lw-title" id="cmt-lw-title">' + escHtml(tt('lwTitle', 'Link Files Wizard')) + '</h2>' +
            '</div>' +
            '<p class="cmt-lw-sub">' + escHtml(tt('lwSubtitle', 'Connect documents, boards, lessons, and tests in 3 quick steps.')) + '</p>' +
          '</div>' +
          '<button type="button" class="cmt-lw-btn" data-lw-action="close" aria-label="Close">' +
            '<img src="' + iconBase + 'close.svg" class="btn-icon-xs" alt="" />' +
            '<span>' + escHtml(tt('btnClose', 'Close')) + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="cmt-lw-steps" id="cmt-lw-steps"></div>' +
        '<div class="cmt-lw-body" id="cmt-lw-body"></div>' +
        '<div class="cmt-lw-footer">' +
          '<button type="button" class="cmt-lw-btn" data-lw-action="back">' + escHtml(tt('lwBack', 'Back')) + '</button>' +
          '<div class="cmt-lw-footer-right">' +
            '<span class="cmt-lw-count-note" id="cmt-lw-footer-note"></span>' +
            '<button type="button" class="cmt-lw-btn accent" data-lw-action="next">' + escHtml(tt('lwNext', 'Next')) + '</button>' +
            '<button type="button" class="cmt-lw-btn primary" data-lw-action="finish">' + escHtml(tt('lwFinish', 'Link Selected Files')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(el);
    _overlay = el;

    el.addEventListener('click', function (e) {
      if (e.target === el) {
        close();
        return;
      }
      var actBtn = e.target.closest('[data-lw-action]');
      if (!actBtn) return;
      var act = actBtn.getAttribute('data-lw-action');
      if (act === 'close') close();
      else if (act === 'back' && _step > 1) { _step--; render(); }
      else if (act === 'next') goNext();
      else if (act === 'finish') applyLinks();
    });

    global.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _overlay && _overlay.classList.contains('open')) {
        close();
      }
    });

    return el;
  }

  function goNext() {
    if (_step === 1 && !_sourceItem) return;
    if (_step === 2 && _targetUrns.size === 0) return;
    if (_step < 3) {
      _step++;
      render();
    }
  }

  function renderSteps() {
    var wrap = _overlay.querySelector('#cmt-lw-steps');
    if (!wrap) return;
    var defs = [
      { n: 1, label: tt('lwStep1', 'Choose main file') },
      { n: 2, label: tt('lwStep2', 'Select files to link') },
      { n: 3, label: tt('lwStep3', 'Tag & confirm') }
    ];
    wrap.innerHTML = defs.map(function (d) {
      var cls = 'cmt-lw-step';
      if (d.n === _step) cls += ' active';
      else if (d.n < _step) cls += ' done';
      return '<div class="' + cls + '"><span class="cmt-lw-step-num">' + d.n + '</span><span>' + escHtml(d.label) + '</span></div>';
    }).join('');
  }

  function buildFilterControls() {
    var opts = CATEGORIES.map(function (c) {
      var sel = c.id === _filterCat ? ' selected' : '';
      return '<option value="' + escHtml(c.id) + '"' + sel + '>' + escHtml(tt(c.key, c.fallback)) + '</option>';
    }).join('');
    return (
      '<div class="cmt-lw-controls">' +
        '<select class="cmt-lw-select" id="cmt-lw-cat">' + opts + '</select>' +
        '<input type="search" class="cmt-lw-input" id="cmt-lw-search" value="' + escHtml(_search) + '" placeholder="' + escHtml(tt('lwSearchPlaceholder', 'Search files by name or folder…')) + '" />' +
      '</div>'
    );
  }

  function bindFilterControls(container) {
    var catSel = container.querySelector('#cmt-lw-cat');
    var searchIn = container.querySelector('#cmt-lw-search');
    if (catSel) {
      catSel.addEventListener('change', function () {
        _filterCat = catSel.value || 'all';
        renderListOnly(container);
      });
    }
    if (searchIn) {
      searchIn.addEventListener('input', function () {
        _search = searchIn.value || '';
        renderListOnly(container);
      });
    }
  }

  function renderListOnly(body) {
    var listEl = body.querySelector('#cmt-lw-list');
    if (!listEl) return;
    if (_loading) {
      listEl.innerHTML = '<div class="cmt-lw-empty">' + escHtml(tt('sbLoading', 'Loading…')) + '</div>';
      return;
    }
    var exclude = _step === 2 && _sourceItem ? _sourceItem.urn : '';
    var rows = getFilteredItems(exclude);
    if (!rows.length) {
      listEl.innerHTML = '<div class="cmt-lw-empty">' + escHtml(tt('lwNoFiles', 'No matching files found.')) + '</div>';
      return;
    }

    var frag = document.createDocumentFragment();
    rows.slice(0, 120).forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isSelected = _step === 1
        ? (_sourceItem && _sourceItem.urn === it.urn)
        : _targetUrns.has(it.urn);
      btn.className = 'cmt-lw-item' + (isSelected ? ' selected' : '');
      btn.innerHTML =
        '<div class="cmt-lw-item-main">' +
          '<div class="cmt-lw-item-title-row">' +
            '<span class="cmt-lw-badge">' + escHtml(categoryLabel(it.cat)) + '</span>' +
            '<span class="cmt-lw-item-title" title="' + escHtml(it.title) + '">' + escHtml(it.title) + '</span>' +
          '</div>' +
          (it.subtitle ? '<span class="cmt-lw-item-sub">' + escHtml(it.subtitle) + '</span>' : '') +
        '</div>' +
        (_step === 2 ? '<input type="checkbox" class="cmt-lw-check" tabindex="-1"' + (isSelected ? ' checked' : '') + ' />' : '');

      btn.addEventListener('click', function () {
        if (_step === 1) {
          _sourceItem = it;
          _targetUrns.delete(it.urn);
          listEl.querySelectorAll('.cmt-lw-item.selected').forEach(function (el) { el.classList.remove('selected'); });
          btn.classList.add('selected');
        } else {
          var cb = btn.querySelector('.cmt-lw-check');
          if (_targetUrns.has(it.urn)) {
            _targetUrns.delete(it.urn);
            btn.classList.remove('selected');
            if (cb) cb.checked = false;
          } else {
            _targetUrns.add(it.urn);
            btn.classList.add('selected');
            if (cb) cb.checked = true;
          }
        }
        updateFooter();
      });
      frag.appendChild(btn);
    });
    listEl.replaceChildren(frag);
  }

  function render() {
    if (!_overlay) return;
    renderSteps();
    var body = _overlay.querySelector('#cmt-lw-body');
    if (!body) return;

    if (_step === 1 || _step === 2) {
      var promptText = _step === 1
        ? tt('lwStep1Desc', 'Pick the main file or resource you want to link from:')
        : tt('lwStep2Desc', 'Select one or more files to connect to:') + ' ' + (_sourceItem ? _sourceItem.title : '');
      body.innerHTML =
        '<div class="cmt-lw-summary-label">' + escHtml(promptText) + '</div>' +
        buildFilterControls() +
        '<div class="cmt-lw-list" id="cmt-lw-list"></div>';
      bindFilterControls(body);
      renderListOnly(body);
    } else {
      var targets = _items.filter(function (it) { return _targetUrns.has(it.urn); });
      var chips = targets.map(function (it) {
        return '<span class="cmt-lw-chip"><span class="cmt-lw-badge">' + escHtml(categoryLabel(it.cat)) + '</span>' + escHtml(it.title) + '</span>';
      }).join('');
      body.innerHTML =
        '<div class="cmt-lw-summary-box">' +
          '<div class="cmt-lw-summary-label">' + escHtml(tt('lwMainFile', 'Main File')) + '</div>' +
          '<div class="cmt-lw-chips"><span class="cmt-lw-chip"><span class="cmt-lw-badge">' + escHtml(_sourceItem ? categoryLabel(_sourceItem.cat) : '') + '</span>' + escHtml(_sourceItem ? _sourceItem.title : '') + '</span></div>' +
          '<div class="cmt-lw-summary-label">' + escHtml(tt('lwLinkedTo', 'Will be linked to')) + ' (' + targets.length + ')</div>' +
          '<div class="cmt-lw-chips">' + chips + '</div>' +
        '</div>' +
        '<div class="cmt-lw-summary-box">' +
          '<label class="cmt-lw-summary-label" for="cmt-lw-tag-input">' + escHtml(tt('lwOptionalTag', 'Optional shared tag / unit (applied to all selected files)')) + '</label>' +
          '<input type="text" id="cmt-lw-tag-input" class="cmt-lw-input" value="' + escHtml(_sharedTag) + '" placeholder="' + escHtml(tt('lwTagPlaceholder', 'e.g. unit-3, exam-prep')) + '" />' +
          '<label style="display:flex;align-items:center;gap:8px;font-size:0.8rem;font-weight:600;color:#334155;cursor:pointer;">' +
            '<input type="checkbox" id="cmt-lw-mesh" class="cmt-lw-check"' + (_meshLink ? ' checked' : '') + ' />' +
            '<span>' + escHtml(tt('lwMeshOption', 'Also link all selected files to each other')) + '</span>' +
          '</label>' +
        '</div>';

      var tagIn = body.querySelector('#cmt-lw-tag-input');
      if (tagIn) tagIn.addEventListener('input', function () { _sharedTag = tagIn.value || ''; });
      var meshCb = body.querySelector('#cmt-lw-mesh');
      if (meshCb) meshCb.addEventListener('change', function () { _meshLink = !!meshCb.checked; });
    }
    updateFooter();
  }

  function updateFooter() {
    if (!_overlay) return;
    var backBtn = _overlay.querySelector('[data-lw-action="back"]');
    var nextBtn = _overlay.querySelector('[data-lw-action="next"]');
    var finBtn = _overlay.querySelector('[data-lw-action="finish"]');
    var note = _overlay.querySelector('#cmt-lw-footer-note');

    if (backBtn) backBtn.style.visibility = _step > 1 ? 'visible' : 'hidden';
    if (nextBtn) {
      nextBtn.style.display = _step < 3 ? 'inline-flex' : 'none';
      nextBtn.disabled = (_step === 1 && !_sourceItem) || (_step === 2 && _targetUrns.size === 0);
    }
    if (finBtn) {
      finBtn.style.display = _step === 3 ? 'inline-flex' : 'none';
      finBtn.disabled = _saving || !_sourceItem || _targetUrns.size === 0;
    }
    if (note) {
      if (_step === 1) {
        note.textContent = _sourceItem ? _sourceItem.title : tt('lwPickOne', 'Select 1 file');
      } else if (_step === 2) {
        note.textContent = _targetUrns.size + ' ' + tt('lwSelected', 'selected');
      } else {
        note.textContent = '';
      }
    }
  }

  async function applyLinks() {
    if (_saving || !_sourceItem || _targetUrns.size === 0) return;
    var ls = global.LinksService;
    if (!ls || typeof ls.addLink !== 'function') return;

    _saving = true;
    updateFooter();

    try {
      var targets = _items.filter(function (it) { return _targetUrns.has(it.urn); });
      var allSelected = [_sourceItem].concat(targets);

      for (var i = 0; i < allSelected.length; i++) {
        var it = allSelected[i];
        if (typeof ls.registerEntity === 'function') {
          await ls.registerEntity(it.urn, Object.assign({ title: it.title, subtitle: it.subtitle }, it.meta || {}));
        }
      }

      for (var j = 0; j < targets.length; j++) {
        await ls.addLink(_sourceItem.urn, targets[j].urn);
      }

      if (_meshLink && targets.length > 1) {
        for (var a = 0; a < targets.length; a++) {
          for (var b = a + 1; b < targets.length; b++) {
            await ls.addLink(targets[a].urn, targets[b].urn);
          }
        }
      }

      var cleanTag = String(_sharedTag || '').trim();
      if (cleanTag && typeof ls.addTag === 'function') {
        for (var k = 0; k < allSelected.length; k++) {
          await ls.addTag(allSelected[k].urn, cleanTag);
        }
      }

      if (typeof global.showToast === 'function') {
        global.showToast(tt('lwLinkedSuccess', 'Files linked successfully!'));
      }
      global.dispatchEvent(new CustomEvent('cmt-links-changed'));
      if (typeof _onComplete === 'function') _onComplete(_sourceItem, targets, cleanTag);
      close();
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast(tt('lwLinkedError', 'Could not save links.'), true);
      }
    } finally {
      _saving = false;
      updateFooter();
    }
  }

  async function open(opts) {
    opts = opts || {};
    ensureOverlay();
    _onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
    _sharedTag = opts.defaultTag || '';
    _filterCat = 'all';
    _search = '';
    _meshLink = false;
    _targetUrns = new Set();
    _sourceItem = null;
    _step = 1;
    _loading = true;
    _overlay.classList.add('open');
    render();

    _items = await collectLinkableItems();
    _loading = false;

    if (opts.sourceUrn) {
      var ls = global.LinksService;
      var canonical = ls && typeof ls.canonicalizeUrn === 'function' ? ls.canonicalizeUrn(opts.sourceUrn) : opts.sourceUrn;
      var existing = _items.find(function (it) { return it.urn === canonical; });
      if (!existing) {
        existing = {
          urn: canonical,
          type: (ls && typeof ls.parseUrn === 'function' ? ls.parseUrn(canonical).type : 'doc'),
          cat: normalizeCategory(ls && typeof ls.parseUrn === 'function' ? ls.parseUrn(canonical).type : 'doc'),
          title: opts.sourceTitle || canonical,
          subtitle: opts.sourceSubtitle || ''
        };
        _items.unshift(existing);
      }
      _sourceItem = existing;
      _step = 2;
    }

    render();
  }

  function close() {
    if (_overlay) _overlay.classList.remove('open');
  }

  global.LinkWizard = {
    open: open,
    close: close
  };
})(window);
