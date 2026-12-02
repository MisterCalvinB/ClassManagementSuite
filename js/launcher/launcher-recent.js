/**
 * js/launcher/launcher-recent.js
 * Sidebar Recent Docs (multi-source, grouping, hover quick-pin) & Recent Files modal.
 */
(function (global) {
  'use strict';

  var RF_DOC_EXTS = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus', '.epub'];
  var RF_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif'];
  var RF_SOUND_EXTS = ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus'];
  var RF_DOC_TYPE_FILTERS = ['pdf', 'image', 'sound', 'book'];
  var RF_SESSION_TYPES = ['mindmaps'];
  var RF_TYPE_LABELS = { mindmaps: 'Mindmap' };

  var rfAllFiles = [];
  var rfAllDocs = [];
  var rfAllEditorDocs = [];
  var rfAllExtraDocs = [];
  var rfAllArchivedFiles = [];
  var rfAllArchivedEditorDocs = [];
  var rfGroupMeta = {};
  var rfContentCache = new Map();
  var rfSessionTypeCache = new Map();
  var rfContentSearchTimer = null;

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getRecentCfg() {
    if (global.LauncherConfig) return global.LauncherConfig.get().recent || {};
    return { count: 5, sources: ['mindmaps', 'docEditorDocs'], groupBy: 'none', showInlinePin: true };
  }

  function rfParseClassGroups(content) {
    var meta = {};
    if (!content || typeof content !== 'string') return meta;
    try {
      var sandbox = {};
      var fn = new Function(
        'window',
        content +
        '\nreturn {' +
        ' data: (typeof CLASS_GROUPS_DATA !== "undefined" ? CLASS_GROUPS_DATA : (window.CLASS_GROUPS_DATA || null)),' +
        ' groups: (typeof CLASS_GROUPS !== "undefined" ? CLASS_GROUPS : (window.CLASS_GROUPS || null)),' +
        ' meta: (typeof CLASS_GROUPS_META !== "undefined" ? CLASS_GROUPS_META : (window.CLASS_GROUPS_META || null))' +
        '};'
      );
      var res = fn(sandbox) || {};
      var cgData = res.data;
      var cgObj = (cgData && cgData.classGroups) || res.groups;
      var cgMeta = (cgData && cgData.classGroupsMeta) || res.meta;

      if (Array.isArray(cgObj)) {
        cgObj.forEach(function (g) {
          if (!g) return;
          var obj = { name: g.name || g.className || g.label || '', archived: !!g.archived, color: g.color || '' };
          if (g.id) meta[g.id] = obj;
          if (g.classId) meta[g.classId] = obj;
          if (g.groupId) meta[g.groupId] = obj;
        });
      } else if (cgObj && typeof cgObj === 'object') {
        Object.keys(cgObj).forEach(function (cid) {
          var m = (cgMeta && cgMeta[cid]) || {};
          var rawGroup = cgObj[cid];
          var name = m.name || (rawGroup && !Array.isArray(rawGroup) && (rawGroup.name || rawGroup.className || rawGroup.label)) || cid;
          meta[cid] = {
            name: String(name || cid),
            archived: !!m.archived,
            color: m.color || ''
          };
        });
      }
      if (cgMeta && typeof cgMeta === 'object') {
        Object.keys(cgMeta).forEach(function (cid) {
          var m = cgMeta[cid];
          if (!m) return;
          if (!meta[cid]) {
            meta[cid] = { name: m.name || cid, archived: !!m.archived, color: m.color || '' };
          } else {
            if (m.name) meta[cid].name = m.name;
            if (m.color) meta[cid].color = m.color;
            if (typeof m.archived === 'boolean') meta[cid].archived = m.archived;
          }
        });
      }
    } catch (e) {}
    return meta;
  }

  function sbResolveClassTitle(classId, customName) {
    if (customName && String(customName).trim()) return String(customName).trim();
    if (classId && rfGroupMeta[classId] && rfGroupMeta[classId].name) return rfGroupMeta[classId].name;
    if (classId && global.sbGradeClassNames && global.sbGradeClassNames[classId]) return global.sbGradeClassNames[classId];
    return '';
  }

  function rfGetSnippet(text, query) {
    var idx = text.indexOf(query);
    if (idx === -1) return null;
    var start = Math.max(0, idx - 45);
    var end = Math.min(text.length, idx + query.length + 55);
    var snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (start > 0) snippet = '…' + snippet;
    if (end < text.length) snippet = snippet + '…';
    return snippet;
  }

  function rfExtractSearchText(rawContent) {
    if (!rawContent) return '';
    return rawContent
      .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]{32,}/g, ' ')
      .replace(/\\"/g, ' ')
      .replace(/[{}\[\]":,]/g, ' ')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function rfFormatDate(ms) {
    if (!ms) return '';
    var d = new Date(ms);
    var loc = typeof global.getLocale === 'function' ? global.getLocale() : 'en-GB';
    return d.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function rfStripClassPrefix(fn) {
    var pretty = rfPrettyName(fn);
    var keys = Object.keys(rfGroupMeta).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      if (pretty.indexOf(id + ' - ') === 0) {
        return { className: (rfGroupMeta[id] && rfGroupMeta[id].name) || id, title: pretty.slice(id.length + 3) };
      }
      if (pretty.indexOf(id + ' ') === 0) {
        return { className: (rfGroupMeta[id] && rfGroupMeta[id].name) || id, title: pretty.slice(id.length + 1) };
      }
    }
    return { className: '', title: pretty };
  }

  function rfPrettyName(fn) {
    return (fn || '').replace(/\.(js|json|cstz|zip|md|html)$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function rfSessionCacheKey(fileObj) {
    if (!fileObj) return '';
    return String(fileObj.target || 'mindmaps') + ':' + String(fileObj.relativePath || fileObj.filename || '').replace(/\\/g, '/');
  }

  function rfExtractSessionType(rawContent) {
    if (!rawContent || typeof rawContent !== 'string') return '';
    var jsonMatch = rawContent.match(/"_type"\s*:\s*"([^"]+)"/i);
    if (jsonMatch && jsonMatch[1]) return jsonMatch[1].trim().toLowerCase();
    var jsMatch = rawContent.match(/_type\s*:\s*['"]([^'"]+)['"]/i);
    if (jsMatch && jsMatch[1]) return jsMatch[1].trim().toLowerCase();
    return '';
  }

  function rfIsTemplateType(typeValue) {
    var norm = String(typeValue || '').trim().toLowerCase();
    return norm === 'template' || norm === 'constellation-template';
  }

  function rfIsTemplateFile(fileObj) {
    if (!fileObj) return false;
    var rel = String(fileObj.relativePath || fileObj.filename || '').replace(/\\/g, '/').toLowerCase();
    if (rel === 'templates' || rel.indexOf('templates/') === 0 || rel.indexOf('/templates/') !== -1) return true;
    var cachedType = rfSessionTypeCache.get(rfSessionCacheKey(fileObj));
    return rfIsTemplateType(cachedType);
  }

  function rfDisplaySessionName(fileObj) {
    if (!fileObj) return '';
    return rfStripClassPrefix(fileObj.filename).title || rfPrettyName(fileObj.filename);
  }

  async function rfPrimeSessionTypes(files) {
    if (!global.Desktop || !global.Desktop.isElectron() || typeof global.Desktop.readByPath !== 'function') return;
    var list = Array.isArray(files) ? files : [];
    var pending = list.filter(function (f) {
      if (!f) return false;
      var rel = String(f.relativePath || f.filename || '').replace(/\\/g, '/').toLowerCase();
      if (rel === 'templates' || rel.indexOf('templates/') === 0 || rel.indexOf('/templates/') !== -1) return false;
      var key = rfSessionCacheKey(f);
      return key && !rfSessionTypeCache.has(key);
    });
    if (!pending.length) return;
    var BATCH = 8;
    for (var i = 0; i < pending.length; i += BATCH) {
      await Promise.all(pending.slice(i, i + BATCH).map(async function (f) {
        var key = rfSessionCacheKey(f);
        try {
          var res = await global.Desktop.readByPath(f.target || 'mindmaps', f.relativePath || f.filename);
          rfSessionTypeCache.set(key, (res && res.content) ? rfExtractSessionType(res.content) : '');
        } catch (e) {
          rfSessionTypeCache.set(key, '');
        }
      }));
    }
  }

  function rfIsMindmapSessionFile(file) {
    if (!file) return false;
    var rel = String(file.relativePath || file.filename || '').replace(/\\/g, '/');
    var filename = file.filename || rel.split('/').pop() || '';
    var parts = rel.split('/').filter(Boolean);
    if (!rel) return false;
    if (parts.indexOf('history') !== -1) return false;
    if (/-Autosave\.(js|json|cstz|zip)$/i.test(filename)) return false;
    if (/\.v\d{8}-\d{6}\.(js|json|cstz|zip)$/i.test(filename)) return false;
    if (parts.some(function (p) { return ['pics', 'sounds', 'videos', 'pdf'].indexOf(p.toLowerCase()) !== -1; })) return false;
    if (/\.(cstz|zip)$/i.test(filename)) return true;
    if (parts.length === 3 && parts[0] === 'archived') {
      return filename.replace(/\.(js|json|cstz|zip)$/i, '').toLowerCase() === parts[1].toLowerCase();
    }
    if (parts.length === 2 && parts[0] === 'archived') return true;
    if (parts.length <= 1) return true;
    if (parts.length === 2) {
      return filename.replace(/\.(js|json|cstz|zip)$/i, '').toLowerCase() === parts[0].toLowerCase();
    }
    return false;
  }

  function rfDeduplicateMindmapFiles(files) {
    var sessionMap = new Map();
    (Array.isArray(files) ? files : []).forEach(function (f) {
      if (!f || !rfIsMindmapSessionFile(f)) return;
      var rel = String(f.relativePath || f.filename || '').replace(/\\/g, '/');
      var isArchived = rel.split('/').indexOf('archived') !== -1;
      var baseName = (f.filename || rel.split('/').pop() || '').replace(/\.(js|json|cstz|zip)$/i, '').toLowerCase();
      var key = (isArchived ? 'archived:' : 'active:') + baseName;
      var isArchiveFile = rel.endsWith('.cstz') || rel.endsWith('.zip');
      var existing = sessionMap.get(key);
      if (!existing) {
        sessionMap.set(key, f);
      } else {
        var existingRel = String(existing.relativePath || existing.filename || '').replace(/\\/g, '/');
        var existingIsArchive = existingRel.endsWith('.cstz') || existingRel.endsWith('.zip');
        if (isArchiveFile && !existingIsArchive) sessionMap.set(key, f);
        else if (!isArchiveFile && existingIsArchive) { /* keep */ }
        else if ((f.mtimeMs || f.savedAt || 0) > (existing.mtimeMs || existing.savedAt || 0)) sessionMap.set(key, f);
      }
    });
    return Array.from(sessionMap.values());
  }

  function rfFileDateMs(f) { return f.savedAt || f.createdAt || f.mtimeMs || 0; }

  function rfGetSortFn(order) {
    if (order === 'date-asc') return function (a, b) { return rfFileDateMs(a) - rfFileDateMs(b); };
    if (order === 'name-asc') return function (a, b) { return rfPrettyName(a.filename).localeCompare(rfPrettyName(b.filename)); };
    if (order === 'name-desc') return function (a, b) { return rfPrettyName(b.filename).localeCompare(rfPrettyName(a.filename)); };
    if (order === 'size-desc') return function (a, b) { return (b.size || 0) - (a.size || 0); };
    return function (a, b) { return rfFileDateMs(b) - rfFileDateMs(a); };
  }

  function rfDocTypeInfo(filename) {
    var ext = '.' + (filename || '').split('.').pop().toLowerCase();
    if (RF_IMAGE_EXTS.indexOf(ext) !== -1) return { label: 'Image', cssClass: 'image' };
    if (RF_SOUND_EXTS.indexOf(ext) !== -1) return { label: 'Sound', cssClass: 'sound' };
    if (ext === '.pdf') return { label: 'PDF', cssClass: 'pdf' };
    if (ext === '.epub') return { label: 'Book', cssClass: 'book' };
    return { label: ext.slice(1).toUpperCase(), cssClass: '' };
  }

  function getDocPinDescriptor(fileData) {
    var tpe = fileData._type || 'doc';
    var rel = fileData.relativePath || fileData.filename;
    if (tpe === 'mindmap') {
      return { type: 'mindmap', relativePath: rel, target: 'mindmaps', title: rfPrettyName(fileData.filename) };
    }
    if (tpe === 'doc') {
      return { type: 'doc', relativePath: rel, target: 'docEditorDocs', title: (fileData.filename || '').replace(/\.(md|html)$/i, '') };
    }
    if (tpe === 'lesson') {
      return { type: 'lesson', relativePath: rel, target: 'lessons', title: rfPrettyName(fileData.filename) };
    }
    if (tpe === 'test') {
      return { type: 'test', relativePath: rel, target: 'tests', title: rfPrettyName(fileData.filename) };
    }
    if (tpe === 'schedule') {
      return { type: 'schedule', relativePath: rel, target: 'user', title: (fileData.filename || '').replace(/^schedule-/, '').replace(/\.(js|json)$/i, '') };
    }
    if (tpe === 'refbook') {
      return { type: 'refbook', relativePath: rel, target: 'user', title: rfPrettyName(fileData.filename) };
    }
    return null;
  }

  function openRecentEntry(fileData) {
    if (!global.Desktop || !global.Desktop.isElectron()) return;
    var Desktop = global.Desktop;
    var rel = fileData.relativePath || fileData.filename;
    if (fileData._type === 'mindmap') {
      Desktop.openTool('board.html', global.withBoardCardConfig({
        query: { openSession: '1', openTarget: 'mindmaps', openFilename: fileData.filename, openRelPath: rel }
      }));
    } else if (fileData._type === 'doc') {
      Desktop.openTool('document-editor.html', { query: { editTarget: 'docEditorDocs', editRelPath: rel } });
    } else if (fileData._type === 'lesson') {
      Desktop.openTool('lesson-creator.html', { query: { openLesson: rel } });
    } else if (fileData._type === 'test') {
      Desktop.openTool('test-creator.html', { query: { openTest: rel } });
    } else if (fileData._type === 'schedule') {
      Desktop.openTool('schedule-maker.html', { query: { openSchedule: fileData.filename } });
    } else if (fileData._type === 'refbook') {
      Desktop.openTool('reference-builder.html', { query: { openBook: rel } });
    } else if (fileData._type === 'grade') {
      Desktop.openTool('grade-sheet.html');
    }
  }

  function getDocBadgeMeta(type) {
    var map = {
      mindmap: { key: 'sbTagConstellation', fb: 'Mindmap', cls: 'sb-tag-mindmap' },
      doc: { key: 'sbTagDocument', fb: 'Document', cls: 'sb-tag-doc' },
      lesson: { key: 'sbTagLesson', fb: 'Lesson', cls: 'sb-tag-lesson' },
      test: { key: 'sbTagTest', fb: 'Test', cls: 'sb-tag-test' },
      schedule: { key: 'sbTagSchedule', fb: 'Schedule', cls: 'sb-tag-schedule' },
      refbook: { key: 'sbTagRefbook', fb: 'Book', cls: 'sb-tag-refbook' },
      grade: { key: 'app_gradeSheet_title', fb: 'Grades', cls: 'sb-tag-assignment' }
    };
    var info = map[type] || map.doc;
    return { label: tr(info.key, info.fb), cls: info.cls };
  }

  function getDateBucket(ms) {
    if (!ms) return tr('sbGroupEarlier', 'Earlier');
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var startWeek = startToday - (6 * 86400000);
    if (ms >= startToday) return tr('sbToday', 'Today');
    if (ms >= startWeek) return tr('sbThisWeek', 'This week');
    return tr('sbGroupEarlier', 'Earlier');
  }

  async function listRecentSourcesForSidebar(sources) {
    var docs = [];
    var tasks = [];

    if (sources.indexOf('mindmaps') !== -1) {
      tasks.push(
        global.Desktop.listByPath('mindmaps', '', { extensions: ['.js', '.json', '.cstz', '.zip'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              rfDeduplicateMindmapFiles(r.files).forEach(function (f) {
                var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
                if (rel.indexOf('archived') === -1) docs.push(Object.assign({}, f, { _type: 'mindmap' }));
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('docEditorDocs') !== -1) {
      tasks.push(
        global.Desktop.listByPath('docEditorDocs', '', { extensions: ['.md', '.html'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                var rel = (f.relativePath || '').replace(/\\/g, '/');
                var isHistory = rel.split('/').indexOf('history') !== -1 || /\.v\d{8}-\d{6}\.(md|html)$/i.test(f.filename);
                if (!isHistory && !/-Autosave\./i.test(f.filename || '')) {
                  docs.push(Object.assign({}, f, { _type: 'doc' }));
                }
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('lessons') !== -1) {
      tasks.push(
        global.Desktop.listByPath('lessons', '', { extensions: ['.json', '.js'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                var rel = (f.relativePath || '').replace(/\\/g, '/');
                if (rel.indexOf('archived') === -1 && !/-Autosave\./i.test(f.filename || '')) {
                  docs.push(Object.assign({}, f, { _type: 'lesson' }));
                }
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('tests') !== -1) {
      tasks.push(
        global.Desktop.listByPath('tests', '', { extensions: ['.json', '.js'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                var rel = (f.relativePath || '').replace(/\\/g, '/');
                if (rel.indexOf('archived') === -1 && !/-Autosave\./i.test(f.filename || '')) {
                  docs.push(Object.assign({}, f, { _type: 'test' }));
                }
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('schedules') !== -1) {
      tasks.push(
        global.Desktop.listByPath('user', 'schedules', { extensions: ['.js', '.json'], recursive: false })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
                if (rel.indexOf('schedules/') !== 0) rel = 'schedules/' + rel;
                docs.push(Object.assign({}, f, { relativePath: rel, _type: 'schedule' }));
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('refbooks') !== -1) {
      tasks.push(
        global.Desktop.listByPath('user', 'reference-builder', { extensions: ['.json', '.js'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
                if (rel.indexOf('reference-builder/') !== 0) rel = 'reference-builder/' + rel;
                docs.push(Object.assign({}, f, { relativePath: rel, _type: 'refbook' }));
              });
            }
          }).catch(function () {})
      );
    }
    if (sources.indexOf('grades') !== -1) {
      tasks.push(
        global.Desktop.listByPath('grades', '', { extensions: ['.js'], recursive: true })
          .then(function (r) {
            if (r && r.ok && Array.isArray(r.files)) {
              r.files.forEach(function (f) {
                if (/-test-\d+\.js$/i.test(f.filename || '')) {
                  docs.push(Object.assign({}, f, { _type: 'grade' }));
                }
              });
            }
          }).catch(function () {})
      );
    }

    await Promise.all(tasks);
    return docs;
  }

  async function sbLoadDocs(silent) {
    var list = document.getElementById('sbDocsList');
    if (!list) return;
    var hasItems = !!list.querySelector('.sb-item');
    if (!silent && !hasItems) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbLoading', 'Loading…')) + '</div>';
    }
    if (!global.Desktop || !global.Desktop.isElectron()) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var cfg = getRecentCfg();
    var sources = Array.isArray(cfg.sources) && cfg.sources.length ? cfg.sources : ['mindmaps', 'docEditorDocs'];
    var typeFilter = cfg.typeFilter || 'all';
    var docs = await listRecentSourcesForSidebar(sources);

    if (typeFilter !== 'all') {
      docs = docs.filter(function (d) { return d._type === typeFilter; });
    }

    docs.sort(function (a, b) { return rfFileDateMs(b) - rfFileDateMs(a); });
    var count = Number(cfg.count) || 5;
    docs = docs.slice(0, count);
    if (!docs.length) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var sidebarMindmaps = docs
      .filter(function (f) { return f && f._type === 'mindmap'; })
      .map(function (f) { return Object.assign({}, f, { target: 'mindmaps' }); });
    await rfPrimeSessionTypes(sidebarMindmaps);
    docs = docs.filter(function (f) {
      if (!(f && f._type === 'mindmap')) return true;
      return !rfIsTemplateFile(Object.assign({}, f, { target: 'mindmaps' }));
    });

    if (!docs.length) {
      list.innerHTML = '<div class="sb-empty">' + escHtml(tr('sbEmpty', 'Nothing here yet')) + '</div>';
      return;
    }

    var pinnedKeys = new Set();
    if (global.Pins) {
      try {
        var curPins = await global.Pins.getPins();
        curPins.forEach(function (p) { pinnedKeys.add(global.Pins.pinKey(p)); });
      } catch (_) {}
    }

    var loc = typeof global.getLocale === 'function' ? global.getLocale() : 'en-GB';
    var groupBy = cfg.groupBy || 'none';
    var showInlinePin = cfg.showInlinePin !== false;
    var fragment = document.createDocumentFragment();
    var lastBucket = null;

    docs.forEach(function (f) {
      var ms = rfFileDateMs(f);
      if (groupBy === 'date' || groupBy === 'type') {
        var bucket = groupBy === 'date' ? getDateBucket(ms) : getDocBadgeMeta(f._type).label;
        if (bucket !== lastBucket) {
          lastBucket = bucket;
          var gh = document.createElement('div');
          gh.className = 'sb-group-divider';
          gh.textContent = bucket;
          fragment.appendChild(gh);
        }
      }

      var badge = getDocBadgeMeta(f._type);
      var name = f._type === 'mindmap' ? rfPrettyName(f.filename) : (f.filename || '').replace(/\.(md|html|js|json)$/i, '');
      var dateLbl = ms ? new Date(ms).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      var pinDesc = getDocPinDescriptor(f);
      var isPinned = pinDesc && global.Pins ? pinnedKeys.has(global.Pins.pinKey(pinDesc)) : false;

      var item = document.createElement('div');
      item.className = 'sb-item sb-doc-item';
      item.innerHTML =
        '<div class="sb-item-top">' +
          '<span class="sb-tag ' + badge.cls + '">' + escHtml(badge.label) + '</span>' +
          (dateLbl ? '<span class="sb-date">' + escHtml(dateLbl) + '</span>' : '') +
          (showInlinePin && pinDesc
            ? '<button type="button" class="sb-quick-pin-btn' + (isPinned ? ' is-pinned' : '') + '" title="' + escHtml(isPinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar')) + '"><img src="assets/icons/pin.svg" class="btn-icon-xs" alt="" /></button>'
            : '') +
        '</div>' +
        '<div class="sb-name" title="' + escHtml(name) + '">' + escHtml(name) + '</div>';

      var qPinBtn = item.querySelector('.sb-quick-pin-btn');
      if (qPinBtn && pinDesc && global.Pins) {
        qPinBtn.addEventListener('click', async function (e) {
          e.stopPropagation();
          var already = await global.Pins.isPinned(pinDesc);
          if (already) {
            await global.Pins.unpinItem(pinDesc);
            qPinBtn.classList.remove('is-pinned');
          } else {
            await global.Pins.pinItem(pinDesc);
            qPinBtn.classList.add('is-pinned');
          }
          if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
        });
      }

      item.addEventListener('click', function () { openRecentEntry(f); });
      if (typeof global.sbDocAttachCtx === 'function') global.sbDocAttachCtx(item, f);
      fragment.appendChild(item);
    });
    list.replaceChildren(fragment);
  }

  async function rfRunContentSearch() {
    var search = document.getElementById('rfSearchBox').value.trim().toLowerCase();
    if (!search) { rfApplyFilters(); return; }
    rfApplyFilters();

    if (!global.Desktop || !global.Desktop.isElectron() || typeof global.Desktop.readByPath !== 'function') return;
    var toRead = rfAllFiles.concat(rfAllArchivedFiles).filter(function (f) {
      var key = (f.target || 'mindmaps') + ':' + (f.relativePath || f.filename);
      return !rfContentCache.has(key);
    });
    if (!toRead.length) return;

    var BATCH = 6;
    for (var i = 0; i < toRead.length; i += BATCH) {
      if (document.getElementById('rfSearchBox').value.trim().toLowerCase() !== search) return;
      await Promise.all(toRead.slice(i, i + BATCH).map(async function (f) {
        var key = (f.target || 'mindmaps') + ':' + (f.relativePath || f.filename);
        try {
          var res = await global.Desktop.readByPath(f.target || 'mindmaps', f.relativePath || f.filename);
          rfContentCache.set(key, (res && res.content) ? rfExtractSearchText(res.content) : '');
        } catch (e) {
          rfContentCache.set(key, '');
        }
      }));
      if (document.getElementById('rfSearchBox').value.trim().toLowerCase() === search) {
        rfApplyFilters();
      }
    }
  }

  function rfMakeRow(tag, name, nameTitle, meta, btn) {
    var row = document.createElement('div');
    row.className = 'rf-file-row';
    var tagEl = document.createElement('span');
    tagEl.className = 'rf-type-tag';
    tagEl.textContent = tag;
    var fi = document.createElement('div');
    fi.className = 'rf-file-info';
    var nm = document.createElement('div');
    nm.className = 'rf-file-name';
    nm.textContent = name;
    nm.title = nameTitle;
    var mt = document.createElement('div');
    mt.className = 'rf-file-meta';
    mt.textContent = meta;
    fi.appendChild(nm);
    fi.appendChild(mt);
    row.appendChild(tagEl);
    row.appendChild(fi);
    if (btn) row.appendChild(btn);
    return row;
  }

  function rfRenderFiles(files) {
    var list = document.getElementById('rfFileList');
    if (!list) return;
    if (!files.length) {
      list.innerHTML = '<div class="rf-state-msg"><span class="rf-state-icon"><img src="assets/icons/folder.svg" class="rf-state-icon-img" alt="" /></span>' + escHtml(tr('rfNoFiles', 'No files found.')) + '</div>';
      return;
    }
    var frag = document.createDocumentFragment();
    var search = document.getElementById('rfSearchBox').value.trim().toLowerCase();
    files.forEach(function (f) {
      var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
      var isArchived = rel.split('/').indexOf('archived') !== -1;
      var label = isArchived ? tr('rfArchivedLabel', 'Archived') : (RF_TYPE_LABELS[f.target] || f.target);
      var kb = f.size ? (f.size / 1024).toFixed(1) + ' KB' : '';
      var stripped = rfStripClassPrefix(f.filename);
      var meta = (stripped.className ? stripped.className + ' · ' : '') + rfFormatDate(rfFileDateMs(f)) + (kb ? ' · ' + kb : '');
      var btn = document.createElement('button');
      btn.className = 'rf-open-btn';
      btn.textContent = tr('rfOpenInBoard', 'Open in Board');
      btn.addEventListener('click', function () { rfOpenFile(f.target, f.filename, f.relativePath); });
      var row = rfMakeRow(label, stripped.title, f.filename, meta, btn);
      if (typeof global.rfAttachCtx === 'function') global.rfAttachCtx(row, f);
      if (search) {
        var cached = rfContentCache.get((f.target || 'mindmaps') + ':' + (f.relativePath || f.filename));
        if (cached) {
          var snippet = rfGetSnippet(cached, search);
          if (snippet) {
            var fi = row.querySelector('.rf-file-info');
            if (fi) {
              var snEl = document.createElement('div');
              snEl.className = 'rf-file-snippet';
              snEl.textContent = snippet;
              fi.appendChild(snEl);
            }
          }
        }
      }
      frag.appendChild(row);
    });
    list.replaceChildren(frag);
  }

  function rfRenderEditorDocs(files) {
    var heading = document.getElementById('rfEditorDocsHeading');
    var list = document.getElementById('rfEditorDocsList');
    if (!heading || !list) return;
    if (!files.length) { heading.style.display = 'none'; list.innerHTML = ''; return; }
    heading.style.display = '';
    var frag = document.createDocumentFragment();
    files.forEach(function (f) {
      var ext = (f.filename || '').split('.').pop().toLowerCase();
      var tag = f._type && f._type !== 'doc' ? getDocBadgeMeta(f._type).label : ext.toUpperCase();
      var kb = f.size ? (f.size / 1024).toFixed(1) + ' KB' : '';
      var meta = rfFormatDate(f.mtimeMs || f.savedAt || 0) + (kb ? ' · ' + kb : '');
      var btn = document.createElement('button');
      btn.className = 'rf-open-btn';
      if (f._type === 'lesson') btn.textContent = tr('app_lessonCreator_title', 'Lesson Creator');
      else if (f._type === 'test') btn.textContent = tr('app_testCreator_title', 'Test Creator');
      else if (f._type === 'schedule') btn.textContent = tr('sbOpenInScheduleMaker', 'Schedule Maker');
      else if (f._type === 'refbook') btn.textContent = tr('app_referenceBuilder_title', 'Reference Builder');
      else btn.textContent = tr('sbOpenInDocEditor', 'Open in Doc Editor');

      btn.addEventListener('click', function () {
        if (f._type && f._type !== 'doc') {
          openRecentEntry(f);
        } else if (global.Desktop && global.Desktop.isElectron()) {
          global.Desktop.openTool('document-editor.html', { query: { editTarget: f.target || 'docEditorDocs', editRelPath: f.relativePath || f.filename } });
        }
      });
      var name = (f.filename || '').replace(/\.(md|html|js|json)$/i, '');
      var row = rfMakeRow(tag, name, f.relativePath || f.filename, meta, btn);
      if (typeof global.rfAttachCtx === 'function') global.rfAttachCtx(row, f);
      frag.appendChild(row);
    });
    list.replaceChildren(frag);
  }

  function rfRenderDocs(files) {
    var heading = document.getElementById('rfDocsHeading');
    var list = document.getElementById('rfDocsList');
    if (!heading || !list) return;
    if (!files.length) { heading.style.display = 'none'; list.innerHTML = ''; return; }
    heading.style.display = '';
    var frag = document.createDocumentFragment();
    files.forEach(function (f) {
      var info = rfDocTypeInfo(f.filename);
      var kb = f.size ? (f.size / 1024).toFixed(1) + ' KB' : '';
      var isPdf = /\.pdf$/i.test(f.filename || '');
      var btn = document.createElement('button');
      btn.className = 'rf-open-btn';
      if (isPdf) {
        btn.textContent = tr('fmOpenInPdfStudio', 'Open in PDF Viewer');
        btn.addEventListener('click', function () {
          if (global.Desktop && global.Desktop.isElectron()) {
            global.Desktop.openTool('viewer.html', { query: { openTarget: f.target || 'user', openRelPath: f.relativePath || f.filename } });
          }
        });
      } else {
        btn.textContent = tr('fmOpenInSystem', 'Open file in system');
        btn.addEventListener('click', async function () {
          if (!global.Desktop || !global.Desktop.isElectron()) return;
          var res = await global.Desktop.openNative(f.target || 'user', f.relativePath || f.filename);
          if (res && !res.ok && typeof global.showToast === 'function') global.showToast(tr('fmOpenNativeFailed', 'Could not open file.'), true);
        });
      }
      var row = rfMakeRow(info.label, f.filename, f.relativePath || f.filename, rfFormatDate(f.mtimeMs) + (kb ? ' · ' + kb : ''), btn);
      if (typeof global.rfAttachCtx === 'function') global.rfAttachCtx(row, f);
      frag.appendChild(row);
    });
    list.replaceChildren(frag);
  }

  function rfMatchesSearch(f, isSession, search) {
    if (!search) return true;
    var fn = (f.filename || '').toLowerCase();
    if (fn.indexOf(search) !== -1) return true;
    var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/').toLowerCase();
    if (rel.indexOf(search) !== -1) return true;
    if (isSession) {
      var sp = rfStripClassPrefix(f.filename);
      var searchable = ((sp.className ? sp.className + ' ' : '') + sp.title).toLowerCase();
      if (searchable.indexOf(search) !== -1) return true;
      var key = (f.target || 'mindmaps') + ':' + (f.relativePath || f.filename);
      if (rfContentCache.has(key) && rfContentCache.get(key).indexOf(search) !== -1) return true;
    }
    return false;
  }

  function rfApplyFilters() {
    var filterEl = document.getElementById('rfTypeFilter');
    var searchEl = document.getElementById('rfSearchBox');
    var sortEl = document.getElementById('rfSortOrder');
    if (!filterEl || !searchEl || !sortEl) return;

    var filter = filterEl.value;
    var search = searchEl.value.trim().toLowerCase();
    var sort = sortEl.value;

    var cfg = getRecentCfg();
    if (cfg.rememberModalFilters && global.LauncherConfig) {
      global.LauncherConfig.update({ recent: { modalFilter: filter, modalSort: sort } }, false);
    }

    var isDoc = RF_DOC_TYPE_FILTERS.indexOf(filter) !== -1;
    var isSess = RF_SESSION_TYPES.indexOf(filter) !== -1;
    var isEditor = filter === 'doceditor';
    var isExtra = ['lesson', 'test', 'schedule', 'refbook'].indexOf(filter) !== -1;

    var sessionPool = (search && !isDoc && !isEditor && !isExtra) ? rfAllFiles.concat(rfAllArchivedFiles) : rfAllFiles;
    var ff = (isDoc || isEditor || isExtra) ? [] : sessionPool.filter(function (f) {
      if (isSess && f.target !== filter) return false;
      return rfMatchesSearch(f, true, search);
    });
    ff.sort(rfGetSortFn(sort));
    rfRenderFiles(ff);

    var editorPool = [];
    if (!isDoc && !isSess) {
      if (!isExtra) {
        editorPool = editorPool.concat((search ? rfAllEditorDocs.concat(rfAllArchivedEditorDocs) : rfAllEditorDocs));
      }
      if (!isEditor) {
        editorPool = editorPool.concat(rfAllExtraDocs.filter(function (f) { return !isExtra || f._type === filter; }));
      }
    }
    var fe = editorPool.filter(function (f) { return rfMatchesSearch(f, false, search); });
    fe.sort(rfGetSortFn(sort));
    rfRenderEditorDocs(fe);

    var fd = (isSess || isEditor || isExtra) ? [] : rfAllDocs.filter(function (f) {
      if (isDoc && rfDocTypeInfo(f.filename).cssClass !== filter) return false;
      return rfMatchesSearch(f, false, search);
    });
    fd.sort(rfGetSortFn(sort));
    rfRenderDocs(fd);

    var total = ff.length + fe.length + fd.length;
    var fileWord = total === 1 ? tr('rfFile', 'file') : tr('rfFiles', 'files');
    var countEl = document.getElementById('rfResultCount');
    if (countEl) countEl.textContent = total + ' ' + fileWord;
  }

  function rfOpenFile(target, filename, relativePath) {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      if (typeof global.showToast === 'function') global.showToast(tr('rfElectronRequired', 'Opening files requires the Electron desktop app.'), true);
      return;
    }
    global.Desktop.openTool('board.html', global.withBoardCardConfig({
      query: { openSession: '1', openTarget: target, openFilename: filename, openRelPath: relativePath || filename }
    }));
  }

  async function rfLoadRecentSources() {
    rfAllFiles = [];
    rfAllDocs = [];
    rfAllEditorDocs = [];
    rfAllExtraDocs = [];
    rfAllArchivedFiles = [];
    rfAllArchivedEditorDocs = [];

    var results = await Promise.all([
      global.Desktop.listByPath('mindmaps', '', { extensions: ['.js', '.json', '.cstz', '.zip'], recursive: true }).catch(function () { return null; }),
      global.Desktop.listByPath('user', 'custom-data', { extensions: RF_DOC_EXTS, recursive: true }).catch(function () { return null; }),
      global.Desktop.listByPath('docEditorDocs', '', { extensions: ['.md', '.html'], recursive: true }).catch(function () { return null; }),
      global.Desktop.readByPath('user', 'class-groups.js').catch(function () { return null; }),
      listRecentSourcesForSidebar(['lessons', 'tests', 'schedules', 'refbooks']).catch(function () { return []; })
    ]);

    var r = results[0];
    var d = results[1];
    var e = results[2];
    var cgr = results[3];
    rfAllExtraDocs = Array.isArray(results[4]) ? results[4] : [];

    if (r && r.ok && Array.isArray(r.files)) {
      rfDeduplicateMindmapFiles(r.files).forEach(function (f) {
        var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
        var fWithTarget = Object.assign({}, f, { target: 'mindmaps' });
        if (rel.split('/').indexOf('archived') !== -1) rfAllArchivedFiles.push(fWithTarget);
        else rfAllFiles.push(fWithTarget);
      });
    }

    try {
      var allSessions = rfAllFiles.concat(rfAllArchivedFiles);
      if (allSessions.length) {
        await rfPrimeSessionTypes(allSessions);
        rfAllFiles = rfAllFiles.filter(function (f) { return !rfIsTemplateFile(f); });
        rfAllArchivedFiles = rfAllArchivedFiles.filter(function (f) { return !rfIsTemplateFile(f); });
      }
    } catch (err) {}

    if (d && d.ok && Array.isArray(d.files)) {
      rfAllDocs = d.files.filter(function (f) {
        var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
        return rel.split('/').indexOf('archived') === -1;
      }).map(function (f) {
        var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
        var fullRel = rel.startsWith('custom-data/') ? rel : ('custom-data/' + rel);
        return Object.assign({}, f, { target: 'user', relativePath: fullRel });
      });
    }

    if (e && e.ok && Array.isArray(e.files)) {
      var allEditorDocs = e.files.filter(function (f) {
        var rel = (f.relativePath || f.filename || '').replace(/\\/g, '/');
        return !rel.startsWith('history/') && !/\.v\d{8}-\d{6}\.(md|html)$/i.test(f.filename || '');
      }).map(function (f) { return Object.assign({}, f, { target: 'docEditorDocs' }); });
      rfAllEditorDocs = allEditorDocs.filter(function (f) {
        return (f.relativePath || f.filename || '').replace(/\\/g, '/').split('/').indexOf('archived') === -1;
      });
      rfAllArchivedEditorDocs = allEditorDocs.filter(function (f) {
        return (f.relativePath || f.filename || '').replace(/\\/g, '/').split('/').indexOf('archived') !== -1;
      });
    }

    rfGroupMeta = {};
    if (cgr && cgr.content) rfGroupMeta = rfParseClassGroups(cgr.content);
  }

  async function openRecentFilesModal() {
    var overlay = document.getElementById('rfModal');
    if (!overlay) return;
    rfAllFiles = []; rfAllDocs = []; rfAllEditorDocs = []; rfAllExtraDocs = [];
    rfAllArchivedFiles = []; rfAllArchivedEditorDocs = [];
    rfContentCache.clear();
    rfSessionTypeCache.clear();
    if (rfContentSearchTimer) { clearTimeout(rfContentSearchTimer); rfContentSearchTimer = null; }
    document.getElementById('rfFileList').innerHTML = '<div class="rf-state-msg"><span class="rf-state-icon"><img src="assets/icons/clock.svg" class="rf-state-icon-img" alt="" /></span>' + escHtml(tr('rfLoading', 'Loading files…')) + '</div>';
    document.getElementById('rfDocsList').innerHTML = '';
    document.getElementById('rfDocsHeading').style.display = 'none';
    document.getElementById('rfResultCount').textContent = '';
    document.getElementById('rfSearchBox').value = '';

    var cfg = getRecentCfg();
    document.getElementById('rfTypeFilter').value = (cfg.rememberModalFilters && cfg.modalFilter) ? cfg.modalFilter : 'all';
    document.getElementById('rfSortOrder').value = (cfg.rememberModalFilters && cfg.modalSort) ? cfg.modalSort : 'date-desc';

    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';

    if (!global.Desktop || !global.Desktop.isElectron()) {
      document.getElementById('rfFileList').innerHTML = '<div class="rf-state-msg"><span class="rf-state-icon"><img src="assets/icons/error.svg" class="rf-state-icon-img" alt="" /></span>' + escHtml(tr('rfElectronRequiredPage', 'This page requires the Electron desktop app.')) + '</div>';
      return;
    }

    await rfLoadRecentSources();
    rfApplyFilters();
  }

  function closeRecentFilesModal() {
    var m = document.getElementById('rfModal');
    if (m) m.classList.remove('open');
    document.body.style.overflow = '';
  }

  async function launcherRefreshDocsLive() {
    var sidebarOpen = (typeof global.sbIsOpen === 'function') ? global.sbIsOpen() : false;
    if (sidebarOpen) await sbLoadDocs(true).catch(function () {});
    var rfModal = document.getElementById('rfModal');
    if (rfModal && rfModal.classList.contains('open') && global.Desktop && global.Desktop.isElectron()) {
      await rfLoadRecentSources();
      rfApplyFilters();
    }
  }

  function launcherScheduleDocsRefresh() {
    if (typeof global.sbScheduleSync === 'function') global.sbScheduleSync({ docs: true });
    else launcherRefreshDocsLive().catch(function () {});
  }

  function initRecentControls() {
    var rfClose = document.getElementById('rfModalClose');
    var rfModal = document.getElementById('rfModal');
    if (rfClose) rfClose.addEventListener('click', closeRecentFilesModal);
    if (rfModal) rfModal.addEventListener('click', function (e) { if (e.target === rfModal) closeRecentFilesModal(); });

    var rfSearch = document.getElementById('rfSearchBox');
    if (rfSearch) {
      rfSearch.addEventListener('input', function () {
        if (rfContentSearchTimer) clearTimeout(rfContentSearchTimer);
        var val = this.value.trim().toLowerCase();
        if (!val) { rfApplyFilters(); return; }
        rfContentSearchTimer = setTimeout(rfRunContentSearch, 300);
      });
    }
    var rfType = document.getElementById('rfTypeFilter');
    if (rfType) rfType.addEventListener('change', rfApplyFilters);
    var rfSort = document.getElementById('rfSortOrder');
    if (rfSort) rfSort.addEventListener('change', rfApplyFilters);

    var sbTypeFilter = document.getElementById('sbDocsTypeFilter');
    if (sbTypeFilter) {
      var cfg = getRecentCfg();
      sbTypeFilter.value = cfg.typeFilter || 'all';
      sbTypeFilter.addEventListener('change', function () {
        if (global.LauncherConfig) {
          global.LauncherConfig.update({ recent: { typeFilter: sbTypeFilter.value } }, false);
        }
        sbLoadDocs(true);
      });
    }
  }

  global.rfGroupMeta = rfGroupMeta;
  global.rfParseClassGroups = rfParseClassGroups;
  global.sbResolveClassTitle = sbResolveClassTitle;
  global.rfPrettyName = rfPrettyName;
  global.rfStripClassPrefix = rfStripClassPrefix;
  global.rfDeduplicateMindmapFiles = rfDeduplicateMindmapFiles;
  global.rfFileDateMs = rfFileDateMs;
  global.rfPrimeSessionTypes = rfPrimeSessionTypes;
  global.rfIsTemplateFile = rfIsTemplateFile;
  global.rfDisplaySessionName = rfDisplaySessionName;
  global.rfLoadRecentSources = rfLoadRecentSources;
  global.rfApplyFilters = rfApplyFilters;
  global.openRecentFilesModal = openRecentFilesModal;
  global.closeRecentFilesModal = closeRecentFilesModal;
  global.launcherRefreshDocsLive = launcherRefreshDocsLive;
  global.launcherScheduleDocsRefresh = launcherScheduleDocsRefresh;
  global.sbLoadDocs = sbLoadDocs;
  global.initLauncherRecent = initRecentControls;
  global.getRfFilesState = function () {
    return { files: rfAllFiles, archivedFiles: rfAllArchivedFiles, docs: rfAllDocs };
  };
  global.setRfFilesState = function (patch) {
    if (patch.files) rfAllFiles = patch.files;
    if (patch.archivedFiles) rfAllArchivedFiles = patch.archivedFiles;
    if (patch.docs) rfAllDocs = patch.docs;
  };
})(window);
