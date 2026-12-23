/**
 * DeScheduleSort - Schedule Maker integration for Document Editor Mini Database exports.
 * Loads saved Schedule Maker files (user/schedules/schedule-*.js), computes
 * oral exam timings (single & multi-schedule modes), matches students by UUID first
 * (with normalized name fallback for legacy schedules or manual Mini DB rows),
 * sorts records chronologically by date and exam start time without mutating Mini DB,
 * and attaches _scheduleValues for {{schedule.*}} template placeholders.
 */
(function (global) {
  'use strict';

  const SCHEDULE_TARGET = 'user';
  const SCHEDULE_DIR = 'schedules/';
  const SCHEDULE_PREFIX = 'schedule-';

  const AVAILABLE_TAGS = [
    { id: 'schedule.index', label: 'Schedule Index', tag: '{{schedule.index}}', category: 'Schedule' },
    { id: 'schedule.date', label: 'Exam Date', tag: '{{schedule.date}}', category: 'Schedule' },
    { id: 'schedule.prepStart', label: 'Prep Start', tag: '{{schedule.prepStart}}', category: 'Schedule' },
    { id: 'schedule.examStart', label: 'Exam Start', tag: '{{schedule.examStart}}', category: 'Schedule' },
    { id: 'schedule.examEnd', label: 'Exam End', tag: '{{schedule.examEnd}}', category: 'Schedule' },
    { id: 'schedule.room', label: 'Exam Room', tag: '{{schedule.room}}', category: 'Schedule' },
    { id: 'schedule.session', label: 'Session Label', tag: '{{schedule.session}}', category: 'Schedule' },
    { id: 'schedule.title', label: 'Schedule Title', tag: '{{schedule.title}}', category: 'Schedule' }
  ];

  function timeToMinutes(tStr) {
    if (!tStr || typeof tStr !== 'string') return 8 * 60;
    const m = tStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return 8 * 60;
    return (parseInt(m[1], 10) * 60) + parseInt(m[2], 10);
  }

  function minutesToTime(totalMin) {
    const wrapped = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  function normalizePersonKey(str) {
    return String(str || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function parseScheduleFileContent(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const idx = rawText.indexOf('SCHEDULE_DATA');
    if (idx === -1) return null;
    const eqIdx = rawText.indexOf('=', idx);
    if (eqIdx === -1) return null;
    const braceStart = rawText.indexOf('{', eqIdx);
    if (braceStart === -1) return null;

    // Strip optional trailing semicolon/whitespace after the JSON object
    const braceEnd = rawText.lastIndexOf('}');
    if (braceEnd <= braceStart) return null;

    const jsonStr = rawText.slice(braceStart, braceEnd + 1);
    try {
      const obj = JSON.parse(jsonStr);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (_) {
      return null;
    }
  }

  async function listSavedSchedules() {
    if (!global.Desktop || typeof global.Desktop.listByPath !== 'function') {
      return [];
    }
    try {
      const res = await global.Desktop.listByPath(SCHEDULE_TARGET, SCHEDULE_DIR, {
        extensions: ['.js'],
        recursive: false
      });
      const files = (res && Array.isArray(res.files))
        ? res.files.filter(f => f && f.filename && f.filename.startsWith(SCHEDULE_PREFIX))
        : [];
      files.sort((a, b) => String(b.filename).localeCompare(String(a.filename)));
      return files.map(f => ({
        filename: f.filename,
        label: f.filename.replace(SCHEDULE_PREFIX, '').replace(/\.js$/i, ''),
        size: f.size
      }));
    } catch (_) {
      return [];
    }
  }

  async function loadScheduleByFilename(filename) {
    if (!filename || !global.Desktop || typeof global.Desktop.readByPath !== 'function') {
      return null;
    }
    try {
      const res = await global.Desktop.readByPath(SCHEDULE_TARGET, SCHEDULE_DIR + filename);
      if (!res || !res.ok || !res.content) return null;
      return parseScheduleFileContent(res.content);
    } catch (_) {
      return null;
    }
  }

  function _computeSessionSlots(items, sessionMeta, cfg) {
    const startTime = (sessionMeta && sessionMeta.startTime) || cfg.startTime || '08:00';
    const prepNormal = Math.max(1, parseInt(cfg.prepNormal, 10) || 10);
    const prepSen = Math.max(1, parseInt(cfg.prepSen, 10) || 20);
    const examTime = Math.max(1, parseInt(cfg.examTime, 10) || 15);
    const breakDur = Math.max(1, parseInt(cfg.breakDuration, 10) || 15);

    let currentMinutes = timeToMinutes(startTime);
    let prevExamStart = null;
    let isFirstInSegment = true;
    const entries = [];
    const list = Array.isArray(items) ? items : [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;

      if (item.type === 'break') {
        const thisBreakDur = Math.max(1, parseInt(item.duration, 10) || breakDur);
        const breakStartMin = (item.startTime && /^\d{2}:\d{2}$/.test(item.startTime))
          ? timeToMinutes(item.startTime)
          : currentMinutes;
        currentMinutes = breakStartMin + thisBreakDur;
        isFirstInSegment = true;
        prevExamStart = null;
        continue;
      }

      if (item.excluded) continue;

      const prepTime = item.sen ? prepSen : prepNormal;
      let prepStart;
      let examStart;
      if (isFirstInSegment) {
        prepStart = currentMinutes;
        examStart = prepStart + prepTime;
      } else {
        prepStart = prevExamStart;
        const slotTime = Math.max(examTime, prepTime);
        examStart = prevExamStart + slotTime;
      }
      const examEnd = examStart + examTime;

      const common = {
        date: (sessionMeta && sessionMeta.date) || '',
        room: (sessionMeta && sessionMeta.room) || '',
        sessionLabel: (sessionMeta && sessionMeta.label) || '',
        title: cfg.title || '',
        prepStartMin: prepStart,
        examStartMin: examStart,
        examEndMin: examEnd,
        prepStartStr: minutesToTime(prepStart),
        examStartStr: minutesToTime(examStart),
        examEndStr: minutesToTime(examEnd),
        slotOrder: entries.length
      };

      if (item.type === 'group') {
        const groupLabel = String(item.label || '').trim();
        if (Array.isArray(item.memberDetails) && item.memberDetails.length > 0) {
          item.memberDetails.forEach(m => {
            if (!m || typeof m !== 'object') return;
            entries.push(Object.assign({}, common, {
              uuid: String(m.uuid || m.id || '').trim(),
              name: String(m.name || '').trim(),
              firstName: String(m.firstName || '').trim(),
              lastName: String(m.lastName || '').trim(),
              customName: String(m.customName || '').trim(),
              groupLabel
            }));
          });
        } else if (Array.isArray(item.members) && item.members.length > 0) {
          item.members.forEach(mName => {
            entries.push(Object.assign({}, common, {
              uuid: '',
              name: String(mName || '').trim(),
              firstName: '',
              lastName: '',
              customName: '',
              groupLabel
            }));
          });
        }
      } else {
        entries.push(Object.assign({}, common, {
          uuid: String(item.uuid || item.id || '').trim(),
          name: String(item.name || '').trim(),
          firstName: String(item.firstName || '').trim(),
          lastName: String(item.lastName || '').trim(),
          customName: String(item.customName || '').trim(),
          groupLabel: ''
        }));
      }

      prevExamStart = examStart;
      currentMinutes = examEnd;
      isFirstInSegment = false;
    }

    return entries;
  }

  function computeMultiScheduleEntries(scheduleList) {
    const arr = Array.isArray(scheduleList) ? scheduleList : (scheduleList ? [scheduleList] : []);
    let rawEntries = [];
    arr.forEach(scheduleObj => {
      if (!scheduleObj || typeof scheduleObj !== 'object') return;
      rawEntries = rawEntries.concat(_collectRawEntries(scheduleObj));
    });
    return _sortAndIndexEntries(rawEntries);
  }

  function _collectRawEntries(scheduleObj) {
    if (!scheduleObj || typeof scheduleObj !== 'object') return [];
    const cfg = {
      title: String(scheduleObj.title || '').trim(),
      startTime: scheduleObj.startTime || '08:00',
      prepNormal: scheduleObj.prepNormal,
      prepSen: scheduleObj.prepSen,
      examTime: scheduleObj.examTime,
      breakDuration: scheduleObj.breakDuration
    };

    let rawEntries = [];
    if (scheduleObj.multiMode && Array.isArray(scheduleObj.sessions) && scheduleObj.sessions.length > 0) {
      scheduleObj.sessions.forEach((sess, sIdx) => {
        if (!sess || typeof sess !== 'object') return;
        const meta = {
          date: String(sess.date || '').trim(),
          startTime: sess.startTime || scheduleObj.startTime || '08:00',
          room: sess.room !== undefined ? String(sess.room || '').trim() : String(scheduleObj.room || '').trim(),
          label: String(sess.label || ('Schedule ' + (sIdx + 1))).trim()
        };
        rawEntries = rawEntries.concat(_computeSessionSlots(sess.items, meta, cfg));
      });
    } else {
      const meta = {
        date: String(scheduleObj.date || '').trim(),
        startTime: scheduleObj.startTime || '08:00',
        room: String(scheduleObj.room || '').trim(),
        label: ''
      };
      rawEntries = _computeSessionSlots(scheduleObj.items, meta, cfg);
    }
    return rawEntries;
  }

  function _sortAndIndexEntries(rawEntries) {
    const sorted = rawEntries.slice();
    // Sort chronologically by date, then examStart, then prepStart, then original order
    sorted.sort((a, b) => {
      const da = a.date || '9999-99-99';
      const db = b.date || '9999-99-99';
      if (da !== db) return da < db ? -1 : 1;
      if (a.examStartMin !== b.examStartMin) return a.examStartMin - b.examStartMin;
      if (a.prepStartMin !== b.prepStartMin) return a.prepStartMin - b.prepStartMin;
      return a.slotOrder - b.slotOrder;
    });
    return sorted.map((entry, idx) => Object.assign({}, entry, { index: idx + 1 }));
  }

  function computeScheduleEntries(scheduleObj) {
    if (Array.isArray(scheduleObj)) {
      return computeMultiScheduleEntries(scheduleObj);
    }
    return _sortAndIndexEntries(_collectRawEntries(scheduleObj));
  }

  function _entryNameKeys(entry) {
    const keys = [];
    const push = (v) => {
      const norm = normalizePersonKey(v);
      if (norm && keys.indexOf(norm) === -1) keys.push(norm);
    };
    push(entry.name);
    if (entry.firstName || entry.lastName) {
      push(entry.firstName + ' ' + entry.lastName);
      push(entry.lastName + ' ' + entry.firstName);
    }
    push(entry.customName);
    return keys;
  }

  function _studentCandidateUuids(stu) {
    const ids = [];
    const push = (v) => {
      const s = String(v || '').trim();
      if (s && ids.indexOf(s) === -1) ids.push(s);
    };
    if (stu && stu._miniDbValues && stu._miniDbValues.student_id) {
      push(stu._miniDbValues.student_id);
    }
    if (stu && stu.uuid) push(stu.uuid);
    if (stu && stu.id) push(stu.id);
    return ids;
  }

  function _studentNameKeys(stu) {
    const keys = [];
    const push = (v) => {
      const norm = normalizePersonKey(v);
      if (norm && keys.indexOf(norm) === -1) keys.push(norm);
    };
    if (!stu || typeof stu !== 'object') return keys;
    push(stu.fullName);
    if (stu.firstName || stu.lastName) {
      push(stu.firstName + ' ' + stu.lastName);
      push(stu.lastName + ' ' + stu.firstName);
    }
    push(stu.customName);
    if (stu._miniDbValues && typeof stu._miniDbValues === 'object') {
      const dbKeys = Object.keys(stu._miniDbValues);
      if (dbKeys.length > 0) {
        push(stu._miniDbValues.full_name);
        if (stu._miniDbValues.first_name || stu._miniDbValues.last_name) {
          push((stu._miniDbValues.first_name || '') + ' ' + (stu._miniDbValues.last_name || ''));
          push((stu._miniDbValues.last_name || '') + ' ' + (stu._miniDbValues.first_name || ''));
        }
        push(stu._miniDbValues.name);
        push(stu._miniDbValues.student);
        push(stu._miniDbValues[dbKeys[0]]);
      }
    }
    return keys;
  }

  function _emptyScheduleValues() {
    return {
      index: '',
      date: '',
      prepstart: '',
      examstart: '',
      examend: '',
      time: '',
      room: '',
      session: '',
      title: '',
      group: ''
    };
  }

  function _entryToScheduleValues(entry) {
    return {
      index: String(entry.index),
      date: entry.date || '',
      prepstart: entry.prepStartStr || '',
      examstart: entry.examStartStr || '',
      examend: entry.examEndStr || '',
      time: entry.examStartStr || '',
      room: entry.room || '',
      session: entry.sessionLabel || '',
      title: entry.title || '',
      group: entry.groupLabel || ''
    };
  }

  /**
   * Non-mutating: returns students sorted by (date, examStartMin) with _scheduleValues attached.
   * Matches by UUID first, then normalized name fallback for legacy schedules / manual Mini DB rows.
   * Unmatched records stay at the end in their original relative order.
   */
  function applyScheduleToStudents(students, scheduleObj) {
    const list = Array.isArray(students) ? students : [];
    const entries = computeScheduleEntries(scheduleObj);

    const byUuid = new Map();
    const byName = new Map();
    entries.forEach(entry => {
      if (entry.uuid && !byUuid.has(entry.uuid)) {
        byUuid.set(entry.uuid, entry);
      }
      _entryNameKeys(entry).forEach(k => {
        if (!byName.has(k)) byName.set(k, entry);
      });
    });

    const matched = [];
    const unmatched = [];

    list.forEach((stu, origIdx) => {
      const cloned = Object.assign({}, stu);
      let entry = null;

      // 1. UUID-first exact match
      const uuids = _studentCandidateUuids(stu);
      for (let i = 0; i < uuids.length; i++) {
        if (byUuid.has(uuids[i])) {
          entry = byUuid.get(uuids[i]);
          break;
        }
      }

      // 2. Normalized name fallback (for legacy schedules without uuid or manual Mini DB rows)
      if (!entry) {
        const nameKeys = _studentNameKeys(stu);
        for (let i = 0; i < nameKeys.length; i++) {
          if (byName.has(nameKeys[i])) {
            entry = byName.get(nameKeys[i]);
            break;
          }
        }
      }

      if (entry) {
        cloned._scheduleValues = _entryToScheduleValues(entry);
        matched.push({ student: cloned, entry, origIdx });
      } else {
        cloned._scheduleValues = _emptyScheduleValues();
        unmatched.push({ student: cloned, origIdx });
      }
    });

    matched.sort((a, b) => {
      const da = a.entry.date || '9999-99-99';
      const db = b.entry.date || '9999-99-99';
      if (da !== db) return da < db ? -1 : 1;
      if (a.entry.examStartMin !== b.entry.examStartMin) return a.entry.examStartMin - b.entry.examStartMin;
      if (a.entry.prepStartMin !== b.entry.prepStartMin) return a.entry.prepStartMin - b.entry.prepStartMin;
      if (a.entry.index !== b.entry.index) return a.entry.index - b.entry.index;
      return a.origIdx - b.origIdx;
    });

    // Re-number matched index sequentially (1..N) when matched subset differs,
    // wait: keep the schedule's chronological slot index OR sequential?
    // Keeping the schedule's own 1-based slot index matches the exam schedule order directly.
    const sortedStudents = matched.map(m => m.student).concat(unmatched.map(u => u.student));

    return {
      students: sortedStudents,
      matchedCount: matched.length,
      unmatchedCount: unmatched.length,
      totalCount: list.length
    };
  }

  function getAvailableTags() {
    return AVAILABLE_TAGS.slice();
  }

  const api = {
    AVAILABLE_TAGS,
    getAvailableTags,
    timeToMinutes,
    minutesToTime,
    normalizePersonKey,
    parseScheduleFileContent,
    listSavedSchedules,
    loadScheduleByFilename,
    computeScheduleEntries,
    computeMultiScheduleEntries,
    applyScheduleToStudents
  };

  if (typeof global !== 'undefined') {
    global.DeScheduleSort = api;
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : this);
