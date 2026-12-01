/**
 * Launcher Calendar Event Context Menu (sb-cal-agenda-item)
 * Mirrors Planner's entry context menu actions (Board file creation/opening,
 * Lesson Plan, Class Management, Grade Sheet, Links & Tags) plus Launcher
 * "Open in Planner" and "Pin to sidebar".
 */
(function (global) {
  'use strict';

  var _boardIndexCache = null; // { byLinkId: { [linkId]: [{ target, filename, relativePath, savedAt }] } }
  var _lessonIndexCache = null; // { byId: {}, byEntryId: {}, bySlotKey: {} }

  function tr(key, fallback) {
    try {
      if (typeof global.t === 'function') {
        var val = global.t(key);
        if (val && val !== key) return val;
      }
      if (global.i18n && typeof global.i18n.t === 'function') {
        var val2 = global.i18n.t(key);
        if (val2 && val2 !== key) return val2;
      }
    } catch (e) {}
    return fallback;
  }

  function resolveClassName(classId, customName) {
    if (typeof global.sbResolveClassTitle === 'function') {
      return global.sbResolveClassTitle(classId, customName) || '';
    }
    return customName || '';
  }

  function todayStr() {
    if (typeof global.sbTodayStr === 'function') return global.sbTodayStr();
    return new Date().toISOString().slice(0, 10);
  }

  function openWithBoardConfig(opts) {
    if (typeof global.withBoardCardConfig === 'function') {
      return global.withBoardCardConfig(opts);
    }
    return opts;
  }

  function boardLinkId(slot) {
    if (!slot) return '';
    if (slot.entryId) return String(slot.entryId);
    if (!slot.classId || !slot.date) return '';
    return 'sched:' + String(slot.classId) + ':' + String(slot.date) + ':' + String(slot.time || '');
  }

  function boardBaseName(slot) {
    if (!slot) return 'planner-entry';
    var bits = [];
    if (slot.date) bits.push(String(slot.date));
    if (slot.classId) bits.push(resolveClassName(slot.classId, slot.className));
    if (slot.time) bits.push(String(slot.time).replace(/:/g, '-'));
    if (slot.topic) bits.push(String(slot.topic).trim());
    var base = bits.filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
    return base || 'planner-entry';
  }

  function buildBoardSessionData(slot, linkId) {
    var now = Date.now();
    return {
      _type: 'constellation',
      _version: 1,
      _createdAt: now,
      _savedAt: now,
      _plannerEntryIds: linkId ? [linkId] : [],
      _plannerEntryId: linkId || '',
      _classGroup: String((slot && slot.classId) || ''),
      dateCreated: new Date(now).toISOString(),
      title: boardBaseName(slot),
      attachments: [],
      currentPage: 0,
      nodes: [],
      edges: [],
      groups: [],
      masks: [],
      notes: [],
      drawings: [],
      shapes: [],
      tables: [],
      media: [],
      backgroundPdf: null,
      boardBg: null,
      boardBgColor: null,
      boardBackgroundColor: null
    };
  }

  function getGsSemesterForDate(dateStr) {
    try {
      var cfg = global.sbPlannerCfg || (global.LauncherCalendar && global.LauncherCalendar._cfg) || null;
      if (cfg && Array.isArray(cfg.semesters) && dateStr) {
        for (var i = 0; i < cfg.semesters.length; i++) {
          var s = cfg.semesters[i];
          if (s && s.start && s.end && dateStr >= s.start && dateStr <= s.end) {
            return ((i + 1) % 2 === 0) ? 'sem2' : 'sem1';
          }
        }
      }
    } catch (e) {}
    return 'sem1';
  }

  function normalizeEntryIds(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    }
    var s = String(raw || '').trim();
    return s ? [s] : [];
  }

  function invalidateBoardCache() {
    _boardIndexCache = null;
  }

  function invalidateLessonPlanCache() {
    _lessonIndexCache = null;
  }

  async function ensureBoardIndex() {
    if (_boardIndexCache) return _boardIndexCache;
    var byLinkId = Object.create(null);
    if (!global.Desktop || !global.Desktop.isElectron() || typeof global.Desktop.listByPath !== 'function') {
      _boardIndexCache = { byLinkId: byLinkId };
      return _boardIndexCache;
    }
    try {
      var res = await global.Desktop.listByPath('mindmaps', '', {
        extensions: ['.cstz', '.js', '.json'],
        recursive: true,
        excludeDirs: ['archived', 'history', 'pics', 'sounds', 'videos', 'pdf', 'templates']
      });
      var files = (res && res.ok && Array.isArray(res.files)) ? res.files : [];
      var BATCH = 8;
      for (var i = 0; i < files.length; i += BATCH) {
        var chunk = files.slice(i, i + BATCH);
        await Promise.all(chunk.map(async function (f) {
          var rel = String((f && (f.relativePath || f.filename)) || '').replace(/\\/g, '/');
          if (!rel) return;
          if (rel.startsWith('history/') || rel.indexOf('/history/') !== -1) return;
          if (/\.v\d{8}-\d{6}\.(js|json|cstz|zip)$/i.test(rel) || /-Autosave\.(js|json|cstz|zip)$/i.test(rel)) return;
          var ids = [];
          var savedAt = f.mtimeMs || 0;
          try {
            if (/\.cstz$/i.test(rel) && typeof global.Desktop.inspectBoardArchive === 'function') {
              var insp = await global.Desktop.inspectBoardArchive('mindmaps', rel);
              if (insp && insp.ok && insp.manifest) {
                ids = ids.concat(normalizeEntryIds(insp.manifest.plannerEntryIds));
                ids = ids.concat(normalizeEntryIds(insp.manifest.plannerEntryId));
                if (insp.manifest.savedAt) savedAt = Number(insp.manifest.savedAt) || savedAt;
              }
            } else if (typeof global.Desktop.readByPath === 'function') {
              var rd = await global.Desktop.readByPath('mindmaps', rel);
              if (rd && rd.content) {
                var mSingle = rd.content.match(/"_plannerEntryId"\s*:\s*"([^"]+)"/);
                if (mSingle && mSingle[1]) ids.push(mSingle[1]);
                var mArr = rd.content.match(/"_plannerEntryIds"\s*:\s*\[([^\]]*)\]/);
                if (mArr && mArr[1]) {
                  var parts = mArr[1].match(/"([^"]+)"/g) || [];
                  parts.forEach(function (p) { ids.push(p.replace(/"/g, '')); });
                }
              }
            }
          } catch (e) {}
          ids.forEach(function (id) {
            if (!id) return;
            if (!byLinkId[id]) byLinkId[id] = [];
            byLinkId[id].push({
              target: 'mindmaps',
              filename: f.filename || rel.split('/').pop() || '',
              relativePath: rel,
              savedAt: savedAt
            });
          });
        }));
      }
    } catch (e) {}
    _boardIndexCache = { byLinkId: byLinkId };
    return _boardIndexCache;
  }

  async function ensureLessonPlanIndex() {
    if (_lessonIndexCache) return _lessonIndexCache;
    var byId = Object.create(null);
    var byEntryId = Object.create(null);
    var bySlotKey = Object.create(null);
    if (!global.Desktop || !global.Desktop.isElectron() || typeof global.Desktop.listByPath !== 'function') {
      _lessonIndexCache = { byId: byId, byEntryId: byEntryId, bySlotKey: bySlotKey };
      return _lessonIndexCache;
    }
    try {
      var res = await global.Desktop.listByPath('user', 'lessons', { extensions: ['.json'] });
      var files = (res && res.ok && Array.isArray(res.files)) ? res.files : [];
      var BATCH = 8;
      for (var i = 0; i < files.length; i += BATCH) {
        var chunk = files.slice(i, i + BATCH);
        await Promise.all(chunk.map(async function (f) {
          var rel = f.relativePath || ('lessons/' + (f.filename || ''));
          if (!rel) return;
          try {
            var rd = await global.Desktop.readByPath('user', rel);
            if (!rd || !rd.content) return;
            var plan = JSON.parse(rd.content);
            if (!plan || !plan.id) return;
            var info = {
              id: String(plan.id),
              title: plan.title || '',
              classId: plan.classId ? String(plan.classId) : '',
              date: plan.date ? String(plan.date) : '',
              plannerEntryId: plan.plannerEntryId ? String(plan.plannerEntryId) : ''
            };
            byId[info.id] = info;
            if (info.plannerEntryId) byEntryId[info.plannerEntryId] = info;
            if (info.classId && info.date) {
              var sk = info.classId + ':' + info.date;
              if (!bySlotKey[sk]) bySlotKey[sk] = [];
              bySlotKey[sk].push(info);
            }
          } catch (e) {}
        }));
      }
    } catch (e) {}
    _lessonIndexCache = { byId: byId, byEntryId: byEntryId, bySlotKey: bySlotKey };
    return _lessonIndexCache;
  }

  function findLinkedLessonPlan(slot, lpIdx) {
    if (!slot || !lpIdx) return null;
    if (slot.lessonPlanId === '__unlinked__') return null;
    if (slot.lessonPlanId && lpIdx.byId[String(slot.lessonPlanId)]) {
      return lpIdx.byId[String(slot.lessonPlanId)];
    }
    if (slot.entryId && lpIdx.byEntryId[String(slot.entryId)]) {
      return lpIdx.byEntryId[String(slot.entryId)];
    }
    if (slot.classId && slot.date) {
      var list = lpIdx.bySlotKey[String(slot.classId) + ':' + String(slot.date)];
      if (list && list.length) return list[0];
    }
    return null;
  }

  function openBoardSessionFile(session) {
    if (!session) return;
    if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('board.html', openWithBoardConfig({
        query: {
          openSession: '1',
          openTarget: session.target || 'mindmaps',
          openFilename: session.filename || (String(session.relativePath || '').split('/').pop() || ''),
          openRelPath: session.relativePath || ''
        }
      }));
    } else {
      global.open('pages/board.html', '_blank');
    }
  }

  async function createAndOpenBoardFile(slot, linkId) {
    if (!global.Desktop || !global.Desktop.isElectron() ||
        (typeof global.Desktop.saveBoardArchive !== 'function' && typeof global.Desktop.saveFiles !== 'function')) {
      if (typeof global.showToast === 'function') {
        global.showToast(tr('pl_boardCreateErr', 'Could not create board file.'), true);
      }
      return;
    }
    try {
      var baseName = boardBaseName(slot);
      var classSubdir = (slot && slot.classId)
        ? String(resolveClassName(slot.classId, slot.className) || '').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_')
        : '';
      var sessionData = buildBoardSessionData(slot, linkId);
      var createdRelPath = '';
      var createdFilename = '';

      if (typeof global.Desktop.saveBoardArchive === 'function') {
        var now = Date.now();
        var manifest = {
          version: 1,
          format: 'cstz',
          title: baseName,
          classGroup: String((slot && slot.classId) || ''),
          plannerEntryIds: linkId ? [linkId] : [],
          plannerEntryId: linkId || '',
          pageCount: 1,
          nodeCount: 0,
          createdAt: Number(sessionData._createdAt) || now,
          dateCreated: sessionData.dateCreated || new Date(now).toISOString(),
          updatedAt: now,
          savedAt: now
        };
        var archiveEntries = [
          { name: 'manifest.json', data: JSON.stringify(manifest, null, 2), encoding: 'utf8', store: true },
          { name: 'board.json', data: JSON.stringify(sessionData, null, 2), encoding: 'utf8', store: true }
        ];
        createdFilename = baseName + '.cstz';
        var result = await global.Desktop.saveBoardArchive('mindmaps', createdFilename, archiveEntries, classSubdir || undefined);
        if (!result || result.ok === false) {
          throw new Error((result && result.error) || tr('pl_boardCreateErr', 'Could not create board file.'));
        }
        createdRelPath = result.relativePath || (classSubdir ? (classSubdir + '/' + createdFilename) : createdFilename);
      } else {
        createdFilename = baseName + '.js';
        var content = 'window.CONSTELLATION_SESSION_EXPORT = ' + JSON.stringify(sessionData, null, 2) + ';\n';
        var result2 = await global.Desktop.saveFiles('mindmaps', [{
          filename: createdFilename,
          subdir: baseName,
          content: content,
          encoding: 'utf8'
        }]);
        if (!result2 || result2.ok === false) {
          throw new Error((result2 && result2.error) || tr('pl_boardCreateErr', 'Could not create board file.'));
        }
        createdRelPath = baseName + '/' + createdFilename;
      }

      invalidateBoardCache();
      if (typeof global.launcherScheduleDocsRefresh === 'function') {
        global.launcherScheduleDocsRefresh();
      } else if (typeof global.sbLoadDocs === 'function') {
        global.sbLoadDocs(true).catch(function () {});
      }

      openBoardSessionFile({
        target: 'mindmaps',
        filename: createdFilename,
        relativePath: createdRelPath
      });
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast((err && err.message) ? err.message : tr('pl_boardCreateErr', 'Could not create board file.'), true);
      }
    }
  }

  function openGradeSheetForSlot(slot) {
    var clsId = (slot.gsLink && slot.gsLink.classId) || slot.classId || '';
    var clsSlug = (slot.gsLink && slot.gsLink.classSlug) || '';
    var clsName = resolveClassName(clsId, slot.className) || '';
    var sem = (slot.gsLink && slot.gsLink.semester) || slot.semester || getGsSemesterForDate(slot.date) || 'sem1';
    var testIdx = (slot.gsLink && typeof slot.gsLink.testIndex === 'number')
      ? String(slot.gsLink.testIndex)
      : (typeof slot.testIndex === 'number' ? String(slot.testIndex) : '');

    var query = {
      class: clsName || clsSlug || clsId,
      classId: clsId,
      groupId: clsId,
      group: clsId,
      classSlug: clsSlug,
      className: clsName,
      sem: sem,
      testIndex: testIdx,
      date: slot.date || '',
      testName: slot.topic || ''
    };
    try {
      localStorage.setItem('cmt-grade-sheet-nav', JSON.stringify(query));
    } catch (e) {}
    if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('grade-sheet.html', { query: query });
    } else {
      var params = new URLSearchParams(query);
      global.open('pages/grade-sheet.html?' + params.toString(), '_blank');
    }
  }

  function openClassManagementForSlot(slot) {
    var cId = slot.classId || '';
    if (!cId) return;
    var dateVal = slot.date || '';
    var entId = slot.entryId || '';
    if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('class-management.html', {
        query: {
          classId: String(cId),
          date: String(dateVal),
          plannerEntryId: String(entId)
        }
      });
    } else {
      try {
        localStorage.setItem('cmt-cm-nav', JSON.stringify({ classId: cId, date: dateVal, plannerEntryId: entId }));
      } catch (e) {}
      global.open('pages/class-management.html', '_blank');
    }
  }

  function openLessonPlanForSlot(slot, linkedPlan) {
    if (linkedPlan && linkedPlan.id) {
      if (global.Desktop && global.Desktop.isElectron()) {
        global.Desktop.openTool('lesson-creator.html', { query: { planId: String(linkedPlan.id) } });
      } else {
        global.open('pages/lesson-creator.html?planId=' + encodeURIComponent(String(linkedPlan.id)), '_blank');
      }
      return;
    }
    var query = {
      classId: String(slot.classId || ''),
      date: String(slot.date || ''),
      plannerEntryId: String(slot.entryId || ''),
      title: String(slot.topic || '')
    };
    if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('lesson-creator.html', { query: query });
    } else {
      var params = new URLSearchParams(query);
      global.open('pages/lesson-creator.html?' + params.toString(), '_blank');
    }
  }

  function showDeadlineContextMenu(clientX, clientY, slot) {
    var snoozeKey = slot.classId + '|' + slot.semester + '|' + slot.testIndex;
    var today = todayStr();
    var snoozes = {};
    try { snoozes = JSON.parse(localStorage.getItem('cmt-deadline-snoozes') || '{}'); } catch (ex) {}
    var isSnoozed = !!(snoozes[snoozeKey] && snoozes[snoozeKey] >= today);
    var menuItems = [
      {
        label: tr('sbDeadlineOpenGradeSheet', 'Open in Grade Sheet'),
        action: function () {
          try {
            localStorage.setItem('cmt-grade-sheet-nav', JSON.stringify({
              classId: slot.classId,
              semester: slot.semester,
              testIndex: slot.testIndex
            }));
          } catch (ex) {}
          if (typeof global.openApp === 'function') global.openApp('pages/grade-sheet.html');
        }
      },
      '-'
    ];

    if (isSnoozed) {
      menuItems.push({
        label: tr('sbDeadlineClearSnooze', 'Clear snooze'),
        action: function () {
          try {
            var s = JSON.parse(localStorage.getItem('cmt-deadline-snoozes') || '{}');
            delete s[snoozeKey];
            localStorage.setItem('cmt-deadline-snoozes', JSON.stringify(s));
          } catch (ex) {}
          if (typeof global.sbLoadEvents === 'function') global.sbLoadEvents(true);
        }
      });
    } else {
      menuItems.push({
        label: tr('sbDeadlineSnoozeTomorrow', 'Snooze reminder until tomorrow'),
        action: function () {
          try {
            var s = JSON.parse(localStorage.getItem('cmt-deadline-snoozes') || '{}');
            var d = new Date();
            d.setDate(d.getDate() + 1);
            s[snoozeKey] = d.toISOString().slice(0, 10);
            localStorage.setItem('cmt-deadline-snoozes', JSON.stringify(s));
          } catch (ex) {}
          if (typeof global.sbLoadEvents === 'function') global.sbLoadEvents(true);
        }
      });
      menuItems.push({
        label: tr('sbDeadlineSnooze3Days', 'Snooze reminder for 3 days'),
        action: function () {
          try {
            var s = JSON.parse(localStorage.getItem('cmt-deadline-snoozes') || '{}');
            var d = new Date();
            d.setDate(d.getDate() + 3);
            s[snoozeKey] = d.toISOString().slice(0, 10);
            localStorage.setItem('cmt-deadline-snoozes', JSON.stringify(s));
          } catch (ex) {}
          if (typeof global.sbLoadEvents === 'function') global.sbLoadEvents(true);
        }
      });
    }

    if (typeof global.showCtx === 'function') {
      global.showCtx(clientX, clientY, menuItems);
    }
  }

  async function showEventCtx(clientX, clientY, slot) {
    if (!slot || typeof global.showCtx !== 'function') return;

    if (slot.type === 'correction-deadline') {
      showDeadlineContextMenu(clientX, clientY, slot);
      return;
    }

    var linkId = boardLinkId(slot);
    var pinInfo = {
      type: 'planner-entry',
      classId: slot.classId || '',
      date: slot.date,
      time: slot.time || '',
      timeEnd: slot.timeEnd || '',
      entryId: slot.entryId || ''
    };

    var results = await Promise.all([
      (global.Pins && typeof global.Pins.isPinned === 'function')
        ? global.Pins.isPinned(pinInfo).catch(function () { return false; })
        : Promise.resolve(false),
      ensureBoardIndex().catch(function () { return { byLinkId: {} }; }),
      ensureLessonPlanIndex().catch(function () { return { byId: {}, byEntryId: {}, bySlotKey: {} }; })
    ]);

    var pinned = !!results[0];
    var boardIdx = results[1];
    var lpIdx = results[2];

    var menuItems = [
      {
        label: tr('sbOpenInPlanner', 'Open in Planner'),
        action: function () {
          try {
            localStorage.removeItem('cmt-planner-todo');
            localStorage.setItem('cmt-planner-nav', JSON.stringify({
              date: slot.date,
              classId: slot.classId || '',
              time: slot.time || ''
            }));
          } catch (ex) {}
          if (typeof global.openApp === 'function') global.openApp('planner.html');
        }
      },
      '-'
    ];

    // Links & Tags + Linked Document / File (when entryId exists)
    if (slot.entryId && global.LinksService) {
      var urn = 'cmt:planner:' + slot.entryId;
      var linksList = global.LinksService.getLinksForSync(urn) || [];
      var tagsList = global.LinksService.getTagsForSync(urn) || [];
      var linksLabel = tr('pl_linksAndTags', 'Links & Tags');
      if (linksList.length > 0 || tagsList.length > 0) {
        linksLabel += ' [' + linksList.length + '/' + tagsList.length + ']';
      }
      if (global.TagLinkModal && typeof global.TagLinkModal.open === 'function') {
        menuItems.push({
          label: linksLabel,
          action: function () {
            var clsName = resolveClassName(slot.classId, slot.className);
            var typeTxt = (typeof global.sbTypeLabel === 'function' ? global.sbTypeLabel(slot.type) : '') || slot.type || 'Lesson';
            var title = (slot.topic || typeTxt) + (clsName ? ' (' + clsName + ')' : '');
            var subtitle = (slot.date || '') + (slot.time ? ' ' + slot.time : '') + (clsName ? ' - ' + clsName : '');
            global.TagLinkModal.open({
              urn: urn,
              title: title,
              subtitle: subtitle,
              classId: slot.classId || null,
              className: clsName || null
            });
          }
        });
      }

      var firstDoc = linksList.find(function (l) { return l.otherUrn && l.otherUrn.indexOf('cmt:doc:') === 0; });
      if (firstDoc) {
        var docName = (firstDoc.targetMeta && firstDoc.targetMeta.title) || firstDoc.otherUrn.split('/').pop() || 'Doc';
        var docShort = docName.length > 18 ? (docName.slice(0, 16) + '...') : docName;
        menuItems.push({
          label: tr('pl_openLinkedDoc', 'Open Linked Document') + ' (' + docShort + ')',
          action: function () {
            global.LinksService.openUrn(firstDoc.otherUrn);
          }
        });
      }

      var firstFile = linksList.find(function (l) { return l.otherUrn && l.otherUrn.indexOf('cmt:file:') === 0; });
      if (firstFile) {
        var fnName = (firstFile.targetMeta && firstFile.targetMeta.title) || firstFile.otherUrn.split(/[\\/]/).pop() || 'File';
        var fnShort = fnName.length > 18 ? (fnName.slice(0, 16) + '...') : fnName;
        menuItems.push({
          label: tr('pl_openLinkedFile', 'Open Linked File') + ' (' + fnShort + ')',
          action: function () {
            global.LinksService.openUrn(firstFile.otherUrn);
          }
        });
      }
    }

    // Open in Grade Sheet (for tests or grade-linked entries)
    var isTestOrLinked = !!(slot.type === 'test' || slot.gsLink || slot.isCorrectionDeadline || slot._gradeRef);
    if (isTestOrLinked) {
      menuItems.push({
        label: tr('pl_openGradeSheet', 'Open in Grade Sheet'),
        action: function () { openGradeSheetForSlot(slot); }
      });
    }

    // Open in Class Management (when classId is present)
    if (slot.classId) {
      menuItems.push({
        label: tr('pl_openClassManagement', 'Open in Class Management'),
        action: function () { openClassManagementForSlot(slot); }
      });
    }

    // Lesson Plan (Create / Open)
    if (slot.classId || slot.entryId) {
      var linkedPlan = findLinkedLessonPlan(slot, lpIdx);
      menuItems.push({
        label: linkedPlan
          ? tr('pl_openLessonPlan', 'Open Lesson Plan')
          : tr('pl_createLessonPlan', 'Create Lesson Plan'),
        action: function () { openLessonPlanForSlot(slot, linkedPlan); }
      });
    }

    // Board file (Create / Open)
    if (linkId) {
      var linkedBoards = (boardIdx && boardIdx.byLinkId && boardIdx.byLinkId[linkId]) || [];
      if (linkedBoards.length) {
        var latestBoard = linkedBoards.slice().sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); })[0];
        menuItems.push({
          label: tr('pl_boardOpen', 'Open file in board'),
          action: function () { openBoardSessionFile(latestBoard); }
        });
      } else {
        menuItems.push({
          label: tr('pl_boardCreate', 'Create board file'),
          action: function () { createAndOpenBoardFile(slot, linkId); }
        });
      }
    }

    // Pin / Unpin to sidebar
    if (global.Pins) {
      menuItems.push('-');
      menuItems.push({
        label: pinned ? tr('ctxUnpinItem', 'Unpin from sidebar') : tr('ctxPinItem', 'Pin to sidebar'),
        action: async function () {
          if (pinned) {
            await global.Pins.unpinItem(pinInfo);
          } else {
            var displayTitle = (slot.topic || tr('pl_emptySlot', 'Lesson')).trim();
            var className = resolveClassName(slot.classId, slot.className);
            if (className) displayTitle = className + ': ' + displayTitle;
            await global.Pins.pinItem(Object.assign({ title: displayTitle }, pinInfo));
          }
          if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
        }
      });
    }

    global.showCtx(clientX, clientY, menuItems);
  }

  global.LauncherEventCtx = {
    show: showEventCtx,
    invalidateBoardCache: invalidateBoardCache,
    invalidateLessonPlanCache: invalidateLessonPlanCache,
    boardLinkId: boardLinkId,
    findLinkedLessonPlan: findLinkedLessonPlan,
    getCachedBoardIndex: function () { return _boardIndexCache; },
    getCachedLessonPlanIndex: function () { return _lessonIndexCache; },
    prewarmIndexes: function () {
      return Promise.all([
        ensureBoardIndex().catch(function () { return { byLinkId: {} }; }),
        ensureLessonPlanIndex().catch(function () { return { byId: {}, byEntryId: {}, bySlotKey: {} }; })
      ]);
    }
  };
  global.sbShowEventCtx = showEventCtx;
})(window);
