/**
 * Launcher Sidebar Calendar Viewer (Day / Week / Month / Year)
 * Renders inside #sbUpcomingSection above #sbEventsList and uses the
 * Planner config, entries, holidays, and Grade Sheet correction deadlines.
 */
(function (global) {
  'use strict';

  var STORAGE_VIEW_KEY = 'sbCalView';
  var VALID_VIEWS = { day: 1, week: 1, month: 1, year: 1 };

  var state = {
    view: 'month',
    cursorDate: localTodayStr(),
    cfg: null,
    classMeta: {},
    entries: [],
    deadlines: [],
    gradeClassNames: {},
    dateCache: Object.create(null),
    initialized: false
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatYmd(dateObj) {
    return dateObj.getFullYear() + '-' + pad2(dateObj.getMonth() + 1) + '-' + pad2(dateObj.getDate());
  }

  function parseYmd(ds) {
    if (!ds || typeof ds !== 'string') return new Date();
    var p = ds.split('-');
    if (p.length < 3) return new Date();
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10), 12, 0, 0, 0);
  }

  function localTodayStr() {
    return formatYmd(new Date());
  }

  function addDays(ds, delta) {
    var d = parseYmd(ds);
    d.setDate(d.getDate() + delta);
    return formatYmd(d);
  }

  function addMonths(ds, delta) {
    var d = parseYmd(ds);
    var day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + delta);
    var maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, maxDay));
    return formatYmd(d);
  }

  function getMondayOfWeek(ds) {
    var d = parseYmd(ds);
    var dow = d.getDay();
    var diff = dow === 0 ? -6 : 1 - dow;
    d.setDate(d.getDate() + diff);
    return formatYmd(d);
  }

  function getLocaleStr() {
    if (typeof global.getLocale === 'function') return global.getLocale();
    if (typeof global.getLang === 'function') {
      var map = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };
      return map[global.getLang()] || 'en-GB';
    }
    return 'en-GB';
  }

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function esc(str) {
    if (typeof global.escHtml === 'function') return global.escHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function typeLabel(type) {
    if (typeof global.sbTypeLabel === 'function') return global.sbTypeLabel(type);
    var map = {
      lesson: tr('sbTypeLesson', 'Lesson'),
      test: tr('sbTypeTest', 'Test'),
      assignment: tr('sbTypeAssignment', 'Assignment'),
      'correction-deadline': tr('sbTagDeadline', 'Deadline')
    };
    return map[type] || tr('sbTypeOther', 'Event');
  }

  function typeClass(type) {
    if (typeof global.sbTypeClass === 'function') return global.sbTypeClass(type);
    return {
      lesson: 'sb-tag-lesson',
      test: 'sb-tag-test',
      assignment: 'sb-tag-assignment',
      'correction-deadline': 'sb-tag-deadline'
    }[type] || 'sb-tag-other';
  }

  function dotClass(type) {
    return {
      lesson: 'dot-lesson',
      test: 'dot-test',
      assignment: 'dot-assignment',
      'correction-deadline': 'dot-deadline'
    }[type] || 'dot-other';
  }

  function resolveClassName(classId, fallbackName) {
    if (typeof global.sbResolveClassTitle === 'function') {
      return global.sbResolveClassTitle(classId, fallbackName);
    }
    if (classId && state.classMeta[classId] && state.classMeta[classId].name) {
      return state.classMeta[classId].name;
    }
    if (classId && state.gradeClassNames[classId]) {
      return state.gradeClassNames[classId];
    }
    return fallbackName || '';
  }

  function findSemesterForDate(ds) {
    var cfg = state.cfg;
    if (!cfg || !Array.isArray(cfg.semesters) || !cfg.semesters.length) return null;
    var termsPerYear = Number(cfg.termsPerYear) || 2;
    for (var i = 0; i < cfg.semesters.length; i++) {
      var s = cfg.semesters[i];
      if (s && s.semesterStart && s.semesterEnd && ds >= s.semesterStart && ds <= s.semesterEnd) {
        var year = s.year || '';
        var sameYear = cfg.semesters.filter(function (x) { return (x && (x.year || '')) === year; });
        var idxInYear = sameYear.indexOf(s);
        if (idxInYear < 0) idxInYear = i;
        return { sem: s, semKey: 'sem' + ((idxInYear % termsPerYear) + 1) };
      }
    }
    return null;
  }

  function isHolidayDate(ds, semInfo) {
    var cfg = state.cfg;
    var sems = semInfo && semInfo.sem ? [semInfo.sem] : (cfg && Array.isArray(cfg.semesters) ? cfg.semesters : []);
    for (var i = 0; i < sems.length; i++) {
      var hols = (sems[i] && sems[i].holidays) || [];
      for (var j = 0; j < hols.length; j++) {
        var h = hols[j];
        if (!h || !h.date) continue;
        var end = h.dateTo || h.date;
        if (ds >= h.date && ds <= end) return true;
      }
    }
    return false;
  }

  function isNoClassAllDate(ds, semInfo) {
    var cfg = state.cfg;
    var sems = semInfo && semInfo.sem ? [semInfo.sem] : (cfg && Array.isArray(cfg.semesters) ? cfg.semesters : []);
    for (var i = 0; i < sems.length; i++) {
      var ncs = (sems[i] && sems[i].noClassRanges) || [];
      for (var k = 0; k < ncs.length; k++) {
        var nc = ncs[k];
        if (!nc || !nc.date || (Array.isArray(nc.classIds) && nc.classIds.length)) continue;
        var ncEnd = nc.dateTo || nc.date;
        if (ds >= nc.date && ds <= ncEnd) return true;
      }
    }
    return false;
  }

  function isClassNoClassDate(ds, cid, semInfo) {
    var cfg = state.cfg;
    var sems = semInfo && semInfo.sem ? [semInfo.sem] : (cfg && Array.isArray(cfg.semesters) ? cfg.semesters : []);
    for (var i = 0; i < sems.length; i++) {
      var ncs = (sems[i] && sems[i].noClassRanges) || [];
      for (var k = 0; k < ncs.length; k++) {
        var nc = ncs[k];
        if (!nc || !nc.date || !Array.isArray(nc.classIds) || !nc.classIds.length) continue;
        var ncEnd = nc.dateTo || nc.date;
        if (ds >= nc.date && ds <= ncEnd && nc.classIds.indexOf(cid) !== -1) return true;
      }
    }
    return false;
  }

  function getDayInfo(ds) {
    if (state.dateCache[ds]) return state.dateCache[ds];

    var cfg = state.cfg;
    var semInfo = findSemesterForDate(ds);
    var holiday = isHolidayDate(ds, semInfo);
    var noClassAll = isNoClassAllDate(ds, semInfo);
    var dow = parseYmd(ds).getDay();
    var events = [];
    var consumed = Object.create(null);

    // Map entries for this date (deduplicated by entry id)
    var emap = Object.create(null);
    var seenEntryIds = Object.create(null);
    for (var i = 0; i < state.entries.length; i++) {
      var e = state.entries[i];
      if (!e || !e.date || e.isCorrectionDeadline || e.type === 'correction-deadline') continue;
      var matchesDate = (e.date === ds) || (e.dateTo && e.dateTo >= e.date && ds >= e.date && ds <= e.dateTo);
      if (!matchesDate) continue;
      if (e.type === 'holiday') {
        holiday = true;
        continue;
      }
      if (e.id) {
        if (seenEntryIds[e.id]) continue;
        seenEntryIds[e.id] = true;
      }
      var cids = (Array.isArray(e.classIds) && e.classIds.length) ? e.classIds : (e.classId ? [e.classId] : ['']);
      for (var ci = 0; ci < cids.length; ci++) {
        var k = cids[ci] || '';
        if (!emap[k]) emap[k] = [];
        emap[k].push(e);
      }
    }

    function pushEntryEvent(cid, ent, slot) {
      events.push({
        date: ds,
        classId: cid,
        classIds: (ent && Array.isArray(ent.classIds) && ent.classIds.length) ? ent.classIds.slice() : null,
        time: (ent && ent.time) || (slot && slot.time) || '',
        timeEnd: (ent && ent.timeEnd) || (slot && slot.timeEnd) || '',
        type: (ent && ent.type) || 'lesson',
        topic: (ent && ent.topic) || '',
        entryId: (ent && ent.id) || '',
        lessonPlanId: (ent && ent.lessonPlanId) || '',
        gsLink: (ent && ent.gsLink) || null,
        isCorrectionDeadline: !!(ent && ent.isCorrectionDeadline),
        _gradeRef: (ent && ent._gradeRef) || null,
        isSubscribed: !!(ent && (ent._isSubscribed || String(ent.id || '').startsWith('sub_'))),
        subName: (ent && ent.subName) || ''
      });
    }

    // Scheduled classes inside semester range (when not on holiday or all-class no-class range)
    if (!holiday && !noClassAll && cfg && cfg.classes && semInfo) {
      var semKey = semInfo.semKey;
      var classIds = Object.keys(cfg.classes);
      for (var c = 0; c < classIds.length; c++) {
        var cid = classIds[c];
        if (state.classMeta[cid] && state.classMeta[cid].archived) continue;
        if (isClassNoClassDate(ds, cid, semInfo)) continue;
        var cCfg = cfg.classes[cid] || {};
        if (semKey && cCfg.semesters && cCfg.semesters[semKey] === false) continue;
        var sched = cCfg.schedule || [];
        var daySlots = [];
        for (var sIdx = 0; sIdx < sched.length; sIdx++) {
          if (parseInt(sched[sIdx].day, 10) === dow) daySlots.push(sched[sIdx]);
        }
        if (!daySlots.length) continue;

        consumed[cid] = true;
        var dayEntries = emap[cid] || [];
        var usedEntries = new Array(dayEntries.length);
        var slotMatched = new Array(daySlots.length);

        // Pass 1: pair slots and entries with matching start time
        for (var si = 0; si < daySlots.length; si++) {
          var slotTime = daySlots[si].time || '';
          for (var ei = 0; ei < dayEntries.length; ei++) {
            if (usedEntries[ei]) continue;
            if ((dayEntries[ei].time || '') === slotTime) {
              usedEntries[ei] = true;
              slotMatched[si] = dayEntries[ei];
              break;
            }
          }
        }

        // Pass 2: pair remaining unmatched slots with untimed entries (or single-slot fallback)
        for (var si2 = 0; si2 < daySlots.length; si2++) {
          if (slotMatched[si2]) continue;
          for (var ei2 = 0; ei2 < dayEntries.length; ei2++) {
            if (usedEntries[ei2]) continue;
            if (!dayEntries[ei2].time || (daySlots.length === 1 && dayEntries.length === 1)) {
              usedEntries[ei2] = true;
              slotMatched[si2] = dayEntries[ei2];
              break;
            }
          }
        }

        // Emit one event per scheduled slot
        for (var si3 = 0; si3 < daySlots.length; si3++) {
          pushEntryEvent(cid, slotMatched[si3] || null, daySlots[si3]);
        }

        // Emit any extra entries for this class on this day that didn't match a slot
        for (var ei3 = 0; ei3 < dayEntries.length; ei3++) {
          if (!usedEntries[ei3]) {
            pushEntryEvent(cid, dayEntries[ei3], null);
          }
        }
      }
    }

    // Orphan entries for this date
    if (!holiday) {
      var entryKeys = Object.keys(emap);
      for (var ek = 0; ek < entryKeys.length; ek++) {
        var ecid = entryKeys[ek];
        if (ecid && consumed[ecid]) continue;
        if (ecid && state.classMeta[ecid] && state.classMeta[ecid].archived) continue;
        var list = emap[ecid];
        for (var li = 0; li < list.length; li++) {
          var oe = list[li];
          events.push({
            date: ds,
            classId: ecid || oe.classId || '',
            classIds: (Array.isArray(oe.classIds) && oe.classIds.length) ? oe.classIds.slice() : null,
            time: oe.time || '',
            timeEnd: oe.timeEnd || '',
            type: oe.type || 'lesson',
            topic: oe.topic || '',
            entryId: oe.id || '',
            lessonPlanId: oe.lessonPlanId || '',
            gsLink: oe.gsLink || null,
            isCorrectionDeadline: !!oe.isCorrectionDeadline,
            _gradeRef: oe._gradeRef || null,
            isSubscribed: !!(oe._isSubscribed || String(oe.id || '').startsWith('sub_')),
            subName: oe.subName || ''
          });
        }
      }
    }

    // Correction deadlines on this date
    for (var d = 0; d < state.deadlines.length; d++) {
      var dl = state.deadlines[d];
      if (!dl || dl.deadline !== ds) continue;
      if (dl.classId && state.classMeta[dl.classId] && state.classMeta[dl.classId].archived) continue;
      events.push({
        date: ds,
        time: dl.time || '18:00',
        type: 'correction-deadline',
        topic: dl.testTitle || '',
        classId: dl.classId || '',
        className: dl.className || '',
        semester: dl.semester || 'sem1',
        testIndex: typeof dl.testIndex === 'number' ? dl.testIndex : 0
      });
    }

    events.sort(function (a, b) {
      if (a.type === 'correction-deadline' && b.type !== 'correction-deadline') return -1;
      if (b.type === 'correction-deadline' && a.type !== 'correction-deadline') return 1;
      if (a.time && b.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
      return 0;
    });

    var res = { holiday: holiday, events: events };
    state.dateCache[ds] = res;
    return res;
  }

  function getCalPrefs() {
    if (global.LauncherConfig && global.LauncherConfig.get().calendar) {
      return global.LauncherConfig.get().calendar;
    }
    return { defaultView: 'month', weekStart: 1, showWeekends: true, hidePastToday: false, lookaheadDays: 7, hiddenTypes: [], classFilter: '' };
  }

  function isPastEventToday(ev) {
    if (!ev || !ev.time) return false;
    var parts = String(ev.timeEnd || ev.time).split(':');
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10) || 0;
    if (isNaN(h)) return false;
    var now = new Date();
    var evMin = h * 60 + m;
    var nowMin = now.getHours() * 60 + now.getMinutes();
    return evMin < nowMin;
  }

  function filterDayEvents(events, ds) {
    var prefs = getCalPrefs();
    var hiddenTypes = Array.isArray(prefs.hiddenTypes) ? prefs.hiddenTypes : [];
    var clsFilter = prefs.classFilter || '';
    var today = localTodayStr();
    var hidePast = !!prefs.hidePastToday && ds === today;
    return (events || []).filter(function (ev) {
      if (hiddenTypes.indexOf(ev.type || 'lesson') !== -1) return false;
      if (clsFilter) {
        var matchesClass = ev.classId === clsFilter || (Array.isArray(ev.classIds) && ev.classIds.indexOf(clsFilter) !== -1);
        if (!matchesClass) return false;
      }
      if (hidePast && isPastEventToday(ev)) return false;
      return true;
    });
  }

  function getFilteredDayInfo(ds) {
    var raw = getDayInfo(ds);
    return { holiday: raw.holiday, events: filterDayEvents(raw.events, ds), allEvents: raw.events };
  }

  function loadSavedView() {
    var prefs = getCalPrefs();
    if (prefs.defaultView && VALID_VIEWS[prefs.defaultView]) return prefs.defaultView;
    try {
      var v = localStorage.getItem(STORAGE_VIEW_KEY);
      if (v && VALID_VIEWS[v]) return v;
    } catch (e) {}
    return 'month';
  }

  function saveView(view) {
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ calendar: { defaultView: view } }, false);
    }
    try { localStorage.setItem(STORAGE_VIEW_KEY, view); } catch (e) {}
  }

  function openSlot(slot) {
    if (!slot || typeof global.openApp !== 'function') return;
    if (slot.type === 'correction-deadline') {
      try {
        localStorage.setItem('cmt-grade-sheet-nav', JSON.stringify({
          classId: slot.classId || '',
          semester: slot.semester || 'sem1',
          testIndex: typeof slot.testIndex === 'number' ? slot.testIndex : 0
        }));
      } catch (e) {}
      global.openApp('pages/grade-sheet.html');
    } else {
      try {
        localStorage.removeItem('cmt-planner-todo');
        localStorage.setItem('cmt-planner-nav', JSON.stringify({
          date: slot.date || state.cursorDate,
          classId: slot.classId || '',
          time: slot.time || ''
        }));
      } catch (e) {}
      global.openApp('planner.html');
    }
  }

  function renderDotsHtml(events) {
    if (!events || !events.length) return '<div class="sb-cal-dots"></div>';
    var seen = Object.create(null);
    var types = [];
    for (var i = 0; i < events.length; i++) {
      var tp = events[i].type || 'other';
      if (!seen[tp]) {
        seen[tp] = true;
        types.push(tp);
      }
      if (types.length >= 3) break;
    }
    var html = '<div class="sb-cal-dots">';
    for (var j = 0; j < types.length; j++) {
      html += '<span class="sb-cal-dot ' + dotClass(types[j]) + '"></span>';
    }
    html += '</div>';
    return html;
  }

  function renderAgendaBadgesHtml(ev) {
    if (!ev) return '';
    var ctx = global.LauncherEventCtx;
    var boardIdx = (ctx && typeof ctx.getCachedBoardIndex === 'function') ? ctx.getCachedBoardIndex() : null;
    var lpIdx = (ctx && typeof ctx.getCachedLessonPlanIndex === 'function') ? ctx.getCachedLessonPlanIndex() : null;

    var hasBoard = false;
    var hasLp = !!(ev.lessonPlanId && ev.lessonPlanId !== '__unlinked__');
    var hasGs = !!(ev.gsLink || ev._gradeRef || ev.isCorrectionDeadline);
    var hasDoc = false;
    var hasFile = false;
    var hasOtherLink = false;
    var hasSub = !!ev.isSubscribed;

    if (ctx && typeof ctx.boardLinkId === 'function' && boardIdx && boardIdx.byLinkId) {
      var lid = ctx.boardLinkId(ev);
      if (lid && boardIdx.byLinkId[lid] && boardIdx.byLinkId[lid].length) {
        hasBoard = true;
      }
    }

    if (!hasLp && ctx && typeof ctx.findLinkedLessonPlan === 'function' && lpIdx) {
      if (ctx.findLinkedLessonPlan(ev, lpIdx)) {
        hasLp = true;
      }
    }

    if (ev.entryId && global.LinksService) {
      var urn = 'cmt:planner:' + ev.entryId;
      var linksList = (typeof global.LinksService.getLinksForSync === 'function')
        ? (global.LinksService.getLinksForSync(urn) || [])
        : [];
      var tagsList = (typeof global.LinksService.getTagsForSync === 'function')
        ? (global.LinksService.getTagsForSync(urn) || [])
        : [];
      for (var li = 0; li < linksList.length; li++) {
        var ou = linksList[li] && linksList[li].otherUrn ? String(linksList[li].otherUrn) : '';
        if (!ou) continue;
        if (ou.indexOf('cmt:doc:') === 0) hasDoc = true;
        else if (ou.indexOf('cmt:file:') === 0) hasFile = true;
        else if (ou.indexOf('cmt:board:') === 0 || ou.indexOf('cmt:mindmap:') === 0) hasBoard = true;
        else if (ou.indexOf('cmt:lesson:') === 0) hasLp = true;
        else hasOtherLink = true;
      }
      if (tagsList.length > 0) {
        hasOtherLink = true;
      }
    }

    var badges = '';
    if (hasSub) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-sub" title="' + esc(ev.subName || tr('sbCalBadgeSub', 'Subscribed calendar')) + '"><img src="assets/icons/feed.svg" alt="" /></span>';
    }
    if (hasBoard) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-board" title="' + esc(tr('sbCalBadgeBoard', 'Linked Board file')) + '"><img src="assets/icons/board.svg" alt="" /></span>';
    }
    if (hasLp) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-lp" title="' + esc(tr('sbCalBadgeLessonPlan', 'Linked Lesson Plan')) + '"><img src="assets/icons/lesson-creator.svg" alt="" /></span>';
    }
    if (hasGs) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-gs" title="' + esc(tr('sbCalBadgeGradeSheet', 'Linked to Grade Sheet')) + '"><img src="assets/icons/grade-sheet.svg" alt="" /></span>';
    }
    if (hasDoc) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-doc" title="' + esc(tr('sbCalBadgeDoc', 'Linked Document')) + '"><img src="assets/icons/document-editor.svg" alt="" /></span>';
    }
    if (hasFile) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-file" title="' + esc(tr('sbCalBadgeFile', 'Linked File')) + '"><img src="assets/icons/file-text.svg" alt="" /></span>';
    }
    if (hasOtherLink) {
      badges += '<span class="sb-cal-agenda-badge sb-cal-badge-link" title="' + esc(tr('sbCalBadgeLink', 'Links & Tags')) + '"><img src="assets/icons/links.svg" alt="" /></span>';
    }
    return badges;
  }

  function refreshAgendaBadgesInPlace() {
    var bodyEl = document.getElementById('sbCalBody');
    if (!bodyEl) return;
    var items = bodyEl.querySelectorAll('.sb-cal-agenda-item');
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var eds = item.getAttribute('data-date');
      var idx = parseInt(item.getAttribute('data-idx'), 10);
      var info = eds ? getDayInfo(eds) : null;
      var ev = (info && info.events && !isNaN(idx)) ? info.events[idx] : null;
      if (!ev) continue;
      var wrap = item.querySelector('.sb-cal-agenda-badges');
      if (!wrap) continue;
      var nextHtml = renderAgendaBadgesHtml(ev);
      if (wrap.innerHTML !== nextHtml) {
        wrap.innerHTML = nextHtml;
      }
    }
  }

  var _prewarmPromise = null;
  function prewarmAgendaBadges() {
    if (_prewarmPromise) return _prewarmPromise;
    var tasks = [];
    if (global.LauncherEventCtx && typeof global.LauncherEventCtx.prewarmIndexes === 'function') {
      tasks.push(global.LauncherEventCtx.prewarmIndexes());
    }
    if (global.LinksService && typeof global.LinksService.getAllTags === 'function') {
      tasks.push(global.LinksService.getAllTags().catch(function () {}));
    }
    if (!tasks.length) return Promise.resolve();
    _prewarmPromise = Promise.all(tasks).then(function () {
      _prewarmPromise = null;
      refreshAgendaBadgesInPlace();
    }, function () {
      _prewarmPromise = null;
    });
    return _prewarmPromise;
  }

  function renderAgendaList(ds, info) {
    var loc = getLocaleStr();
    var dObj = parseYmd(ds);
    var dateLabel = dObj.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' });
    var countLabel = info.events.length === 1
      ? tr('sbCalEventSingle', '1 event')
      : tr('sbCalEventsCount', '{n} events').replace('{n}', info.events.length);

    var html = '<div class="sb-cal-agenda">';
    html += '<div class="sb-cal-agenda-hd">';
    html += '<button type="button" class="sb-cal-agenda-date" data-action="open-date" data-date="' + esc(ds) + '">' + esc(dateLabel) + '</button>';
    if (info.holiday) {
      html += '<span class="sb-cal-holiday-badge">' + esc(tr('sbCalHoliday', 'Holiday')) + '</span>';
    } else {
      html += '<span class="sb-cal-agenda-count">' + esc(countLabel) + '</span>';
    }
    html += '</div>';

    if (!info.events.length) {
      html += '<div class="sb-cal-agenda-empty">' + esc(tr('sbCalNoEvents', 'No events on this day')) + '</div>';
    } else {
      html += '<div class="sb-cal-agenda-list">';
      for (var i = 0; i < info.events.length; i++) {
        var ev = info.events[i];
        var clsName = resolveClassName(ev.classId, ev.className);
        var title = ev.topic || clsName || '—';
        var clsColor = (ev.classId && state.classMeta[ev.classId] && state.classMeta[ev.classId].color) || '';
        var styleAttr = clsColor ? ' style="border-left: 4px solid ' + esc(clsColor) + ';"' : '';
        var rawIdx = info.allEvents ? info.allEvents.indexOf(ev) : i;
        html += '<button type="button" class="sb-cal-agenda-item" data-action="open-event" data-date="' + esc(ds) + '" data-idx="' + rawIdx + '"' + styleAttr + '>';
        html += '<span class="sb-tag ' + typeClass(ev.type) + '">' + esc(typeLabel(ev.type)) + '</span>';
        if (ev.time) html += '<span class="sb-cal-agenda-time">' + esc(ev.time) + '</span>';
        html += '<span class="sb-cal-agenda-title" title="' + esc(title) + '">' + esc(title) + '</span>';
        html += '<span class="sb-cal-agenda-badges">' + renderAgendaBadgesHtml(ev) + '</span>';
        html += '</button>';
      }
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  function getWeekdayLabels(loc, weekStart) {
    // 2024-01-01 was a Monday; 2023-12-31 was a Sunday
    var base = weekStart === 0 ? new Date(2023, 11, 31, 12, 0, 0, 0) : new Date(2024, 0, 1, 12, 0, 0, 0);
    var labels = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(base);
      d.setDate(base.getDate() + i);
      labels.push({ label: d.toLocaleDateString(loc, { weekday: 'narrow' }), dow: d.getDay() });
    }
    return labels;
  }

  function renderDayView(bodyEl, periodEl, loc) {
    var ds = state.cursorDate;
    var dObj = parseYmd(ds);
    periodEl.textContent = dObj.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    var info = getFilteredDayInfo(ds);
    bodyEl.innerHTML = renderAgendaList(ds, info);
  }

  function renderWeekView(bodyEl, periodEl, loc) {
    var prefs = getCalPrefs();
    var weekStart = prefs.weekStart === 0 ? 0 : 1;
    var showWeekends = prefs.showWeekends !== false;
    var cur = parseYmd(state.cursorDate);
    var dow = cur.getDay();
    var diff = weekStart === 0 ? -dow : (dow === 0 ? -6 : 1 - dow);
    var startDate = addDays(state.cursorDate, diff);
    var endDate = addDays(startDate, 6);
    var startObj = parseYmd(startDate);
    var endObj = parseYmd(endDate);
    if (startObj.getMonth() === endObj.getMonth()) {
      periodEl.textContent = startObj.getDate() + '–' + endObj.getDate() + ' ' + endObj.toLocaleDateString(loc, { month: 'short', year: 'numeric' });
    } else {
      periodEl.textContent = startObj.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ' – ' + endObj.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
    }

    var today = localTodayStr();
    var colCount = showWeekends ? 7 : 5;
    var html = '<div class="sb-cal-week-strip" style="grid-template-columns:repeat(' + colCount + ',minmax(0,1fr));">';
    for (var i = 0; i < 7; i++) {
      var ds = addDays(startDate, i);
      var dObj = parseYmd(ds);
      var dDow = dObj.getDay();
      if (!showWeekends && (dDow === 0 || dDow === 6)) continue;
      var info = getFilteredDayInfo(ds);
      var cls = 'sb-cal-day sb-cal-week-day';
      if (ds === today) cls += ' is-today';
      if (ds === state.cursorDate) cls += ' is-selected';
      if (info.holiday) cls += ' is-holiday';
      var wk = dObj.toLocaleDateString(loc, { weekday: 'short' }).slice(0, 2);
      html += '<button type="button" class="' + cls + '" data-action="select-day" data-date="' + esc(ds) + '">';
      html += '<span class="sb-cal-wd-name">' + esc(wk) + '</span>';
      html += '<span class="sb-cal-day-num">' + dObj.getDate() + '</span>';
      html += renderDotsHtml(info.events);
      html += '</button>';
    }
    html += '</div>';
    html += renderAgendaList(state.cursorDate, getFilteredDayInfo(state.cursorDate));
    bodyEl.innerHTML = html;
  }

  function renderMonthView(bodyEl, periodEl, loc) {
    var prefs = getCalPrefs();
    var weekStart = prefs.weekStart === 0 ? 0 : 1;
    var showWeekends = prefs.showWeekends !== false;
    var cur = parseYmd(state.cursorDate);
    var year = cur.getFullYear();
    var month = cur.getMonth();
    periodEl.textContent = new Date(year, month, 1, 12, 0, 0).toLocaleDateString(loc, { month: 'long', year: 'numeric' });

    var wkLabels = getWeekdayLabels(loc, weekStart);
    var colCount = showWeekends ? 7 : 5;
    var html = '<div class="sb-cal-weekdays" style="grid-template-columns:repeat(' + colCount + ',minmax(0,1fr));">';
    for (var w = 0; w < 7; w++) {
      if (!showWeekends && (wkLabels[w].dow === 0 || wkLabels[w].dow === 6)) continue;
      html += '<span>' + esc(wkLabels[w].label) + '</span>';
    }
    html += '</div>';

    var firstDay = new Date(year, month, 1, 12, 0, 0);
    var startOffset = weekStart === 0 ? firstDay.getDay() : ((firstDay.getDay() + 6) % 7);
    var gridStart = new Date(year, month, 1 - startOffset, 12, 0, 0);
    var today = localTodayStr();

    html += '<div class="sb-cal-grid" style="grid-template-columns:repeat(' + colCount + ',minmax(0,1fr));">';
    for (var i = 0; i < 42; i++) {
      var cellDate = new Date(gridStart);
      cellDate.setDate(gridStart.getDate() + i);
      var cDow = cellDate.getDay();
      if (!showWeekends && (cDow === 0 || cDow === 6)) continue;
      var ds = formatYmd(cellDate);
      var isOutside = cellDate.getMonth() !== month;
      var info = getFilteredDayInfo(ds);
      var cls = 'sb-cal-day';
      if (isOutside) cls += ' is-outside';
      if (info.holiday) cls += ' is-holiday';
      if (ds === today) cls += ' is-today';
      if (ds === state.cursorDate) cls += ' is-selected';

      html += '<button type="button" class="' + cls + '" data-action="select-day" data-date="' + esc(ds) + '">';
      html += '<span class="sb-cal-day-num">' + cellDate.getDate() + '</span>';
      html += renderDotsHtml(info.events);
      html += '</button>';
    }
    html += '</div>';
    html += renderAgendaList(state.cursorDate, getFilteredDayInfo(state.cursorDate));
    bodyEl.innerHTML = html;
  }

  function renderYearView(bodyEl, periodEl, loc) {
    var cur = parseYmd(state.cursorDate);
    var year = cur.getFullYear();
    var now = new Date();
    var nowYear = now.getFullYear();
    var nowMonth = now.getMonth();
    periodEl.textContent = String(year);

    var html = '<div class="sb-cal-year-grid">';
    for (var m = 0; m < 12; m++) {
      var mDate = new Date(year, m, 1, 12, 0, 0);
      var mLabel = mDate.toLocaleDateString(loc, { month: 'short' });
      var daysInMonth = new Date(year, m + 1, 0).getDate();
      var evCount = 0;
      var hasTestOrDeadline = false;
      for (var d = 1; d <= daysInMonth; d++) {
        var ds = year + '-' + pad2(m + 1) + '-' + pad2(d);
        var info = getDayInfo(ds);
        if (info.events.length) {
          evCount += info.events.length;
          for (var ei = 0; ei < info.events.length; ei++) {
            var tp = info.events[ei].type;
            if (tp === 'test' || tp === 'correction-deadline') hasTestOrDeadline = true;
          }
        }
      }
      var cls = 'sb-cal-month-tile';
      if (year === nowYear && m === nowMonth) cls += ' is-current';
      if (m === cur.getMonth()) cls += ' is-selected';

      html += '<button type="button" class="' + cls + '" data-action="select-month" data-year="' + year + '" data-month="' + m + '">';
      html += '<span class="sb-cal-month-name">' + esc(mLabel) + '</span>';
      html += '<span class="sb-cal-month-count' + (hasTestOrDeadline ? ' has-alert' : '') + '">' + (evCount > 0 ? evCount : '—') + '</span>';
      html += '</button>';
    }
    html += '</div>';
    bodyEl.innerHTML = html;
  }

  function updateViewButtons() {
    var wrap = document.getElementById('sbCalViews');
    if (!wrap) return;
    var btns = wrap.querySelectorAll('.sb-cal-view-btn');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      btn.classList.toggle('active', btn.getAttribute('data-view') === state.view);
    }
  }

  function render() {
    var bodyEl = document.getElementById('sbCalBody');
    var periodEl = document.getElementById('sbCalPeriod');
    if (!bodyEl || !periodEl) return;

    updateViewButtons();
    var loc = getLocaleStr();
    if (state.view === 'day') renderDayView(bodyEl, periodEl, loc);
    else if (state.view === 'week') renderWeekView(bodyEl, periodEl, loc);
    else if (state.view === 'year') renderYearView(bodyEl, periodEl, loc);
    else renderMonthView(bodyEl, periodEl, loc);
  }

  function stepPeriod(dir) {
    if (state.view === 'day') {
      state.cursorDate = addDays(state.cursorDate, dir);
    } else if (state.view === 'week') {
      state.cursorDate = addDays(state.cursorDate, dir * 7);
    } else if (state.view === 'month') {
      state.cursorDate = addMonths(state.cursorDate, dir);
    } else if (state.view === 'year') {
      state.cursorDate = addMonths(state.cursorDate, dir * 12);
    }
    render();
  }

  function bindEvents() {
    if (state.initialized) return;
    var root = document.getElementById('sbCal');
    if (!root) return;
    state.initialized = true;
    state.view = loadSavedView();

    var viewsWrap = document.getElementById('sbCalViews');
    if (viewsWrap) {
      viewsWrap.addEventListener('click', function (e) {
        var btn = e.target.closest('.sb-cal-view-btn');
        if (!btn) return;
        var v = btn.getAttribute('data-view');
        if (v && VALID_VIEWS[v] && v !== state.view) {
          state.view = v;
          saveView(v);
          render();
        }
      });
    }

    var prevBtn = document.getElementById('sbCalPrevBtn');
    if (prevBtn) prevBtn.addEventListener('click', function () { stepPeriod(-1); });

    var nextBtn = document.getElementById('sbCalNextBtn');
    if (nextBtn) nextBtn.addEventListener('click', function () { stepPeriod(1); });

    var todayBtn = document.getElementById('sbCalTodayBtn');
    if (todayBtn) {
      todayBtn.addEventListener('click', function () {
        state.cursorDate = localTodayStr();
        render();
      });
    }

    var bodyEl = document.getElementById('sbCalBody');
    if (bodyEl) {
      bodyEl.addEventListener('click', function (e) {
        var target = e.target.closest('[data-action]');
        if (!target) return;
        var action = target.getAttribute('data-action');
        if (action === 'select-day') {
          var ds = target.getAttribute('data-date');
          if (ds) {
            state.cursorDate = ds;
            render();
          }
        } else if (action === 'select-month') {
          var y = parseInt(target.getAttribute('data-year'), 10);
          var m = parseInt(target.getAttribute('data-month'), 10);
          if (!isNaN(y) && !isNaN(m)) {
            state.cursorDate = y + '-' + pad2(m + 1) + '-01';
            state.view = 'month';
            saveView('month');
            render();
          }
        } else if (action === 'open-date') {
          var ods = target.getAttribute('data-date');
          openSlot({ date: ods || state.cursorDate, type: 'lesson' });
        } else if (action === 'open-event') {
          var eds = target.getAttribute('data-date');
          var idx = parseInt(target.getAttribute('data-idx'), 10);
          var info = getDayInfo(eds);
          if (info && info.events && info.events[idx]) {
            openSlot(info.events[idx]);
          }
        }
      });

      bodyEl.addEventListener('contextmenu', function (e) {
        var item = e.target.closest('.sb-cal-agenda-item');
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        var eds = item.getAttribute('data-date');
        var idx = parseInt(item.getAttribute('data-idx'), 10);
        var info = getDayInfo(eds);
        if (info && info.events && info.events[idx] && typeof global.sbShowEventCtx === 'function') {
          global.sbShowEventCtx(e.clientX, e.clientY, info.events[idx]);
        }
      });
    }
  }

  function parseHmToMin(hm) {
    if (!hm || typeof hm !== 'string' || hm.indexOf(':') === -1) return null;
    var p = hm.split(':');
    var h = parseInt(p[0], 10);
    var m = parseInt(p[1], 10) || 0;
    if (isNaN(h)) return null;
    return h * 60 + m;
  }

  function renderLiveClassBanner() {
    var banner = document.getElementById('sbLiveClassBanner');
    if (!banner) return;
    var today = localTodayStr();
    var info = getDayInfo(today);
    if (!info || info.holiday || !info.events || !info.events.length) {
      banner.hidden = true;
      return;
    }
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var activeEv = null;
    var nextEv = null;
    var activeStatus = '';

    for (var i = 0; i < info.events.length; i++) {
      var ev = info.events[i];
      if (!ev.time || ev.type === 'correction-deadline') continue;
      var startMin = parseHmToMin(ev.time);
      if (startMin === null) continue;
      var endMin = parseHmToMin(ev.timeEnd) || (startMin + 45);
      if (nowMin >= startMin && nowMin < endMin) {
        activeEv = ev;
        activeStatus = tr('sbLiveInProgress', 'In progress · {n}m left').replace('{n}', Math.max(1, endMin - nowMin));
        break;
      }
      if (nowMin < startMin && !nextEv) {
        nextEv = ev;
        var diff = startMin - nowMin;
        activeStatus = diff < 60
          ? tr('sbLiveStartsInMin', 'Starts in {n}m').replace('{n}', diff)
          : tr('sbLiveNextAt', 'Next at {t}').replace('{t}', ev.time);
      }
    }

    var targetEv = activeEv || nextEv;
    if (!targetEv) {
      banner.hidden = true;
      return;
    }

    var clsName = resolveClassName(targetEv.classId, targetEv.className) || targetEv.topic || '—';
    var titleText = targetEv.topic ? (clsName + ' · ' + targetEv.topic) : clsName;
    banner.hidden = false;
    banner.classList.toggle('is-live-now', !!activeEv);
    banner.innerHTML =
      '<div class="sb-live-meta">' +
        '<span class="sb-live-dot"></span>' +
        '<span class="sb-live-status">' + esc(activeStatus) + '</span>' +
      '</div>' +
      '<div class="sb-live-row">' +
        '<span class="sb-live-title" title="' + esc(titleText) + '">' + esc(titleText) + '</span>' +
        '<button type="button" class="sb-live-launch-btn" id="sbLiveLaunchBtn">' + esc(tr('sbLiveStartBtn', 'Launch')) + '</button>' +
      '</div>';

    var launchBtn = document.getElementById('sbLiveLaunchBtn');
    if (launchBtn) {
      launchBtn.onclick = function () {
        var ctx = global.LauncherEventCtx;
        var boardIdx = (ctx && typeof ctx.getCachedBoardIndex === 'function') ? ctx.getCachedBoardIndex() : null;
        var lid = (ctx && typeof ctx.boardLinkId === 'function') ? ctx.boardLinkId(targetEv) : '';
        if (lid && boardIdx && boardIdx.byLinkId && boardIdx.byLinkId[lid] && boardIdx.byLinkId[lid].length) {
          var bf = boardIdx.byLinkId[lid][0];
          global.Desktop.openTool('board.html', global.withBoardCardConfig({
            query: { openSession: '1', openTarget: bf.target || 'mindmaps', openFilename: bf.filename, openRelPath: bf.relativePath }
          }));
          return;
        }
        if (targetEv.classId && global.Desktop && global.Desktop.isElectron()) {
          global.Desktop.openTool('class-management.html', { query: { classId: targetEv.classId } });
          return;
        }
        openSlot(targetEv);
      };
    }
  }

  function populateClassFilterDropdown() {
    var sel = document.getElementById('sbCalClassFilter');
    if (!sel) return;
    var prefs = getCalPrefs();
    var curVal = prefs.classFilter || '';
    var seen = Object.create(null);
    var list = [];

    Object.keys(state.classMeta || {}).forEach(function (cid) {
      var m = state.classMeta[cid];
      if (!m || m.archived || !m.name) return;
      seen[cid] = true;
      list.push({ id: cid, name: m.name });
    });

    if (state.cfg && state.cfg.classes) {
      Object.keys(state.cfg.classes).forEach(function (cid) {
        if (seen[cid]) return;
        var m = state.classMeta && state.classMeta[cid];
        if (m && m.archived) return;
        var cName = (m && m.name) || (state.cfg.classes[cid] && state.cfg.classes[cid].name) || (state.gradeClassNames && state.gradeClassNames[cid]) || '';
        if (!cName) return;
        seen[cid] = true;
        list.push({ id: cid, name: cName });
      });
    }

    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = '<option value="">' + esc(tr('sbCalAllClasses', 'All classes')) + '</option>';
    list.forEach(function (c) {
      html += '<option value="' + esc(c.id) + '"' + (curVal === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    });
    sel.innerHTML = html;
  }

  async function saveQuickPlannerEvent(dateStr, timeStr, classId, typeVal, topicStr) {
    if (!global.Desktop || !global.Desktop.isElectron()) return false;
    var newEntry = {
      id: (global.crypto && typeof global.crypto.randomUUID === 'function')
        ? global.crypto.randomUUID()
        : ('ent-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      date: dateStr,
      time: timeStr || '',
      classId: classId || '',
      type: typeVal || 'lesson',
      topic: topicStr || ''
    };
    state.entries.push(newEntry);
    state.dateCache = Object.create(null);

    try {
      var cidKey = classId || '__unassigned';
      var targetFile = 'planner/' + cidKey + '.js';
      var existing = [];
      try {
        var rr = await global.Desktop.readByPath('user', targetFile);
        if (rr && rr.content) {
          var sb = { PLANNER_ENTRIES_BY_CLASS: {} };
          try { (new Function('window', rr.content))(sb); } catch (_) {}
          if (sb.PLANNER_ENTRIES_BY_CLASS && Array.isArray(sb.PLANNER_ENTRIES_BY_CLASS[cidKey])) {
            existing = sb.PLANNER_ENTRIES_BY_CLASS[cidKey];
          } else {
            var m = rr.content.match(/PLANNER_ENTRIES_BY_CLASS\[[^\]]+\]\s*=\s*(\[[\s\S]*\])\s*;/);
            if (m) existing = JSON.parse(m[1]);
          }
        }
      } catch (_) {}
      existing.push(newEntry);
      var jsOut = 'window.PLANNER_ENTRIES_BY_CLASS = window.PLANNER_ENTRIES_BY_CLASS || {};\nwindow.PLANNER_ENTRIES_BY_CLASS[' + JSON.stringify(cidKey) + '] = ' + JSON.stringify(existing, null, 2) + ';\n';
      await global.Desktop.saveText('user', targetFile, jsOut);
      render();
      renderLiveClassBanner();
      return true;
    } catch (e) {
      return false;
    }
  }

  function bindCalendarFilterControls() {
    var filterBar = document.getElementById('sbCalFilterBar');
    var filterBtn = document.getElementById('sbCalFilterBtn');

    function syncFilterBtnState() {
      if (!filterBtn) return;
      var prefs = getCalPrefs();
      var hasActiveFilter = Boolean(prefs.classFilter) || (Array.isArray(prefs.hiddenTypes) && prefs.hiddenTypes.length > 0);
      var isOpen = Boolean(filterBar && !filterBar.hidden);
      filterBtn.classList.toggle('active', isOpen || hasActiveFilter);
    }

    if (filterBtn && filterBar) {
      filterBar.hidden = true;
      syncFilterBtnState();
      filterBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        filterBar.hidden = !filterBar.hidden;
        syncFilterBtnState();
      });
    }

    var clsSel = document.getElementById('sbCalClassFilter');
    if (clsSel) {
      clsSel.addEventListener('change', function () {
        if (global.LauncherConfig) global.LauncherConfig.update({ calendar: { classFilter: clsSel.value } }, false);
        syncFilterBtnState();
        render();
      });
    }

    var filterWrap = document.getElementById('sbCalTypeFilters');
    if (filterWrap) {
      var prefs = getCalPrefs();
      var hiddenSet = new Set(prefs.hiddenTypes || []);
      filterWrap.querySelectorAll('.sb-cal-type-chip').forEach(function (chip) {
        chip.classList.toggle('is-off', hiddenSet.has(chip.dataset.type));
      });
      filterWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.sb-cal-type-chip');
        if (!chip) return;
        var tp = chip.dataset.type;
        var curHidden = (getCalPrefs().hiddenTypes || []).slice();
        var idx = curHidden.indexOf(tp);
        if (idx === -1) curHidden.push(tp);
        else curHidden.splice(idx, 1);
        chip.classList.toggle('is-off', idx === -1);
        if (global.LauncherConfig) global.LauncherConfig.update({ calendar: { hiddenTypes: curHidden } }, false);
        syncFilterBtnState();
        render();
      });
    }

    var addBtn = document.getElementById('sbCalQuickAddBtn');
    var addWrap = document.getElementById('sbCalQuickAddWrap');
    var saveBtn = document.getElementById('sbCalQuickSaveBtn');
    if (addBtn && addWrap) {
      addBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        addWrap.hidden = !addWrap.hidden;
        if (!addWrap.hidden) {
          var dIn = document.getElementById('sbCalQuickDate');
          if (dIn && !dIn.value) dIn.value = state.cursorDate || localTodayStr();
          var cIn = document.getElementById('sbCalQuickClass');
          if (cIn) {
            cIn.innerHTML = '<option value="">' + esc(tr('sbCalNoClass', 'No class')) + '</option>';
            Object.keys(state.classMeta || {}).forEach(function (cid) {
              var m = state.classMeta[cid];
              if (m && !m.archived && m.name) {
                var opt = document.createElement('option');
                opt.value = cid;
                opt.textContent = m.name;
                cIn.appendChild(opt);
              }
            });
          }
          var tIn = document.getElementById('sbCalQuickTopic');
          if (tIn) tIn.focus();
        }
      });
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', async function () {
        var dIn = document.getElementById('sbCalQuickDate');
        var tmIn = document.getElementById('sbCalQuickTime');
        var cIn = document.getElementById('sbCalQuickClass');
        var tpIn = document.getElementById('sbCalQuickType');
        var topIn = document.getElementById('sbCalQuickTopic');
        var ok = await saveQuickPlannerEvent(
          (dIn && dIn.value) || state.cursorDate,
          tmIn ? tmIn.value : '',
          cIn ? cIn.value : '',
          tpIn ? tpIn.value : 'lesson',
          topIn ? topIn.value.trim() : ''
        );
        if (ok) {
          if (topIn) topIn.value = '';
          if (addWrap) addWrap.hidden = true;
          if (typeof global.showToast === 'function') global.showToast(tr('sbCalEventAddedToast', 'Event added to Planner'));
        }
      });
    }
  }

  function setData(payload) {
    if (!payload) return;
    state.cfg = payload.cfg || null;
    state.classMeta = payload.classMeta || {};
    state.entries = Array.isArray(payload.entries) ? payload.entries : [];
    state.deadlines = Array.isArray(payload.deadlines) ? payload.deadlines : [];
    state.gradeClassNames = payload.gradeClassNames || {};
    state.dateCache = Object.create(null);
    bindEvents();
    populateClassFilterDropdown();
    render();
    renderLiveClassBanner();
    prewarmAgendaBadges();
  }

  var _liveTimer = null;
  function init() {
    bindEvents();
    bindCalendarFilterControls();
    render();
    renderLiveClassBanner();
    if (!_liveTimer) {
      _liveTimer = setInterval(renderLiveClassBanner, 60000);
    }
  }

  function applyPrefs() {
    state.view = loadSavedView();
    render();
    renderLiveClassBanner();
  }

  global.LauncherCalendar = {
    init: init,
    render: render,
    applyPrefs: applyPrefs,
    setData: setData
  };
})(window);
