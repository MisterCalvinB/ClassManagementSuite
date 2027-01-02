/**
 * mdb-consolidate-engine.js — Pure offline consolidation engine for Manage Database wordbanks.
 *
 * Detects & clusters:
 *  - duplicate         (exact/case/whitespace duplicate headwords)
 *  - homograph         (same headword, different POS/definition — guard against destructive merge)
 *  - spelling_variant  (US/UK, hyphen/space, accent variants)
 *  - inflection        (verb/noun inflections + irregular verbs)
 *  - morphology_pair   (plurals, gender pairs, comparatives/superlatives)
 *  - contraction_abbr  (contractions & abbreviations)
 *  - derivation        (adj/adv/noun/verb families)
 *  - antonym_prefix    (un-/im-/in-/dis- antonym families)
 *  - phrasal_verb      (phrasal verbs linked to base verb + inflected phrasals)
 *  - translation_match (distinct words sharing exact translation + POS)
 *  - root              (shared explicit root or strong stem)
 *  - infinitive_rename (standalone inflected form with no base entry in DB)
 *  - hygiene           (self-refs, duplicate array entries, asymmetric syn/ant back-links)
 *
 * Zero DOM coupling — fully unit-testable in Node.
 */
(function (root, factory) {
  const rules = (typeof root !== 'undefined' && root.MdbConsolidateRules)
    ? root.MdbConsolidateRules
    : (typeof require === 'function' ? require('./mdb-consolidate-rules.js') : null);
  const api = factory(rules);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbConsolidateEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (Rules) {
  'use strict';

  const ARRAY_FIELDS = Object.freeze([
    'definition', 'exampleSentence', 'otherForms', 'synonyms', 'antonyms',
    'hypernym', 'hyponym', 'collocations', 'falseFriends', 'commonMistakes', 'keywords'
  ]);
  const SHORT_ARRAY_FIELDS = new Set([
    'otherForms', 'synonyms', 'antonyms', 'hypernym', 'hyponym',
    'collocations', 'falseFriends', 'commonMistakes', 'keywords'
  ]);
  const TRANS_FIELDS = Object.freeze(['english', 'french', 'german', 'italian']);
  const TRANSIENT_KEYS = new Set(['_fi', '_ri', '_src', '_fKey', '_fSearch']);

  const CEFR_RANK = (Rules && Rules.CEFR_RANK) || { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

  const KIND_DEFAULT_ACTION = Object.freeze({
    duplicate: 'merge',
    homograph: 'disambiguate',
    spelling_variant: 'merge',
    inflection: 'merge',
    morphology_pair: 'merge',
    contraction_abbr: 'merge',
    derivation: 'connect',
    antonym_prefix: 'connect',
    phrasal_verb: 'connect',
    translation_match: 'skip',
    root: 'connect',
    infinitive_rename: 'rename',
    hygiene: 'clean',
    def_tense: 'fix_def'
  });

  function normStr(val) {
    return String(val == null ? '' : val).trim();
  }

  function normalizeWord(word) {
    return normStr(word)
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function stripDiacritics(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function simplifyPunct(str) {
    return normalizeWord(str).replace(/[-\s'.]+/g, '');
  }

  function toArray(val) {
    if (Array.isArray(val)) return val.map(normStr).filter(Boolean);
    if (typeof val === 'string' && val.trim()) {
      return val.split(/[,;\n]+/).map(normStr).filter(Boolean);
    }
    return [];
  }

  function dedupeStrings(arr) {
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const s = normStr(arr[i]);
      if (!s) continue;
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  function cloneVal(v) {
    if (Array.isArray(v)) return v.map(cloneVal);
    if (v && typeof v === 'object') {
      const out = {};
      Object.keys(v).forEach(function (k) { out[k] = cloneVal(v[k]); });
      return out;
    }
    return v;
  }

  function getPosFamily(pos) {
    const p = normalizeWord(pos);
    if (!p) return '';
    if (/\b(verb|v\.?|vb)\b/.test(p)) return 'verb';
    if (/\b(noun|n\.?|nm|nf|subst)\b/.test(p)) return 'noun';
    if (/\b(adj|adjective)\b/.test(p)) return 'adj';
    if (/\b(adv|adverb)\b/.test(p)) return 'adv';
    return p;
  }

  function defTokenSet(rec) {
    const text = (Array.isArray(rec && rec.definition) ? rec.definition.join(' ') : normStr(rec && rec.definition)).toLowerCase();
    const words = text.replace(/[^a-z0-9\u00c0-\u024f\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 4; });
    return new Set(words);
  }

  function hasConflictingMeaning(recA, recB) {
    const posA = getPosFamily(recA && recA.partOfSpeech);
    const posB = getPosFamily(recB && recB.partOfSpeech);
    if (posA && posB && posA !== posB) return true;
    const setA = defTokenSet(recA);
    const setB = defTokenSet(recB);
    if (setA.size >= 2 && setB.size >= 2) {
      let overlap = 0;
      setA.forEach(function (tok) { if (setB.has(tok)) overlap++; });
      const ratio = overlap / Math.min(setA.size, setB.size);
      if (ratio < 0.2) return true;
    }
    return false;
  }

  function countFilledFields(rec) {
    if (!rec || typeof rec !== 'object') return 0;
    let c = 0;
    Object.keys(rec).forEach(function (k) {
      if (TRANSIENT_KEYS.has(k) || k.startsWith('_')) return;
      const v = rec[k];
      if (Array.isArray(v) && v.length > 0) c++;
      else if (v !== undefined && v !== null && String(v).trim() !== '') c++;
    });
    return c;
  }

  function getLangCode(item, fallback) {
    const raw = (item && item.sourceLanguage) || (item && item.rec && item.rec.sourceLanguage) || fallback || 'en';
    return normalizeWord(raw).slice(0, 2) || 'en';
  }

  function computeRegularInflectionCandidates(norm, lang) {
    const out = [];
    if (!norm || norm.includes(' ') || norm.length < 4) return out;
    if (lang === 'en') {
      if (norm.endsWith('ied') && norm.length > 4) out.push(norm.slice(0, -3) + 'y');
      if (norm.endsWith('ies') && norm.length > 4) out.push(norm.slice(0, -3) + 'y');
      if (norm.endsWith('ing') && norm.length > 4) {
        const stem = norm.slice(0, -3);
        out.push(stem);
        out.push(stem + 'e');
        if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1])) {
          out.push(stem.slice(0, -1));
        }
      }
      if (norm.endsWith('ed') && norm.length > 3) {
        const stem = norm.slice(0, -2);
        out.push(stem);
        out.push(stem + 'e');
        if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1])) {
          out.push(stem.slice(0, -1));
        }
      }
      if (norm.endsWith('es') && norm.length > 4) {
        out.push(norm.slice(0, -2));
        out.push(norm.slice(0, -1));
      } else if (norm.endsWith('s') && !norm.endsWith('ss') && norm.length > 3) {
        out.push(norm.slice(0, -1));
      }
    } else if (lang === 'fr') {
      if (/(é|ée|és|ées)$/.test(norm) && norm.length > 3) {
        out.push(norm.replace(/(é|ée|és|ées)$/, 'er'));
      }
      if (norm.endsWith('ant') && norm.length > 4) {
        out.push(norm.slice(0, -3) + 'er');
        out.push(norm.slice(0, -3) + 're');
        out.push(norm.slice(0, -3) + 'ir');
      }
    } else if (lang === 'de') {
      if (norm.startsWith('ge') && norm.length > 5) {
        const inner = norm.slice(2);
        if (inner.endsWith('en')) out.push(inner);
        if (inner.endsWith('t')) out.push(inner.slice(0, -1) + 'en');
      }
      if (norm.endsWith('end') && norm.length > 4) {
        out.push(norm.slice(0, -3) + 'en');
      }
    } else if (lang === 'it') {
      if (norm.endsWith('ato') || norm.endsWith('ata') || norm.endsWith('ati') || norm.endsWith('ate')) {
        out.push(norm.slice(0, -3) + 'are');
      }
      if (norm.endsWith('ito') || norm.endsWith('ita') || norm.endsWith('iti') || norm.endsWith('ite')) {
        out.push(norm.slice(0, -3) + 'ire');
      }
      if (norm.endsWith('uto') || norm.endsWith('uta') || norm.endsWith('uti') || norm.endsWith('ute')) {
        out.push(norm.slice(0, -3) + 'ere');
      }
      if (norm.endsWith('ando')) out.push(norm.slice(0, -4) + 'are');
      if (norm.endsWith('endo')) {
        out.push(norm.slice(0, -4) + 'ere');
        out.push(norm.slice(0, -4) + 'ire');
      }
    }
    return dedupeStrings(out.filter(function (c) { return c.length >= 2 && c !== norm; }));
  }

  function computeComparativeCandidates(norm, lang) {
    const out = [];
    if (lang !== 'en' || norm.length < 5) return out;
    if (norm.endsWith('iest') && norm.length > 5) out.push(norm.slice(0, -4) + 'y');
    if (norm.endsWith('ier') && norm.length > 4) out.push(norm.slice(0, -3) + 'y');
    if (norm.endsWith('est') && norm.length > 4) {
      const s = norm.slice(0, -3);
      out.push(s);
      out.push(s + 'e');
      if (s.length >= 3 && s[s.length - 1] === s[s.length - 2]) out.push(s.slice(0, -1));
    }
    if (norm.endsWith('er') && norm.length > 4) {
      const s = norm.slice(0, -2);
      out.push(s);
      out.push(s + 'e');
      if (s.length >= 3 && s[s.length - 1] === s[s.length - 2]) out.push(s.slice(0, -1));
    }
    return dedupeStrings(out.filter(function (c) { return c.length >= 2 && c !== norm; }));
  }

  function computeStem(word) {
    let w = normalizeWord(word).replace(/[^a-z0-9\u00c0-\u024f-]/g, '');
    if (w.length < 4) return w;
    const suffixes = [
      'ingly', 'edly', 'ation', 'ition', 'ments', 'ment', 'ness', 'ables', 'ible',
      'able', 'less', 'fully', 'ful', 'ings', 'ing', 'ied', 'ies', 'ed', 'es',
      'ly', 'ers', 'er', 'ors', 'or', 's'
    ];
    for (let i = 0; i < suffixes.length; i++) {
      const suf = suffixes[i];
      if (w.length - suf.length >= 4 && w.endsWith(suf)) {
        w = w.slice(0, w.length - suf.length);
        if (w.length >= 4 && w[w.length - 1] === w[w.length - 2] && !/[aeiou]/.test(w[w.length - 1])) {
          w = w.slice(0, -1);
        }
        break;
      }
    }
    return w;
  }

  function pickDefaultPrimaryIndex(items, preferredBaseWord) {
    if (!items.length) return 0;
    const prefNorm = normalizeWord(preferredBaseWord || '');
    if (prefNorm) {
      const exactIdx = items.findIndex(function (it) { return normalizeWord(it.word || (it.rec && it.rec.word)) === prefNorm; });
      if (exactIdx !== -1) return exactIdx;
    }
    let bestIdx = 0;
    let bestLen = Infinity;
    let bestScore = -1;
    items.forEach(function (it, idx) {
      const wLen = normalizeWord(it.word || (it.rec && it.rec.word)).length || 999;
      const score = countFilledFields(it.rec);
      if (wLen < bestLen || (wLen === bestLen && score > bestScore)) {
        bestIdx = idx;
        bestLen = wLen;
        bestScore = score;
      }
    });
    return bestIdx;
  }

  function computeClusterMeta(items) {
    const fileSet = new Set();
    const levelSet = new Set();
    const ipaSet = new Set();
    const picSet = new Set();
    const themes = [];
    const keywords = [];
    items.forEach(function (it) {
      if (it.fileName) fileSet.add(it.fileName);
      const r = it.rec || {};
      if (normStr(r.level)) levelSet.add(normStr(r.level).toUpperCase());
      if (normStr(r.ipa)) ipaSet.add(normStr(r.ipa));
      if (normStr(r.picture)) picSet.add(normStr(r.picture));
      themes.push.apply(themes, toArray(r.theme));
      keywords.push.apply(keywords, toArray(r.keywords));
    });
    return {
      isCrossFile: fileSet.size > 1,
      fileNames: Array.from(fileSet),
      levels: Array.from(levelSet).sort(function (a, b) { return (CEFR_RANK[a] || 99) - (CEFR_RANK[b] || 99); }),
      ipaCandidates: Array.from(ipaSet),
      pictureCandidates: Array.from(picSet),
      themeUnion: dedupeStrings(themes),
      keywordUnion: dedupeStrings(keywords)
    };
  }

  function makeItemRef(raw, idx) {
    const rec = raw.rec || raw;
    const word = normStr(raw.word !== undefined ? raw.word : rec.word);
    return {
      key: (raw.fi !== undefined ? raw.fi : 0) + ':' + (raw.ri !== undefined ? raw.ri : idx),
      fi: raw.fi !== undefined ? raw.fi : 0,
      ri: raw.ri !== undefined ? raw.ri : idx,
      fileName: raw.fileName || '',
      rec: rec,
      word: word,
      norm: normalizeWord(word),
      pos: normStr(rec.partOfSpeech),
      sourceLanguage: getLangCode(raw, 'en')
    };
  }

  function buildCluster(id, kind, items, opts) {
    const options = opts || {};
    const primaryIndex = typeof options.primaryIndex === 'number'
      ? options.primaryIndex
      : pickDefaultPrimaryIndex(items, options.suggestedPrimaryWord);
    const primaryItem = items[primaryIndex] || items[0];
    const suggestedPrimaryWord = options.suggestedPrimaryWord || (primaryItem ? primaryItem.word : '');
    const suggestedRoot = options.suggestedRoot !== undefined
      ? options.suggestedRoot
      : (primaryItem ? (normStr(primaryItem.rec.root) || primaryItem.word) : '');
    const action = options.recommendedAction || KIND_DEFAULT_ACTION[kind] || 'skip';
    const meta = computeClusterMeta(items);
    return {
      id: id,
      kind: kind,
      source: options.source || 'offline',
      confidence: options.confidence || 'high',
      recommendedAction: action,
      selectedAction: action,
      primaryIndex: primaryIndex,
      suggestedPrimaryWord: suggestedPrimaryWord,
      suggestedRoot: suggestedRoot,
      targetInfinitive: options.targetInfinitive || suggestedPrimaryWord,
      senseSuggestions: options.senseSuggestions || [],
      crossLinkAntonyms: Boolean(options.crossLinkAntonyms || kind === 'antonym_prefix'),
      reason: options.reason || '',
      hygieneOps: options.hygieneOps || null,
      currentDefinition: options.currentDefinition || '',
      suggestedDefinition: options.suggestedDefinition || '',
      ownerFi: options.ownerFi !== undefined ? options.ownerFi : (primaryItem ? primaryItem.fi : 0),
      levelStrategy: 'primary',
      items: items,
      meta: meta
    };
  }

  function itemPairKey(a, b) {
    return a.key < b.key ? (a.key + '|' + b.key) : (b.key + '|' + a.key);
  }

  /**
   * Scan wordbank items and produce categorized consolidation clusters.
   */
  function scanOfflineClusters(rawItems, options) {
    const opts = options || {};
    const defaultLang = normalizeWord(opts.sourceLanguage || 'en').slice(0, 2) || 'en';
    const items = [];
    (rawItems || []).forEach(function (r, idx) {
      if (!r) return;
      const it = makeItemRef(r, idx);
      if (!it.word) return;
      if (!r.sourceLanguage && !(r.rec && r.rec.sourceLanguage)) it.sourceLanguage = defaultLang;
      items.push(it);
    });

    const clusters = [];
    const groupedPairs = new Set();
    const byNorm = new Map();
    const bySimple = new Map();
    const byAscii = new Map();
    const byTransPos = new Map();
    const byRoot = new Map();
    const byStem = new Map();
    const recordMapByWord = new Map();

    items.forEach(function (it) {
      if (!byNorm.has(it.norm)) byNorm.set(it.norm, []);
      byNorm.get(it.norm).push(it);

      if (!recordMapByWord.has(it.norm)) recordMapByWord.set(it.norm, it);

      const simp = simplifyPunct(it.word);
      if (simp.length >= 2) {
        if (!bySimple.has(simp)) bySimple.set(simp, []);
        bySimple.get(simp).push(it);
      }

      const ascii = stripDiacritics(it.norm);
      if (ascii !== it.norm || items.some(function () { return true; })) {
        if (!byAscii.has(ascii)) byAscii.set(ascii, []);
        byAscii.get(ascii).push(it);
      }

      const expRoot = normalizeWord(it.rec.root || '');
      if (expRoot) {
        if (!byRoot.has(expRoot)) byRoot.set(expRoot, []);
        byRoot.get(expRoot).push(it);
      }

      const stem = computeStem(it.word);
      if (stem.length >= 4 && !it.norm.includes(' ')) {
        if (!byStem.has(stem)) byStem.set(stem, []);
        byStem.get(stem).push(it);
      }

      const posFam = getPosFamily(it.pos) || '_';
      TRANS_FIELDS.forEach(function (tf) {
        const tv = normalizeWord(it.rec[tf] || '');
        if (tv && tv.length >= 2) {
          const tk = tf + ':' + posFam + ':' + tv;
          if (!byTransPos.has(tk)) byTransPos.set(tk, []);
          byTransPos.get(tk).push(it);
        }
      });
    });

    function markPairs(groupItems) {
      for (let i = 0; i < groupItems.length; i++) {
        for (let j = i + 1; j < groupItems.length; j++) {
          groupedPairs.add(itemPairKey(groupItems[i], groupItems[j]));
        }
      }
    }

    function hasAnyPairGrouped(groupItems) {
      for (let i = 0; i < groupItems.length; i++) {
        for (let j = i + 1; j < groupItems.length; j++) {
          if (groupedPairs.has(itemPairKey(groupItems[i], groupItems[j]))) return true;
        }
      }
      return false;
    }

    // 1. Exact / case duplicates vs Homographs (polysemy guard)
    byNorm.forEach(function (group, norm) {
      if (group.length < 2) return;
      let conflict = false;
      for (let i = 0; i < group.length && !conflict; i++) {
        for (let j = i + 1; j < group.length; j++) {
          if (hasConflictingMeaning(group[i].rec, group[j].rec)) {
            conflict = true;
            break;
          }
        }
      }
      markPairs(group);
      if (conflict) {
        clusters.push(buildCluster('homograph:' + norm, 'homograph', group, {
          recommendedAction: 'disambiguate',
          reason: 'Same headword with different part of speech or meaning — do not merge; add sense labels instead.',
          senseSuggestions: group.map(function (it) { return normStr(it.rec.sense) || getPosFamily(it.pos) || ''; })
        }));
      } else {
        clusters.push(buildCluster('dup:' + norm, 'duplicate', group, {
          recommendedAction: 'merge',
          reason: 'Duplicate headword "' + group[0].word + '".'
        }));
      }
    });

    // 2. Spelling variants (US/UK, hyphen/space, diacritics)
    if (Rules && Rules.US_UK_MAP) {
      const seenVariantSet = new Set();
      items.forEach(function (it) {
        const alt = Rules.US_UK_MAP[it.norm];
        if (!alt) return;
        const altItems = byNorm.get(alt);
        if (!altItems || !altItems.length) return;
        const key = it.norm < alt ? (it.norm + '|' + alt) : (alt + '|' + it.norm);
        if (seenVariantSet.has(key)) return;
        seenVariantSet.add(key);
        const group = [it].concat(altItems);
        if (hasAnyPairGrouped(group)) return;
        markPairs(group);
        clusters.push(buildCluster('var:usuk:' + key, 'spelling_variant', group, {
          recommendedAction: 'merge',
          reason: 'US/UK spelling variant pair.'
        }));
      });
    }
    bySimple.forEach(function (group, simp) {
      if (group.length < 2) return;
      const norms = new Set(group.map(function (g) { return g.norm; }));
      if (norms.size < 2 || hasAnyPairGrouped(group)) return;
      markPairs(group);
      clusters.push(buildCluster('var:punct:' + simp, 'spelling_variant', group, {
        recommendedAction: 'merge',
        reason: 'Hyphenation or spacing spelling variant.'
      }));
    });
    byAscii.forEach(function (group, ascii) {
      if (group.length < 2) return;
      const norms = new Set(group.map(function (g) { return g.norm; }));
      if (norms.size < 2 || hasAnyPairGrouped(group)) return;
      markPairs(group);
      clusters.push(buildCluster('var:accent:' + ascii, 'spelling_variant', group, {
        recommendedAction: 'merge',
        reason: 'Accent or diacritic spelling variant.'
      }));
    });

    // 3. Contractions & abbreviations
    if (Rules && Rules.CONTRACTION_MAP) {
      items.forEach(function (it) {
        const full = Rules.CONTRACTION_MAP[it.norm];
        if (!full) return;
        const fullItems = byNorm.get(full);
        if (!fullItems || !fullItems.length) return;
        const group = fullItems.concat([it]);
        if (hasAnyPairGrouped(group)) return;
        markPairs(group);
        clusters.push(buildCluster('contr:' + full + '|' + it.norm, 'contraction_abbr', group, {
          recommendedAction: 'merge',
          suggestedPrimaryWord: fullItems[0].word,
          suggestedRoot: fullItems[0].word,
          reason: 'Contraction or abbreviation of "' + fullItems[0].word + '".'
        }));
      });
    }

    // 4. Irregular & regular verb inflections
    const inflectionBuckets = new Map();
    const morphBuckets = new Map();
    items.forEach(function (it) {
      if (!Rules) return;
      const irrV = Rules.getIrregularVerbBase(it.norm, it.sourceLanguage);
      if (irrV && byNorm.has(irrV)) {
        const k = it.sourceLanguage + ':' + irrV;
        if (!inflectionBuckets.has(k)) inflectionBuckets.set(k, new Map());
        byNorm.get(irrV).forEach(function (b) { inflectionBuckets.get(k).set(b.key, b); });
        inflectionBuckets.get(k).set(it.key, it);
      }
      const irrM = Rules.getIrregularMorphBase(it.norm, it.sourceLanguage);
      if (irrM && byNorm.has(irrM)) {
        const k = it.sourceLanguage + ':' + irrM;
        if (!morphBuckets.has(k)) morphBuckets.set(k, new Map());
        byNorm.get(irrM).forEach(function (b) { morphBuckets.get(k).set(b.key, b); });
        morphBuckets.get(k).set(it.key, it);
      }
      const regCands = computeRegularInflectionCandidates(it.norm, it.sourceLanguage);
      for (let i = 0; i < regCands.length; i++) {
        const cand = regCands[i];
        if (!byNorm.has(cand)) continue;
        const k = it.sourceLanguage + ':' + cand;
        if (!inflectionBuckets.has(k)) inflectionBuckets.set(k, new Map());
        byNorm.get(cand).forEach(function (b) { inflectionBuckets.get(k).set(b.key, b); });
        inflectionBuckets.get(k).set(it.key, it);
        break;
      }
      const compCands = computeComparativeCandidates(it.norm, it.sourceLanguage);
      for (let i = 0; i < compCands.length; i++) {
        const cand = compCands[i];
        if (!byNorm.has(cand)) continue;
        const posFam = getPosFamily(byNorm.get(cand)[0].pos);
        if (posFam && posFam !== 'adj' && posFam !== 'adv') continue;
        const k = it.sourceLanguage + ':comp:' + cand;
        if (!morphBuckets.has(k)) morphBuckets.set(k, new Map());
        byNorm.get(cand).forEach(function (b) { morphBuckets.get(k).set(b.key, b); });
        morphBuckets.get(k).set(it.key, it);
        break;
      }
    });

    // Gender suffix pairs (FR/IT/DE/ES)
    if (Rules && Rules.GENDER_SUFFIX_PAIRS) {
      items.forEach(function (it) {
        const pairs = Rules.GENDER_SUFFIX_PAIRS[it.sourceLanguage];
        if (!pairs || it.norm.length < 4 || it.norm.includes(' ')) return;
        for (let i = 0; i < pairs.length; i++) {
          const fem = pairs[i][0];
          const masc = pairs[i][1];
          if (!fem || !it.norm.endsWith(fem)) continue;
          const base = it.norm.slice(0, it.norm.length - fem.length) + masc;
          if (base.length < 3 || base === it.norm || !byNorm.has(base)) continue;
          const posA = getPosFamily(it.pos);
          const posB = getPosFamily(byNorm.get(base)[0].pos);
          if (posA && posB && posA !== posB) continue;
          const k = it.sourceLanguage + ':gen:' + base;
          if (!morphBuckets.has(k)) morphBuckets.set(k, new Map());
          byNorm.get(base).forEach(function (b) { morphBuckets.get(k).set(b.key, b); });
          morphBuckets.get(k).set(it.key, it);
          break;
        }
      });
    }

    inflectionBuckets.forEach(function (map, k) {
      const group = Array.from(map.values());
      if (group.length < 2 || hasAnyPairGrouped(group)) return;
      const baseWord = k.split(':')[1];
      markPairs(group);
      clusters.push(buildCluster('infl:' + k, 'inflection', group, {
        recommendedAction: 'merge',
        suggestedPrimaryWord: baseWord,
        suggestedRoot: baseWord,
        reason: 'Inflected forms share base word "' + baseWord + '".'
      }));
    });

    morphBuckets.forEach(function (map, k) {
      const group = Array.from(map.values());
      if (group.length < 2 || hasAnyPairGrouped(group)) return;
      const parts = k.split(':');
      const baseWord = parts[parts.length - 1];
      markPairs(group);
      clusters.push(buildCluster('morph:' + k, 'morphology_pair', group, {
        recommendedAction: 'merge',
        suggestedPrimaryWord: baseWord,
        suggestedRoot: baseWord,
        reason: 'Plural, gender, or comparative forms share base "' + baseWord + '".'
      }));
    });

    // 5. Prefixed antonym families (NEVER auto-merge — Connect + cross-link antonyms)
    if (Rules && Rules.NEGATION_PREFIXES) {
      items.forEach(function (it) {
        const prefixes = Rules.NEGATION_PREFIXES[it.sourceLanguage] || Rules.NEGATION_PREFIXES.en;
        if (!prefixes || it.norm.includes(' ') || it.norm.length < 5) return;
        for (let i = 0; i < prefixes.length; i++) {
          const pref = prefixes[i];
          if (!it.norm.startsWith(pref)) continue;
          const base = it.norm.slice(pref.length);
          if (base.length < 3 || !byNorm.has(base)) continue;
          const group = byNorm.get(base).concat([it]);
          if (hasAnyPairGrouped(group)) continue;
          markPairs(group);
          clusters.push(buildCluster('ant:' + base + '|' + it.norm, 'antonym_prefix', group, {
            recommendedAction: 'connect',
            suggestedPrimaryWord: byNorm.get(base)[0].word,
            suggestedRoot: byNorm.get(base)[0].word,
            crossLinkAntonyms: true,
            reason: 'Prefixed negation pair ("' + pref + '-"). Keep separate and link as antonyms.'
          }));
          break;
        }
      });
    }

    // 6. Derivational families (adj<->adv, adj<->noun, verb<->noun)
    if (Rules && Rules.DERIVATION_SUFFIXES) {
      const derivBuckets = new Map();
      items.forEach(function (it) {
        const list = Rules.DERIVATION_SUFFIXES[it.sourceLanguage];
        if (!list || it.norm.includes(' ') || it.norm.length < 5) return;
        for (let i = 0; i < list.length; i++) {
          const rule = list[i];
          if (!it.norm.endsWith(rule.suf)) continue;
          const base = it.norm.slice(0, it.norm.length - rule.suf.length) + rule.replace;
          if (base.length < rule.minBase || base === it.norm || !byNorm.has(base)) continue;
          const k = it.sourceLanguage + ':' + base;
          if (!derivBuckets.has(k)) derivBuckets.set(k, new Map());
          byNorm.get(base).forEach(function (b) { derivBuckets.get(k).set(b.key, b); });
          derivBuckets.get(k).set(it.key, it);
          break;
        }
      });
      derivBuckets.forEach(function (map, k) {
        const group = Array.from(map.values());
        if (group.length < 2 || hasAnyPairGrouped(group)) return;
        const baseWord = k.split(':')[1];
        markPairs(group);
        clusters.push(buildCluster('deriv:' + k, 'derivation', group, {
          recommendedAction: 'connect',
          suggestedPrimaryWord: baseWord,
          suggestedRoot: baseWord,
          reason: 'Derived word family sharing base "' + baseWord + '" (e.g. adjective/adverb/noun).'
        }));
      });
    }

    // 7. Phrasal verbs linked to base verb
    if (Rules && Rules.PHRASAL_PARTICLES) {
      const particleSet = new Set(Rules.PHRASAL_PARTICLES);
      items.forEach(function (it) {
        const parts = it.norm.split(' ');
        if (parts.length !== 2) return;
        const verbPart = parts[0];
        const particle = parts[1];
        if (!particleSet.has(particle)) return;
        const baseVerb = (Rules.getIrregularVerbBase(verbPart, it.sourceLanguage) || verbPart);
        const baseItems = byNorm.get(baseVerb);
        if (!baseItems || !baseItems.length) return;
        const group = baseItems.concat([it]);
        if (hasAnyPairGrouped(group)) return;
        markPairs(group);
        clusters.push(buildCluster('phrasal:' + baseVerb + '|' + it.norm, 'phrasal_verb', group, {
          recommendedAction: 'connect',
          suggestedPrimaryWord: baseItems[0].word,
          suggestedRoot: baseItems[0].word,
          reason: 'Phrasal verb "' + it.word + '" built from "' + baseItems[0].word + '".'
        }));
      });
    }

    // 8. Explicit root families & remaining morphological stems
    byRoot.forEach(function (group, rootKey) {
      if (group.length < 2 || hasAnyPairGrouped(group)) return;
      markPairs(group);
      clusters.push(buildCluster('root:' + rootKey, 'root', group, {
        recommendedAction: 'connect',
        suggestedRoot: rootKey,
        reason: 'Entries share explicit root "' + rootKey + '".'
      }));
    });
    byStem.forEach(function (group, stem) {
      if (group.length < 2 || hasAnyPairGrouped(group)) return;
      markPairs(group);
      clusters.push(buildCluster('stem:' + stem, 'root', group, {
        recommendedAction: 'connect',
        confidence: 'medium',
        reason: 'Entries share morphological stem "' + stem + '".'
      }));
    });

    // 9. Translation-match suspects (same translation + same POS)
    byTransPos.forEach(function (group, tk) {
      if (group.length < 2 || hasAnyPairGrouped(group)) return;
      const norms = new Set(group.map(function (g) { return g.norm; }));
      if (norms.size < 2) return;
      const transVal = tk.split(':').slice(2).join(':');
      clusters.push(buildCluster('trans:' + tk, 'translation_match', group, {
        recommendedAction: 'skip',
        confidence: 'medium',
        reason: 'Different words share identical translation "' + transVal + '".'
      }));
    });

    // 10. Standalone irregular verb infinitive detection (offline bonus)
    if (Rules) {
      items.forEach(function (it) {
        if (it.norm.includes(' ')) return;
        const posFam = getPosFamily(it.pos);
        if (posFam && posFam !== 'verb') return;
        const base = Rules.getIrregularVerbBase(it.norm, it.sourceLanguage);
        if (base && base !== it.norm && !byNorm.has(base)) {
          clusters.push(buildCluster('inf:' + it.key, 'infinitive_rename', [it], {
            recommendedAction: 'rename',
            suggestedPrimaryWord: base,
            suggestedRoot: base,
            targetInfinitive: base,
            reason: 'Irregular verb form "' + it.word + '" → infinitive "' + base + '".'
          }));
        }
      });
    }

    // 11. Hygiene: self-references, duplicate arrays, asymmetric syn/ant back-links
    if (opts.includeHygiene !== false) {
      items.forEach(function (it) {
        const ops = inspectHygiene(it, recordMapByWord);
        if (ops.hasIssues) {
          clusters.push(buildCluster('hyg:' + it.key, 'hygiene', [it], {
            recommendedAction: 'clean',
            hygieneOps: ops,
            reason: ops.summary
          }));
        }
      });
    }

    // 12. Definition verb tense check (verbs should use infinitive / base form in definition)
    if (opts.includeDefTense !== false) {
      items.forEach(function (it) {
        const issue = inspectDefinitionTense(it);
        if (issue) {
          clusters.push(buildCluster('deftense:' + it.key, 'def_tense', [it], {
            recommendedAction: 'fix_def',
            suggestedDefinition: issue.suggestedDefinition,
            currentDefinition: issue.currentDefinition,
            reason: issue.reason
          }));
        }
      });
    }

    return clusters;
  }

  function inspectDefinitionTense(item) {
    const rec = item.rec || {};
    const posFam = getPosFamily(rec.partOfSpeech || item.pos);
    if (posFam && posFam !== 'verb') return null;

    const rawDef = Array.isArray(rec.definition) ? normStr(rec.definition[0]) : normStr(rec.definition);
    if (!rawDef || rawDef.length < 4) return null;

    const lang = item.sourceLanguage || 'en';
    const defLower = rawDef.toLowerCase();

    // Case A (EN): "to <inflected verb>" e.g. "to walked", "to running", "to went"
    if (lang === 'en') {
      const toMatch = rawDef.match(/^(\s*to\s+)([a-z]+)\b([\s\S]*)$/i);
      if (toMatch) {
        const verbTok = toMatch[2];
        const verbLower = verbTok.toLowerCase();
        let base = Rules ? Rules.getIrregularVerbBase(verbLower, 'en') : '';
        if (!base && verbLower.length > 4) {
          if (verbLower.endsWith('ied')) base = verbLower.slice(0, -3) + 'y';
          else if (verbLower.endsWith('ing')) {
            const stem = verbLower.slice(0, -3);
            base = (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1]))
              ? stem.slice(0, -1)
              : stem;
          } else if (verbLower.endsWith('ed') && !['bed', 'red', 'fed', 'led', 'wed'].includes(verbLower)) {
            const stem = verbLower.slice(0, -2);
            base = (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1]))
              ? stem.slice(0, -1)
              : stem;
          }
        }
        if (base && base !== verbLower) {
          const suggested = toMatch[1] + base + toMatch[3];
          return {
            currentDefinition: rawDef,
            suggestedDefinition: suggested,
            reason: 'Definition uses inflected verb "to ' + verbTok + '" instead of bare infinitive "to ' + base + '".'
          };
        }
      }
    }

    // Case B: Meta-tense label left on a base verb entry (e.g., "past tense of go", "participe passé de aller")
    const metaMatch = (lang === 'en' && defLower.match(/^(?:past tense|past participle|present participle|gerund|third[- ]person singular|-ing form|simple past)\s+of\b/))
      || (lang === 'fr' && defLower.match(/^(?:participe pass[ée]|participe pr[ée]sent|pass[ée] simple|imparfait|g[ée]rondif)\s+(?:de|d')\b/))
      || (lang === 'de' && defLower.match(/^(?:partizip|pr[äa]teritum|konjunktiv)\s+(?:von|zu)\b/))
      || (lang === 'it' && defLower.match(/^(?:participio passato|gerundio|passato remoto)\s+di\b/));
    if (metaMatch && posFam === 'verb') {
      const isIrregForm = Rules && Rules.getIrregularVerbBase(item.norm, lang);
      if (!isIrregForm) {
        return {
          currentDefinition: rawDef,
          suggestedDefinition: rawDef,
          reason: 'Definition describes an inflected tense form ("' + metaMatch[0] + '...") — verify it matches the base verb headword "' + item.word + '".'
        };
      }
    }

    // Case C (EN): Verb entry definition opens directly with an -ing / past-tense form instead of "to ..."
    if (posFam === 'verb' && lang === 'en' && !/^to\s+/i.test(rawDef)) {
      const firstWordMatch = rawDef.match(/^([A-Za-z]+)\b([\s\S]*)$/);
      if (firstWordMatch) {
        const fw = firstWordMatch[1].toLowerCase();
        const irrBase = Rules ? Rules.getIrregularVerbBase(fw, 'en') : '';
        if (irrBase && irrBase !== fw) {
          return {
            currentDefinition: rawDef,
            suggestedDefinition: 'to ' + irrBase + firstWordMatch[2],
            reason: 'Verb definition starts with conjugated/past form "' + firstWordMatch[1] + '" instead of infinitive "to ' + irrBase + '".'
          };
        }
        if (fw.endsWith('ing') && fw.length > 5 && !['thing', 'being', 'during', 'using', 'bring', 'sing', 'ring', 'sting', 'cling'].includes(fw)) {
          const stem = fw.slice(0, -3);
          const guessBase = (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeiou]/.test(stem[stem.length - 1]))
            ? stem.slice(0, -1)
            : stem;
          return {
            currentDefinition: rawDef,
            suggestedDefinition: 'to ' + guessBase + firstWordMatch[2],
            reason: 'Verb definition starts with gerund "' + firstWordMatch[1] + '" — consider infinitive phrasing ("to ' + guessBase + '...").'
          };
        }
      }
    }

    return null;
  }

  function applyDefinitionTenseFix(rec, newDef) {
    const out = cloneVal(rec || {});
    const clean = normStr(newDef);
    if (!clean) return out;
    if (Array.isArray(out.definition)) {
      const arr = out.definition.slice();
      arr[0] = clean;
      out.definition = arr;
    } else {
      out.definition = [clean];
    }
    return out;
  }

  function inspectHygiene(item, recordMapByWord) {
    const rec = item.rec || {};
    const selfNorm = normalizeWord(rec.word);
    const removeSelf = [];
    const dedupFields = [];
    const backLinks = [];

    SHORT_ARRAY_FIELDS.forEach(function (field) {
      if (!Array.isArray(rec[field]) || !rec[field].length) return;
      const seen = new Set();
      let hasDup = false;
      rec[field].forEach(function (val) {
        const s = normStr(val);
        if (!s) { hasDup = true; return; }
        const k = s.toLowerCase();
        if ((field === 'otherForms' || field === 'synonyms' || field === 'antonyms') && k === selfNorm) {
          removeSelf.push(field + ':' + s);
          return;
        }
        if (seen.has(k)) hasDup = true;
        seen.add(k);
      });
      if (hasDup) dedupFields.push(field);
    });

    if (recordMapByWord) {
      ['synonyms', 'antonyms'].forEach(function (field) {
        toArray(rec[field]).forEach(function (targetWord) {
          const targetItem = recordMapByWord.get(normalizeWord(targetWord));
          if (!targetItem || targetItem.key === item.key) return;
          const backArr = toArray(targetItem.rec[field]).map(function (w) { return w.toLowerCase(); });
          if (!backArr.includes(selfNorm)) {
            backLinks.push({ field: field, targetKey: targetItem.key, targetWord: targetItem.word, addWord: item.word });
          }
        });
      });
    }

    const parts = [];
    if (removeSelf.length) parts.push('remove ' + removeSelf.length + ' self-ref(s)');
    if (dedupFields.length) parts.push('dedupe ' + dedupFields.join(', '));
    if (backLinks.length) parts.push('add ' + backLinks.length + ' back-link(s)');
    return {
      hasIssues: parts.length > 0,
      removeSelf: removeSelf,
      dedupFields: dedupFields,
      backLinks: backLinks,
      summary: parts.length ? ('Hygiene: ' + parts.join(' · ')) : ''
    };
  }

  /**
   * Merge offline clusters with AI-suggested clusters, promoting any AI rename
   * whose target base word already exists into an inflection Merge cluster.
   */
  function mergeClusterLists(offlineClusters, aiClusters, allItems) {
    const out = (offlineClusters || []).slice();
    const byNorm = new Map();
    (allItems || []).forEach(function (r, idx) {
      const it = makeItemRef(r, idx);
      if (!it.norm) return;
      if (!byNorm.has(it.norm)) byNorm.set(it.norm, []);
      byNorm.get(it.norm).push(it);
    });

    const existingKeys = new Set(out.map(function (c) {
      return c.kind + ':' + c.items.map(function (it) { return it.key; }).sort().join(',');
    }));

    (aiClusters || []).forEach(function (ac) {
      if (!ac || !Array.isArray(ac.items) || !ac.items.length) return;
      if (ac.kind === 'infinitive_rename' && ac.items.length === 1 && ac.targetInfinitive) {
        const targetNorm = normalizeWord(ac.targetInfinitive);
        const existingBase = byNorm.get(targetNorm);
        if (existingBase && existingBase.length && existingBase[0].key !== ac.items[0].key) {
          const mergedItems = existingBase.concat(ac.items);
          const deduped = [];
          const seen = new Set();
          mergedItems.forEach(function (it) {
            if (!seen.has(it.key)) { seen.add(it.key); deduped.push(it); }
          });
          const key = 'inflection:' + deduped.map(function (it) { return it.key; }).sort().join(',');
          if (!existingKeys.has(key)) {
            existingKeys.add(key);
            out.push(buildCluster('ai:infl:' + targetNorm + ':' + ac.items[0].key, 'inflection', deduped, {
              source: 'hybrid',
              recommendedAction: 'merge',
              suggestedPrimaryWord: existingBase[0].word,
              suggestedRoot: existingBase[0].word,
              reason: '[AI] Base infinitive "' + existingBase[0].word + '" already exists — merge "' + ac.items[0].word + '" into it.'
            }));
          }
          return;
        }
      }
      const k = ac.kind + ':' + ac.items.map(function (it) { return it.key; }).sort().join(',');
      if (!existingKeys.has(k)) {
        existingKeys.add(k);
        out.push(ac);
      }
    });

    return out;
  }

  /**
   * Pure mutator: merge cluster items into primary record.
   * Returns { mergedRecord, targetFi, targetRi, deleteTargets }.
   */
  function mergeClusterRecords(items, primaryIndex, opts) {
    const options = opts || {};
    const preserveOtherForms = options.preserveOtherForms !== false;
    const autoSetRoot = options.autoSetRoot !== false;
    const pIdx = Math.max(0, Math.min(items.length - 1, Number(primaryIndex) || 0));
    const primary = items[pIdx];
    const base = cloneVal(primary.rec || {});
    TRANSIENT_KEYS.forEach(function (k) { delete base[k]; });

    const primaryWord = normStr(base.word || primary.word);
    const primaryNorm = normalizeWord(primaryWord);

    ARRAY_FIELDS.forEach(function (field) {
      const combined = [];
      items.forEach(function (it) {
        combined.push.apply(combined, toArray(it.rec && it.rec[field]));
      });
      if (field === 'otherForms' && preserveOtherForms) {
        items.forEach(function (it, idx) {
          if (idx === pIdx) return;
          const w = normStr(it.rec && it.rec.word || it.word);
          if (w && normalizeWord(w) !== primaryNorm) combined.push(w);
        });
      }
      const cleaned = dedupeStrings(combined).filter(function (v) {
        if ((field === 'otherForms' || field === 'synonyms' || field === 'antonyms') && primaryWord) {
          return normalizeWord(v) !== primaryNorm;
        }
        return true;
      });
      if (cleaned.length) base[field] = cleaned;
      else delete base[field];
    });

    // Carry over missing scalar fields from secondary records
    items.forEach(function (it, idx) {
      if (idx === pIdx) return;
      const r = it.rec || {};
      Object.keys(r).forEach(function (k) {
        if (TRANSIENT_KEYS.has(k) || k.startsWith('_') || ARRAY_FIELDS.includes(k)) return;
        const cur = base[k];
        if ((cur === undefined || cur === null || String(cur).trim() === '') && r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '') {
          base[k] = cloneVal(r[k]);
        }
      });
    });

    // Theme reconciliation (comma-separated string)
    const allThemes = [];
    items.forEach(function (it) { allThemes.push.apply(allThemes, toArray(it.rec && it.rec.theme)); });
    const mergedThemes = dedupeStrings(allThemes);
    if (mergedThemes.length) base.theme = mergedThemes.join(', ');

    // Level strategy
    if (options.levelStrategy === 'lowest' || options.levelStrategy === 'highest') {
      const levels = items.map(function (it) { return normStr(it.rec && it.rec.level).toUpperCase(); }).filter(function (l) { return CEFR_RANK[l]; });
      if (levels.length) {
        levels.sort(function (a, b) {
          return options.levelStrategy === 'lowest' ? (CEFR_RANK[a] - CEFR_RANK[b]) : (CEFR_RANK[b] - CEFR_RANK[a]);
        });
        base.level = levels[0];
      }
    }

    // Root preservation
    if (options.rootVal !== undefined && normStr(options.rootVal)) {
      base.root = normStr(options.rootVal);
    } else if (autoSetRoot && !normStr(base.root) && primaryWord) {
      base.root = primaryWord;
    }

    const deleteTargets = [];
    items.forEach(function (it, idx) {
      if (idx !== pIdx) deleteTargets.push({ fi: it.fi, ri: it.ri });
    });

    return {
      mergedRecord: base,
      targetFi: primary.fi,
      targetRi: primary.ri,
      deleteTargets: deleteTargets
    };
  }

  /**
   * Pure mutator: connect items as a family (shared root + cross-linked otherForms + optional antonyms).
   */
  function connectClusterRecords(items, rootVal, opts) {
    const options = opts || {};
    const crossLinkOtherForms = options.crossLinkOtherForms !== false;
    const crossLinkAntonyms = Boolean(options.crossLinkAntonyms);
    const allWords = dedupeStrings(items.map(function (it) { return normStr(it.rec && it.rec.word || it.word); }));
    const updates = [];

    items.forEach(function (it) {
      const rec = cloneVal(it.rec || {});
      const ownNorm = normalizeWord(rec.word || it.word);
      if (normStr(rootVal)) rec.root = normStr(rootVal);
      const siblings = allWords.filter(function (w) { return normalizeWord(w) !== ownNorm; });
      if (crossLinkOtherForms && siblings.length) {
        rec.otherForms = dedupeStrings(toArray(rec.otherForms).concat(siblings));
      }
      if (crossLinkAntonyms && siblings.length) {
        rec.antonyms = dedupeStrings(toArray(rec.antonyms).concat(siblings));
      }
      updates.push({ fi: it.fi, ri: it.ri, record: rec });
    });
    return updates;
  }

  /**
   * Pure mutator: rename headword to infinitive and archive old form in otherForms.
   */
  function renameRecordToInfinitive(rec, newWord, opts) {
    const options = opts || {};
    const preserveOtherForms = options.preserveOtherForms !== false;
    const autoSetRoot = options.autoSetRoot !== false;
    const out = cloneVal(rec || {});
    const oldWord = normStr(out.word);
    const cleanNew = normStr(newWord);
    if (!cleanNew) return out;
    out.word = cleanNew;
    if (preserveOtherForms && oldWord && normalizeWord(oldWord) !== normalizeWord(cleanNew)) {
      out.otherForms = dedupeStrings(toArray(out.otherForms).concat([oldWord]))
        .filter(function (v) { return normalizeWord(v) !== normalizeWord(cleanNew); });
    }
    if (autoSetRoot && !normStr(out.root)) {
      out.root = cleanNew;
    }
    return out;
  }

  function disambiguateRecord(rec, senseLabel) {
    const out = cloneVal(rec || {});
    const s = normStr(senseLabel);
    if (s) out.sense = s;
    return out;
  }

  function cleanRecordHygiene(rec) {
    const out = cloneVal(rec || {});
    const selfNorm = normalizeWord(out.word);
    SHORT_ARRAY_FIELDS.forEach(function (field) {
      if (!Array.isArray(out[field])) return;
      const cleaned = dedupeStrings(out[field]).filter(function (v) {
        if ((field === 'otherForms' || field === 'synonyms' || field === 'antonyms') && selfNorm) {
          return normalizeWord(v) !== selfNorm;
        }
        return true;
      });
      if (cleaned.length) out[field] = cleaned;
      else delete out[field];
    });
    return out;
  }

  function createSnapshot(files, touchedIndices) {
    const snap = [];
    const set = touchedIndices ? new Set(touchedIndices) : null;
    (files || []).forEach(function (f, fi) {
      if (set && !set.has(fi)) return;
      if (!f || !Array.isArray(f.records)) return;
      snap.push({ fi: fi, records: cloneVal(f.records) });
    });
    return snap;
  }

  function restoreSnapshot(files, snapshot) {
    if (!Array.isArray(snapshot) || !Array.isArray(files)) return [];
    const restoredIndices = [];
    snapshot.forEach(function (entry) {
      if (files[entry.fi] && Array.isArray(entry.records)) {
        files[entry.fi].records = cloneVal(entry.records);
        restoredIndices.push(entry.fi);
      }
    });
    return restoredIndices;
  }

  return {
    ARRAY_FIELDS,
    SHORT_ARRAY_FIELDS,
    KIND_DEFAULT_ACTION,
    normalizeWord,
    computeStem,
    pickDefaultPrimaryIndex,
    scanOfflineClusters,
    mergeClusterLists,
    mergeClusterRecords,
    connectClusterRecords,
    renameRecordToInfinitive,
    disambiguateRecord,
    cleanRecordHygiene,
    inspectDefinitionTense,
    applyDefinitionTenseFix,
    createSnapshot,
    restoreSnapshot
  };
});
