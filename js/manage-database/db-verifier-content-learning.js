/**
 * db-verifier-content-learning.js — Deterministic content checkers for
 * Learning Content database types (quotebanks, dictations, gapfillbanks,
 * errorbanks, sentencebanks, storybanks, quizzes, references).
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
    root.MdbContentVerifierLearning = api;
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

  function checkQuotebanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'quotebanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.quote) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.quote) || ('row_' + i);
      const lbl = labelOf(rec.quote, i);
      cv.checkCommonStringHygiene(rec, i, 'quotebanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.quote), rec, i, lbl, 'quote', push, 'Duplicate quote');
      if (!hasVal(rec.author)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'quote_missing_author', field: 'author',
          message: 'Quote is missing an author attribution.'
        });
      }
      if (!hasVal(rec.explanation)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'quote_missing_explanation', field: 'explanation',
          message: 'Quote is missing a student-facing explanation.'
        });
      }
    }
    return issues;
  }

  function checkDictations(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'dictations', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.title) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.title) || ('row_' + i);
      const lbl = labelOf(rec.title, i);
      cv.checkCommonStringHygiene(rec, i, 'dictations', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.title), rec, i, lbl, 'title', push, 'Duplicate dictation title');
      const txt = String(rec.text || '').trim();
      if (txt && !/[.!?…"»"']$/.test(txt)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'dictation_missing_punctuation', field: 'text',
          message: 'Dictation text does not end with terminal punctuation.',
          currentValue: txt.slice(-30)
        });
      }
      if (!hasVal(rec.level)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'dictation_missing_level', field: 'level',
          message: 'Dictation is missing a CEFR level.'
        });
      }
    }
    return issues;
  }

  function checkGapfillbanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'gapfillbanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? (norm(r.sentence) + '|' + norm(r.removedWord)) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.sentence) || ('row_' + i);
      const lbl = labelOf(rec.sentence, i);
      cv.checkCommonStringHygiene(rec, i, 'gapfillbanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, (norm(rec.sentence) || '') + '|' + norm(rec.removedWord), rec, i, lbl, 'sentence', push, 'Duplicate gap-fill sentence');

      const sentence = String(rec.sentence || '');
      const removed = String(rec.removedWord || '').trim();
      const hasGapMarker = /_{2,}|\[\s*\]|\{\s*\}|\(\s*\)/.test(sentence);
      if (sentence && removed && !hasGapMarker) {
        const escaped = removed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const foundRe = new RegExp('\\b' + escaped + '\\b', 'i');
        if (!foundRe.test(sentence) && !sentence.toLowerCase().includes(removed.toLowerCase())) {
          push(rec, i, key, lbl, {
            severity: 'error', ruleCode: 'gapfill_word_not_in_sentence', field: 'removedWord',
            message: 'removedWord "' + removed + '" does not appear in sentence (and no gap marker found).',
            currentValue: removed
          });
        }
      }
    }
    return issues;
  }

  function checkErrorbanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'errorbanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? (norm(r.erroneous) + '|' + norm(r.correct)) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.correct) || ('row_' + i);
      const lbl = labelOf(rec.erroneous || rec.correct, i);
      cv.checkCommonStringHygiene(rec, i, 'errorbanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.erroneous) + '|' + norm(rec.correct), rec, i, lbl, 'erroneous', push, 'Duplicate error-correction pair');

      const errNorm = norm(rec.erroneous);
      const corNorm = norm(rec.correct);
      if (errNorm && corNorm && errNorm === corNorm) {
        push(rec, i, key, lbl, {
          severity: 'error', ruleCode: 'errorbank_identical_pair', field: 'erroneous',
          message: 'erroneous and correct sentences are identical.',
          currentValue: rec.erroneous
        });
      }
      if (!hasVal(rec.explanation)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'errorbank_missing_explanation', field: 'explanation',
          message: 'Error correction entry is missing an explanation.'
        });
      }
    }
    return issues;
  }

  function checkSentencebanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'sentencebanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => {
      if (!r) return '';
      const parts = [];
      for (let p = 1; p <= 8; p++) { if (r['part' + p]) parts.push(r['part' + p]); }
      return norm(parts.join(' '));
    });
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const parts = [];
      let seenEmpty = false;
      let hasGap = false;
      for (let p = 1; p <= 8; p++) {
        const val = String(rec['part' + p] == null ? '' : rec['part' + p]).trim();
        if (!val) {
          seenEmpty = true;
        } else {
          if (seenEmpty) hasGap = true;
          parts.push(val);
        }
      }
      const joined = parts.join(' ');
      const key = norm(rec.title || joined) || ('row_' + i);
      const lbl = labelOf(rec.title || joined, i);
      cv.checkCommonStringHygiene(rec, i, 'sentencebanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(joined), rec, i, lbl, 'part1', push, 'Duplicate reassembled sentence');

      if (hasGap) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'sentencebank_part_gap', field: 'part1',
          message: 'Sentence parts have an empty slot before a later filled part.'
        });
      }
      if (/\s+[,.;:!?]/.test(joined)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'sentencebank_seam_spacing', field: 'part1',
          message: 'Joined sentence contains whitespace before punctuation.',
          currentValue: joined
        });
      }
    }
    return issues;
  }

  function checkStorybanks(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'storybanks', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.title) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.title) || ('row_' + i);
      const lbl = labelOf(rec.title, i);
      cv.checkCommonStringHygiene(rec, i, 'storybanks', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.title), rec, i, lbl, 'title', push, 'Duplicate story title');

      if (!hasVal(rec.synopsis)) {
        push(rec, i, key, lbl, {
          severity: 'info', ruleCode: 'story_missing_synopsis', field: 'synopsis',
          message: 'Story is missing a synopsis.'
        });
      }

      if (rec.stages && typeof rec.stages === 'object') {
        const stageIds = new Set(Object.keys(rec.stages));
        if (stageIds.size === 0) {
          push(rec, i, key, lbl, {
            severity: 'error', ruleCode: 'story_empty_stages', field: 'stages',
            message: 'Story has no stages defined.'
          });
        } else {
          stageIds.forEach(function (sid) {
            const st = rec.stages[sid];
            if (!st || typeof st !== 'object') return;
            const txt = st.text || st.body || st.content || '';
            if (!hasVal(txt)) {
              push(rec, i, key, lbl, {
                severity: 'warning', ruleCode: 'story_empty_stage_text', field: 'stages',
                message: 'Story stage "' + sid + '" has empty text.'
              });
            }
            const choices = Array.isArray(st.choices) ? st.choices : [];
            choices.forEach(function (ch) {
              if (!ch || typeof ch !== 'object') return;
              const target = ch.next || ch.target || ch.to || ch.nextStage;
              if (target && !stageIds.has(String(target))) {
                push(rec, i, key, lbl, {
                  severity: 'error', ruleCode: 'story_dead_branch', field: 'stages',
                  message: 'Stage "' + sid + '" links to missing stage "' + target + '".',
                  currentValue: String(target)
                });
              }
            });
          });
        }
      }
    }
    return issues;
  }

  function checkQuizzes(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'quizzes', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? norm(r.question) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.question) || ('row_' + i);
      const lbl = labelOf(rec.question, i);
      cv.checkCommonStringHygiene(rec, i, 'quizzes', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.question), rec, i, lbl, 'question', push, 'Duplicate quiz question');

      const opts = [];
      const optSeen = new Set();
      let hasDupOpt = false;
      for (let a = 1; a <= 4; a++) {
        const raw = rec['answer ' + a];
        const s = String(raw == null ? '' : raw).trim();
        if (!s) continue;
        const ns = norm(s);
        if (optSeen.has(ns)) hasDupOpt = true;
        optSeen.add(ns);
        opts.push(s);
      }

      if (hasDupOpt) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'quiz_duplicate_options', field: 'answer 1',
          message: 'Quiz question contains duplicate answer choices.'
        });
      }
      if (opts.length > 0 && opts.length < 2) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'quiz_too_few_options', field: 'answer 2',
          message: 'Quiz question has fewer than 2 answer options.'
        });
      }

      // Giveaway heuristic: correctAnswer is > 2.2x longer than avg distractor (when distractors >= 8 chars avg)
      const corr = String(rec.correctAnswer == null ? '' : rec.correctAnswer).trim();
      if (corr && opts.length >= 3) {
        const distractors = opts.filter(o => norm(o) !== norm(corr));
        if (distractors.length >= 2) {
          const avgLen = distractors.reduce((sum, d) => sum + d.length, 0) / distractors.length;
          if (avgLen >= 8 && corr.length > avgLen * 2.2) {
            push(rec, i, key, lbl, {
              severity: 'info', ruleCode: 'quiz_length_giveaway', field: 'correctAnswer',
              message: 'Correct answer is much longer than distractors (possible giveaway).',
              currentValue: corr
            });
          }
        }
      }
    }
    return issues;
  }

  function checkReferences(records, ctx) {
    const issues = [];
    const push = makePush(issues, 'references', ctx);
    const seen = new Map();
    seedSeen(seen, ctx, r => r ? (norm(r.manualTitle) + '|' + norm(r.topic)) : '');
    const list = Array.isArray(records) ? records : [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const key = norm(rec.topic) || ('row_' + i);
      const lbl = labelOf(rec.topic, i);
      cv.checkCommonStringHygiene(rec, i, 'references', String(ctx?.fileName || ''), ctx?.source || 'scan', lbl, key, issues);
      checkDup(seen, norm(rec.manualTitle) + '|' + norm(rec.topic), rec, i, lbl, 'topic', push, 'Duplicate reference topic');
      if (!hasVal(rec.content)) {
        push(rec, i, key, lbl, {
          severity: 'warning', ruleCode: 'reference_empty_content', field: 'content',
          message: 'Reference entry has empty content.'
        });
      }
    }
    return issues;
  }

  cv.registerContentChecker('quotebanks', checkQuotebanks);
  cv.registerContentChecker('dictations', checkDictations);
  cv.registerContentChecker('gapfillbanks', checkGapfillbanks);
  cv.registerContentChecker('errorbanks', checkErrorbanks);
  cv.registerContentChecker('sentencebanks', checkSentencebanks);
  cv.registerContentChecker('storybanks', checkStorybanks);
  cv.registerContentChecker('quizzes', checkQuizzes);
  cv.registerContentChecker('references', checkReferences);

  return {
    registered: ['quotebanks', 'dictations', 'gapfillbanks', 'errorbanks', 'sentencebanks', 'storybanks', 'quizzes', 'references']
  };
});
