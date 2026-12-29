/**
 * db-verifier-content-assessment.js — Deterministic content checkers for
 * Assessment & Curriculum database types (testbanks, competences, phases,
 * criteria, scales, chips, badgebanks, modebanks, rolebanks, reporttemplates).
 *
 * Registers onto MdbContentVerifier.registerContentChecker.
 */
(function (root, factory) {
  const cv = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? require('./db-verifier-content.js')
    : (root && root.MdbContentVerifier ? root.MdbContentVerifier : null);
  const api = factory(cv);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbContentVerifierAssessment = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (cv) {
  'use strict';

  if (!cv || typeof cv.registerContentChecker !== 'function') {
    return { registered: [] };
  }

  function norm(v) { return cv.normWord(v); }
  function hasVal(v) { return cv.hasNonEmptyValue(v); }

  function labelOf(primary, idx) {
    const s = String(primary == null ? '' : primary).trim();
    if (!s) return 'Record #' + (idx + 1);
    return s.length > 60 ? (s.slice(0, 57) + '...') : s;
  }

  function makePush(issues, typeKey, ctx) {
    const fileName = String((ctx && ctx.fileName) || '');
    const source = (ctx && ctx.source) || 'scan';
    return function push(rec, idx, recKey, label, opts) {
      issues.push({
        typeKey: typeKey,
        fileName: fileName,
        recordId: rec && rec.id ? String(rec.id) : '',
        recordKey: recKey || ('row_' + idx),
        recordIndex: (rec && typeof rec._ri === 'number') ? rec._ri : idx,
        recordLabel: label,
        category: opts.category || 'content',
        severity: opts.severity || 'warning',
        ruleCode: opts.ruleCode,
        field: opts.field || '',
        message: opts.message,
        currentValue: opts.currentValue !== undefined ? opts.currentValue : '',
        suggestedValue: opts.suggestedValue !== undefined ? opts.suggestedValue : null,
        fixAction: opts.fixAction || null,
        fixable: Boolean(opts.fixable),
        source: source
      });
    };
  }

  function seedSeen(seen, ctx, keyFn) {
    if (!ctx || !Array.isArray(ctx.existingRecordsForDuplicates)) return;
    for (let i = 0; i < ctx.existingRecordsForDuplicates.length; i++) {
      const k = keyFn(ctx.existingRecordsForDuplicates[i]);
      if (k) seen.set(k, { index: i, external: true });
    }
  }

  function checkDup(seen, key, rec, idx, label, field, push, msgPrefix) {
    if (!key) return;
    if (seen.has(key)) {
      const prev = seen.get(key);
      push(rec, idx, key, label, {
        category: 'duplicate',
        severity: 'warning',
        ruleCode: 'duplicate_record',
        field: field,
        message: prev.external
          ? (msgPrefix + ' already exists in this file.')
          : (msgPrefix + ' matches record #' + (prev.index + 1) + '.'),
        currentValue: rec[field] || label,
        fixable: false
      });
    } else {
      seen.set(key, { index: idx, external: false });
    }
  }

  function checkTestbanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'testbanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.title) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.title) || ('row_' + i);
      const lbl = labelOf(rec.title, i);
      cv.checkCommonStringHygiene(rec, i, 'testbanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.title), rec, i, lbl, 'title', push, 'Duplicate exercise title');

      if (!hasVal(rec.instructions)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'test_missing_instructions', field: 'instructions',
          message: 'Exercise is missing student instructions.'
        });
      }
      if (typeof rec.points === 'number' && Array.isArray(rec.markingRubric) && rec.markingRubric.length > 0) {
        let sum = 0;
        let hasPts = false;
        rec.markingRubric.forEach(function (row) {
          if (row && typeof row.points === 'number') { sum += row.points; hasPts = true; }
          else if (row && typeof row.maxPoints === 'number') { sum += row.maxPoints; hasPts = true; }
        });
        if (hasPts && Math.abs(sum - rec.points) > 0.01) {
          push(rec, i, key, lbl, {
            severity: 'warning', ruleCode: 'test_points_mismatch', field: 'points',
            message: 'Exercise points (' + rec.points + ') do not match rubric sum (' + sum + ').',
            currentValue: rec.points
          });
        }
      }
    }
    return issues;
  }

  function checkCompetences(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'competences', ctx);
    const seenTitle = new Map();
    const seenCode = new Map();
    const allList = Array.isArray(ctx && ctx.allRecords) ? ctx.allRecords : (Array.isArray(records) ? records : []);
    const knownIds = new Set();
    allList.forEach(function (r) { if (r && r.id) knownIds.add(String(r.id)); });
    seedSeen(seenTitle, ctx, r => r ? norm(r.title) : '');
    seedSeen(seenCode, ctx, r => r && r.code ? norm(r.code) : '');

    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.code || rec.title) || ('row_' + i);
      const lbl = labelOf(rec.code ? (rec.code + ' ' + (rec.title || '')) : rec.title, i);
      cv.checkCommonStringHygiene(rec, i, 'competences', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seenTitle, norm(rec.title), rec, i, lbl, 'title', push, 'Duplicate competence title');
      if (rec.code) checkDup(seenCode, norm(rec.code), rec, i, lbl, 'code', push, 'Duplicate competence code');

      if (!hasVal(rec.description)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'competence_missing_description', field: 'description',
          message: 'Competence is missing a description.'
        });
      }
      if (Array.isArray(rec.linkedCompetenceIds) && knownIds.size > 0) {
        rec.linkedCompetenceIds.forEach(function (lid) {
          if (lid && !knownIds.has(String(lid))) {
            push(rec, i, key, lbl, {
              severity: 'warning', ruleCode: 'competence_dangling_link', field: 'linkedCompetenceIds',
              message: 'linkedCompetenceIds references unknown ID "' + lid + '".',
              currentValue: String(lid)
            });
          }
        });
      }
    }
    return issues;
  }

  function checkPhases(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'phases', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.title) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.title) || ('row_' + i);
      const lbl = labelOf(rec.title, i);
      cv.checkCommonStringHygiene(rec, i, 'phases', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.title), rec, i, lbl, 'title', push, 'Duplicate lesson phase title');

      if (typeof rec.duration === 'number' && (rec.duration <= 0 || rec.duration > 180)) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'phase_unrealistic_duration', field: 'duration',
          message: 'Phase duration (' + rec.duration + ' min) is outside the typical 1-180 min range.',
          currentValue: rec.duration
        });
      }
      if (!hasVal(rec.objective)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'phase_missing_objective', field: 'objective',
          message: 'Lesson phase is missing an objective.'
        });
      }
    }
    return issues;
  }

  function checkCriteria(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'criteria', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.name) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.name) || ('row_' + i);
      const lbl = labelOf(rec.name, i);
      cv.checkCommonStringHygiene(rec, i, 'criteria', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.name), rec, i, lbl, 'name', push, 'Duplicate criterion name');

      if (Array.isArray(rec.grades) && rec.comments && typeof rec.comments === 'object') {
        const missing = rec.grades.filter(g => !hasVal(rec.comments[String(g)]));
        if (missing.length > 0 && missing.length < rec.grades.length) {
          push(rec, i, key, lbl, {
            severity: 'info', ruleCode: 'criteria_missing_grade_comments', field: 'comments',
            message: 'Criterion is missing comments for grade(s): ' + missing.join(', ') + '.'
          });
        }
      }
    }
    return issues;
  }

  function checkScales(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'scales', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.key || r.label) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.key || rec.label) || ('row_' + i);
      const lbl = labelOf(rec.label || rec.key, i);
      cv.checkCommonStringHygiene(rec, i, 'scales', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.key), rec, i, lbl, 'key', push, 'Duplicate scale key');

      if (rec.thresholds && typeof rec.thresholds === 'object') {
        const pairs = Object.keys(rec.thresholds)
          .map(k => ({ k: Number(k), v: Number(rec.thresholds[k]) }))
          .filter(p => Number.isFinite(p.k) && Number.isFinite(p.v))
          .sort((a, b) => a.k - b.k);
        for (let p = 1; p < pairs.length; p++) {
          if (pairs[p].v < pairs[p - 1].v) {
            push(rec, i, key, lbl, {
              severity: 'warning', ruleCode: 'scale_non_monotonic_thresholds', field: 'thresholds',
              message: 'Scale thresholds are not monotonically increasing (' + pairs[p - 1].k + ':' + pairs[p - 1].v + ' -> ' + pairs[p].k + ':' + pairs[p].v + ').'
            });
            break;
          }
        }
      }
    }
    return issues;
  }

  function checkChips(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'chips', ctx);
    const seenGlobal = new Set();
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.type || rec.section) || ('row_' + i);
      const lbl = labelOf(rec.section ? (rec.section + ' / ' + (rec.type || '')) : rec.type, i);
      cv.checkCommonStringHygiene(rec, i, 'chips', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);

      const items = Array.isArray(rec.items) ? rec.items : [];
      if (items.length === 0) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'chips_empty_items', field: 'items',
          message: 'Observation chip group has no items.'
        });
      }
      items.forEach(function (it) {
        const s = typeof it === 'string' ? it : (it && (it.label || it.text) || '');
        const ns = norm(s);
        if (!ns) return;
        if (seenGlobal.has(ns)) {
          push(rec, i, key, lbl, {
            category: 'duplicate', severity: 'info', ruleCode: 'chips_duplicate_item', field: 'items',
            message: 'Duplicate observation chip item "' + String(s).trim() + '".',
            currentValue: String(s).trim()
          });
        } else {
          seenGlobal.add(ns);
        }
      });
    }
    return issues;
  }

  function checkBadgeBanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'badgebanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.label) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.label) || ('row_' + i);
      const lbl = labelOf(rec.label, i);
      cv.checkCommonStringHygiene(rec, i, 'badgebanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.label), rec, i, lbl, 'label', push, 'Duplicate badge label');

      if (typeof rec.coefficient === 'number') {
        if (rec.tone === 'positive' && rec.coefficient < 0) {
          push(rec, i, key, lbl, {
            severity: 'warning', ruleCode: 'badge_tone_coeff_mismatch', field: 'coefficient',
            message: 'Positive badge has a negative coefficient (' + rec.coefficient + ').',
            currentValue: rec.coefficient
          });
        } else if (rec.tone === 'negative' && rec.coefficient > 0) {
          push(rec, i, key, lbl, {
            severity: 'warning', ruleCode: 'badge_tone_coeff_mismatch', field: 'coefficient',
            message: 'Negative badge has a positive coefficient (' + rec.coefficient + ').',
            currentValue: rec.coefficient
          });
        }
      }
      if (!hasVal(rec.meaning)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'badge_missing_meaning', field: 'meaning',
          message: 'Badge is missing a meaning explanation.'
        });
      }
    }
    return issues;
  }

  function checkModeBanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'modebanks', ctx);
    const seenName = new Map();
    const seenKey = new Map();
    seedSeen(seenName, ctx, r => r ? norm(r.name) : '');
    seedSeen(seenKey, ctx, r => r && r.shortcutKey ? norm(r.shortcutKey) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.name) || ('row_' + i);
      const lbl = labelOf(rec.name, i);
      cv.checkCommonStringHygiene(rec, i, 'modebanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seenName, norm(rec.name), rec, i, lbl, 'name', push, 'Duplicate mode name');
      if (rec.shortcutKey) checkDup(seenKey, norm(rec.shortcutKey), rec, i, lbl, 'shortcutKey', push, 'Duplicate mode shortcutKey');
    }
    return issues;
  }

  function checkRoleBanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'rolebanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.role) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.role) || ('row_' + i);
      const lbl = labelOf(rec.role, i);
      cv.checkCommonStringHygiene(rec, i, 'rolebanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.role), rec, i, lbl, 'role', push, 'Duplicate student role');
      if (!hasVal(rec.explanation)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'role_missing_explanation', field: 'explanation',
          message: 'Student role is missing an explanation.'
        });
      }
    }
    return issues;
  }

  function checkReportTemplates(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'reporttemplates', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.name) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.name) || ('row_' + i);
      const lbl = labelOf(rec.name, i);
      cv.checkCommonStringHygiene(rec, i, 'reporttemplates', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.name), rec, i, lbl, 'name', push, 'Duplicate report template name');

      const html = String(rec.htmlBody || '');
      if (html) {
        const openBraces = (html.match(/\{\{/g) || []).length;
        const closeBraces = (html.match(/\}\}/g) || []).length;
        if (openBraces !== closeBraces) {
          push(rec, i, key, lbl, {
            severity: 'error', ruleCode: 'template_unbalanced_placeholders', field: 'htmlBody',
            message: 'Template htmlBody has unbalanced {{placeholders}} (' + openBraces + ' open vs ' + closeBraces + ' close).'
          });
        }
        if (/style\s*=\s*["']/i.test(html)) {
          push(rec, i, key, lbl, {
            severity: 'info', ruleCode: 'template_inline_styles', field: 'htmlBody',
            message: 'Template htmlBody contains inline style attributes; prefer CSS classes in customCss.'
          });
        }
      }
    }
    return issues;
  }

  cv.registerContentChecker('testbanks', checkTestbanks);
  cv.registerContentChecker('competences', checkCompetences);
  cv.registerContentChecker('phases', checkPhases);
  cv.registerContentChecker('criteria', checkCriteria);
  cv.registerContentChecker('scales', checkScales);
  cv.registerContentChecker('chips', checkChips);
  cv.registerContentChecker('badgebanks', checkBadgeBanks);
  cv.registerContentChecker('modebanks', checkModeBanks);
  cv.registerContentChecker('rolebanks', checkRoleBanks);
  cv.registerContentChecker('reporttemplates', checkReportTemplates);

  return {
    registered: ['testbanks', 'competences', 'phases', 'criteria', 'scales', 'chips', 'badgebanks', 'modebanks', 'rolebanks', 'reporttemplates']
  };
});
