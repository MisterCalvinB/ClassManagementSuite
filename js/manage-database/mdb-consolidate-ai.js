/**
 * mdb-consolidate-ai.js — Local AI (SlmService) deep scan pass for Consolidate Database.
 *
 * Detects:
 *  - Standalone inflected headwords -> infinitive_rename (auto-promoted to Merge if base exists)
 *  - Missed irregular inflections, plurals, gender pairs, comparatives, spelling variants
 *  - Subtle cross-POS derivations & prefixed antonym pairs
 *  - Suspected homographs needing sense disambiguation
 *
 * Leaves mdb-ai-infinitive-engine.js intact for single-word edits.
 * Zero DOM coupling — unit-testable in Node.
 */
(function (root, factory) {
  const eng = (typeof root !== 'undefined' && root.MdbConsolidateEngine)
    ? root.MdbConsolidateEngine
    : (typeof require === 'function' ? require('./mdb-consolidate-engine.js') : null);
  const api = factory(root, eng);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbConsolidateAi = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root, Engine) {
  'use strict';

  const DEFAULT_BATCH_SIZE = 20;

  function normStr(v) {
    return String(v == null ? '' : v).trim();
  }

  function normKey(v) {
    return normStr(v).toLowerCase().replace(/\s+/g, ' ');
  }

  function buildDeepScanPrompt(batchItems, sourceLanguage) {
    const lang = normStr(sourceLanguage) || 'en';
    const compact = batchItems.map(function (it) {
      const o = { w: normStr(it.word) };
      const pos = normStr(it.pos || (it.rec && it.rec.partOfSpeech));
      if (pos) o.pos = pos.slice(0, 32);
      const def = Array.isArray(it.rec && it.rec.definition) ? it.rec.definition[0] : normStr(it.rec && it.rec.definition);
      if (def) o.def = normStr(def).slice(0, 80);
      return o;
    });

    return [
      'Language: ' + lang,
      'Analyze these wordbank entries and return ONLY real consolidation suggestions:',
      '1. rename: standalone inflected/conjugated verb headword to its base infinitive (English: bare infinitive without "to").',
      '2. group: entries that should be merged or connected across these kinds:',
      '   - inflection (verb tenses, participles, irregular verbs)',
      '   - morphology_pair (plurals, gender pairs, comparatives/superlatives)',
      '   - spelling_variant (US/UK, hyphenation, accents)',
      '   - derivation (adjective/adverb/noun/verb family)',
      '   - antonym_prefix (negated antonym pair)',
      '   - phrasal_verb (multi-word verb linked to base verb)',
      '   - homograph (identical headword with DIFFERENT meaning needing sense labels)',
      '3. def_tense: verb entry whose definition sentence uses the wrong verb tense/form (e.g., "to walked", "to running", or past/gerund phrasing instead of infinitive "to ...").',
      'Omit unchanged valid entries.',
      'Return strict JSON: {"renames":[{"w":"orig","inf":"base","reason":"short"}],"groups":[{"kind":"inflection|morphology_pair|spelling_variant|derivation|antonym_prefix|phrasal_verb|homograph","words":["a","b"],"base":"a","reason":"short"}],"defTense":[{"w":"word","def":"corrected definition","reason":"short"}]}',
      'Entries JSON:',
      JSON.stringify(compact)
    ].join('\n');
  }

  function normalizeDeepScanPayload(payload, allItems) {
    const data = payload && typeof payload === 'object' ? payload : {};
    const byNorm = new Map();
    (allItems || []).forEach(function (it) {
      const k = normKey(it.word);
      if (!k) return;
      if (!byNorm.has(k)) byNorm.set(k, []);
      byNorm.get(k).push(it);
    });

    const clusters = [];
    const allowedKinds = new Set([
      'inflection', 'morphology_pair', 'spelling_variant', 'derivation',
      'antonym_prefix', 'phrasal_verb', 'homograph', 'contraction_abbr', 'root'
    ]);

    const renames = Array.isArray(data.renames) ? data.renames : [];
    renames.forEach(function (r, idx) {
      if (!r || typeof r !== 'object') return;
      const orig = normKey(r.w || r.word);
      const inf = normStr(r.inf || r.infinitive || r.base);
      if (!orig || !inf || normKey(inf) === orig) return;
      const targets = byNorm.get(orig);
      if (!targets || !targets.length) return;
      const t = targets[0];
      clusters.push({
        id: 'ai:ren:' + t.key + ':' + idx,
        kind: 'infinitive_rename',
        source: 'ai',
        confidence: 'medium',
        recommendedAction: 'rename',
        selectedAction: 'rename',
        primaryIndex: 0,
        suggestedPrimaryWord: inf,
        suggestedRoot: inf,
        targetInfinitive: inf,
        senseSuggestions: [],
        crossLinkAntonyms: false,
        reason: '[AI] ' + (normStr(r.reason) || ('Convert "' + t.word + '" to infinitive "' + inf + '".')),
        hygieneOps: null,
        ownerFi: t.fi,
        levelStrategy: 'primary',
        items: [t],
        meta: { isCrossFile: false, fileNames: t.fileName ? [t.fileName] : [], levels: [], ipaCandidates: [], pictureCandidates: [], themeUnion: [], keywordUnion: [] }
      });
    });

    const groups = Array.isArray(data.groups) ? data.groups : [];
    groups.forEach(function (g, idx) {
      if (!g || typeof g !== 'object') return;
      const rawKind = normKey(g.kind).replace(/[^a-z_]/g, '');
      const kind = allowedKinds.has(rawKind) ? rawKind : 'root';
      const words = Array.isArray(g.words) ? g.words : [];
      const resolved = [];
      const seenKeys = new Set();
      words.forEach(function (w) {
        const list = byNorm.get(normKey(w));
        if (!list) return;
        list.forEach(function (it) {
          if (!seenKeys.has(it.key)) {
            seenKeys.add(it.key);
            resolved.push(it);
          }
        });
      });
      if (resolved.length < 2) return;
      const baseWord = normStr(g.base) || resolved[0].word;
      const pIdx = Engine && typeof Engine.pickDefaultPrimaryIndex === 'function'
        ? Engine.pickDefaultPrimaryIndex(resolved, baseWord)
        : 0;
      const defaultAct = (Engine && Engine.KIND_DEFAULT_ACTION && Engine.KIND_DEFAULT_ACTION[kind]) || 'connect';
      clusters.push({
        id: 'ai:grp:' + kind + ':' + idx + ':' + resolved.map(function (x) { return x.key; }).sort().join(','),
        kind: kind,
        source: 'ai',
        confidence: 'medium',
        recommendedAction: defaultAct,
        selectedAction: defaultAct,
        primaryIndex: pIdx,
        suggestedPrimaryWord: baseWord,
        suggestedRoot: baseWord,
        targetInfinitive: baseWord,
        senseSuggestions: kind === 'homograph' ? resolved.map(function (x) { return normStr(x.rec && x.rec.sense) || normStr(x.pos) || ''; }) : [],
        crossLinkAntonyms: kind === 'antonym_prefix',
        reason: '[AI] ' + (normStr(g.reason) || ('Suggested ' + kind.replace(/_/g, ' ') + ' group.')),
        hygieneOps: null,
        ownerFi: resolved[pIdx] ? resolved[pIdx].fi : resolved[0].fi,
        levelStrategy: 'primary',
        items: resolved,
        meta: {
          isCrossFile: new Set(resolved.map(function (x) { return x.fileName; }).filter(Boolean)).size > 1,
          fileNames: Array.from(new Set(resolved.map(function (x) { return x.fileName; }).filter(Boolean))),
          levels: [],
          ipaCandidates: [],
          pictureCandidates: [],
          themeUnion: [],
          keywordUnion: []
        }
      });
    });

    const defTense = Array.isArray(data.defTense) ? data.defTense : [];
    defTense.forEach(function (d, idx) {
      if (!d || typeof d !== 'object') return;
      const wKey = normKey(d.w || d.word);
      const suggestedDef = normStr(d.def || d.definition || d.suggestion);
      if (!wKey || !suggestedDef) return;
      const targets = byNorm.get(wKey);
      if (!targets || !targets.length) return;
      const t = targets[0];
      const curDef = Array.isArray(t.rec && t.rec.definition) ? normStr(t.rec.definition[0]) : normStr(t.rec && t.rec.definition);
      if (normKey(suggestedDef) === normKey(curDef)) return;
      clusters.push({
        id: 'ai:deftense:' + t.key + ':' + idx,
        kind: 'def_tense',
        source: 'ai',
        confidence: 'medium',
        recommendedAction: 'fix_def',
        selectedAction: 'fix_def',
        primaryIndex: 0,
        suggestedPrimaryWord: t.word,
        suggestedRoot: normStr(t.rec && t.rec.root) || t.word,
        targetInfinitive: t.word,
        currentDefinition: curDef,
        suggestedDefinition: suggestedDef,
        senseSuggestions: [],
        crossLinkAntonyms: false,
        reason: '[AI] ' + (normStr(d.reason) || 'Definition verb tense does not match base headword.'),
        hygieneOps: null,
        ownerFi: t.fi,
        levelStrategy: 'primary',
        items: [t],
        meta: { isCrossFile: false, fileNames: t.fileName ? [t.fileName] : [], levels: [], ipaCandidates: [], pictureCandidates: [], themeUnion: [], keywordUnion: [] }
      });
    });

    return clusters;
  }

  async function runDeepScan(items, options) {
    const opts = options || {};
    const list = Array.isArray(items) ? items.filter(function (it) { return it && normStr(it.word); }) : [];
    if (!list.length) {
      return { ok: true, clusters: [], evaluated: 0, aborted: false };
    }

    const slm = opts.slmService || (root && root.SlmService ? root.SlmService : null);
    if (!slm || typeof slm.generateJson !== 'function') {
      return { ok: false, clusters: [], evaluated: 0, error: 'Local AI service unavailable.' };
    }

    if (typeof slm.ensureReady === 'function') {
      const ready = await slm.ensureReady({
        modelId: opts.modelId || undefined,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== false
      });
      if (!ready || !ready.ok) {
        return { ok: false, clusters: [], evaluated: 0, error: (ready && ready.error) || 'No local AI model ready.' };
      }
    }

    // Group by language code for accurate rules
    const byLang = new Map();
    list.forEach(function (it) {
      const lang = normKey(it.sourceLanguage || opts.sourceLanguage || 'en').slice(0, 2) || 'en';
      if (!byLang.has(lang)) byLang.set(lang, []);
      byLang.get(lang).push(it);
    });

    const batchSize = Math.max(4, Math.min(35, Number(opts.batchSize) || DEFAULT_BATCH_SIZE));
    const batches = [];
    byLang.forEach(function (group, lang) {
      for (let i = 0; i < group.length; i += batchSize) {
        batches.push({ lang: lang, items: group.slice(i, i + batchSize) });
      }
    });

    const aiClusters = [];
    let evaluated = 0;
    for (let b = 0; b < batches.length; b++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: true, clusters: aiClusters, evaluated: evaluated, aborted: true };
      }
      const batch = batches[b];
      const prompt = buildDeepScanPrompt(batch.items, batch.lang);
      const res = await slm.generateJson({
        modelId: opts.modelId || undefined,
        prompt: prompt,
        expectObject: true,
        signal: opts.signal,
        temperature: 0.0,
        maxNewTokens: 900,
        onToken: opts.onToken
      });
      if (opts.signal && opts.signal.aborted) {
        return { ok: true, clusters: aiClusters, evaluated: evaluated, aborted: true };
      }
      if (!res || !res.ok) {
        if (res && res.aborted) {
          return { ok: true, clusters: aiClusters, evaluated: evaluated, aborted: true };
        }
        return { ok: false, clusters: aiClusters, evaluated: evaluated, error: (res && res.error) || 'AI deep scan failed.' };
      }
      const parsed = res.json !== undefined ? res.json : res.data;
      const found = normalizeDeepScanPayload(parsed, list);
      aiClusters.push.apply(aiClusters, found);
      evaluated += batch.items.length;

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: batches.length,
          evaluated: evaluated,
          total: list.length,
          found: aiClusters.length
        });
      }
    }

    return { ok: true, clusters: aiClusters, evaluated: evaluated, aborted: false };
  }

  return {
    DEFAULT_BATCH_SIZE,
    buildDeepScanPrompt,
    normalizeDeepScanPayload,
    runDeepScan
  };
});
