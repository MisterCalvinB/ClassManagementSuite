/**
 * schema-verifier.js — Schema verification & safe-fix engine for Manage Database.
 * Validates loaded or external .js / .json database files against the schema
 * expected by the consuming Class Management Tools app(s).
 */
(function (root, factory) {
  const WordbankSchemaRef = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? (function () { try { return require('../shared/wordbank-schema.js'); } catch (_) { return null; } })()
    : (root && root.WordbankSchema ? root.WordbankSchema : null);
  const api = factory(WordbankSchemaRef);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbSchemaVerifier = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (WordbankSchemaRef) {
  'use strict';

  const TRANSIENT_KEYS = new Set(['_fi', '_ri', '_src', '_fKey', '_fSearch', 'sourceFile']);

  function f(key, type, opts) {
    return Object.assign({ key, type: type || 'string', required: false, enumVals: null, isHexColor: false }, opts || {});
  }

  const APP_SCHEMA_CATALOG = {
    wordbanks: {
      typeKey: 'wordbanks',
      label: 'Word Banks',
      apps: ['Learning Tools', 'Board'],
      expectedVars: ['customVocabBank', 'vocabBank', 'wordbank'],
      fields: [
        f('id', 'string'),
        f('word', 'string', { required: true }),
        f('sense', 'string'),
        f('root', 'string'),
        f('sourceLanguage', 'string'),
        f('ipa', 'string'),
        f('partOfSpeech', ['string', 'array']),
        f('level', 'string'),
        f('theme', ['string', 'array']),
        f('register', ['string', 'array']),
        f('region', ['string', 'array']),
        f('domain', ['string', 'array']),
        f('english', ['string', 'array']),
        f('french', ['string', 'array']),
        f('german', ['string', 'array']),
        f('italian', ['string', 'array']),
        f('definition', ['array', 'string']),
        f('exampleSentence', ['array', 'string']),
        f('etymology', 'string'),
        f('synonyms', 'array'),
        f('antonyms', 'array'),
        f('otherForms', 'array'),
        f('hypernym', 'array'),
        f('hyponym', 'array'),
        f('collocations', 'array'),
        f('falseFriends', 'array'),
        f('commonMistakes', ['array', 'string']),
        f('teachingNotes', 'string'),
        f('keywords', 'array'),
        f('picture', 'string'),
        f('occurrences', 'number'),
        f('percentage', 'number'),
        f('percentile', 'number')
      ]
    },
    quotebanks: {
      typeKey: 'quotebanks',
      label: 'Quote Banks',
      apps: ['Learning Tools', 'Board'],
      expectedVars: ['customQuoteBank', 'quoteBank'],
      fields: [
        f('quote', 'string', { required: true }),
        f('author', 'string'),
        f('theme', 'string'),
        f('explanation', 'string'),
        f('keywords', 'array')
      ]
    },
    dictations: {
      typeKey: 'dictations',
      label: 'Dictations',
      apps: ['Learning Tools'],
      expectedVars: ['customDictationBank', 'dictationBank'],
      fields: [
        f('id', 'string'),
        f('title', 'string', { required: true }),
        f('level', 'string'),
        f('theme', 'string'),
        f('text', 'string', { required: true })
      ]
    },
    grammarbanks: {
      typeKey: 'grammarbanks',
      label: 'Grammar Banks',
      apps: ['Learning Tools', 'Board'],
      expectedVars: ['customGrammarBank', 'grammarBank'],
      fields: [
        f('id', 'string'),
        f('level', 'string'),
        f('topic', 'string', { required: true }),
        f('category', 'string'),
        f('common_mistake', 'string'),
        f('syntax', 'object')
      ]
    },
    gapfillbanks: {
      typeKey: 'gapfillbanks',
      label: 'Gap-Fill Banks',
      apps: ['Learning Tools'],
      expectedVars: ['customGapFillBank', 'gapFillBank'],
      fields: [
        f('sentence', 'string', { required: true }),
        f('removedWord', 'string', { required: true }),
        f('acceptedAnswers', 'array'),
        f('infinitive', 'string'),
        f('grammarType', 'string'),
        f('level', 'string')
      ]
    },
    errorbanks: {
      typeKey: 'errorbanks',
      label: 'Error Correction Banks',
      apps: ['Learning Tools'],
      expectedVars: ['customErrorBank', 'errorBank'],
      fields: [
        f('correct', 'string', { required: true }),
        f('erroneous', 'string', { required: true }),
        f('explanation', 'string'),
        f('category', 'string')
      ]
    },
    sentencebanks: {
      typeKey: 'sentencebanks',
      label: 'Sentence Banks',
      apps: ['Learning Tools'],
      expectedVars: ['customSentenceBank', 'sentenceBank'],
      fields: [
        f('title', 'string'),
        f('part1', 'string', { required: true }),
        f('part2', 'string', { required: true }),
        f('part3', 'string'),
        f('part4', 'string'),
        f('part5', 'string'),
        f('part6', 'string'),
        f('part7', 'string'),
        f('part8', 'string')
      ]
    },
    storybanks: {
      typeKey: 'storybanks',
      label: 'Story Banks',
      apps: ['Learning Tools'],
      expectedVars: ['customStoryBank', 'storyBank'],
      fields: [
        f('id', 'string'),
        f('title', 'string', { required: true }),
        f('theme', 'string'),
        f('level', 'string'),
        f('coverEmoji', 'string'),
        f('synopsis', 'string'),
        f('stages', 'object', { required: true })
      ]
    },
    quizzes: {
      typeKey: 'quizzes',
      label: 'Quizzes',
      apps: ['Learning Tools', 'Quiz Player'],
      expectedVars: ['customQuizBank', 'quizBank'],
      fields: [
        f('question', 'string', { required: true }),
        f('answer 1', 'string'),
        f('answer 2', 'string'),
        f('answer 3', 'string'),
        f('answer 4', 'string'),
        f('correctAnswer', 'string', { required: true }),
        f('theme', 'string'),
        f('keyword', 'string')
      ],
      customCheck: function (rec, idx, addIssue) {
        const ansList = [rec['answer 1'], rec['answer 2'], rec['answer 3'], rec['answer 4']]
          .filter(v => v !== undefined && v !== null && String(v).trim() !== '')
          .map(v => String(v).trim());
        const corr = rec.correctAnswer !== undefined && rec.correctAnswer !== null ? String(rec.correctAnswer).trim() : '';
        if (ansList.length > 0 && corr && !ansList.includes(corr)) {
          addIssue('warning', 'quiz_answer_mismatch', 'correctAnswer',
            'correctAnswer does not match any of answer 1..4', idx, rec, corr);
        }
      }
    },
    references: {
      typeKey: 'references',
      label: 'Reference Manuals',
      apps: ['Reference Builder', 'Learning Tools'],
      expectedVars: ['customReferenceBank'],
      supportsManualEnvelope: true,
      fields: [
        f('id', 'string'),
        f('manualTitle', 'string'),
        f('topic', 'string', { required: true }),
        f('moduleTitle', 'string'),
        f('typeId', 'string'),
        f('level', 'string'),
        f('year', 'string'),
        f('subDiscipline', 'string'),
        f('content', 'string')
      ]
    },
    testbanks: {
      typeKey: 'testbanks',
      label: 'Test & Exercise Banks',
      apps: ['Test Creator'],
      expectedVars: ['customExerciseBank', 'customTestBank'],
      fields: [
        f('id', 'string'),
        f('title', 'string', { required: true }),
        f('type', 'string', {
          required: true,
          enumVals: ['cloze', 'mcq', 'reading', 'writing', 'speaking', 'listening', 'matching', 'grammar']
        }),
        f('subject', 'string'),
        f('instructions', 'string'),
        f('points', 'number'),
        f('pointsPerItem', 'number'),
        f('content', 'object'),
        f('markingRubric', 'array'),
        f('answerKey', 'string'),
        f('tags', 'array')
      ]
    },
    competences: {
      typeKey: 'competences',
      label: 'Competences & Descriptors',
      apps: ['Grade Sheet', 'Participation Tracker', 'Planner'],
      expectedVars: ['customCompetenceBank', 'customDescriptorBank'],
      fields: [
        f('id', 'string'),
        f('code', 'string'),
        f('title', 'string', { required: true }),
        f('subjectId', 'string'),
        f('category', 'string'),
        f('subCategory', 'string'),
        f('yearLevel', 'string'),
        f('semester', 'string'),
        f('level', 'string'),
        f('description', 'string'),
        f('detailedDescription', 'array'),
        f('tags', 'array'),
        f('linkedCompetenceIds', 'array'),
        f('comments', 'string'),
        f('sampleTasks', 'string')
      ]
    },
    phases: {
      typeKey: 'phases',
      label: 'Lesson Phases',
      apps: ['Planner', 'Lesson Creator'],
      expectedVars: ['customPhaseBank'],
      fields: [
        f('id', 'string'),
        f('title', 'string', { required: true }),
        f('duration', 'number'),
        f('activityTypeId', 'string'),
        f('interactionTypeId', 'string'),
        f('category', 'string'),
        f('objective', 'string'),
        f('teacherAction', 'string'),
        f('studentAction', 'string'),
        f('resources', 'string'),
        f('tags', 'array')
      ]
    },
    criteria: {
      typeKey: 'criteria',
      label: 'Assessment Criteria',
      apps: ['Grade Sheet', 'Oral Marking'],
      expectedVars: ['XLSM_CRITERIA', 'customCriteria'],
      fields: [
        f('name', 'string', { required: true }),
        f('minPoints', 'number', { required: true }),
        f('maxPoints', 'number', { required: true }),
        f('interval', 'number'),
        f('pointCoefficient', 'number'),
        f('competenceIds', 'array'),
        f('grades', 'array'),
        f('comments', 'object'),
        f('colors', 'object'),
        f('scoringDecisions', 'array')
      ],
      customCheck: function (rec, idx, addIssue) {
        if (typeof rec.minPoints === 'number' && typeof rec.maxPoints === 'number' && rec.minPoints >= rec.maxPoints) {
          addIssue('error', 'criteria_bounds', 'maxPoints',
            'minPoints must be strictly less than maxPoints', idx, rec, rec.minPoints + ' >= ' + rec.maxPoints);
        }
        if (typeof rec.interval === 'number' && rec.interval <= 0) {
          addIssue('error', 'criteria_interval', 'interval',
            'interval must be greater than 0', idx, rec, String(rec.interval));
        }
      }
    },
    scales: {
      typeKey: 'scales',
      label: 'Grading Scales',
      apps: ['Grade Sheet', 'Oral Marking'],
      expectedVars: ['XLSM_SCALE_MODELS', 'customScaleModels'],
      fields: [
        f('key', 'string', { required: true }),
        f('label', 'string', { required: true }),
        f('minGrade', 'number', { required: true }),
        f('maxGrade', 'number', { required: true }),
        f('interval', 'number'),
        f('thresholds', 'object'),
        f('colors', 'object')
      ],
      customCheck: function (rec, idx, addIssue) {
        if (typeof rec.minGrade === 'number' && typeof rec.maxGrade === 'number' && rec.minGrade >= rec.maxGrade) {
          addIssue('error', 'scale_bounds', 'maxGrade',
            'minGrade must be strictly less than maxGrade', idx, rec, rec.minGrade + ' >= ' + rec.maxGrade);
        }
      }
    },
    chips: {
      typeKey: 'chips',
      label: 'Observation Chips',
      apps: ['Participation Tracker'],
      expectedVars: ['OBSERVATION_CHECKLIST_GROUPS', 'customChips'],
      fields: [
        f('section', 'string'),
        f('color', 'string', { isHexColor: true }),
        f('type', 'string', { required: true }),
        f('items', 'array', { required: true })
      ]
    },
    badgebanks: {
      typeKey: 'badgebanks',
      label: 'Behavior Badges',
      apps: ['Class Management'],
      expectedVars: ['customBadgeBank'],
      fields: [
        f('icon', 'string'),
        f('label', 'string', { required: true }),
        f('tone', 'string', { required: true, enumVals: ['positive', 'negative'] }),
        f('meaning', 'string'),
        f('coefficient', 'number'),
        f('scope', 'string', { enumVals: ['individual', 'team', 'both'] }),
        f('inlineInRoster', 'boolean'),
        f('strikeOnAward', 'boolean'),
        f('hidden', 'boolean')
      ]
    },
    modebanks: {
      typeKey: 'modebanks',
      label: 'Classroom Modes',
      apps: ['Class Management'],
      expectedVars: ['customModeBank'],
      fields: [
        f('icon', 'string'),
        f('name', 'string', { required: true }),
        f('shortcutKey', 'string'),
        f('title', 'string'),
        f('subtitle', 'string'),
        f('textSize', 'string', { enumVals: ['normal', 'medium', 'large', 'xlarge'] }),
        f('textColor', 'string', { isHexColor: true }),
        f('pictureType', 'string', { enumVals: ['emoji', 'speech_bubbles', 'group_icons', 'custom_url', 'custom_file'] }),
        f('pictureSrc', 'string'),
        f('pictureAnim', 'string', {
          enumVals: [
            'none', 'pulse', 'float', 'bounce', 'rotate', 'shush', 'bubbles',
            'gradient-shift', 'shimmer-dots', 'aurora-waves', 'floating-shapes',
            'breathing-halo', 'ripple-rings', 'starfield-twinkle', 'lava-blobs',
            'confetti-drift', 'horizon-glow',
            'falling-leaves', 'falling-snow', 'spring-prairie', 'summer-flower-field', 'water-pebbles'
          ]
        }),
        f('pictureFit', 'string', { enumVals: ['fit', 'stretch', 'clip', 'cover', 'contain'] }),
        f('soundType', 'string', { enumVals: ['none', 'white', 'pink', 'brown', 'file', 'whitenoise', 'binaural', 'custom_audio'] }),
        f('soundFile', 'string'),
        f('soundVol', 'number'),
        f('soundChime', 'boolean')
      ]
    },
    rolebanks: {
      typeKey: 'rolebanks',
      label: 'Student Roles',
      apps: ['Class Management'],
      expectedVars: ['customRoleBank'],
      fields: [
        f('role', 'string', { required: true }),
        f('explanation', 'string')
      ]
    },
    reporttemplates: {
      typeKey: 'reporttemplates',
      label: 'Report Templates',
      apps: ['Grade Sheet', 'Oral Marking'],
      expectedVars: ['customReportTemplateBank'],
      fields: [
        f('id', 'string'),
        f('name', 'string', { required: true }),
        f('appliesTo', 'string', { enumVals: ['all', 'test', 'semester', 'year'] }),
        f('htmlBody', 'string', { required: true }),
        f('customCss', 'string')
      ]
    }
  };

  function isValidHexColor(str) {
    return typeof str === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(str.trim());
  }

  function isEmptyValue(val) {
    if (val === undefined || val === null) return true;
    if (typeof val === 'string') return val.trim().length === 0;
    if (Array.isArray(val)) return val.length === 0;
    return false;
  }

  function flattenReferenceManual(parsed) {
    const flat = [];
    const chapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
    chapters.forEach(function (ch) {
      const mods = Array.isArray(ch && ch.modules) ? ch.modules : [];
      if (!mods.length) {
        flat.push({
          id: (ch && ch.id) || parsed.id || '',
          manualTitle: parsed.title || '',
          topic: (ch && ch.title) || '',
          moduleTitle: '',
          typeId: '',
          level: (ch && ch.level) || parsed.level || '',
          year: (ch && ch.year) || parsed.year || '',
          subDiscipline: (ch && ch.subDiscipline) || parsed.subDiscipline || '',
          content: (ch && ch.summary) || ''
        });
      } else {
        mods.forEach(function (mod) {
          const d = (mod && mod.data) || {};
          const text = d.body || d.term || d.caption ||
            (Array.isArray(d.steps) ? d.steps.join('; ') : '') ||
            (Array.isArray(d.bullets) ? d.bullets.join('; ') : '') || '';
          flat.push({
            id: (mod && mod.id) || (ch && ch.id) || '',
            manualTitle: parsed.title || '',
            topic: (ch && ch.title) || '',
            moduleTitle: (mod && mod.title) || '',
            typeId: (mod && mod.typeId) || '',
            level: (ch && ch.level) || parsed.level || '',
            year: (ch && ch.year) || parsed.year || '',
            subDiscipline: (ch && ch.subDiscipline) || parsed.subDiscipline || '',
            content: String(text)
          });
        });
      }
    });
    return flat;
  }

  function extractArrayFromObject(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (Array.isArray(obj.chapters)) return flattenReferenceManual(obj);
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      if (Array.isArray(obj[keys[i]])) return obj[keys[i]];
    }
    return null;
  }

  /**
   * Parse a .json or .js database file string without mutating global state.
   */
  function parseDatabaseFileContent(content, typeKey) {
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, format: 'unknown', varName: null, records: null, rawObject: null, parseError: 'File is empty.' };
    }
    const trimmed = content.trim();

    // 1. Direct JSON
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return { ok: true, format: 'json-array', varName: null, records: parsed, rawObject: null, parseError: null };
        }
        if (parsed && typeof parsed === 'object') {
          const arr = extractArrayFromObject(parsed);
          if (arr) {
            return { ok: true, format: 'json-object', varName: null, records: arr, rawObject: parsed, parseError: null };
          }
          return { ok: false, format: 'json-object', varName: null, records: null, rawObject: parsed, parseError: 'JSON object does not contain a records array.' };
        }
      } catch (err) {
        return { ok: false, format: 'json', varName: null, records: null, rawObject: null, parseError: err.message };
      }
    }

    // 2. JS assignment: window.VAR = [...] or const/let/var VAR = [...]
    const varMatch = content.match(/(?:window\.|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)\s*=/);
    const detectedVar = varMatch ? varMatch[1] : null;
    if (detectedVar) {
      try {
        const sandboxWin = {};
        const fn = new Function('window', content + '\n;try{ return (typeof ' + detectedVar + ' !== "undefined") ? ' + detectedVar + ' : window["' + detectedVar + '"]; }catch(e){ return window["' + detectedVar + '"]; }');
        const res = fn(sandboxWin);
        if (Array.isArray(res)) {
          return { ok: true, format: 'js-assignment', varName: detectedVar, records: res, rawObject: null, parseError: null };
        }
        if (res && typeof res === 'object') {
          const arr = extractArrayFromObject(res);
          if (arr) {
            return { ok: true, format: 'js-object', varName: detectedVar, records: arr, rawObject: res, parseError: null };
          }
        }
        return { ok: false, format: 'js-assignment', varName: detectedVar, records: null, rawObject: null, parseError: 'Variable "' + detectedVar + '" is not an array of records.' };
      } catch (err) {
        return { ok: false, format: 'js', varName: detectedVar, records: null, rawObject: null, parseError: err.message };
      }
    }

    // 3. Fallback: try parsing as bare JS expression
    try {
      const val = new Function('return (' + trimmed + ')')();
      if (Array.isArray(val)) {
        return { ok: true, format: 'js-array', varName: null, records: val, rawObject: null, parseError: null };
      }
    } catch (_) {}

    return { ok: false, format: 'unknown', varName: null, records: null, rawObject: null, parseError: 'Unrecognized file format. Expected a JSON array, JSON object, or JS variable assignment.' };
  }

  function detectBestType(records, filename, varName) {
    const sample = Array.isArray(records) ? records.slice(0, 40) : [];
    const fnLower = String(filename || '').toLowerCase();
    const vnLower = String(varName || '').toLowerCase();
    const results = [];

    const keys = Object.keys(APP_SCHEMA_CATALOG);
    for (let i = 0; i < keys.length; i++) {
      const typeKey = keys[i];
      const spec = APP_SCHEMA_CATALOG[typeKey];
      const fieldMap = new Map(spec.fields.map(fd => [fd.key, fd]));
      let score = 0;
      const matchedFields = new Set();

      if (vnLower && spec.expectedVars.some(v => v.toLowerCase() === vnLower)) {
        score += 35;
      }
      if (fnLower && fnLower.includes(typeKey.replace(/banks$/, ''))) {
        score += 10;
      }

      if (sample.length > 0) {
        let reqHits = 0;
        let fieldHits = 0;
        for (let r = 0; r < sample.length; r++) {
          const rec = sample[r];
          if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
          const recKeys = Object.keys(rec);
          for (let k = 0; k < recKeys.length; k++) {
            const rk = recKeys[k];
            if (TRANSIENT_KEYS.has(rk)) continue;
            let mapped = rk;
            if (typeKey === 'wordbanks' && WordbankSchemaRef && WordbankSchemaRef.ALIAS_TO_CANONICAL[rk]) {
              mapped = WordbankSchemaRef.ALIAS_TO_CANONICAL[rk];
            }
            const fd = fieldMap.get(mapped);
            if (fd) {
              matchedFields.add(mapped);
              fieldHits += fd.required ? 4 : 1.5;
              if (fd.required && !isEmptyValue(rec[rk])) reqHits += 5;
            } else {
              fieldHits -= 0.75;
            }
          }
        }
        score += (reqHits + fieldHits) / sample.length;
      }

      results.push({
        typeKey,
        label: spec.label,
        apps: spec.apps.slice(),
        score: Math.round(score * 10) / 10,
        matchedFields: Array.from(matchedFields)
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  function getPreviewText(rec, typeKey) {
    if (!rec || typeof rec !== 'object') return String(rec);
    const candidates = ['word', 'title', 'name', 'label', 'quote', 'question', 'topic', 'role', 'key', 'sentence', 'correct', 'type', 'id'];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (rec[c] !== undefined && rec[c] !== null && String(rec[c]).trim() !== '') {
        const s = String(rec[c]).trim();
        return s.length > 48 ? s.slice(0, 45) + '...' : s;
      }
    }
    return 'Record';
  }

  function getValueType(val) {
    if (Array.isArray(val)) return 'array';
    if (val === null) return 'null';
    return typeof val;
  }

  function isCoercible(val, expectedType) {
    if (expectedType === 'number') {
      return typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val));
    }
    if (expectedType === 'boolean') {
      return typeof val === 'string' && /^(true|false|0|1)$/i.test(val.trim());
    }
    if (expectedType === 'array') {
      return typeof val === 'string';
    }
    return false;
  }

  /**
   * Verify an array of records against a target Manage Database type schema.
   */
  function verifyRecordsAgainstType(records, typeKey, options) {
    const opts = options || {};
    const spec = APP_SCHEMA_CATALOG[typeKey];
    if (!spec) {
      return {
        status: 'invalid',
        typeKey,
        label: typeKey,
        apps: [],
        recordCount: 0,
        errorCount: 1,
        warningCount: 0,
        fixableCount: 0,
        issues: [{
          severity: 'error',
          code: 'unknown_type',
          field: '',
          message: 'Unknown database type: ' + typeKey,
          count: 1,
          sampleRecords: [],
          fixable: false
        }]
      };
    }

    if (!Array.isArray(records)) {
      return {
        status: 'invalid',
        typeKey,
        label: spec.label,
        apps: spec.apps.slice(),
        recordCount: 0,
        errorCount: 1,
        warningCount: 0,
        fixableCount: 0,
        issues: [{
          severity: 'error',
          code: 'not_an_array',
          field: '',
          message: 'File content did not resolve to an array of records.',
          count: 1,
          sampleRecords: [],
          fixable: false
        }]
      };
    }

    const customCols = new Set(Array.isArray(opts.customColumnKeys) ? opts.customColumnKeys : []);
    const fieldMap = new Map(spec.fields.map(fd => [fd.key, fd]));
    const issueMap = new Map();

    function addIssue(severity, code, field, message, recIndex, rec, detail, fixable, fixType) {
      const mapKey = severity + '|' + code + '|' + (field || '');
      let entry = issueMap.get(mapKey);
      if (!entry) {
        entry = {
          severity,
          code,
          field: field || '',
          message,
          count: 0,
          sampleRecords: [],
          fixable: Boolean(fixable),
          fixType: fixType || null
        };
        issueMap.set(mapKey, entry);
      }
      entry.count += 1;
      if (recIndex !== null && recIndex !== undefined && entry.sampleRecords.length < 8) {
        entry.sampleRecords.push({
          index: recIndex,
          fi: rec && typeof rec._fi === 'number' ? rec._fi : 0,
          ri: rec && typeof rec._ri === 'number' ? rec._ri : recIndex,
          preview: getPreviewText(rec, typeKey),
          detail: detail || ''
        });
      }
    }

    if (records.length === 0) {
      addIssue('warning', 'empty_records', '', 'File contains 0 records.', null, null, '', false);
    }

    if (opts.varName && spec.expectedVars.length > 0 && !spec.expectedVars.includes(opts.varName)) {
      addIssue('warning', 'unexpected_var_name', '',
        'JS variable "' + opts.varName + '" differs from expected (' + spec.expectedVars.join(', ') + ').',
        null, null, opts.varName, false);
    }

    const aliasMap = (typeKey === 'wordbanks' && WordbankSchemaRef && WordbankSchemaRef.ALIAS_TO_CANONICAL)
      ? WordbankSchemaRef.ALIAS_TO_CANONICAL
      : null;

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        addIssue('error', 'invalid_record_object', '', 'Record is not an object.', i, rec, getValueType(rec), false);
        continue;
      }

      const recKeys = Object.keys(rec);

      // Check required fields
      for (let fIdx = 0; fIdx < spec.fields.length; fIdx++) {
        const fd = spec.fields[fIdx];
        if (!fd.required) continue;

        let hasKey = Object.prototype.hasOwnProperty.call(rec, fd.key);
        let val = rec[fd.key];

        // For wordbanks, allow alias to satisfy presence (but still warn about alias below)
        if (!hasKey && aliasMap) {
          for (let k = 0; k < recKeys.length; k++) {
            if (aliasMap[recKeys[k]] === fd.key) {
              hasKey = true;
              val = rec[recKeys[k]];
              break;
            }
          }
        }

        if (!hasKey) {
          addIssue('error', 'missing_required_field', fd.key,
            'Missing required field "' + fd.key + '".', i, rec, '', false);
        } else if (isEmptyValue(val)) {
          addIssue('warning', 'empty_required_field', fd.key,
            'Required field "' + fd.key + '" is empty.', i, rec, '', false);
        }
      }

      // Check types, enums, hex colors, aliases, and unknown keys
      for (let k = 0; k < recKeys.length; k++) {
        const rk = recKeys[k];
        if (TRANSIENT_KEYS.has(rk)) continue;

        if (aliasMap && aliasMap[rk] && aliasMap[rk] !== rk) {
          addIssue('warning', 'legacy_alias_key', rk,
            'Legacy/short key "' + rk + '" should be normalized to "' + aliasMap[rk] + '".',
            i, rec, rk + ' -> ' + aliasMap[rk], true, 'normalize_alias');
          continue;
        }

        const fd = fieldMap.get(rk);
        if (!fd) {
          if (!customCols.has(rk)) {
            addIssue('warning', 'unknown_field', rk,
              'Field "' + rk + '" is not part of the standard ' + spec.label + ' schema.',
              i, rec, rk, false);
          }
          continue;
        }

        const val = rec[rk];
        if (val === undefined || val === null || val === '') continue;

        const actualType = getValueType(val);
        const allowedTypes = Array.isArray(fd.type) ? fd.type : [fd.type];
        const primaryType = allowedTypes[0];
        const typeMatches = allowedTypes.some(function (t) {
          if (t === 'object') {
            return actualType === 'object' && !Array.isArray(val);
          }
          return actualType === t;
        });

        if (!typeMatches) {
          if (primaryType === 'array' && isCoercible(val, 'array')) {
            addIssue('warning', 'coercible_type', rk,
              'Field "' + rk + '" is a string instead of an array (can be split into an array).',
              i, rec, actualType, true, 'coerce_type');
          } else if (primaryType === 'number' && isCoercible(val, 'number')) {
            addIssue('warning', 'coercible_type', rk,
              'Field "' + rk + '" is a numeric string instead of a number.',
              i, rec, String(val), true, 'coerce_type');
          } else if (primaryType === 'boolean' && isCoercible(val, 'boolean')) {
            addIssue('warning', 'coercible_type', rk,
              'Field "' + rk + '" is a string instead of a boolean.',
              i, rec, String(val), true, 'coerce_type');
          } else if (primaryType === 'string' && (actualType === 'number' || actualType === 'boolean')) {
            addIssue('warning', 'coercible_type', rk,
              'Field "' + rk + '" is ' + actualType + ' instead of string.',
              i, rec, String(val), true, 'coerce_type');
          } else if (!(typeKey === 'storybanks' && rk === 'stages' && Array.isArray(val))) {
            addIssue('error', 'wrong_type', rk,
              'Field "' + rk + '" must be ' + allowedTypes.join(' or ') + ' (found ' + actualType + ').',
              i, rec, actualType, false);
          }
        }

        if (fd.enumVals && typeof val === 'string' && val.trim() && !fd.enumVals.includes(val.trim())) {
          addIssue('error', 'invalid_enum', rk,
            'Field "' + rk + '" has invalid value "' + val + '" (expected: ' + fd.enumVals.join(', ') + ').',
            i, rec, val, false);
        }

        if (fd.isHexColor && typeof val === 'string' && val.trim() && !isValidHexColor(val)) {
          addIssue('error', 'invalid_hex_color', rk,
            'Field "' + rk + '" must be a valid #RGB or #RRGGBB hex color.',
            i, rec, val, false);
        }
      }

      if (typeof spec.customCheck === 'function') {
        spec.customCheck(rec, i, function (sev, code, field, msg, idx, r, det) {
          addIssue(sev, code, field, msg, idx, r, det, false);
        });
      }
    }

    const issues = Array.from(issueMap.values()).sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
      return b.count - a.count;
    });

    let errorCount = 0;
    let warningCount = 0;
    let fixableCount = 0;
    for (let i = 0; i < issues.length; i++) {
      if (issues[i].severity === 'error') errorCount += issues[i].count;
      else warningCount += issues[i].count;
      if (issues[i].fixable) fixableCount += issues[i].count;
    }

    const status = errorCount > 0 ? 'invalid' : (warningCount > 0 ? 'warnings' : 'valid');

    return {
      status,
      typeKey,
      label: spec.label,
      apps: spec.apps.slice(),
      recordCount: records.length,
      errorCount,
      warningCount,
      fixableCount,
      issues
    };
  }

  /**
   * Apply safe, non-destructive fixes in-place on an array of records:
   * - Normalize legacy wordbank aliases via WordbankSchema
   * - Coerce stringified numbers, booleans, and comma-separated arrays
   */
  function applySafeFixes(records, typeKey) {
    const spec = APP_SCHEMA_CATALOG[typeKey];
    if (!spec || !Array.isArray(records)) return { fixedCount: 0, records };

    let fixedCount = 0;
    if (typeKey === 'wordbanks' && WordbankSchemaRef && typeof WordbankSchemaRef.normalizeWordbankRecord === 'function') {
      const aliasMap = WordbankSchemaRef.ALIAS_TO_CANONICAL || {};
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        if (!rec || typeof rec !== 'object') continue;
        const hadAlias = Object.keys(rec).some(k => aliasMap[k] && aliasMap[k] !== k);
        if (hadAlias) {
          WordbankSchemaRef.normalizeWordbankRecord(rec, { inPlace: true });
          fixedCount += 1;
        }
      }
    }

    const fieldMap = new Map(spec.fields.map(fd => [fd.key, fd]));
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec || typeof rec !== 'object') continue;
      const keys = Object.keys(rec);
      for (let k = 0; k < keys.length; k++) {
        const rk = keys[k];
        const fd = fieldMap.get(rk);
        if (!fd) continue;
        const val = rec[rk];
        if (val === undefined || val === null || val === '') continue;

        if (fd.type === 'number' && typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val))) {
          rec[rk] = Number(val);
          fixedCount += 1;
        } else if (fd.type === 'boolean' && typeof val === 'string' && /^(true|false|0|1)$/i.test(val.trim())) {
          const low = val.trim().toLowerCase();
          rec[rk] = (low === 'true' || low === '1');
          fixedCount += 1;
        } else if (fd.type === 'array' && typeof val === 'string') {
          rec[rk] = val.split(/[,;\r\n]+/).map(s => s.trim()).filter(Boolean);
          fixedCount += 1;
        } else if (fd.type === 'string' && (typeof val === 'number' || typeof val === 'boolean')) {
          rec[rk] = String(val);
          fixedCount += 1;
        }
      }
    }

    return { fixedCount, records };
  }

  return {
    APP_SCHEMA_CATALOG,
    parseDatabaseFileContent,
    detectBestType,
    verifyRecordsAgainstType,
    applySafeFixes
  };
});
