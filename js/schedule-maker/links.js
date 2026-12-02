(function () {
  'use strict';

  function tr(key, fallback) {
    if (typeof window.t === 'function') {
      var val = window.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function genId(prefix) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return (prefix || 'id-') + crypto.randomUUID();
    }
    return (prefix || 'id-') + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }

  function getContext() {
    return typeof window.smGetLinkContext === 'function' ? window.smGetLinkContext() : {};
  }

  async function readAllPlannerEntries() {
    var byClass = {};
    var all = [];
    if (window.Desktop && Desktop.isElectron && Desktop.isElectron() && typeof Desktop.listByPath === 'function') {
      try {
        var listRes = await Desktop.listByPath('user', 'planner/', { extensions: ['.js'], recursive: false });
        var files = (listRes && Array.isArray(listRes.files)) ? listRes.files : [];
        for (var i = 0; i < files.length; i++) {
          var f = files[i];
          if (!f || !f.filename) continue;
          try {
            var r = await Desktop.readByPath('user', 'planner/' + f.filename);
            if (r && r.ok && r.content) {
              var fn = new Function('var window = {}; ' + r.content + '; return window.PLANNER_ENTRIES_BY_CLASS || {};');
              var parsed = fn();
              if (parsed && typeof parsed === 'object') {
                Object.keys(parsed).forEach(function (cid) {
                  if (Array.isArray(parsed[cid])) {
                    byClass[cid] = (byClass[cid] || []).concat(parsed[cid]);
                    all = all.concat(parsed[cid]);
                  }
                });
              }
            }
          } catch (_) {}
        }
      } catch (_) {}
    } else if (window.PLANNER_ENTRIES_BY_CLASS && typeof window.PLANNER_ENTRIES_BY_CLASS === 'object') {
      Object.keys(window.PLANNER_ENTRIES_BY_CLASS).forEach(function (cid) {
        if (Array.isArray(window.PLANNER_ENTRIES_BY_CLASS[cid])) {
          byClass[cid] = window.PLANNER_ENTRIES_BY_CLASS[cid].slice();
          all = all.concat(window.PLANNER_ENTRIES_BY_CLASS[cid]);
        }
      });
    }
    return { byClass: byClass, entries: all };
  }

  async function savePlannerClassEntries(classId, classEntries) {
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron() || typeof Desktop.saveText !== 'function') {
      return { ok: false, error: tr('smElectronOnly', 'Requires the Electron desktop app.') };
    }
    var cid = classId || '';
    var filename = (cid || '__unassigned') + '.js';
    var content = 'window.PLANNER_ENTRIES_BY_CLASS = window.PLANNER_ENTRIES_BY_CLASS || {};\n' +
      'window.PLANNER_ENTRIES_BY_CLASS[' + JSON.stringify(cid) + '] = ' +
      JSON.stringify(classEntries || [], null, 2) + ';\n';
    var res = await Desktop.saveText('user', filename, content, 'planner');
    if (res && res.ok && typeof BroadcastChannel !== 'undefined') {
      try {
        var ch = new BroadcastChannel('cmt-planner-sync');
        ch.postMessage({ type: 'planner-entries-updated', filename: filename, subdir: 'planner', source: 'schedule-maker' });
        setTimeout(function () { try { ch.close(); } catch (_) {} }, 500);
      } catch (_) {}
    }
    return res || { ok: false };
  }

  function resolvePlannerClassId(groupTitle, classGroupsMeta) {
    if (!groupTitle) return '';
    var keys = Object.keys(classGroupsMeta || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var m = classGroupsMeta[k] || {};
      if ((m.name || k) === groupTitle) return k;
    }
    return groupTitle;
  }

  function parseGradeFile(content) {
    try {
      var sandbox = {};
      new Function('window', content)(sandbox);
      return sandbox.GRADE_TEST_DATA || sandbox.GRADE_CLASS || sandbox.GRADE_CLASS_META || null;
    } catch (_) {
      return null;
    }
  }

  function slugifyPathPart(s) {
    return String(s || 'class').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'class';
  }

  function normalizePersonName(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function formatSubgroupComment(subgroupNum, dateStr) {
    var d = String(dateStr || '').trim();
    if (d) {
      return tr('smGsSubgroupComment', 'Subgroup {num} ({date})')
        .replace(/\{num\}/g, String(subgroupNum))
        .replace(/\{date\}/g, d);
    }
    return tr('smGsSubgroupCommentNoDate', 'Subgroup {num}')
      .replace(/\{num\}/g, String(subgroupNum));
  }

  function buildSessionSubgroupMap(sessions) {
    var map = {};
    if (!Array.isArray(sessions)) return map;
    sessions.forEach(function (sess, sIdx) {
      if (!sess || !Array.isArray(sess.items)) return;
      var subgroupNum = sIdx + 1;
      var dateStr = String(sess.date || '').trim();
      var commentText = formatSubgroupComment(subgroupNum, dateStr);
      var info = { subgroupNum: subgroupNum, date: dateStr, commentText: commentText };

      function registerName(rawName) {
        var key = normalizePersonName(rawName);
        if (key && !map[key]) map[key] = info;
      }

      sess.items.forEach(function (item) {
        if (!item || item.type === 'break' || item.excluded) return;
        if (item.type === 'student') {
          if (item.firstName || item.lastName) registerName((item.firstName || '') + ' ' + (item.lastName || ''));
          if (item.name) registerName(item.name);
          if (item.customName) registerName(item.customName);
        } else if (item.type === 'group') {
          if (Array.isArray(item.memberDetails)) {
            item.memberDetails.forEach(function (md) {
              if (!md) return;
              if (md.firstName || md.lastName) registerName((md.firstName || '') + ' ' + (md.lastName || ''));
              if (md.name) registerName(md.name);
              if (md.customName) registerName(md.customName);
            });
          }
          if (Array.isArray(item.members)) {
            item.members.forEach(registerName);
          }
        }
      });
    });
    return map;
  }

  function buildStudentsFromClassGroup(classId, ctx) {
    var meta = (ctx && ctx.classGroupsMeta && ctx.classGroupsMeta[classId]) || null;
    var raw = (meta && Array.isArray(meta.students) && meta.students.length)
      ? meta.students
      : ((ctx && ctx.classGroups && Array.isArray(ctx.classGroups[classId])) ? ctx.classGroups[classId] : []);
    var roster = (ctx && ctx.studentRoster) || {};
    return raw.map(function (entry, idx) {
      if (typeof entry === 'string' && entry.indexOf('st-') === 0 && roster[entry]) {
        var r = roster[entry];
        return {
          id: r.uuid || entry,
          index: idx + 1,
          firstName: r.firstName || '',
          lastName: r.lastName || '',
          customName: r.customName || '',
          comments: ''
        };
      }
      if (typeof entry === 'string') {
        var parts = entry.trim().split(/\s+/);
        return {
          id: genId('st-'),
          index: idx + 1,
          firstName: parts[0] || '',
          lastName: parts.slice(1).join(' ') || '',
          customName: '',
          comments: ''
        };
      }
      return {
        id: (entry && (entry.uuid || entry.id)) || genId('st-'),
        index: idx + 1,
        firstName: (entry && entry.firstName) || '',
        lastName: (entry && entry.lastName) || '',
        customName: (entry && entry.customName) || '',
        comments: ''
      };
    });
  }

  async function findGradeSheetFolder(classId, groupTitle, createIfMissing) {
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron() || typeof Desktop.listByPath !== 'function') {
      return null;
    }
    var listRes = await Desktop.listByPath('grades', '', { recursive: true, extensions: ['.js'] });
    var files = (listRes && Array.isArray(listRes.files)) ? listRes.files : [];
    var metaFiles = files.filter(function (f) { return f.filename === '_class.js'; });
    var matched = null;
    for (var i = 0; i < metaFiles.length; i++) {
      var mf = metaFiles[i];
      var slug = String(mf.relativePath || '').replace(/\\/g, '/').split('/')[0];
      try {
        var r = await Desktop.readByPath('grades', mf.relativePath);
        if (r && r.ok && r.content) {
          var meta = parseGradeFile(r.content);
          if (meta && (meta.classId === classId || meta.groupId === classId || meta.className === groupTitle || slug === classId)) {
            // Prefer canonical folder whose directory name equals classId (Grade Sheet's subdir)
            if (slug === classId) {
              return { classSlug: slug, meta: meta };
            }
            if (!matched) matched = { classSlug: slug, meta: meta };
          }
        }
      } catch (_) {}
    }
    if (matched) return matched;
    if (!createIfMissing) return null;

    // Auto-create Grade Sheet _class.js using classId as folder name (matches Grade Sheet & Oral Marking)
    var cName = groupTitle || classId;
    if (!cName) return null;
    var cSlug = classId || slugifyPathPart(cName);
    var newMeta = {
      _savedAt: Date.now(),
      classId: classId || cSlug,
      groupId: classId || cSlug,
      className: cName,
      testCounts: { sem1: 0, sem2: 0 },
      students: []
    };
    try {
      var metaContent = '// _savedAt: ' + Date.now() + '\nwindow.GRADE_CLASS = ' + JSON.stringify(newMeta, null, 2) + ';\n';
      await Desktop.saveText('grades', '_class.js', metaContent, cSlug);
      return { classSlug: cSlug, meta: newMeta };
    } catch (_) {
      return null;
    }
  }

  function closeModal() {
    var ov = document.getElementById('sm-link-modal');
    if (ov) ov.classList.remove('open');
  }

  function openModal(title, bodyHtml) {
    var ov = document.getElementById('sm-link-modal');
    var titleEl = document.getElementById('sm-link-modal-title');
    var bodyEl = document.getElementById('sm-link-modal-body');
    if (!ov || !titleEl || !bodyEl) return;
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    ov.classList.add('open');
  }

  async function openPlannerLinkModal() {
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron()) {
      if (typeof window.showNotice === 'function') window.showNotice(tr('smElectronOnly', 'Requires the Electron desktop app.'), true);
      return;
    }
    var ctx = getContext();
    var loaded = await readAllPlannerEntries();
    var byClass = loaded.byClass;
    var entries = loaded.entries;
    var classId = resolvePlannerClassId(ctx.group, ctx.classGroupsMeta);
    var sessions = ctx.multiMode && Array.isArray(ctx.sessions) && ctx.sessions.length
      ? ctx.sessions
      : [{ id: null, label: ctx.title || tr('smTitle', 'Schedule'), date: ctx.date, startTime: ctx.startTime, endTime: ctx.endTime || '', room: ctx.room }];

    var matching = entries.filter(function (e) {
      if (!e || !e.date) return false;
      if (classId && e.classId && e.classId !== classId) return false;
      return true;
    }).sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    }).slice(0, 20);

    var sessionsSummary = sessions.map(function (s, idx) {
      var timeRange = s.startTime ? (s.endTime ? (s.startTime + '–' + s.endTime) : s.startTime) : '';
      return '<li><strong>' + esc(s.label || ('Schedule ' + (idx + 1))) + '</strong>'
        + (s.date ? ' — ' + esc(s.date) : '')
        + (timeRange ? ' (' + esc(timeRange) + ')' : '')
        + (s.room ? ' · ' + esc(s.room) : '')
        + '</li>';
    }).join('');

    var linkedEntryIdSet = new Set((ctx.linkedPlannerEntries || []).map(function (l) { return l && l.entryId; }).filter(Boolean));
    var existingListHtml = matching.length
      ? matching.map(function (e) {
          var isLinked = linkedEntryIdSet.has(e.id) || (e.scheduleLink && ctx.currentFilename && e.scheduleLink.filename === ctx.currentFilename);
          return '<button type="button" class="sm-link-pick-item' + (isLinked ? ' active' : '') + '" data-entry-id="' + esc(e.id) + '" data-class-id="' + esc(e.classId || '') + '">'
            + '<span class="sm-link-pick-title">' + esc(e.topic || e.type || 'Entry') + (isLinked ? ' (Linked)' : '') + '</span>'
            + '<span class="sm-link-pick-meta">' + esc(e.date) + (e.time ? ' · ' + esc(e.time) + (e.timeEnd ? '–' + e.timeEnd : '') : (e.timeSlot ? ' · ' + esc(e.timeSlot) : '')) + '</span>'
            + '</button>';
        }).join('')
      : '<div class="sm-modal-empty">' + esc(tr('smLinkNoPlannerEntries', 'No matching Planner entries found.')) + '</div>';

    var html = '<div class="sm-link-section">'
      + '<div class="sm-label">' + esc(tr('smLinkCreatePlannerTitle', 'Create / Sync Planner Test Entries')) + '</div>'
      + '<ul class="sm-link-summary-list">' + sessionsSummary + '</ul>'
      + '<button type="button" id="sm-link-sync-planner-btn" class="sm-group-modal-create-btn">'
      + esc(tr('smLinkSyncPlannerBtn', 'Create / Sync in Planner'))
      + '</button>'
      + '</div>'
      + '<div class="sm-link-section" style="margin-top:14px;">'
      + '<div class="sm-label" style="margin-bottom:6px;">' + esc(tr('smLinkPickExistingPlanner', 'Or link to an existing Planner entry')) + '</div>'
      + '<div class="sm-link-pick-list">' + existingListHtml + '</div>'
      + '</div>';

    openModal(tr('smLinkPlannerModalTitle', 'Link to Planner'), html);

    var syncBtn = document.getElementById('sm-link-sync-planner-btn');
    if (syncBtn) {
      syncBtn.addEventListener('click', async function () {
        if (!ctx.currentFilename && ctx.hasItems && typeof window.smSaveForLinking === 'function') {
          await window.smSaveForLinking();
          ctx = getContext();
        }
        var targetCid = classId || '';
        if (!Array.isArray(byClass[targetCid])) byClass[targetCid] = [];
        var classEntries = byClass[targetCid];
        var linked = [];

        var existingGsLink = (ctx.linkedGradeTest && ctx.linkedGradeTest.classId)
          ? {
              classId: ctx.linkedGradeTest.classId,
              classSlug: ctx.linkedGradeTest.classSlug || ctx.linkedGradeTest.classId,
              semester: ctx.linkedGradeTest.semester || 'sem1',
              testIndex: ctx.linkedGradeTest.testIndex
            }
          : null;

        sessions.forEach(function (sess) {
          var targetDate = sess.date || new Date().toISOString().slice(0, 10);
          var topic = (ctx.title || tr('smTitle', 'Oral Exam')) + (ctx.multiMode && sess.label ? ' (' + sess.label + ')' : '');
          var existingEntry = (ctx.linkedPlannerEntries || []).map(function (l) {
            return classEntries.find(function (e) { return e && e.id === l.entryId; });
          }).find(function (e) { return e && (!sess.id || (e.scheduleLink && e.scheduleLink.sessionId === sess.id)); });

          if (existingEntry) {
            existingEntry.date = targetDate;
            existingEntry.topic = topic;
            existingEntry.type = 'test';
            if (targetCid) existingEntry.classId = targetCid;
            if (sess.startTime) existingEntry.time = sess.startTime;
            if (sess.endTime) existingEntry.timeEnd = sess.endTime;
            if (sess.room) existingEntry.room = sess.room;
            existingEntry.scheduleLink = { filename: ctx.currentFilename || null, sessionId: sess.id || null };
            if (existingGsLink) {
              existingEntry.gsLink = Object.assign({}, existingGsLink);
              delete existingEntry._gsDeleted;
            }
            linked.push({ entryId: existingEntry.id, date: existingEntry.date, label: sess.label || topic, sessionId: sess.id || null });
          } else {
            var newId = genId('pl-');
            var newEntry = {
              id: newId,
              date: targetDate,
              classId: targetCid,
              topic: topic,
              type: 'test',
              testSubType: 'oral',
              time: sess.startTime || '',
              timeEnd: sess.endTime || '',
              room: sess.room || '',
              objective: sess.room ? (tr('smLabelRoom', 'Room') + ': ' + sess.room) : '',
              scheduleLink: { filename: ctx.currentFilename || null, sessionId: sess.id || null },
              gsLink: existingGsLink ? Object.assign({}, existingGsLink) : null
            };
            classEntries.push(newEntry);
            linked.push({ entryId: newId, date: targetDate, label: sess.label || topic, sessionId: sess.id || null });
          }
        });

        var saveRes = await savePlannerClassEntries(targetCid, classEntries);
        if (saveRes && saveRes.ok) {
          if (typeof window.smSetLinkedPlannerEntries === 'function') window.smSetLinkedPlannerEntries(linked);
          closeModal();
          if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkPlannerSaved', 'Linked to Planner!'));
        } else {
          if (typeof window.showNotice === 'function') window.showNotice((saveRes && saveRes.error) || 'Error', true);
        }
      });
    }

    document.querySelectorAll('#sm-link-modal-body .sm-link-pick-item').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!ctx.currentFilename && ctx.hasItems && typeof window.smSaveForLinking === 'function') {
          await window.smSaveForLinking();
          ctx = getContext();
        }
        var entryId = btn.getAttribute('data-entry-id');
        var entryCid = btn.getAttribute('data-class-id') || '';
        var classEntries = byClass[entryCid] || [];
        var entry = classEntries.find(function (e) { return e && e.id === entryId; });
        if (!entry) return;
        entry.scheduleLink = { filename: ctx.currentFilename || null, sessionId: null };
        if (ctx.linkedGradeTest && ctx.linkedGradeTest.classId) {
          entry.gsLink = {
            classId: ctx.linkedGradeTest.classId,
            classSlug: ctx.linkedGradeTest.classSlug || ctx.linkedGradeTest.classId,
            semester: ctx.linkedGradeTest.semester || 'sem1',
            testIndex: ctx.linkedGradeTest.testIndex
          };
          delete entry._gsDeleted;
        }
        var saveRes = await savePlannerClassEntries(entryCid, classEntries);
        if (saveRes && saveRes.ok) {
          if (typeof window.smSetLinkedPlannerEntries === 'function') {
            window.smSetLinkedPlannerEntries([{ entryId: entry.id, date: entry.date, label: entry.topic || entry.date, sessionId: null }]);
          }
          closeModal();
          if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkPlannerSaved', 'Linked to Planner!'));
        }
      });
    });
  }

  async function syncLinkedPlannerEntriesGsLink(linkedPlannerEntries, gsLink) {
    if (!Array.isArray(linkedPlannerEntries) || !linkedPlannerEntries.length) return;
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron() || typeof Desktop.listByPath !== 'function') return;
    var entryIdSet = new Set(linkedPlannerEntries.map(function (l) { return l && l.entryId; }).filter(Boolean));
    if (!entryIdSet.size) return;
    try {
      var listRes = await Desktop.listByPath('user', 'planner/', { extensions: ['.js'], recursive: false });
      var files = (listRes && Array.isArray(listRes.files)) ? listRes.files : [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (!f || !f.filename) continue;
        var r = await Desktop.readByPath('user', 'planner/' + f.filename);
        if (!r || !r.ok || !r.content) continue;
        var fn = new Function('var window = {}; ' + r.content + '; return window.PLANNER_ENTRIES_BY_CLASS || {};');
        var parsed = fn();
        if (!parsed || typeof parsed !== 'object') continue;
        var fileChanged = false;
        Object.keys(parsed).forEach(function (cid) {
          var arr = parsed[cid];
          if (!Array.isArray(arr)) return;
          arr.forEach(function (e) {
            if (e && entryIdSet.has(e.id)) {
              if (gsLink) {
                e.gsLink = Object.assign({}, gsLink);
                delete e._gsDeleted;
              } else {
                e.gsLink = null;
              }
              fileChanged = true;
            }
          });
        });
        if (fileChanged) {
          var cids = Object.keys(parsed);
          var out = 'window.PLANNER_ENTRIES_BY_CLASS = window.PLANNER_ENTRIES_BY_CLASS || {};\n';
          cids.forEach(function (cid) {
            out += 'window.PLANNER_ENTRIES_BY_CLASS[' + JSON.stringify(cid) + '] = ' + JSON.stringify(parsed[cid], null, 2) + ';\n';
          });
          await Desktop.saveText('user', f.filename, out, 'planner');
        }
      }
    } catch (_) {}
  }

  function broadcastGradesUpdated(classId, semKey, testIndex) {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      var gCh = new BroadcastChannel('cmt-grades');
      gCh.postMessage({ action: 'grades-updated', classId: classId, semester: semKey, testIndex: testIndex, source: 'schedule-maker' });
      setTimeout(function () { try { gCh.close(); } catch (_) {} }, 500);
    } catch (_) {}
  }

  async function openGradeSheetLinkModal() {
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron()) {
      if (typeof window.showNotice === 'function') window.showNotice(tr('smElectronOnly', 'Requires the Electron desktop app.'), true);
      return;
    }
    var ctx = getContext();
    if (!ctx.group) {
      if (typeof window.showNotice === 'function') window.showNotice(tr('smNoGroup', 'Select a group first.'), true);
      return;
    }

    var classId = resolvePlannerClassId(ctx.group, ctx.classGroupsMeta);
    var gsFolder = await findGradeSheetFolder(classId, ctx.group, false);
    var semKey = ctx.semester === '2' ? 'sem2' : 'sem1';

    var existingTests = [];
    if (gsFolder) {
      try {
        var listRes = await Desktop.listByPath('grades', gsFolder.classSlug, { extensions: ['.js'], recursive: false });
        var testFiles = (listRes && Array.isArray(listRes.files))
          ? listRes.files.filter(function (f) { return f && f.filename && /^sem[12]-test-\d+\.js$/i.test(f.filename); })
          : [];
        testFiles.sort(function (a, b) { return String(a.filename).localeCompare(String(b.filename)); });
        for (var fi = 0; fi < testFiles.length; fi++) {
          var tf = testFiles[fi];
          var m = tf.filename.match(/^(sem[12])-test-(\d+)\.js$/i);
          if (!m) continue;
          var fSem = m[1].toLowerCase();
          var fIdx = parseInt(m[2], 10) - 1;
          try {
            var trRes = await Desktop.readByPath('grades', gsFolder.classSlug + '/' + tf.filename);
            if (trRes && trRes.ok && trRes.content) {
              var tData = parseGradeFile(trRes.content);
              existingTests.push({
                semester: fSem,
                index: fIdx,
                filename: tf.filename,
                testName: (tData && tData.testConfig && tData.testConfig.testName) || ('Test ' + (fIdx + 1)),
                testDate: (tData && tData.testConfig && tData.testConfig.testDate) || ''
              });
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    var nextFreeIdx = -1;
    var usedSet = new Set(existingTests.filter(function (tItem) { return tItem.semester === semKey; }).map(function (tItem) { return tItem.index; }));
    for (var k = 0; k < 8; k++) {
      if (!usedSet.has(k)) { nextFreeIdx = k; break; }
    }

    var canonicalClassId = gsFolder ? ((gsFolder.meta && gsFolder.meta.classId) || gsFolder.classSlug) : (classId || slugifyPathPart(ctx.group));
    var curLinked = ctx.linkedGradeTest;
    var activeLinkedTest = null;
    if (curLinked && curLinked.classId && gsFolder) {
      var classMatches = (curLinked.classId === gsFolder.classSlug || curLinked.classId === canonicalClassId || curLinked.classSlug === gsFolder.classSlug);
      if (classMatches) {
        activeLinkedTest = existingTests.find(function (tItem) {
          return tItem.semester === curLinked.semester && tItem.index === curLinked.testIndex;
        }) || null;
      }
    }
    // Clear stale link if the Grade Sheet test was deleted
    if (curLinked && !activeLinkedTest && typeof window.smSetLinkedGradeTest === 'function') {
      window.smSetLinkedGradeTest(null, true);
      curLinked = null;
    }

    var listHtml = existingTests.length
      ? existingTests.map(function (tItem) {
          var isLinked = !!(activeLinkedTest && activeLinkedTest.semester === tItem.semester && activeLinkedTest.index === tItem.index);
          return '<button type="button" class="sm-link-pick-item' + (isLinked ? ' active' : '') + '" data-test-sem="' + esc(tItem.semester) + '" data-test-idx="' + tItem.index + '" data-test-name="' + esc(tItem.testName) + '">'
            + '<span class="sm-link-pick-title">' + esc(tItem.testName) + (isLinked ? ' (' + esc(tr('smLinkLinkedTag', 'Linked')) + ')' : '') + '</span>'
            + '<span class="sm-link-pick-meta">' + esc(tItem.semester.toUpperCase()) + ' · Test ' + (tItem.index + 1) + (tItem.testDate ? ' · ' + esc(tItem.testDate) : '') + '</span>'
            + '</button>';
        }).join('')
      : '<div class="sm-modal-empty">' + esc(tr('smLinkGsNoTests', 'No tests created in this term yet.')) + '</div>';

    var topHtml = '';
    if (activeLinkedTest) {
      topHtml = '<div class="sm-link-section">'
        + '<div class="sm-label">' + esc(tr('smLinkGsCurrentTitle', 'Linked Grade Sheet Test')) + ' (' + esc(activeLinkedTest.semester.toUpperCase()) + ' · Test ' + (activeLinkedTest.index + 1) + ')</div>'
        + '<label class="sm-label" for="sm-link-gs-name-input" style="margin-top:4px;">' + esc(tr('smLinkGsNameLabel', 'Grade Sheet test name')) + '</label>'
        + '<input type="text" id="sm-link-gs-name-input" class="sm-input" value="' + esc(activeLinkedTest.testName) + '" placeholder="' + esc(tr('smLinkGsNamePlaceholder', 'e.g. Oral Exam')) + '" />'
        + '<div class="sm-link-action-group" style="margin-top:6px;flex-wrap:wrap;">'
        + '<button type="button" id="sm-link-rename-gs-btn" class="sm-link-btn sm-link-btn-primary">' + esc(tr('smLinkGsRenameBtn', 'Save Name')) + '</button>'
        + '<button type="button" id="sm-link-open-gs-btn" class="sm-link-btn">' + esc(tr('smLinkGsOpenBtn', 'Open in Grade Sheet')) + '</button>'
        + '<button type="button" id="sm-link-unlink-gs-btn" class="sm-link-btn">' + esc(tr('smLinkGsUnlinkBtn', 'Unlink')) + '</button>'
        + '</div>'
        + '</div>';
    } else if (nextFreeIdx >= 0) {
      var defaultTestName = ctx.title || tr('smTitle', 'Oral Exam');
      topHtml = '<div class="sm-link-section">'
        + '<div class="sm-label">' + esc(tr('smLinkCreateGsTitle', 'Create New Oral Test Slot')) + ' (' + esc(semKey.toUpperCase()) + ' · Test ' + (nextFreeIdx + 1) + ')</div>'
        + '<label class="sm-label" for="sm-link-gs-name-input" style="margin-top:4px;">' + esc(tr('smLinkGsNameLabel', 'Grade Sheet test name')) + '</label>'
        + '<input type="text" id="sm-link-gs-name-input" class="sm-input" value="' + esc(defaultTestName) + '" placeholder="' + esc(tr('smLinkGsNamePlaceholder', 'e.g. Oral Exam')) + '" />'
        + '<button type="button" id="sm-link-create-gs-btn" class="sm-group-modal-create-btn" style="margin-top:6px;">' + esc(tr('smLinkCreateGsBtn', 'Create & Link Oral Test')) + '</button>'
        + '</div>';
    }

    var html = topHtml
      + '<div class="sm-link-section" style="margin-top:14px;">'
      + '<div class="sm-label" style="margin-bottom:6px;">' + esc(tr('smLinkPickGsTitle', 'Or link to an existing Grade Sheet test')) + '</div>'
      + '<div class="sm-link-pick-list">' + listHtml + '</div>'
      + '</div>';

    openModal(tr('smLinkGsModalTitle', 'Link to Grade Sheet'), html);

    var nameInput = document.getElementById('sm-link-gs-name-input');
    if (nameInput) {
      setTimeout(function () { try { nameInput.focus(); nameInput.select(); } catch (_) {} }, 30);
    }

    var renameBtn = document.getElementById('sm-link-rename-gs-btn');
    if (renameBtn && activeLinkedTest && gsFolder) {
      renameBtn.addEventListener('click', async function () {
        var newName = (nameInput && nameInput.value ? nameInput.value.trim() : '') || activeLinkedTest.testName;
        try {
          var trRes = await Desktop.readByPath('grades', gsFolder.classSlug + '/' + activeLinkedTest.filename);
          if (trRes && trRes.ok && trRes.content) {
            var tData = parseGradeFile(trRes.content) || {};
            tData._savedAt = Date.now();
            tData.testConfig = tData.testConfig || {};
            tData.testConfig.testName = newName;
            var content = '// _savedAt: ' + tData._savedAt + '\nwindow.GRADE_TEST_DATA = ' + JSON.stringify(tData, null, 2) + ';\n';
            await Desktop.saveText('grades', activeLinkedTest.filename, content, gsFolder.classSlug);
            broadcastGradesUpdated(canonicalClassId, activeLinkedTest.semester, activeLinkedTest.index);
          }
        } catch (_) {}
        if (typeof window.smSetLinkedGradeTest === 'function') {
          window.smSetLinkedGradeTest({
            classId: canonicalClassId,
            classSlug: gsFolder.classSlug,
            className: ctx.group,
            semester: activeLinkedTest.semester,
            testIndex: activeLinkedTest.index,
            testName: newName
          });
        }
        closeModal();
        if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkGsSaved', 'Linked to Grade Sheet!'));
      });
    }

    var openGsBtn = document.getElementById('sm-link-open-gs-btn');
    if (openGsBtn && activeLinkedTest) {
      openGsBtn.addEventListener('click', function () {
        closeModal();
        openInGradeSheet({
          classId: canonicalClassId,
          classSlug: gsFolder ? gsFolder.classSlug : canonicalClassId,
          semester: activeLinkedTest.semester,
          testIndex: activeLinkedTest.index
        });
      });
    }

    var unlinkBtn = document.getElementById('sm-link-unlink-gs-btn');
    if (unlinkBtn) {
      unlinkBtn.addEventListener('click', async function () {
        await syncLinkedPlannerEntriesGsLink(ctx.linkedPlannerEntries, null);
        if (typeof window.smSetLinkedGradeTest === 'function') {
          window.smSetLinkedGradeTest(null);
        }
        closeModal();
        if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkGsUnlinked', 'Unlinked from Grade Sheet.'));
      });
    }

    var createBtn = document.getElementById('sm-link-create-gs-btn');
    if (createBtn && !activeLinkedTest && nextFreeIdx >= 0) {
      createBtn.addEventListener('click', async function () {
        var folder = gsFolder || await findGradeSheetFolder(classId, ctx.group, true);
        if (!folder) {
          if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkGsNoClass', 'No Grade Sheet folder found for this class yet.'), true);
          return;
        }
        var cId = (folder.meta && folder.meta.classId) || folder.classSlug;
        var testName = (nameInput && nameInput.value ? nameInput.value.trim() : '') || ctx.title || tr('smTitle', 'Oral Exam');
        var testLabel = semKey + '-test-' + String(nextFreeIdx + 1).padStart(2, '0');
        var isMulti = !!(ctx.multiMode && Array.isArray(ctx.sessions) && ctx.sessions.length > 0);
        var firstSessionDate = isMulti
          ? (ctx.sessions.map(function (s) { return s && s.date ? String(s.date).trim() : ''; }).filter(Boolean)[0] || '')
          : '';
        var resolvedTestDate = isMulti ? (firstSessionDate || ctx.date || '') : (ctx.date || '');
        var resolvedScope = isMulti
          ? ctx.sessions.map(function (s, idx) { return formatSubgroupComment(idx + 1, s && s.date ? s.date : ''); }).join(' / ')
          : '';

        if (folder.meta && (!Array.isArray(folder.meta.students) || folder.meta.students.length === 0)) {
          folder.meta.students = buildStudentsFromClassGroup(classId, ctx);
        }

        var subgroupMap = isMulti ? buildSessionSubgroupMap(ctx.sessions) : {};
        var subgroupLabel = tr('smGsSubgroupLabel', 'Subgroup');
        var studentsList = (folder.meta && Array.isArray(folder.meta.students)) ? folder.meta.students : [];
        var results = studentsList.map(function (st) {
          var fullName = ((st.firstName || '') + ' ' + (st.lastName || '')).trim() || st.customName || '';
          var sgInfo = isMulti
            ? (subgroupMap[normalizePersonName((st.firstName || '') + ' ' + (st.lastName || ''))] ||
               subgroupMap[normalizePersonName(st.customName)] ||
               subgroupMap[normalizePersonName(fullName)] ||
               null)
            : null;
          if (sgInfo && sgInfo.commentText) {
            var existingComments = String(st.comments || '').trim();
            if (existingComments.indexOf(sgInfo.commentText) === -1) {
              st.comments = existingComments ? (existingComments + '\n' + sgInfo.commentText) : sgInfo.commentText;
            }
          }
          return {
            studentId: st.id,
            name: fullName,
            score: null,
            testNotes: (sgInfo && sgInfo.commentText)
              ? [{ label: subgroupLabel, text: sgInfo.commentText, checklist: [] }]
              : [],
            criteriaResults: {},
            correctionTime: null,
            gradeOverride: false
          };
        });

        var now = Date.now();
        var testData = {
          _savedAt: now,
          classId: cId,
          className: (folder.meta && folder.meta.className) || ctx.group || '',
          semester: semKey,
          testIndex: nextFreeIdx,
          testConfig: {
            coefficient: 1,
            fixedWeight: null,
            testName: testName,
            testDate: resolvedTestDate,
            type: 'oral',
            testType: 'Oral',
            scope: resolvedScope,
            criteria: []
          },
          results: results
        };
        var content = '// _savedAt: ' + now + '\nwindow.GRADE_TEST_DATA = ' + JSON.stringify(testData, null, 2) + ';\n';
        await Desktop.saveText('grades', testLabel + '.js', content, folder.classSlug);

        if (folder.meta) {
          folder.meta.testCounts = folder.meta.testCounts || { sem1: 0, sem2: 0 };
          folder.meta.testCounts[semKey] = Math.max(folder.meta.testCounts[semKey] || 0, nextFreeIdx + 1);
          folder.meta._savedAt = now;
          var metaContent = '// _savedAt: ' + now + '\nwindow.GRADE_CLASS = ' + JSON.stringify(folder.meta, null, 2) + ';\n';
          await Desktop.saveText('grades', '_class.js', metaContent, folder.classSlug);
        }

        await syncLinkedPlannerEntriesGsLink(ctx.linkedPlannerEntries, {
          classId: cId,
          classSlug: folder.classSlug,
          semester: semKey,
          testIndex: nextFreeIdx
        });

        broadcastGradesUpdated(cId, semKey, nextFreeIdx);

        if (typeof window.smSetLinkedGradeTest === 'function') {
          window.smSetLinkedGradeTest({
            classId: cId,
            classSlug: folder.classSlug,
            className: ctx.group,
            semester: semKey,
            testIndex: nextFreeIdx,
            testName: testName
          });
        }
        closeModal();
        if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkGsSaved', 'Linked to Grade Sheet!'));
      });
    }

    document.querySelectorAll('#sm-link-modal-body .sm-link-pick-item').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!gsFolder) return;
        var sem = btn.getAttribute('data-test-sem') || semKey;
        var idx = parseInt(btn.getAttribute('data-test-idx'), 10);
        var name = btn.getAttribute('data-test-name') || ('Test ' + (idx + 1));
        await syncLinkedPlannerEntriesGsLink(ctx.linkedPlannerEntries, {
          classId: canonicalClassId,
          classSlug: gsFolder.classSlug,
          semester: sem,
          testIndex: idx
        });
        if (typeof window.smSetLinkedGradeTest === 'function') {
          window.smSetLinkedGradeTest({
            classId: canonicalClassId,
            classSlug: gsFolder.classSlug,
            className: ctx.group,
            semester: sem,
            testIndex: idx,
            testName: name
          });
        }
        closeModal();
        if (typeof window.showNotice === 'function') window.showNotice(tr('smLinkGsSaved', 'Linked to Grade Sheet!'));
      });
    });
  }

  function openInGradeSheet(linkedGradeTest) {
    if (!linkedGradeTest || !linkedGradeTest.classId) return;
    var sem = linkedGradeTest.semester || 'sem1';
    var navParams = {
      classId: linkedGradeTest.classId,
      semester: sem,
      sem: sem,
      testIndex: linkedGradeTest.testIndex
    };
    try {
      localStorage.setItem('cmt-grade-sheet-nav', JSON.stringify(navParams));
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('cmt-gradesheet-nav');
        ch.postMessage(navParams);
        setTimeout(function () { try { ch.close(); } catch (_) {} }, 500);
      }
    } catch (_) {}
    var query = {
      classId: linkedGradeTest.classId,
      sem: sem,
      testIndex: String(linkedGradeTest.testIndex)
    };
    if (window.Desktop && typeof Desktop.openTool === 'function') {
      Desktop.openTool('grade-sheet.html', { query: query });
    } else {
      window.location.href = 'grade-sheet.html?' + new URLSearchParams(query).toString();
    }
  }

  function openInPlanner(linkedEntries) {
    var first = Array.isArray(linkedEntries) && linkedEntries[0] ? linkedEntries[0] : null;
    var query = {};
    if (first && first.entryId) {
      query.entryId = first.entryId;
    } else if (first && first.date) {
      query.navDate = first.date;
    }
    try {
      if (first && (first.date || first.entryId)) {
        localStorage.setItem('cmt-planner-nav', JSON.stringify({
          date: first.date || '',
          entryId: first.entryId || ''
        }));
      }
    } catch (_) {}
    if (window.Desktop && typeof Desktop.openTool === 'function') {
      Desktop.openTool('planner.html', { query: query });
    } else {
      var qs = new URLSearchParams(query).toString();
      window.location.href = 'planner.html' + (qs ? ('?' + qs) : '');
    }
  }

  async function openInOralMarking() {
    var ctx = getContext();
    if (!ctx.hasItems) {
      if (typeof window.showNotice === 'function') window.showNotice(tr('smNothingToSave', 'Generate a schedule first.'), true);
      return;
    }
    if (!ctx.currentFilename && typeof window.smSaveForLinking === 'function') {
      var saved = await window.smSaveForLinking();
      if (!saved) return;
      ctx = getContext();
    }
    var query = {};
    if (ctx.currentFilename) query.openSchedule = ctx.currentFilename;
    if (ctx.multiMode && ctx.activeSessionId && ctx.activeSessionId !== 'all') {
      query.sessionId = ctx.activeSessionId;
    }
    try {
      localStorage.setItem('cmt-oral-marking-open', JSON.stringify(query));
      if (typeof BroadcastChannel !== 'undefined') {
        var omCh = new BroadcastChannel('cmt-oral-marking-nav');
        omCh.postMessage(query);
        setTimeout(function () { try { omCh.close(); } catch (_) {} }, 500);
      }
    } catch (_) {}
    if (window.Desktop && typeof Desktop.openTool === 'function') {
      Desktop.openTool('oral-marking.html', { query: query });
    } else {
      var qs = new URLSearchParams(query).toString();
      window.location.href = 'oral-marking.html' + (qs ? ('?' + qs) : '');
    }
  }

  var _syncTimers = {};

  async function syncLinkedPlannerDates(opts) {
    var options = opts || {};
    var newDate = String(options.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return { ok: false, updated: 0 };
    if (!window.Desktop || !Desktop.isElectron || !Desktop.isElectron()) {
      return { ok: false, updated: 0 };
    }

    var ctx = getContext();
    var linked = Array.isArray(ctx.linkedPlannerEntries) ? ctx.linkedPlannerEntries : [];
    if (linked.length === 0) return { ok: true, updated: 0 };

    var targetIds = new Set();
    var allLinkedIds = new Set();
    linked.forEach(function (pe) {
      if (pe && pe.entryId) allLinkedIds.add(pe.entryId);
    });

    if (ctx.multiMode && options.sessionId) {
      linked.forEach(function (pe) {
        if (pe && pe.entryId && pe.sessionId === options.sessionId) {
          targetIds.add(pe.entryId);
        }
      });
      if (targetIds.size === 0 && options.isFirstSession) {
        linked.forEach(function (pe) {
          if (pe && pe.entryId && !pe.sessionId) targetIds.add(pe.entryId);
        });
      }
    } else {
      var hasUntagged = linked.some(function (pe) { return pe && pe.entryId && !pe.sessionId; });
      linked.forEach(function (pe) {
        if (pe && pe.entryId && (!hasUntagged || !pe.sessionId)) {
          targetIds.add(pe.entryId);
        }
      });
    }

    var loaded = await readAllPlannerEntries();
    var byClass = loaded.byClass || {};
    var dirtyClassIds = {};
    var matchedIds = new Set();
    var updatedCount = 0;

    Object.keys(byClass).forEach(function (cid) {
      var arr = byClass[cid];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (entry) {
        if (!entry || !entry.id) return;
        var isMatch = targetIds.has(entry.id) ||
          (ctx.multiMode && options.sessionId && allLinkedIds.has(entry.id) &&
            entry.scheduleLink && entry.scheduleLink.sessionId === options.sessionId);
        if (!isMatch) return;
        matchedIds.add(entry.id);
        if (entry.date !== newDate) {
          entry.date = newDate;
          dirtyClassIds[cid] = true;
          updatedCount++;
        }
      });
    });

    var dirtyCids = Object.keys(dirtyClassIds);
    for (var i = 0; i < dirtyCids.length; i++) {
      var cid = dirtyCids[i];
      await savePlannerClassEntries(cid, byClass[cid]);
    }

    if (matchedIds.size > 0) {
      var nextLinked = linked.map(function (pe) {
        if (pe && matchedIds.has(pe.entryId)) {
          return Object.assign({}, pe, { date: newDate });
        }
        return pe;
      });
      if (typeof window.smSetLinkedPlannerEntries === 'function') {
        window.smSetLinkedPlannerEntries(nextLinked);
      }
    }

    if (updatedCount > 0 && typeof window.showNotice === 'function') {
      window.showNotice(tr('smPlannerDateUpdated', 'Planner date updated!'));
    }

    return { ok: true, updated: updatedCount };
  }

  function scheduleSyncLinkedPlannerDates(opts) {
    var options = opts || {};
    var key = options.sessionId ? String(options.sessionId) : '__single';
    if (_syncTimers[key]) clearTimeout(_syncTimers[key]);
    _syncTimers[key] = setTimeout(function () {
      delete _syncTimers[key];
      syncLinkedPlannerDates(options);
    }, 250);
  }

  var api = {
    openPlannerLinkModal: openPlannerLinkModal,
    openGradeSheetLinkModal: openGradeSheetLinkModal,
    openInGradeSheet: openInGradeSheet,
    openInPlanner: openInPlanner,
    openInOralMarking: openInOralMarking,
    syncLinkedPlannerDates: syncLinkedPlannerDates,
    scheduleSyncLinkedPlannerDates: scheduleSyncLinkedPlannerDates,
    closeModal: closeModal
  };

  if (typeof window !== 'undefined') window.ScheduleMakerLinks = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
