/**
 * db-verifier-content.js — Pluggable content-verification registry & wordbank rules.
 *
 * Checks actual record content beyond schema types:
 * - Formatting/whitespace (leading/trailing spaces, double spaces, tabs/control chars)
 * - Placeholder / stub text (TODO, TBD, FIXME, ???, N/A, etc.)
 * - Malformed IPA delimiters or unmatched brackets
 * - Suspicious casing (ALL CAPS multi-letter words)
 * - Missing translations / definitions / partOfSpeech
 * - Duplicate words & senses (exact & case-insensitive)
 * - Broken cross-references (synonyms, antonyms, hypernym, hyponym, otherForms)
 * - Typo / near-match suggestions against the cross-bank vocabulary index
 * - Optional local SLM/AI hook (opt-in)
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbContentVerifier = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const _checkers = new Map();

  const PLACEHOLDER_RE = /^(?:todo|tbd|fixme|xxx|\?{2,}|n\/a|\.{3,}|placeholder|lorem ipsum|\[[^\]]*todo[^\]]*\])$/i;
  const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
  const KNOWN_ACRONYMS = new Set(['USA', 'UK', 'EU', 'UN', 'NATO', 'NASA', 'PDF', 'HTML', 'CSS', 'API', 'URL', 'VIP', 'DVD', 'CEO', 'PhD', 'DIY', 'FAQ', 'ID', 'OK', 'TV', 'PC', 'AI', 'IT', 'HR', 'PR', 'AM', 'PM', 'BC', 'AD']);
  const TRANSLATION_FIELDS = ['english', 'french', 'german', 'italian'];
  const CROSS_REF_FIELDS = ['synonyms', 'antonyms', 'hypernym', 'hyponym', 'otherForms'];

  function registerContentChecker(typeKey, fn) {
    if (!typeKey || typeof fn !== 'function') return;
    _checkers.set(String(typeKey), fn);
  }

  function hasContentChecker(typeKey) {
    return _checkers.has(String(typeKey));
  }

  function normWord(val) {
    return String(val == null ? '' : val).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function toArray(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string' && val.trim()) return [val];
    return [];
  }

  function hasNonEmptyValue(val) {
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (Array.isArray(val)) return val.some(v => String(v == null ? '' : v).trim().length > 0);
    return true;
  }

  /**
   * Bounded Levenshtein distance (returns maxDist + 1 early if exceeded).
   */
  function levenshteinBounded(a, b, maxDist) {
    if (a === b) return 0;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    let prev = new Array(lb + 1);
    let curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
      curr[0] = i;
      let rowMin = curr[0];
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lb; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        curr[j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
      const tmp = prev; prev = curr; curr = tmp;
    }
    return prev[lb];
  }

  /**
   * Build lightweight vocabulary lookup index from all available wordbank records.
   * Bucketed by first character + length range for fast near-match queries.
   */
  function buildWordIndex(allWordRecords) {
    const exact = new Set();
    const byFirstChar = new Map();
    const list = Array.isArray(allWordRecords) ? allWordRecords : [];
    for (let i = 0; i < list.length; i++) {
      const w = normWord(list[i] && list[i].word);
      if (!w || w.length < 2) continue;
      if (exact.has(w)) continue;
      exact.add(w);
      const ch = w[0];
      let bucket = byFirstChar.get(ch);
      if (!bucket) {
        bucket = [];
        byFirstChar.set(ch, bucket);
      }
      bucket.push(w);
    }
    return { exact, byFirstChar, size: exact.size };
  }

  function findNearMatches(word, wordIndex, maxSuggestions) {
    const w = normWord(word);
    if (!w || w.length < 4 || !wordIndex || !wordIndex.byFirstChar) return [];
    const maxDist = w.length <= 5 ? 1 : 2;
    const ch = w[0];
    const bucket = wordIndex.byFirstChar.get(ch) || [];
    const matches = [];
    for (let i = 0; i < bucket.length; i++) {
      const cand = bucket[i];
      if (cand === w) continue;
      if (Math.abs(cand.length - w.length) > maxDist) continue;
      const d = levenshteinBounded(w, cand, maxDist);
      if (d <= maxDist) {
        matches.push({ word: cand, dist: d });
      }
    }
    matches.sort((a, b) => a.dist - b.dist || a.word.localeCompare(b.word));
    return matches.slice(0, maxSuggestions || 3).map(m => m.word);
  }

  function getWordRecordLabel(rec, idx) {
    const w = String((rec && rec.word) || '').trim();
    if (w) return rec.sense ? (w + ' (' + String(rec.sense).trim() + ')') : w;
    return 'Record #' + (idx + 1);
  }

  function checkWordbanks(records, context) {
    const ctx = context || {};
    const fileName = String(ctx.fileName || '');
    const source = ctx.source || 'scan';
    const wordIndex = ctx.wordIndex || buildWordIndex(ctx.allRecords || records);
    const seenKeys = new Map(); // normWord|normSense -> { fileName, index }
    const issues = [];
    const list = Array.isArray(records) ? records : [];

    // Pre-populate seenKeys if checking a subset of records (e.g. single new word)
    if (Array.isArray(ctx.existingRecordsForDuplicates)) {
      for (let i = 0; i < ctx.existingRecordsForDuplicates.length; i++) {
        const er = ctx.existingRecordsForDuplicates[i];
        if (!er || typeof er !== 'object') continue;
        const k = normWord(er.word) + '|' + normWord(er.sense);
        if (k !== '|') seenKeys.set(k, { index: i, external: true });
      }
    }

    function pushIssue(rec, idx, opts) {
      issues.push({
        typeKey: 'wordbanks',
        fileName: fileName,
        recordId: rec && rec.id ? String(rec.id) : '',
        recordKey: normWord(rec && rec.word) || ('row_' + idx),
        recordIndex: typeof rec?._ri === 'number' ? rec._ri : idx,
        recordLabel: getWordRecordLabel(rec, idx),
        category: opts.category || 'content',
        severity: opts.severity || 'warning',
        ruleCode: opts.ruleCode,
        field: opts.field || 'word',
        message: opts.message,
        currentValue: opts.currentValue !== undefined ? opts.currentValue : '',
        suggestedValue: opts.suggestedValue !== undefined ? opts.suggestedValue : null,
        fixAction: opts.fixAction || null,
        fixable: Boolean(opts.fixable),
        source: source
      });
    }

    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;

      const rawWord = rec.word;
      const wordStr = typeof rawWord === 'string' ? rawWord : String(rawWord == null ? '' : rawWord);
      const trimmedWord = wordStr.trim();
      const nw = normWord(wordStr);

      // 1. Whitespace & control characters on string fields
      const keys = Object.keys(rec);
      for (let k = 0; k < keys.length; k++) {
        const field = keys[k];
        if (field.startsWith('_') || field === 'id' || field === 'picture') continue;
        const val = rec[field];
        if (typeof val !== 'string' || !val) continue;

        if (CONTROL_CHAR_RE.test(val)) {
          const cleaned = val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
          pushIssue(rec, i, {
            category: 'content',
            severity: 'warning',
            ruleCode: 'control_chars',
            field: field,
            message: 'Field "' + field + '" contains hidden control characters.',
            currentValue: val,
            suggestedValue: cleaned,
            fixAction: 'set_value',
            fixable: true
          });
        }

        if (val !== val.trim()) {
          pushIssue(rec, i, {
            category: 'content',
            severity: 'info',
            ruleCode: 'leading_trailing_space',
            field: field,
            message: 'Field "' + field + '" has leading or trailing whitespace.',
            currentValue: val,
            suggestedValue: val.trim(),
            fixAction: 'set_value',
            fixable: true
          });
        } else if (/\s{2,}/.test(val) && field !== 'teachingNotes' && field !== 'commonMistakes') {
          pushIssue(rec, i, {
            category: 'content',
            severity: 'info',
            ruleCode: 'double_space',
            field: field,
            message: 'Field "' + field + '" contains repeated spaces.',
            currentValue: val,
            suggestedValue: val.replace(/\s{2,}/g, ' ').trim(),
            fixAction: 'set_value',
            fixable: true
          });
        }

        if (PLACEHOLDER_RE.test(val.trim())) {
          pushIssue(rec, i, {
            category: 'content',
            severity: 'warning',
            ruleCode: 'placeholder_text',
            field: field,
            message: 'Field "' + field + '" looks like placeholder text ("' + val.trim() + '").',
            currentValue: val,
            fixable: false
          });
        }
      }

      // 2. Suspicious ALL-CAPS word (single token, > 2 chars, not a known acronym)
      if (trimmedWord && trimmedWord.length > 2 && !trimmedWord.includes(' ') && trimmedWord === trimmedWord.toUpperCase() && /[A-Z]/.test(trimmedWord) && !KNOWN_ACRONYMS.has(trimmedWord)) {
        pushIssue(rec, i, {
          category: 'content',
          severity: 'info',
          ruleCode: 'suspicious_caps',
          field: 'word',
          message: 'Word "' + trimmedWord + '" is all uppercase.',
          currentValue: trimmedWord,
          suggestedValue: trimmedWord.toLowerCase(),
          fixAction: 'set_value',
          fixable: true
        });
      }

      // 3. Repeated adjacent word typo (e.g. "the the")
      if (trimmedWord && /\b([a-zA-Z]{2,})\s+\1\b/i.test(trimmedWord)) {
        const fixedDup = trimmedWord.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, '$1');
        pushIssue(rec, i, {
          category: 'typo',
          severity: 'warning',
          ruleCode: 'repeated_word',
          field: 'word',
          message: 'Word entry contains a repeated word ("' + trimmedWord + '").',
          currentValue: trimmedWord,
          suggestedValue: fixedDup,
          fixAction: 'set_value',
          fixable: true
        });
      }

      // 4. Malformed IPA
      if (typeof rec.ipa === 'string' && rec.ipa.trim()) {
        const ipa = rec.ipa.trim();
        const hasSlash = ipa.startsWith('/') && ipa.endsWith('/');
        const hasBracket = ipa.startsWith('[') && ipa.endsWith(']');
        if (!hasSlash && !hasBracket) {
          pushIssue(rec, i, {
            category: 'content',
            severity: 'info',
            ruleCode: 'ipa_missing_delimiters',
            field: 'ipa',
            message: 'IPA transcription should be wrapped in /.../ or [...].',
            currentValue: ipa,
            suggestedValue: '/' + ipa.replace(/^[\/\[\s]+|[\/\]\s]+$/g, '') + '/',
            fixAction: 'set_value',
            fixable: true
          });
        }
      }

      // 5. Missing translations
      const hasTranslation = TRANSLATION_FIELDS.some(tf => hasNonEmptyValue(rec[tf]));
      if (!hasTranslation) {
        pushIssue(rec, i, {
          category: 'content',
          severity: 'warning',
          ruleCode: 'missing_translation',
          field: 'english',
          message: 'No translation provided in english, french, german, or italian.',
          currentValue: '',
          fixable: false
        });
      }

      // 6. Missing definition
      if (!hasNonEmptyValue(rec.definition)) {
        pushIssue(rec, i, {
          category: 'content',
          severity: 'info',
          ruleCode: 'missing_definition',
          field: 'definition',
          message: 'Word entry is missing a definition.',
          currentValue: '',
          fixable: false
        });
      }

      // 7. Missing partOfSpeech
      if (!hasNonEmptyValue(rec.partOfSpeech)) {
        pushIssue(rec, i, {
          category: 'content',
          severity: 'info',
          ruleCode: 'missing_pos',
          field: 'partOfSpeech',
          message: 'Word entry is missing partOfSpeech.',
          currentValue: '',
          fixable: false
        });
      }

      // 8. Duplicate word + sense check
      if (nw) {
        const dupKey = nw + '|' + normWord(rec.sense);
        if (seenKeys.has(dupKey)) {
          const prev = seenKeys.get(dupKey);
          pushIssue(rec, i, {
            category: 'duplicate',
            severity: 'warning',
            ruleCode: 'duplicate_word_sense',
            field: 'word',
            message: prev.external
              ? 'Duplicate word/sense already exists in this file ("' + trimmedWord + '").'
              : 'Duplicate word/sense matches record #' + (prev.index + 1) + ' ("' + trimmedWord + '").',
            currentValue: trimmedWord,
            fixable: false
          });
        } else {
          seenKeys.set(dupKey, { index: i, external: false });
        }
      }

      // 9. Broken cross-references & near-match typo hints (only when index is populated enough)
      if (wordIndex && wordIndex.size >= 15) {
        for (let cf = 0; cf < CROSS_REF_FIELDS.length; cf++) {
          const refField = CROSS_REF_FIELDS[cf];
          const refs = toArray(rec[refField]);
          for (let r = 0; r < refs.length; r++) {
            const refVal = String(refs[r] == null ? '' : refs[r]).trim();
            const nRef = normWord(refVal);
            if (!nRef || nRef.length < 3 || nRef.includes(' ')) continue;
            if (wordIndex.exact.has(nRef)) continue;
            const near = findNearMatches(nRef, wordIndex, 2);
            if (near.length > 0) {
              pushIssue(rec, i, {
                category: 'typo',
                severity: 'info',
                ruleCode: 'crossref_near_typo',
                field: refField,
                message: 'Cross-reference "' + refVal + '" in ' + refField + ' is not in loaded wordbanks (did you mean: ' + near.join(', ') + '?).',
                currentValue: refVal,
                suggestedValue: near[0],
                fixable: false
              });
            }
          }
        }
      }
    }

    return issues;
  }

  // Register wordbanks checker by default
  registerContentChecker('wordbanks', checkWordbanks);

  function verifyRecordsContent(records, typeKey, context) {
    const checker = _checkers.get(String(typeKey));
    if (!checker) return [];
    try {
      return checker(records, context || {}) || [];
    } catch (err) {
      if (root && root.console) root.console.warn('Content verifier error for ' + typeKey, err);
      return [];
    }
  }

  function checkCommonStringHygiene(rec, idx, typeKey, fileName, source, label, recKey, out) {
    if (!rec || typeof rec !== 'object') return;
    const keys = Object.keys(rec);
    for (let k = 0; k < keys.length; k++) {
      const field = keys[k];
      if (field.startsWith('_') || field === 'id' || field === 'picture' || field === 'htmlBody' || field === 'customCss') continue;
      const val = rec[field];
      if (typeof val !== 'string' || !val) continue;

      if (CONTROL_CHAR_RE.test(val)) {
        const cleaned = val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
        out.push({
          typeKey: typeKey,
          fileName: fileName,
          recordId: rec.id ? String(rec.id) : '',
          recordKey: recKey,
          recordIndex: typeof rec._ri === 'number' ? rec._ri : idx,
          recordLabel: label,
          category: 'content',
          severity: 'warning',
          ruleCode: 'control_chars',
          field: field,
          message: 'Field "' + field + '" contains hidden control characters.',
          currentValue: val,
          suggestedValue: cleaned,
          fixAction: 'set_value',
          fixable: true,
          source: source
        });
      }

      if (val !== val.trim()) {
        out.push({
          typeKey: typeKey,
          fileName: fileName,
          recordId: rec.id ? String(rec.id) : '',
          recordKey: recKey,
          recordIndex: typeof rec._ri === 'number' ? rec._ri : idx,
          recordLabel: label,
          category: 'content',
          severity: 'info',
          ruleCode: 'leading_trailing_space',
          field: field,
          message: 'Field "' + field + '" has leading or trailing whitespace.',
          currentValue: val,
          suggestedValue: val.trim(),
          fixAction: 'set_value',
          fixable: true,
          source: source
        });
      }

      if (PLACEHOLDER_RE.test(val.trim())) {
        out.push({
          typeKey: typeKey,
          fileName: fileName,
          recordId: rec.id ? String(rec.id) : '',
          recordKey: recKey,
          recordIndex: typeof rec._ri === 'number' ? rec._ri : idx,
          recordLabel: label,
          category: 'content',
          severity: 'warning',
          ruleCode: 'placeholder_text',
          field: field,
          message: 'Field "' + field + '" looks like placeholder text ("' + val.trim() + '").',
          currentValue: val,
          suggestedValue: null,
          fixAction: null,
          fixable: false,
          source: source
        });
      }
    }
  }

  return {
    registerContentChecker,
    hasContentChecker,
    buildWordIndex,
    findNearMatches,
    verifyRecordsContent,
    levenshteinBounded,
    normWord,
    hasNonEmptyValue,
    checkCommonStringHygiene
  };
});
