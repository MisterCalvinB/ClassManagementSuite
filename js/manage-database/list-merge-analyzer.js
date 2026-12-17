/**
 * list-merge-analyzer.js — Multi-list analysis, conflict detection, and smart merging
 * for Manage Database (Word Banks & generic database types).
 */
(function (root, factory) {
  const api = factory(
    typeof root !== 'undefined' && root.WordbankSchema
      ? root.WordbankSchema
      : (typeof require === 'function' ? require('../shared/wordbank-schema.js') : null)
  );
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbListMergeAnalyzer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (WordbankSchema) {
  'use strict';

  const WORDBANK_ARRAY_FIELDS = new Set([
    'definition', 'exampleSentence', 'synonyms', 'antonyms', 'otherForms',
    'hypernym', 'hyponym', 'collocations', 'falseFriends', 'commonMistakes', 'keywords'
  ]);

  const WORDBANK_FIELD_ORDER = [
    'word', 'sense', 'root', 'ipa', 'partOfSpeech', 'level', 'theme',
    'register', 'region', 'domain', 'sourceLanguage',
    'english', 'french', 'german', 'italian',
    'etymology', 'definition', 'exampleSentence',
    'otherForms', 'synonyms', 'antonyms', 'hypernym', 'hyponym',
    'collocations', 'falseFriends', 'commonMistakes', 'teachingNotes', 'keywords', 'picture'
  ];

  const IGNORED_COMPARE_KEYS = new Set(['id', 'uuid', '_fi', '_ri', '_src', '_fKey', '_fSearch']);

  function generateUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'id-' + Math.random().toString(36).slice(2, 11) + '-' + Date.now().toString(36);
  }

  function cloneValue(val) {
    if (Array.isArray(val)) return val.map(cloneValue);
    if (val && typeof val === 'object') {
      const out = {};
      Object.keys(val).forEach(k => { out[k] = cloneValue(val[k]); });
      return out;
    }
    return val;
  }

  function normalizeText(val) {
    return String(val == null ? '' : val).trim().toLowerCase();
  }

  function isNonEmpty(val) {
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim() !== '';
    if (Array.isArray(val)) return val.some(v => isNonEmpty(v));
    if (typeof val === 'object') return Object.keys(val).length > 0;
    return true;
  }

  function normalizeRecord(rec, typeKey) {
    const copy = cloneValue(rec || {});
    if (typeKey === 'wordbanks' && WordbankSchema && typeof WordbankSchema.normalizeWordbankRecord === 'function') {
      return WordbankSchema.normalizeWordbankRecord(copy, { inPlace: false });
    }
    return copy;
  }

  function stripTransientKeys(rec) {
    const out = {};
    Object.keys(rec || {}).forEach(k => {
      if (IGNORED_COMPARE_KEYS.has(k) || k.startsWith('_')) return;
      if (isNonEmpty(rec[k])) out[k] = rec[k];
    });
    return out;
  }

  function canonicalValueSignature(val) {
    if (Array.isArray(val)) {
      return JSON.stringify(val.map(v => String(v == null ? '' : v).trim()).filter(Boolean));
    }
    if (val && typeof val === 'object') {
      const sorted = {};
      Object.keys(val).sort().forEach(k => { sorted[k] = val[k]; });
      return JSON.stringify(sorted);
    }
    return String(val == null ? '' : val).trim();
  }

  function contentSignature(rec) {
    const clean = stripTransientKeys(rec);
    const keys = Object.keys(clean).sort();
    return JSON.stringify(keys.map(k => [k, canonicalValueSignature(clean[k])]));
  }

  function getPrimaryKey(rec, typeKey) {
    if (typeKey === 'wordbanks') {
      return normalizeText(rec.word);
    }
    const candidates = ['word', 'term', 'quote', 'title', 'name', 'question', 'prompt', 'label', 'text', 'id'];
    for (let i = 0; i < candidates.length; i++) {
      const k = candidates[i];
      if (isNonEmpty(rec[k])) return normalizeText(rec[k]);
    }
    return contentSignature(rec);
  }

  function getDisplayLabel(rec, typeKey) {
    if (typeKey === 'wordbanks') {
      return String(rec.word || rec.english || rec.french || rec.id || '').trim() || '(untitled)';
    }
    const candidates = ['word', 'term', 'quote', 'title', 'name', 'question', 'prompt', 'label', 'text', 'id'];
    for (let i = 0; i < candidates.length; i++) {
      const k = candidates[i];
      if (isNonEmpty(rec[k])) {
        const s = String(rec[k]).trim();
        return s.length > 80 ? s.slice(0, 77) + '...' : s;
      }
    }
    return '(record)';
  }

  function collectFieldKeys(records, typeKey) {
    const keySet = new Set();
    records.forEach(r => {
      Object.keys(r || {}).forEach(k => {
        if (!IGNORED_COMPARE_KEYS.has(k) && !k.startsWith('_')) keySet.add(k);
      });
    });
    if (typeKey === 'wordbanks') {
      const ordered = WORDBANK_FIELD_ORDER.filter(k => keySet.has(k));
      keySet.forEach(k => { if (!ordered.includes(k)) ordered.push(k); });
      return ordered;
    }
    return Array.from(keySet).sort();
  }

  function areValuesEqual(a, b) {
    return canonicalValueSignature(a) === canonicalValueSignature(b);
  }

  function unionArrays(arrays) {
    const seen = new Set();
    const out = [];
    arrays.forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach(item => {
        const str = String(item == null ? '' : item).trim();
        if (!str) return;
        const norm = str.toLowerCase();
        if (!seen.has(norm)) {
          seen.add(norm);
          out.push(str);
        }
      });
    });
    return out;
  }

  /**
   * Inspect fields across 2+ records to distinguish complementary additions from true conflicts.
   */
  function analyzeGroupFields(entries, typeKey) {
    const recs = entries.map(e => e.record);
    const allKeys = collectFieldKeys(recs, typeKey);
    const conflicts = [];
    const complementary = [];

    allKeys.forEach(key => {
      const nonEmptyPerEntry = entries
        .map((e, idx) => ({ idx, fileName: e.fileName, fi: e.fi, value: e.record[key] }))
        .filter(item => isNonEmpty(item.value));

      if (nonEmptyPerEntry.length <= 1) {
        if (nonEmptyPerEntry.length === 1 && entries.length > 1) {
          complementary.push({ key, sourceIdx: nonEmptyPerEntry[0].idx, value: nonEmptyPerEntry[0].value });
        }
        return;
      }

      const firstSig = canonicalValueSignature(nonEmptyPerEntry[0].value);
      const allSame = nonEmptyPerEntry.every(item => canonicalValueSignature(item.value) === firstSig);
      if (allSame) return;

      const isArray = WORDBANK_ARRAY_FIELDS.has(key) || nonEmptyPerEntry.some(item => Array.isArray(item.value));
      if (isArray) {
        complementary.push({
          key,
          isArrayUnion: true,
          value: unionArrays(nonEmptyPerEntry.map(item => Array.isArray(item.value) ? item.value : [item.value]))
        });
      } else {
        conflicts.push({
          key,
          options: nonEmptyPerEntry
        });
      }
    });

    return { conflicts, complementary, hasConflict: conflicts.length > 0 };
  }

  /**
   * Smart-merge multiple records into a single record, applying optional per-field overrides.
   * @param {Array<Object>} records
   * @param {string} typeKey
   * @param {Object} [fieldOverrides] - Map of fieldKey -> chosen value (or option index)
   */
  function smartMergeRecords(records, typeKey, fieldOverrides) {
    if (!Array.isArray(records) || records.length === 0) return {};
    const overrides = fieldOverrides || {};
    const merged = {};
    const allKeys = collectFieldKeys(records, typeKey);

    // Preserve earliest non-empty id/uuid
    for (let i = 0; i < records.length; i++) {
      if (isNonEmpty(records[i].id)) {
        merged.id = records[i].id;
        break;
      }
      if (isNonEmpty(records[i].uuid)) {
        merged.id = records[i].uuid;
        break;
      }
    }
    if (typeKey === 'wordbanks' && !merged.id) {
      merged.id = generateUuid();
    }

    allKeys.forEach(key => {
      if (Object.prototype.hasOwnProperty.call(overrides, key)) {
        const chosen = overrides[key];
        if (isNonEmpty(chosen)) merged[key] = cloneValue(chosen);
        return;
      }

      const vals = records.map(r => r[key]).filter(isNonEmpty);
      if (vals.length === 0) return;

      const isArray = WORDBANK_ARRAY_FIELDS.has(key) || vals.some(v => Array.isArray(v));
      if (isArray) {
        const normalizedArrays = vals.map(v => Array.isArray(v) ? v : [v]);
        const combined = unionArrays(normalizedArrays);
        if (combined.length > 0) merged[key] = combined;
      } else {
        // Prefer the longest/most informative non-empty string or first non-empty scalar
        let best = vals[0];
        if (typeof best === 'string') {
          for (let i = 1; i < vals.length; i++) {
            if (typeof vals[i] === 'string' && vals[i].trim().length > String(best).trim().length) {
              best = vals[i];
            }
          }
        }
        merged[key] = cloneValue(best);
      }
    });

    // Preserve any persistent non-transient metadata fields (e.g. _custom)
    records.forEach(r => {
      Object.keys(r || {}).forEach(k => {
        if (k.startsWith('_') && !IGNORED_COMPARE_KEYS.has(k) && !Object.prototype.hasOwnProperty.call(merged, k)) {
          merged[k] = cloneValue(r[k]);
        }
      });
    });

    return merged;
  }

  /**
   * Analyze multiple database files/lists and classify overlaps, conflicts, senses, and roots.
   * @param {Array<{ fi: number, name: string, records: Array<Object> }>} files
   * @param {string} typeKey
   * @returns {Object} analysis result
   */
  function analyzeLists(files, typeKey) {
    const safeFiles = Array.isArray(files) ? files : [];
    const entries = [];

    safeFiles.forEach(f => {
      const recs = Array.isArray(f.records) ? f.records : [];
      recs.forEach((raw, ri) => {
        const record = normalizeRecord(raw, typeKey);
        entries.push({
          fi: f.fi,
          fileName: f.name,
          ri,
          record,
          primaryKey: getPrimaryKey(record, typeKey),
          senseKey: typeKey === 'wordbanks' ? normalizeText(record.sense) : '',
          rootKey: typeKey === 'wordbanks' ? normalizeText(record.root) : '',
          sig: contentSignature(record),
          label: getDisplayLabel(record, typeKey)
        });
      });
    });

    const exactDupes = [];
    const sameWordSameSense = [];
    const sameWordDiffSense = [];
    const rootOverlaps = [];
    const uniqueRecords = [];

    // Group all entries by primaryKey
    const byPrimary = new Map();
    entries.forEach(entry => {
      const list = byPrimary.get(entry.primaryKey) || [];
      list.push(entry);
      byPrimary.set(entry.primaryKey, list);
    });

    let groupCounter = 0;

    byPrimary.forEach((wordEntries, primaryKey) => {
      if (wordEntries.length === 1) {
        uniqueRecords.push(wordEntries[0]);
        return;
      }

      if (typeKey !== 'wordbanks') {
        // Group by exact signature first
        const bySig = new Map();
        wordEntries.forEach(e => {
          const arr = bySig.get(e.sig) || [];
          arr.push(e);
          bySig.set(e.sig, arr);
        });
        if (bySig.size === 1) {
          exactDupes.push({
            id: 'grp_' + (++groupCounter),
            word: wordEntries[0].label,
            primaryKey,
            sense: '',
            entries: wordEntries
          });
        } else {
          // Deduplicate identical ones first, then compare differing variants
          const representatives = Array.from(bySig.values()).map(arr => arr[0]);
          const fieldAnalysis = analyzeGroupFields(representatives, typeKey);
          sameWordSameSense.push({
            id: 'grp_' + (++groupCounter),
            word: representatives[0].label,
            primaryKey,
            sense: '',
            entries: representatives,
            duplicateExtrasCount: wordEntries.length - representatives.length,
            conflicts: fieldAnalysis.conflicts,
            complementary: fieldAnalysis.complementary,
            hasConflict: fieldAnalysis.hasConflict
          });
        }
        return;
      }

      // Wordbank mode: sub-group by senseKey
      const bySense = new Map();
      wordEntries.forEach(e => {
        const arr = bySense.get(e.senseKey) || [];
        arr.push(e);
        bySense.set(e.senseKey, arr);
      });

      const senseRepresentatives = [];

      bySense.forEach((senseEntries, senseKey) => {
        if (senseEntries.length === 1) {
          senseRepresentatives.push(senseEntries[0]);
          return;
        }

        const bySig = new Map();
        senseEntries.forEach(e => {
          const arr = bySig.get(e.sig) || [];
          arr.push(e);
          bySig.set(e.sig, arr);
        });

        if (bySig.size === 1) {
          exactDupes.push({
            id: 'grp_' + (++groupCounter),
            word: senseEntries[0].label,
            primaryKey,
            sense: senseEntries[0].record.sense || '',
            entries: senseEntries
          });
          senseRepresentatives.push(senseEntries[0]);
        } else {
          const reps = Array.from(bySig.values()).map(arr => arr[0]);
          const fieldAnalysis = analyzeGroupFields(reps, typeKey);
          const groupObj = {
            id: 'grp_' + (++groupCounter),
            word: reps[0].label,
            primaryKey,
            sense: reps[0].record.sense || '',
            entries: reps,
            duplicateExtrasCount: senseEntries.length - reps.length,
            conflicts: fieldAnalysis.conflicts,
            complementary: fieldAnalysis.complementary,
            hasConflict: fieldAnalysis.hasConflict
          };
          sameWordSameSense.push(groupObj);
          senseRepresentatives.push(reps[0]);
        }
      });

      if (bySense.size > 1) {
        sameWordDiffSense.push({
          id: 'grp_' + (++groupCounter),
          word: wordEntries[0].label,
          primaryKey,
          senses: Array.from(bySense.entries()).map(([sKey, arr]) => ({
            sense: arr[0].record.sense || '',
            senseKey: sKey,
            entries: arr
          })),
          entries: senseRepresentatives
        });
      } else if (bySense.size === 1) {
        // Already handled in exactDupes or sameWordSameSense
      }
    });

    // Root family overlaps (wordbanks only)
    if (typeKey === 'wordbanks') {
      const byRoot = new Map();
      entries.forEach(e => {
        if (!e.rootKey) return;
        const arr = byRoot.get(e.rootKey) || [];
        arr.push(e);
        byRoot.set(e.rootKey, arr);
      });
      byRoot.forEach((rootEntries, rootKey) => {
        const distinctWords = new Set(rootEntries.map(e => e.primaryKey));
        const distinctFiles = new Set(rootEntries.map(e => e.fi));
        if (distinctWords.size > 1 && distinctFiles.size > 1) {
          const uniqueWordsList = [];
          const seenW = new Set();
          rootEntries.forEach(e => {
            if (!seenW.has(e.primaryKey)) {
              seenW.add(e.primaryKey);
              uniqueWordsList.push({
                word: e.label,
                fileName: e.fileName,
                partOfSpeech: e.record.partOfSpeech || '',
                sense: e.record.sense || ''
              });
            }
          });
          rootOverlaps.push({
            id: 'root_' + rootKey,
            root: rootEntries[0].record.root || rootKey,
            words: uniqueWordsList,
            fileCount: distinctFiles.size
          });
        }
      });
    }

    const totalInputRecords = entries.length;
    const conflictCount = sameWordSameSense.filter(g => g.hasConflict).length;
    const complementaryCount = sameWordSameSense.length - conflictCount;

    return {
      typeKey,
      files: safeFiles.map(f => ({ fi: f.fi, name: f.name, count: (f.records || []).length })),
      totalInputRecords,
      exactDupes,
      sameWordSameSense,
      sameWordDiffSense,
      rootOverlaps,
      uniqueRecords,
      stats: {
        totalInputRecords,
        exactDupeGroups: exactDupes.length,
        exactDupeRecordsRemoved: exactDupes.reduce((s, g) => s + (g.entries.length - 1), 0),
        sameWordSameSenseCount: sameWordSameSense.length,
        conflictCount,
        complementaryCount,
        sameWordDiffSenseCount: sameWordDiffSense.length,
        rootOverlapCount: rootOverlaps.length,
        uniqueCount: uniqueRecords.length
      }
    };
  }

  /**
   * Build the final merged record array from an analysis and user resolutions.
   * @param {Object} analysis
   * @param {Object} resolutions - Map of groupId -> { action: 'smart_merge'|'keep_separate'|'pick_entry'|'skip', entryIndex?: number, fieldOverrides?: Object }
   * @param {string} typeKey
   * @returns {Array<Object>}
   */
  function buildMergedRecords(analysis, resolutions, typeKey) {
    if (!analysis) return [];
    const resMap = resolutions || {};
    const result = [];
    const handledWordKeys = new Set();

    // 1. Unique records pass straight through
    analysis.uniqueRecords.forEach(e => {
      result.push(cloneValue(e.record));
    });

    // Helper to resolve a sameWordSameSense group into 1 or N records
    function resolveSameSenseGroup(grp) {
      const r = resMap[grp.id] || { action: 'smart_merge' };
      if (r.action === 'skip') return [];
      if (r.action === 'keep_separate') {
        return grp.entries.map(e => cloneValue(e.record));
      }
      if (r.action === 'pick_entry' && typeof r.entryIndex === 'number' && grp.entries[r.entryIndex]) {
        return [cloneValue(grp.entries[r.entryIndex].record)];
      }
      return [smartMergeRecords(grp.entries.map(e => e.record), typeKey, r.fieldOverrides)];
    }

    // 2. Different-sense groups (may contain sub-groups already in exactDupes or sameWordSameSense)
    const sameSenseByWord = new Map();
    analysis.sameWordSameSense.forEach(g => {
      const arr = sameSenseByWord.get(g.primaryKey) || [];
      arr.push(g);
      sameSenseByWord.set(g.primaryKey, arr);
    });

    const exactDupeByWord = new Map();
    analysis.exactDupes.forEach(g => {
      const arr = exactDupeByWord.get(g.primaryKey) || [];
      arr.push(g);
      exactDupeByWord.set(g.primaryKey, arr);
    });

    analysis.sameWordDiffSense.forEach(diffGrp => {
      handledWordKeys.add(diffGrp.primaryKey);
      const r = resMap[diffGrp.id] || { action: 'keep_separate' };
      if (r.action === 'skip') return;

      if (r.action === 'merge') {
        // Merge all entries across all senses of this word into one record
        const allRecs = [];
        diffGrp.senses.forEach(s => s.entries.forEach(e => allRecs.push(e.record)));
        result.push(smartMergeRecords(allRecs, typeKey, r.fieldOverrides));
        return;
      }

      // Default: keep senses separate, but still apply exactDupe / sameWordSameSense resolution per sense
      const sameGroups = sameSenseByWord.get(diffGrp.primaryKey) || [];
      const dupeGroups = exactDupeByWord.get(diffGrp.primaryKey) || [];
      const coveredSenses = new Set();

      sameGroups.forEach(sg => {
        coveredSenses.add(normalizeText(sg.sense));
        resolveSameSenseGroup(sg).forEach(rec => result.push(rec));
      });
      dupeGroups.forEach(dg => {
        const sk = normalizeText(dg.sense);
        if (coveredSenses.has(sk)) return;
        coveredSenses.add(sk);
        const dr = resMap[dg.id] || { action: 'dedup' };
        if (dr.action === 'keep_separate') {
          dg.entries.forEach(e => result.push(cloneValue(e.record)));
        } else if (dr.action !== 'skip') {
          result.push(cloneValue(dg.entries[0].record));
        }
      });

      // Single-entry senses not in sameGroups or dupeGroups
      diffGrp.senses.forEach(s => {
        if (!coveredSenses.has(s.senseKey) && s.entries.length > 0) {
          result.push(cloneValue(s.entries[0].record));
        }
      });
    });

    // 3. Remaining sameWordSameSense groups (words with only 1 sense)
    analysis.sameWordSameSense.forEach(grp => {
      if (handledWordKeys.has(grp.primaryKey)) return;
      resolveSameSenseGroup(grp).forEach(rec => result.push(rec));
    });

    // 4. Remaining exactDupes (words with only 1 sense)
    analysis.exactDupes.forEach(grp => {
      if (handledWordKeys.has(grp.primaryKey)) return;
      const r = resMap[grp.id] || { action: 'dedup' };
      if (r.action === 'skip') return;
      if (r.action === 'keep_separate') {
        grp.entries.forEach(e => result.push(cloneValue(e.record)));
      } else {
        result.push(cloneValue(grp.entries[0].record));
      }
    });

    // Ensure IDs & compact for wordbanks
    if (typeKey === 'wordbanks') {
      result.forEach(rec => {
        if (!isNonEmpty(rec.id)) rec.id = generateUuid();
      });
      if (WordbankSchema && typeof WordbankSchema.compactWordbankArray === 'function') {
        return WordbankSchema.compactWordbankArray(result);
      }
    }

    return result;
  }

  /**
   * Build a compact prompt for local SLM conflict analysis.
   * @param {Array<Object>} groups - Conflict or diff-sense groups
   * @param {string} typeKey
   */
  function buildAiConflictPrompt(groups, typeKey) {
    const items = (groups || []).map(g => {
      if (g.senses) {
        return {
          groupId: g.id,
          kind: 'different_senses',
          word: g.word,
          variants: g.senses.map(s => ({
            sense: s.sense || '(none)',
            files: s.entries.map(e => e.fileName),
            french: s.entries[0]?.record?.french || '',
            definition: s.entries[0]?.record?.definition || []
          }))
        };
      }
      return {
        groupId: g.id,
        kind: 'conflict',
        word: g.word,
        sense: g.sense || '',
        conflicts: (g.conflicts || []).map(c => ({
          field: c.key,
          values: c.options.map(o => ({ file: o.fileName, value: o.value }))
        }))
      };
    });

    return [
      `You are analyzing overlapping ${typeKey === 'wordbanks' ? 'vocabulary wordbank' : 'database'} entries across multiple lists.`,
      'For each item, recommend the best merge action:',
      '- For "conflict": choose action "smart_merge" (and pick best value per conflicted field in "resolvedFields") OR "keep_separate" if they are genuinely distinct entries.',
      '- For "different_senses": choose action "keep_separate" if the senses are distinct meanings, or "merge" if they are actually the same meaning worded slightly differently.',
      'Return ONLY a JSON object with a "recommendations" array:',
      '{ "recommendations": [ { "groupId": "...", "action": "smart_merge|keep_separate|merge", "reason": "short 1-sentence reason", "resolvedFields": { "field": "value" } } ] }',
      'Items:',
      JSON.stringify(items)
    ].join('\n');
  }

  function parseAiConflictResponse(raw) {
    if (!raw) return {};
    let parsed = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        const match = raw.match(/\{[\s\S]*\}/);
        if (!match) return {};
        try { parsed = JSON.parse(match[0]); } catch (_2) { return {}; }
      }
    }
    const list = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed.recommendations) ? parsed.recommendations : []);
    const out = {};
    list.forEach(item => {
      if (item && item.groupId) {
        out[String(item.groupId)] = {
          action: String(item.action || '').trim(),
          reason: String(item.reason || '').trim(),
          resolvedFields: (item.resolvedFields && typeof item.resolvedFields === 'object') ? item.resolvedFields : {}
        };
      }
    });
    return out;
  }

  return {
    analyzeLists,
    smartMergeRecords,
    buildMergedRecords,
    buildAiConflictPrompt,
    parseAiConflictResponse,
    getDisplayLabel
  };
});
