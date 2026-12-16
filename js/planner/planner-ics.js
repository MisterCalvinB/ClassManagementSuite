(function (root) {
  'use strict';

  var _ICS_DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  // Common Windows / Exchange TZIDs mapped to IANA identifiers
  var WINDOWS_TZ_MAP = {
    'UTC': 'UTC',
    'GMT Standard Time': 'Europe/London',
    'Greenwich Standard Time': 'Atlantic/Reykjavik',
    'W. Europe Standard Time': 'Europe/Berlin',
    'Romance Standard Time': 'Europe/Paris',
    'Central Europe Standard Time': 'Europe/Budapest',
    'Central European Standard Time': 'Europe/Warsaw',
    'E. Europe Standard Time': 'Europe/Chisinau',
    'FLE Standard Time': 'Europe/Kiev',
    'GTB Standard Time': 'Europe/Bucharest',
    'Russian Standard Time': 'Europe/Moscow',
    'Turkey Standard Time': 'Europe/Istanbul',
    'Eastern Standard Time': 'America/New_York',
    'US Eastern Standard Time': 'America/Indianapolis',
    'Central Standard Time': 'America/Chicago',
    'Mountain Standard Time': 'America/Denver',
    'US Mountain Standard Time': 'America/Phoenix',
    'Pacific Standard Time': 'America/Los_Angeles',
    'Alaskan Standard Time': 'America/Anchorage',
    'Hawaiian Standard Time': 'Pacific/Honolulu',
    'Atlantic Standard Time': 'America/Halifax',
    'Newfoundland Standard Time': 'America/St_Johns',
    'SA Eastern Standard Time': 'America/Cayenne',
    'E. South America Standard Time': 'America/Sao_Paulo',
    'Argentina Standard Time': 'America/Buenos_Aires',
    'Canada Central Standard Time': 'America/Regina',
    'Central Standard Time (Mexico)': 'America/Mexico_City',
    'Tokyo Standard Time': 'Asia/Tokyo',
    'China Standard Time': 'Asia/Shanghai',
    'Korea Standard Time': 'Asia/Seoul',
    'Singapore Standard Time': 'Asia/Singapore',
    'India Standard Time': 'Asia/Kolkata',
    'Arabian Standard Time': 'Asia/Dubai',
    'Arab Standard Time': 'Asia/Riyadh',
    'Israel Standard Time': 'Asia/Jerusalem',
    'South Africa Standard Time': 'Africa/Johannesburg',
    'AUS Eastern Standard Time': 'Australia/Sydney',
    'E. Australia Standard Time': 'Australia/Brisbane',
    'Cen. Australia Standard Time': 'Australia/Adelaide',
    'W. Australia Standard Time': 'Australia/Perth',
    'New Zealand Standard Time': 'Pacific/Auckland'
  };

  function resolveTzid(tzid) {
    if (!tzid) return null;
    var clean = String(tzid).replace(/^["']|["']$/g, '').trim();
    if (!clean) return null;
    return WINDOWS_TZ_MAP[clean] || clean;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatYmd(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function datePlus1(dateStr) {
    var d = new Date(dateStr + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10).replace(/-/g, '');
  }

  function dateMinus1Iso(dateStr) {
    var d = new Date(dateStr + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    return formatYmd(d);
  }

  function dateDiffDays(startIso, endIso) {
    if (!startIso || !endIso || endIso <= startIso) return 0;
    var a = new Date(startIso + 'T12:00:00');
    var b = new Date(endIso + 'T12:00:00');
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function addDaysIso(startIso, days) {
    var d = new Date(startIso + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return formatYmd(d);
  }

  function timeAddHour(t_) {
    var p = String(t_ || '00:00').split(':');
    var h = (parseInt(p[0], 10) || 0) + 1;
    var wrapped = h >= 24;
    return {
      hhmm: pad2(h % 24) + (p[1] || '00'),
      wrapped: wrapped
    };
  }

  function icsEsc(s) {
    return String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function icsUnescape(s) {
    return String(s || '')
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  /**
   * Fold a single RFC 5545 content line at 75 octets using CRLF + SPACE.
   */
  function foldIcsLine(line) {
    if (!line || line.length <= 75) return line;
    var out = [];
    var cur = '';
    var curBytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      var bytes = 1;
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) {
        ch += line[++i];
        bytes = 4;
      } else if (code >= 0x800) {
        bytes = 3;
      } else if (code >= 0x80) {
        bytes = 2;
      }
      var maxBytes = out.length === 0 ? 75 : 74;
      if (curBytes + bytes > maxBytes && cur.length > 0) {
        out.push(cur);
        cur = ' ' + ch;
        curBytes = 1 + bytes;
      } else {
        cur += ch;
        curBytes += bytes;
      }
    }
    if (cur.length > 0) out.push(cur);
    return out.join('\r\n');
  }

  /**
   * Parse a raw unfolded ICS property line -> { name, params, value }
   * Respects quoted parameter values containing ':' or ';'.
   */
  function icsLineProp(line) {
    var inQuotes = false;
    var colon = -1;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') inQuotes = !inQuotes;
      else if (c === ':' && !inQuotes) {
        colon = i;
        break;
      }
    }
    if (colon < 0) return null;
    var namePart = line.slice(0, colon);
    var value = line.slice(colon + 1);

    // Split namePart by ';' outside quotes
    var segs = [];
    var segStart = 0;
    inQuotes = false;
    for (var j = 0; j < namePart.length; j++) {
      var ch = namePart[j];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ';' && !inQuotes) {
        segs.push(namePart.slice(segStart, j));
        segStart = j + 1;
      }
    }
    segs.push(namePart.slice(segStart));

    var name = (segs[0] || '').toUpperCase().trim();
    var params = {};
    for (var k = 1; k < segs.length; k++) {
      var eq = segs[k].indexOf('=');
      if (eq >= 0) {
        var pk = segs[k].slice(0, eq).toUpperCase().trim();
        var pv = segs[k].slice(eq + 1).trim();
        if (pv.length >= 2 && pv[0] === '"' && pv[pv.length - 1] === '"') {
          pv = pv.slice(1, -1);
        }
        params[pk] = pv;
      }
    }
    return { name: name, params: params, value: value };
  }

  function icsTzToUtc(y, mo, d, h, mi, s, tzid) {
    var iana = resolveTzid(tzid);
    if (!iana) return new Date(y, mo - 1, d, h, mi, s);
    try {
      var assumed = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
      var fmt = new Intl.DateTimeFormat('en', {
        timeZone: iana,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      });
      var parts = fmt.formatToParts(assumed);
      var p = {};
      parts.forEach(function (x) { p[x.type] = +x.value; });
      var shown = new Date(Date.UTC(p.year, p.month - 1, p.day,
        p.hour === 24 ? 0 : p.hour, p.minute, p.second));
      var offsetMs = assumed.getTime() - shown.getTime();
      return new Date(assumed.getTime() + offsetMs);
    } catch (e) {
      return new Date(y, mo - 1, d, h, mi, s);
    }
  }

  function icsDateParse(prop, calTzid) {
    var val = (prop.value || '').trim();
    var tzid = (prop.params && prop.params.TZID) || calTzid || null;
    var isDate = prop.params && prop.params.VALUE && prop.params.VALUE.toUpperCase() === 'DATE';

    if (isDate || /^\d{8}$/.test(val)) {
      if (!/^\d{8}/.test(val)) return null;
      return {
        date: val.slice(0, 4) + '-' + val.slice(4, 6) + '-' + val.slice(6, 8),
        time: '',
        allDay: true
      };
    }

    var isUtc = val.endsWith('Z');
    var base = val.replace(/Z$/, '');
    if (base.length < 13) return null;
    var y = base.slice(0, 4), mo = base.slice(4, 6), d = base.slice(6, 8);
    var h = base.slice(9, 11), mi = base.slice(11, 13), s = base.slice(13, 15) || '00';
    var dt;

    if (isUtc) {
      dt = new Date(y + '-' + mo + '-' + d + 'T' + h + ':' + mi + ':' + s + 'Z');
    } else if (tzid) {
      dt = icsTzToUtc(+y, +mo, +d, +h, +mi, +s, tzid);
    } else {
      dt = new Date(y + '-' + mo + '-' + d + 'T' + h + ':' + mi + ':' + s);
    }

    if (!dt || isNaN(dt.getTime())) return null;

    return {
      date: formatYmd(dt),
      time: pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()),
      allDay: false
    };
  }

  function icsExDateParse(prop, calTzid) {
    return prop.value.split(',').map(function (v) {
      var parsed = icsDateParse({ value: v.trim(), params: prop.params || {} }, calTzid);
      return parsed ? parsed.date : null;
    }).filter(Boolean);
  }

  function parseByDayTokens(byDayStr) {
    return byDayStr.split(',').map(function (raw) {
      var m = raw.trim().match(/^([+-]?\d+)?([A-Z]{2})$/);
      if (!m || _ICS_DAYS[m[2]] === undefined) return null;
      return {
        ord: m[1] ? parseInt(m[1], 10) : 0,
        dow: _ICS_DAYS[m[2]]
      };
    }).filter(Boolean);
  }

  function getNthWeekdayInMonth(year, month0, dow, ord) {
    var daysInMonth = new Date(year, month0 + 1, 0).getDate();
    var matches = [];
    for (var day = 1; day <= daysInMonth; day++) {
      var d = new Date(year, month0, day, 12, 0, 0);
      if (d.getDay() === dow) matches.push(d);
    }
    if (ord === 0) return matches;
    if (ord > 0 && ord <= matches.length) return [matches[ord - 1]];
    if (ord < 0 && Math.abs(ord) <= matches.length) return [matches[matches.length + ord]];
    return [];
  }

  function icsExpandRRule(rruleStr, startDateStr, startTime, startAllDay, limitDateStr, exdates, minDateStr) {
    var exSet = new Set(exdates || []);
    var params = {};
    rruleStr.split(';').forEach(function (p) {
      var eq = p.indexOf('=');
      if (eq >= 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).toUpperCase();
    });

    var freq = params.FREQ || '';
    var interval = Math.max(1, parseInt(params.INTERVAL, 10) || 1);
    var count = params.COUNT ? parseInt(params.COUNT, 10) : null;
    var wkstKey = params.WKST || 'MO';
    var wkstDay = _ICS_DAYS[wkstKey] !== undefined ? _ICS_DAYS[wkstKey] : 1;

    var until = null;
    if (params.UNTIL) {
      var u = params.UNTIL;
      var uBase = u.replace(/Z$/, '');
      if (uBase.length >= 8) {
        var uIso = uBase.slice(0, 4) + '-' + uBase.slice(4, 6) + '-' + uBase.slice(6, 8);
        if (uBase.length > 8) {
          uIso += 'T' + uBase.slice(9, 11) + ':' + uBase.slice(11, 13) + ':' + (uBase.slice(13, 15) || '00');
          if (u.endsWith('Z')) uIso += 'Z';
        } else {
          uIso += 'T23:59:59';
        }
        until = new Date(uIso);
        if (isNaN(until.getTime())) until = null;
      }
    }

    var byDayTokens = params.BYDAY ? parseByDayTokens(params.BYDAY) : null;
    var byDayDows = byDayTokens ? byDayTokens.map(function (t) { return t.dow; }) : null;
    var byMonthDays = params.BYMONTHDAY ? params.BYMONTHDAY.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return !isNaN(n) && n !== 0; }) : null;
    var byMonths = params.BYMONTH ? params.BYMONTH.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return n >= 1 && n <= 12; }) : null;

    var limitDate = new Date(limitDateStr + 'T23:59:59');
    if (until && until < limitDate) limitDate = until;

    var startDate = new Date(startDateStr + 'T12:00:00');
    var results = [];
    var seenDates = new Set();

    function push(d) {
      var ds = formatYmd(d);
      if (ds < startDateStr) return;
      if (minDateStr && ds < minDateStr) return;
      if (seenDates.has(ds)) return;
      seenDates.add(ds);
      if (!exSet.has(ds)) {
        results.push({ date: ds, time: startTime || '', allDay: !!startAllDay });
      }
    }

    function overLimit() {
      return results.length >= 5000 || (count !== null && results.length >= count);
    }

    var cur, iters;

    if (freq === 'DAILY') {
      cur = new Date(startDate);
      iters = 0;
      while (cur <= limitDate && !overLimit() && iters < 10000) {
        if (!byDayDows || byDayDows.indexOf(cur.getDay()) >= 0) push(cur);
        cur.setDate(cur.getDate() + interval);
        iters++;
      }
    } else if (freq === 'WEEKLY') {
      if (byDayDows && byDayDows.length > 0) {
        var weekBaseDow = (startDate.getDay() - wkstDay + 7) % 7;
        var weekBase = new Date(startDate);
        weekBase.setDate(weekBase.getDate() - weekBaseDow);

        var wk = new Date(weekBase);
        iters = 0;
        while (wk <= limitDate && !overLimit() && iters < 5000) {
          byDayDows.forEach(function (dow) {
            var off = (dow - wkstDay + 7) % 7;
            var occ = new Date(wk);
            occ.setDate(occ.getDate() + off);
            occ.setHours(12, 0, 0, 0);
            if (occ < startDate || occ > limitDate) return;
            if (!overLimit()) push(occ);
          });
          wk.setDate(wk.getDate() + 7 * interval);
          iters++;
        }
      } else {
        cur = new Date(startDate);
        iters = 0;
        while (cur <= limitDate && !overLimit() && iters < 5000) {
          push(cur);
          cur.setDate(cur.getDate() + 7 * interval);
          iters++;
        }
      }
    } else if (freq === 'MONTHLY') {
      var mYear = startDate.getFullYear();
      var mMonth = startDate.getMonth();
      var origDom = startDate.getDate();
      iters = 0;
      while (!overLimit() && iters < 1000) {
        var monthStart = new Date(mYear, mMonth, 1, 12, 0, 0);
        if (monthStart > limitDate) break;
        var daysInM = new Date(mYear, mMonth + 1, 0).getDate();
        var candidates = [];

        if (byDayTokens && byDayTokens.length) {
          byDayTokens.forEach(function (tok) {
            getNthWeekdayInMonth(mYear, mMonth, tok.dow, tok.ord).forEach(function (d) {
              candidates.push(d);
            });
          });
        } else if (byMonthDays && byMonthDays.length) {
          byMonthDays.forEach(function (md) {
            var dayNum = md > 0 ? md : (daysInM + 1 + md);
            if (dayNum >= 1 && dayNum <= daysInM) {
              candidates.push(new Date(mYear, mMonth, dayNum, 12, 0, 0));
            }
          });
        } else if (origDom <= daysInM) {
          candidates.push(new Date(mYear, mMonth, origDom, 12, 0, 0));
        }

        candidates.sort(function (a, b) { return a.getTime() - b.getTime(); });
        for (var ci = 0; ci < candidates.length && !overLimit(); ci++) {
          if (candidates[ci] <= limitDate) push(candidates[ci]);
        }

        mMonth += interval;
        mYear += Math.floor(mMonth / 12);
        mMonth = mMonth % 12;
        iters++;
      }
    } else if (freq === 'YEARLY') {
      var yYear = startDate.getFullYear();
      var origMonth = startDate.getMonth();
      var origDay = startDate.getDate();
      iters = 0;
      while (!overLimit() && iters < 100) {
        var yearStart = new Date(yYear, 0, 1, 12, 0, 0);
        if (yearStart > limitDate) break;
        var monthsList = byMonths && byMonths.length ? byMonths.map(function (m) { return m - 1; }) : [origMonth];
        var yCandidates = [];

        monthsList.forEach(function (m0) {
          var dim = new Date(yYear, m0 + 1, 0).getDate();
          if (byDayTokens && byDayTokens.length) {
            byDayTokens.forEach(function (tok) {
              getNthWeekdayInMonth(yYear, m0, tok.dow, tok.ord).forEach(function (d) {
                yCandidates.push(d);
              });
            });
          } else if (byMonthDays && byMonthDays.length) {
            byMonthDays.forEach(function (md) {
              var dn = md > 0 ? md : (dim + 1 + md);
              if (dn >= 1 && dn <= dim) yCandidates.push(new Date(yYear, m0, dn, 12, 0, 0));
            });
          } else if (origDay <= dim) {
            yCandidates.push(new Date(yYear, m0, origDay, 12, 0, 0));
          }
        });

        yCandidates.sort(function (a, b) { return a.getTime() - b.getTime(); });
        for (var yi = 0; yi < yCandidates.length && !overLimit(); yi++) {
          if (yCandidates[yi] <= limitDate) push(yCandidates[yi]);
        }

        yYear += interval;
        iters++;
      }
    }

    results.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return results;
  }

  /**
   * Parse an RFC 5545 ICS string into expanded event occurrences.
   */
  function parseIcsFile(text, options) {
    options = options || {};
    var minDateStr = options.minDate || '';
    var maxLimit = typeof options.maxLimit === 'number' ? options.maxLimit : 25000;
    var semStart = options.semStart || '';
    var semEnd = options.semEnd || '';

    // Unfold RFC 5545 line continuations
    var unfolded = String(text || '').replace(/\r\n[ \t]/g, '').replace(/\r[ \t]/g, '').replace(/\n[ \t]/g, '');
    var lines = unfolded.split(/\r\n|\r|\n/);

    var calTzid = null;
    var inEvent = false;
    var cur = null;
    var rawEvents = [];

    lines.forEach(function (line) {
      if (!line.trim()) return;
      var prop = icsLineProp(line);
      if (!prop) return;

      if (prop.name === 'BEGIN' && prop.value.toUpperCase() === 'VEVENT') {
        inEvent = true;
        cur = {
          uid: '',
          summary: '',
          description: '',
          location: '',
          status: '',
          categories: [],
          recurrenceId: '',
          dtstart: null,
          dtend: null,
          rrule: null,
          exdates: []
        };
        return;
      }
      if (prop.name === 'END' && prop.value.toUpperCase() === 'VEVENT') {
        if (cur && cur.dtstart) rawEvents.push(cur);
        inEvent = false;
        cur = null;
        return;
      }
      if (!inEvent) {
        if (prop.name === 'X-WR-TIMEZONE') calTzid = prop.value;
        return;
      }

      switch (prop.name) {
        case 'UID': cur.uid = prop.value.trim(); break;
        case 'SUMMARY': cur.summary = icsUnescape(prop.value); break;
        case 'DESCRIPTION': cur.description = icsUnescape(prop.value); break;
        case 'LOCATION': cur.location = icsUnescape(prop.value); break;
        case 'STATUS': cur.status = prop.value.trim().toUpperCase(); break;
        case 'CATEGORIES':
          prop.value.split(',').forEach(function (c) {
            var cleanCat = icsUnescape(c.trim());
            if (cleanCat) cur.categories.push(cleanCat);
          });
          break;
        case 'RECURRENCE-ID':
          var recParsed = icsDateParse(prop, calTzid);
          if (recParsed) cur.recurrenceId = recParsed.date;
          break;
        case 'DTSTART': cur.dtstart = icsDateParse(prop, calTzid); break;
        case 'DTEND': cur.dtend = icsDateParse(prop, calTzid); break;
        case 'RRULE': cur.rrule = prop.value; break;
        case 'EXDATE':
          icsExDateParse(prop, calTzid).forEach(function (d) { cur.exdates.push(d); });
          break;
      }
    });

    // Track overridden recurrence instances so base RRULE skips them
    var overridesByUid = {};
    rawEvents.forEach(function (ev) {
      if (ev.uid && ev.recurrenceId) {
        if (!overridesByUid[ev.uid]) overridesByUid[ev.uid] = new Set();
        overridesByUid[ev.uid].add(ev.recurrenceId);
      }
    });

    var expanded = [];

    rawEvents.forEach(function (ev) {
      if (expanded.length >= maxLimit) return;
      if (ev.status === 'CANCELLED') return;

      var timeEnd = (ev.dtend && !ev.dtend.allDay && ev.dtend.time) ? ev.dtend.time : '';

      // Compute multi-day span in days (for all-day DTEND is exclusive in RFC 5545)
      var spanDays = 0;
      if (ev.dtend && ev.dtstart) {
        var effectiveEndDate = ev.dtend.date;
        if (ev.dtstart.allDay && effectiveEndDate > ev.dtstart.date) {
          effectiveEndDate = dateMinus1Iso(effectiveEndDate);
        }
        spanDays = dateDiffDays(ev.dtstart.date, effectiveEndDate);
      }

      var occurrences;
      if (ev.rrule) {
        var maxFuture = new Date();
        maxFuture.setFullYear(maxFuture.getFullYear() + 2);
        if (semEnd) {
          var sEndD = new Date(semEnd + 'T23:59:59');
          if (sEndD > maxFuture) maxFuture = sEndD;
        }
        var exList = ev.exdates.slice();
        if (ev.uid && overridesByUid[ev.uid]) {
          overridesByUid[ev.uid].forEach(function (d) { exList.push(d); });
        }
        occurrences = icsExpandRRule(
          ev.rrule, ev.dtstart.date, ev.dtstart.time, ev.dtstart.allDay,
          formatYmd(maxFuture), exList, minDateStr
        );
      } else {
        var endCheckDate = spanDays > 0 ? addDaysIso(ev.dtstart.date, spanDays) : ev.dtstart.date;
        if (!minDateStr || endCheckDate >= minDateStr) {
          occurrences = [{ date: ev.dtstart.date, time: ev.dtstart.time, allDay: ev.dtstart.allDay }];
        } else {
          occurrences = [];
        }
      }

      occurrences.forEach(function (occ) {
        if (expanded.length >= maxLimit) return;
        var dateTo = spanDays > 0 ? addDaysIso(occ.date, spanDays) : '';
        var inSem = semStart && semEnd
          ? (occ.date >= semStart && occ.date <= semEnd)
          : true;
        expanded.push({
          uid: ev.uid || '',
          date: occ.date,
          dateTo: dateTo,
          time: occ.time || '',
          timeEnd: occ.allDay ? '' : timeEnd,
          allDay: !!occ.allDay,
          summary: ev.summary,
          description: ev.description,
          location: ev.location || '',
          categories: ev.categories || [],
          status: ev.status || '',
          inSem: inSem
        });
      });
    });

    expanded.sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time < b.time ? -1 : a.time > b.time ? 1 : 0);
    });
    return expanded;
  }

  /**
   * Build RFC 5545 VCALENDAR string from planner data.
   */
  function buildIcsCalendar(opts) {
    var now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    var localTz = '';
    try {
      localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (_) {}

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Class Management Tools//Planner//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    if (localTz) {
      lines.push('X-WR-TIMEZONE:' + localTz);
    }

    function vevent(uid_, dtstart, dtend, summary, desc, extraProps) {
      var ev = [
        'BEGIN:VEVENT',
        'UID:' + uid_ + '@cmt-planner',
        'DTSTAMP:' + now,
        'DTSTART' + dtstart,
        'DTEND' + dtend,
        'SUMMARY:' + icsEsc(summary)
      ];
      if (desc) ev.push('DESCRIPTION:' + icsEsc(desc));
      if (extraProps && extraProps.location) {
        ev.push('LOCATION:' + icsEsc(extraProps.location));
      }
      if (extraProps && extraProps.categories && extraProps.categories.length) {
        ev.push('CATEGORIES:' + extraProps.categories.map(icsEsc).join(','));
      }
      ev.push('END:VEVENT');
      ev.forEach(function (l) {
        lines.push(foldIcsLine(l));
      });
    }

    var semesters = opts.semesters || [];
    var entries = opts.entries || [];
    var slotRows = opts.slotRows || [];
    var filters = opts.filters || {};
    var dateFrom = filters.dateFrom || '';
    var dateTo = filters.dateTo || '';
    var types = filters.types || null;
    var fields = filters.fields || {};
    var clsFilter = opts.clsFilter || 'all';
    var labels = opts.labels || {};
    var classDisplayName = opts.classDisplayName || function (id) { return id; };
    var entryClassIds = opts.entryClassIds || function (e) { return e.classId ? [e.classId] : []; };
    var entryMatchesClassFilter = opts.entryMatchesClassFilter || function () { return true; };

    function inRange(startDate, endDate) {
      if (dateFrom && (endDate || startDate) < dateFrom) return false;
      if (dateTo && startDate > dateTo) return false;
      return true;
    }

    semesters.forEach(function (s) {
      if (s.semesterStart && inRange(s.semesterStart, s.semesterStart)) {
        vevent(
          'sem-start-' + s.id,
          ';VALUE=DATE:' + s.semesterStart.replace(/-/g, ''),
          ';VALUE=DATE:' + datePlus1(s.semesterStart),
          (s.label || '') + ' \u2013 ' + (labels.semStart || 'Term Start'),
          '',
          { categories: ['TERM'] }
        );
      }
      if (s.semesterEnd && inRange(s.semesterEnd, s.semesterEnd)) {
        vevent(
          'sem-end-' + s.id,
          ';VALUE=DATE:' + s.semesterEnd.replace(/-/g, ''),
          ';VALUE=DATE:' + datePlus1(s.semesterEnd),
          (s.label || '') + ' \u2013 ' + (labels.semEnd || 'Term End'),
          '',
          { categories: ['TERM'] }
        );
      }
      if (!types || types.holiday) {
        (s.holidays || []).forEach(function (h, idx) {
          if (!inRange(h.date, h.dateTo || h.date)) return;
          var holDtend = h.dateTo && h.dateTo !== h.date
            ? ';VALUE=DATE:' + datePlus1(h.dateTo)
            : ';VALUE=DATE:' + datePlus1(h.date);
          var holUid = 'hol-' + (h.id || (s.id + '-' + idx)) + '-' + h.date + '-' + (h.dateTo || h.date);
          vevent(
            holUid,
            ';VALUE=DATE:' + h.date.replace(/-/g, ''),
            holDtend,
            h.label || labels.holiday || 'Holiday',
            '',
            { categories: ['HOLIDAY'] }
          );
        });
      }
      if (!types || types['no-class']) {
        (s.noClassRanges || []).forEach(function (h, idx) {
          if (!inRange(h.date, h.dateTo || h.date)) return;
          if (Array.isArray(h.classIds) && h.classIds.length && clsFilter && clsFilter !== 'all') {
            if (!h.classIds.includes(clsFilter)) return;
          }
          var ncDtend = h.dateTo && h.dateTo !== h.date
            ? ';VALUE=DATE:' + datePlus1(h.dateTo)
            : ';VALUE=DATE:' + datePlus1(h.date);
          var ncSummary = h.label || labels.noClassRangeDefault || 'No Class';
          if (Array.isArray(h.classIds) && h.classIds.length) {
            var ncCls = h.classIds.map(classDisplayName).filter(Boolean);
            if (ncCls.length) ncSummary += ' (' + ncCls.join(', ') + ')';
          }
          var ncUid = 'noclass-' + (h.id || (s.id + '-' + idx)) + '-' + h.date + '-' + (h.dateTo || h.date);
          vevent(
            ncUid,
            ';VALUE=DATE:' + h.date.replace(/-/g, ''),
            ncDtend,
            ncSummary,
            '',
            { categories: ['NO-CLASS'] }
          );
        });
      }
    });

    entries.forEach(function (e) {
      if (e.type === 'no-class') return;
      if (!entryMatchesClassFilter(e, clsFilter)) return;
      if (types && !types[e.type || 'lesson']) return;
      if (!inRange(e.date, e.dateTo || e.date)) return;

      var prefix = e.type === 'test' ? 'TEST: ' : e.type === 'assignment' ? 'DUE: ' : '';
      var clsLabel = entryClassIds(e).map(classDisplayName).join(', ') || e.classId || labels.noClass || 'Unassigned';
      var summary = prefix + clsLabel + (e.topic ? ' \u2013 ' + e.topic : '');
      var dtstart, dtend;
      var icsEndDate = (e.dateTo && e.dateTo > e.date) ? e.dateTo : null;

      if (icsEndDate) {
        dtstart = ';VALUE=DATE:' + e.date.replace(/-/g, '');
        dtend = ';VALUE=DATE:' + datePlus1(icsEndDate);
      } else if (e.time) {
        dtstart = ':' + e.date.replace(/-/g, '') + 'T' + e.time.replace(':', '') + '00';
        if (e.timeEnd) {
          var endDatePrefix = e.timeEnd < e.time ? datePlus1(e.date) : e.date.replace(/-/g, '');
          dtend = ':' + endDatePrefix + 'T' + e.timeEnd.replace(':', '') + '00';
        } else {
          var plus1 = timeAddHour(e.time);
          var plus1Date = plus1.wrapped ? datePlus1(e.date) : e.date.replace(/-/g, '');
          dtend = ':' + plus1Date + 'T' + plus1.hhmm + '00';
        }
      } else {
        dtstart = ';VALUE=DATE:' + e.date.replace(/-/g, '');
        dtend = ';VALUE=DATE:' + datePlus1(e.date);
      }

      var descParts = [
        fields.objective && e.objective,
        fields.notes && e.notes && ('Notes: ' + e.notes)
      ];
      if (fields.custom && e.customFields) {
        Object.keys(e.customFields).forEach(function (k) {
          if (e.customFields[k]) descParts.push(k + ': ' + e.customFields[k]);
        });
      }
      var desc = descParts.filter(Boolean).join('\n');
      var cat = String(e.type || 'lesson').toUpperCase();
      vevent('entry-' + e.id, dtstart, dtend, summary, desc, {
        categories: [cat],
        location: e.location || ''
      });
    });

    slotRows.forEach(function (row, idx) {
      var s = row.slot;
      var clsLabel = s.classId ? classDisplayName(s.classId) : (labels.noClass || 'Unassigned');
      var summary = clsLabel + ' \u2013 ' + (labels.lessonSlot || 'Lesson Slot');
      var dtstart, dtend;
      if (s.time) {
        dtstart = ':' + row.date.replace(/-/g, '') + 'T' + s.time.replace(':', '') + '00';
        if (s.timeEnd) {
          var sEndPrefix = s.timeEnd < s.time ? datePlus1(row.date) : row.date.replace(/-/g, '');
          dtend = ':' + sEndPrefix + 'T' + s.timeEnd.replace(':', '') + '00';
        } else {
          var sPlus1 = timeAddHour(s.time);
          var sPlus1Date = sPlus1.wrapped ? datePlus1(row.date) : row.date.replace(/-/g, '');
          dtend = ':' + sPlus1Date + 'T' + sPlus1.hhmm + '00';
        }
      } else {
        dtstart = ';VALUE=DATE:' + row.date.replace(/-/g, '');
        dtend = ';VALUE=DATE:' + datePlus1(row.date);
      }
      vevent(
        'slot-' + row.date + '-' + (s.classId || 'noclass') + '-' + (s.time || 'all') + '-' + idx,
        dtstart,
        dtend,
        summary,
        '',
        { categories: ['LESSON-SLOT'] }
      );
    });

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  var api = {
    parseIcsFile: parseIcsFile,
    buildIcsCalendar: buildIcsCalendar,
    icsLineProp: icsLineProp,
    icsDateParse: icsDateParse,
    icsTzToUtc: icsTzToUtc,
    icsExDateParse: icsExDateParse,
    icsUnescape: icsUnescape,
    icsEsc: icsEsc,
    icsExpandRRule: icsExpandRRule,
    foldIcsLine: foldIcsLine,
    datePlus1: datePlus1,
    timeAddHour: timeAddHour
  };

  if (typeof root !== 'undefined') root.PlannerIcs = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
