/**
 * mdb-ai-infinitive-engine.js — Pure domain engine for converting wordbank
 * headwords to their infinitive / base dictionary form using local SlmService.
 *
 * Zero DOM coupling — fully unit-testable in Node.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbAiInfinitiveEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const DEFAULT_BATCH_SIZE = 15;

  function normStr(val) {
    return String(val == null ? '' : val).trim();
  }

  function normKey(val) {
    return normStr(val).toLowerCase().replace(/\s+/g, ' ');
  }

  function stripSurroundingQuotes(val) {
    let s = normStr(val);
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      s = s.slice(1, -1).trim();
    }
    return s;
  }

  function getLanguageGuidance(lang) {
    const code = normKey(lang).slice(0, 2);
    if (code === 'fr') {
      return 'French: return infinitive form for conjugated/participle verbs (e.g. "allé"->"aller", "vont"->"aller", "prenant"->"prendre", "mangeons"->"manger").';
    }
    if (code === 'de') {
      return 'German: return infinitive form for conjugated/participle verbs (e.g. "ging"->"gehen", "gegangen"->"gehen", "liest"->"lesen").';
    }
    if (code === 'it') {
      return 'Italian: return infinitive form for conjugated/participle verbs (e.g. "andato"->"andare", "vanno"->"andare", "mangia"->"mangiare").';
    }
    if (code === 'es') {
      return 'Spanish: return infinitive form for conjugated/participle verbs (e.g. "fue"->"ir", "comiendo"->"comer", "hablan"->"hablar").';
    }
    return 'English: return bare infinitive WITHOUT "to" for conjugated/inflected verbs (e.g. "went"->"go", "running"->"run", "took"->"take", "flies"->"fly").';
  }

  /**
   * Build compact prompt for converting inflected/conjugated words to infinitive.
   */
  function buildInfinitivePrompt(batchItems, sourceLanguage) {
    const lang = normStr(sourceLanguage) || 'en';
    const entries = batchItems.map(function (it) {
      const entry = { w: normStr(it.word) };
      const pos = normStr(it.partOfSpeech);
      if (pos) entry.pos = pos.slice(0, 40);
      const def = normStr(it.definition);
      if (def) entry.def = def.slice(0, 120);
      return entry;
    });

    return [
      'Language: ' + lang,
      'Convert any conjugated, past-tense, participle, or inflected verb headword to its infinitive / base dictionary form.',
      getLanguageGuidance(lang),
      'Keep non-verbs (nouns, adjectives, adverbs, idioms/phrases) and words already in infinitive form unchanged — OMIT them from the output.',
      'Only include entries that actually need to be changed.',
      'Return strict JSON: {"changes":[{"w":"original","inf":"infinitive","reason":"short reason"}]}',
      'Entries JSON:',
      JSON.stringify(entries)
    ].join('\n');
  }

  /**
   * Parse SLM JSON payload and map suggested infinitives back to target records.
   */
  function normalizeInfinitivePayload(payload, batchItems) {
    let rawList = [];
    if (Array.isArray(payload)) {
      rawList = payload;
    } else if (payload && Array.isArray(payload.changes)) {
      rawList = payload.changes;
    } else if (payload && Array.isArray(payload.items)) {
      rawList = payload.items;
    } else if (payload && Array.isArray(payload.results)) {
      rawList = payload.results;
    }
    if (!rawList.length) return [];

    const byWord = new Map();
    for (let i = 0; i < batchItems.length; i++) {
      const k = normKey(batchItems[i].word);
      if (!k) continue;
      if (!byWord.has(k)) byWord.set(k, []);
      byWord.get(k).push(batchItems[i]);
    }

    const seenKeys = new Set();
    const out = [];

    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      if (!raw || typeof raw !== 'object') continue;
      const origRaw = raw.w !== undefined ? raw.w : (raw.word !== undefined ? raw.word : raw.original);
      const infRaw = raw.inf !== undefined ? raw.inf : (raw.infinitive !== undefined ? raw.infinitive : (raw.suggestion !== undefined ? raw.suggestion : raw.base));
      const wKey = normKey(origRaw);
      const suggested = stripSurroundingQuotes(infRaw);
      if (!wKey || !suggested) continue;

      const targets = byWord.get(wKey);
      if (!targets || !targets.length) continue;

      const reason = normStr(raw.reason || raw.message || 'Convert verb to infinitive form');

      for (let tIdx = 0; tIdx < targets.length; tIdx++) {
        const tgt = targets[tIdx];
        const origWord = normStr(tgt.word);
        if (normKey(suggested) === normKey(origWord)) continue;

        const itemId = 'inf:' + (tgt.fi !== undefined ? tgt.fi : 'form') + ':' + (tgt.ri !== undefined ? tgt.ri : tIdx);
        if (seenKeys.has(itemId)) continue;
        seenKeys.add(itemId);

        const sense = tgt.rec && tgt.rec.sense ? normStr(tgt.rec.sense) : '';
        const recordLabel = origWord + (sense ? (' (' + sense + ')') : '');

        out.push({
          id: itemId,
          fi: tgt.fi,
          ri: tgt.ri,
          typeKey: 'wordbanks',
          fileName: tgt.fileName || '',
          recordId: tgt.rec && tgt.rec.id ? String(tgt.rec.id) : '',
          recordKey: wKey,
          recordIndex: typeof tgt.ri === 'number' ? tgt.ri : -1,
          recordLabel: recordLabel || origWord,
          field: 'word',
          ruleCode: 'ai_infinitive',
          message: '[AI] ' + reason,
          currentValue: origWord,
          suggestedValue: suggested,
          fixAction: 'set_value',
          fixable: true,
          riskLevel: 'low',
          source: 'ai_infinitive'
        });
      }
    }

    return out;
  }

  /**
   * Convert a list of wordbank targets to infinitive forms in batches.
   * Groups targets by sourceLanguage so mixed-language selections get accurate rules.
   */
  async function convertWordsToInfinitive(targets, options) {
    const opts = options || {};
    const list = Array.isArray(targets)
      ? targets.filter(function (t) { return t && normStr(t.word); })
      : [];

    if (!list.length) {
      return { ok: true, changes: [], evaluated: 0, aborted: false };
    }

    const slm = opts.slmService || (root && root.SlmService ? root.SlmService : null);
    if (!slm || typeof slm.generateJson !== 'function') {
      return { ok: false, changes: [], evaluated: 0, error: 'Local AI service unavailable.' };
    }

    if (typeof slm.ensureReady === 'function') {
      const ready = await slm.ensureReady({
        modelId: opts.modelId || undefined,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== false
      });
      if (!ready || !ready.ok) {
        return { ok: false, changes: [], evaluated: 0, error: (ready && ready.error) || 'No local AI model ready.' };
      }
    }

    // Group by language code (defaulting to opts.sourceLanguage or 'en')
    const groupsMap = new Map();
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const lang = normKey(t.sourceLanguage || opts.sourceLanguage || 'en') || 'en';
      if (!groupsMap.has(lang)) groupsMap.set(lang, []);
      groupsMap.get(lang).push(t);
    }

    const batchSize = Math.max(1, Math.min(30, Number(opts.batchSize) || DEFAULT_BATCH_SIZE));
    const batches = [];
    groupsMap.forEach(function (groupItems, lang) {
      for (let i = 0; i < groupItems.length; i += batchSize) {
        batches.push({ lang: lang, items: groupItems.slice(i, i + batchSize) });
      }
    });

    const totalBatches = batches.length;
    const allChanges = [];
    let evaluated = 0;

    for (let b = 0; b < totalBatches; b++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: true, changes: allChanges, evaluated: evaluated, aborted: true };
      }

      const batch = batches[b];
      const prompt = buildInfinitivePrompt(batch.items, batch.lang);

      const res = await slm.generateJson({
        modelId: opts.modelId || undefined,
        prompt: prompt,
        expectObject: true,
        signal: opts.signal,
        temperature: 0.0,
        maxNewTokens: 700,
        onToken: opts.onToken
      });

      if (opts.signal && opts.signal.aborted) {
        return { ok: true, changes: allChanges, evaluated: evaluated, aborted: true };
      }
      if (!res || !res.ok) {
        if (res && res.aborted) {
          return { ok: true, changes: allChanges, evaluated: evaluated, aborted: true };
        }
        return { ok: false, changes: allChanges, evaluated: evaluated, error: (res && res.error) || 'AI infinitive conversion failed.' };
      }

      const parsed = res.json !== undefined ? res.json : res.data;
      const batchChanges = normalizeInfinitivePayload(parsed, batch.items);
      allChanges.push.apply(allChanges, batchChanges);
      evaluated += batch.items.length;

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluated,
          total: list.length,
          changed: allChanges.length
        });
      }
    }

    return { ok: true, changes: allChanges, evaluated: evaluated, aborted: false };
  }

  /**
   * Convenience wrapper for converting a single word (e.g., from Edit Record modal).
   */
  async function convertSingleWordToInfinitive(word, options) {
    const opts = options || {};
    const trimmed = normStr(word);
    if (!trimmed) {
      return { ok: false, word: '', changed: false, suggestion: '', error: 'Empty word.' };
    }
    const target = {
      fi: opts.fi !== undefined ? opts.fi : 'form',
      ri: opts.ri !== undefined ? opts.ri : 0,
      word: trimmed,
      partOfSpeech: opts.partOfSpeech || '',
      definition: opts.definition || '',
      sourceLanguage: opts.sourceLanguage || 'en'
    };
    const res = await convertWordsToInfinitive([target], Object.assign({}, opts, { batchSize: 1 }));
    if (!res.ok) {
      return { ok: false, word: trimmed, changed: false, suggestion: '', error: res.error };
    }
    const first = res.changes && res.changes[0];
    if (!first) {
      return { ok: true, word: trimmed, changed: false, suggestion: trimmed, change: null };
    }
    return { ok: true, word: trimmed, changed: true, suggestion: first.suggestedValue, change: first };
  }

  return {
    DEFAULT_BATCH_SIZE,
    buildInfinitivePrompt,
    normalizeInfinitivePayload,
    convertWordsToInfinitive,
    convertSingleWordToInfinitive
  };
});
