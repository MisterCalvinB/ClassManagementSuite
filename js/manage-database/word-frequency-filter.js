/**
 * js/manage-database/word-frequency-filter.js
 * Pure offline general-language frequency & teaching-priority ranker for Manage Database wordbanks.
 * Reuses DocumentWordbankFilters.getCommonWordSet(lang, tier) for EN/FR/DE/IT core tiers,
 * combines CEFR level priority, optional batch/corpus occurrence boosts, and optional
 * Local AI (SlmService.generateJson) 1-5 everyday-frequency ratings.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbWordFrequency = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  var DEFAULT_BATCH_SIZE = 35;

  var CEFR_SCORES = {
    A1: 95,
    A2: 85,
    B1: 70,
    B2: 55,
    C1: 35,
    C2: 20
  };

  var REGISTER_ADJUST = {
    everyday: 6,
    common: 3,
    general: 0,
    academic: -4,
    literary: -10,
    technical: -12,
    specialized: -12
  };

  function _cleanStr(val) {
    return String(val == null ? '' : val).replace(/\s+/g, ' ').trim();
  }

  function _normWord(val) {
    return _cleanStr(val).toLowerCase();
  }

  function _normLang(lang) {
    var l = String(lang || '').trim().toLowerCase().slice(0, 2);
    return (l === 'fr' || l === 'de' || l === 'it') ? l : 'en';
  }

  function _extractCefr(val) {
    var m = String(val || '').toUpperCase().match(/\b(A1|A2|B1|B2|C1|C2)\b/);
    return m ? m[1] : '';
  }

  function _getWordSets(lang) {
    var dwf = (root && root.DocumentWordbankFilters) || null;
    if (!dwf && typeof require === 'function') {
      try {
        var mod = require('../shared/document-wordbank-filters.js');
        dwf = (mod && typeof mod.getCommonWordSet === 'function') ? mod : (root && root.DocumentWordbankFilters) || null;
      } catch (_) {}
    }
    if (!dwf || typeof dwf.getCommonWordSet !== 'function') {
      return { basic: new Set(), common: new Set(), extended: new Set(), dwf: null };
    }
    return {
      basic: dwf.getCommonWordSet(lang, 'basic') || new Set(),
      common: dwf.getCommonWordSet(lang, 'common') || new Set(),
      extended: dwf.getCommonWordSet(lang, 'extended') || new Set(),
      dwf: dwf
    };
  }

  function _tierForScore(score) {
    if (score >= 80) return 'core';
    if (score >= 60) return 'everyday';
    if (score >= 40) return 'useful';
    return 'specialized';
  }

  function _clampScore(n) {
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function _recordKey(rec, idx) {
    if (rec && rec._key) return String(rec._key);
    var fi = (rec && rec._fi !== undefined) ? rec._fi : 0;
    var ri = (rec && rec._ri !== undefined) ? rec._ri : idx;
    return fi + ':' + ri;
  }

  function _resolveWordLang(rec, fallbackLang) {
    var l = rec && (rec.sourceLanguage || rec.lang || '');
    return l ? _normLang(l) : _normLang(fallbackLang);
  }

  function _extractFirstToken(word) {
    var w = _normWord(word);
    if (!w) return '';
    return w.split(/[\s,;/()]+/)[0] || w;
  }

  function _numericOccurrences(rec) {
    if (!rec || typeof rec !== 'object') return 0;
    var v = rec.occurrences !== undefined ? rec.occurrences : rec.occ;
    var n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function _parseFocusTerms(raw) {
    if (Array.isArray(raw)) return raw.map(_normWord).filter(Boolean);
    return String(raw || '').split(/[,;]+/).map(_normWord).filter(Boolean);
  }

  function _focusMatchScore(rec, focusTerms) {
    if (!focusTerms.length) return 0;
    var tagFields = [
      rec.word, rec.term, rec.w,
      rec.theme, rec.thm,
      rec.domain, rec.dom,
      rec.root, rec.rt,
      Array.isArray(rec.keywords) ? rec.keywords.join(' ') : rec.keywords,
      Array.isArray(rec.kw) ? rec.kw.join(' ') : rec.kw
    ].map(_normWord).join(' ');

    var bodyFields = [
      rec.definition, rec.def,
      rec.exampleSentence, rec.ex,
      Array.isArray(rec.synonyms) ? rec.synonyms.join(' ') : rec.synonyms,
      Array.isArray(rec.syn) ? rec.syn.join(' ') : rec.syn,
      Array.isArray(rec.hypernym) ? rec.hypernym.join(' ') : rec.hypernym,
      Array.isArray(rec.hyponym) ? rec.hyponym.join(' ') : rec.hyponym
    ].map(_normWord).join(' ');

    var best = 0;
    for (var i = 0; i < focusTerms.length; i++) {
      var term = focusTerms[i];
      if (!term) continue;
      if (tagFields.indexOf(term) !== -1) best = Math.max(best, 18);
      else if (bodyFields.indexOf(term) !== -1) best = Math.max(best, 10);
    }
    return best;
  }

  /**
   * Score records by general everyday frequency / teaching priority (0-100).
   */
  function scoreGeneralFrequency(records, options) {
    options = options || {};
    var list = Array.isArray(records) ? records : [];
    var mode = (options.mode === 'general_only' || options.mode === 'metadata') ? options.mode : 'smart';
    var topN = options.topN !== undefined ? parseInt(options.topN, 10) : 25;
    if (!Number.isFinite(topN) || topN < 0) topN = 25;
    var minScore = options.minScore !== undefined ? parseInt(options.minScore, 10) : 0;
    if (!Number.isFinite(minScore)) minScore = 0;
    var minCount = options.minCount !== undefined ? parseInt(options.minCount, 10) : 1;
    if (!Number.isFinite(minCount) || minCount < 1) minCount = 1;
    var hideBasic = options.hideBasicGrammar !== undefined ? Boolean(options.hideBasicGrammar) : true;
    var includeBoost = options.includeMetadataBoost !== undefined ? Boolean(options.includeMetadataBoost) : (mode === 'smart');
    var defaultLang = _normLang(options.lang || ((root && root.i18n && root.i18n.getLang) ? root.i18n.getLang() : 'en'));
    var aiRatings = (options.aiRatings instanceof Map) ? options.aiRatings : null;
    var focusTerms = _parseFocusTerms(options.focusKeyword);
    var focusOnly = Boolean(options.focusOnly) && focusTerms.length > 0;

    var setsCache = {};
    function getSets(lang) {
      if (!setsCache[lang]) setsCache[lang] = _getWordSets(lang);
      return setsCache[lang];
    }

    var maxOcc = 0;
    var fileCountsByWord = new Map();
    for (var m = 0; m < list.length; m++) {
      var r0 = list[m];
      if (!r0) continue;
      var occ0 = _numericOccurrences(r0);
      if (occ0 > maxOcc) maxOcc = occ0;
      var nw0 = _normWord(r0.word || r0.term || r0.w || '');
      if (nw0) {
        if (!fileCountsByWord.has(nw0)) fileCountsByWord.set(nw0, new Set());
        fileCountsByWord.get(nw0).add(r0._fi !== undefined ? r0._fi : 0);
      }
    }

    var scoreByKey = new Map();
    var tierByKey = new Map();
    var reasonByKey = new Map();
    var allItems = [];

    for (var i = 0; i < list.length; i++) {
      var rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      var word = _cleanStr(rec.word || rec.term || rec.w || '');
      if (!word) continue;

      var key = _recordKey(rec, i);
      var lang = _resolveWordLang(rec, defaultLang);
      var sets = getSets(lang);
      var norm = _normWord(word);
      var tok = _extractFirstToken(word);
      var lemma = (sets.dwf && typeof sets.dwf.normalizeInflection === 'function')
        ? sets.dwf.normalizeInflection(tok, lang)
        : tok;

      var isBasic = sets.basic.has(norm) || sets.basic.has(tok) || (lemma && sets.basic.has(lemma));
      var isCommon = sets.common.has(norm) || sets.common.has(tok) || (lemma && sets.common.has(lemma));
      var isExtended = sets.extended.has(norm) || sets.extended.has(tok) || (lemma && sets.extended.has(lemma));

      if (hideBasic && isBasic) continue;

      var occ = _numericOccurrences(rec);
      if ((mode === 'metadata' || (mode === 'smart' && minCount > 1 && maxOcc > 0)) && occ < minCount) {
        continue;
      }

      var focusBoost = _focusMatchScore(rec, focusTerms);
      if (focusOnly && focusBoost === 0) continue;

      var cefr = _extractCefr(rec.level || rec.lvl || rec.cefr || '');
      var aiEntry = aiRatings ? aiRatings.get(key) : null;
      var score = 0;
      var reason = '';

      if (mode === 'metadata') {
        if (maxOcc > 0) {
          score = occ > 0 ? Math.max(10, Math.round((Math.log1p(occ) / Math.log1p(maxOcc)) * 100)) : 0;
          reason = occ > 0 ? ('occ:' + occ) : 'occ:0';
        } else {
          var pctl = Number(rec.percentile !== undefined ? rec.percentile : rec.pctl);
          score = Number.isFinite(pctl) ? _clampScore(pctl) : 0;
          reason = Number.isFinite(pctl) ? ('pctl:' + Math.round(pctl)) : '';
        }
      } else {
        // Primary general-language signals
        var baseScore = 42; // neutral unknown baseline
        var reasons = [];

        if (isBasic) {
          baseScore = Math.max(baseScore, 96);
          reasons.push('basic');
        } else if (isCommon) {
          baseScore = Math.max(baseScore, 88);
          reasons.push('common');
        } else if (isExtended) {
          baseScore = Math.max(baseScore, 74);
          reasons.push('extended');
        }

        if (cefr && CEFR_SCORES[cefr] !== undefined) {
          var cScore = CEFR_SCORES[cefr];
          baseScore = reasons.length
            ? (cScore >= 85 ? Math.max(baseScore, cScore) : Math.round(baseScore * 0.45 + cScore * 0.55))
            : cScore;
          reasons.unshift('cefr:' + cefr);
        }

        if (aiEntry && aiEntry.score >= 1 && aiEntry.score <= 5) {
          var aiScore = aiEntry.score * 20;
          var regAdj = REGISTER_ADJUST[String(aiEntry.register || '').toLowerCase()] || 0;
          aiScore = _clampScore(aiScore + regAdj);
          baseScore = reasons.length ? Math.round(baseScore * 0.35 + aiScore * 0.65) : aiScore;
          reasons.unshift('ai:' + aiEntry.score);
        }

        // Optional gentle boost from document occurrence metadata / cross-file presence
        if (mode === 'smart' && includeBoost) {
          if (maxOcc > 0 && occ > 0) {
            var occBoost = Math.round((Math.log1p(occ) / Math.log1p(maxOcc)) * 14);
            baseScore += occBoost;
            reasons.push('occ:' + occ);
          }
          var fc = fileCountsByWord.get(norm);
          if (fc && fc.size > 1) {
            baseScore += Math.min(10, (fc.size - 1) * 5);
          }
        }

        score = _clampScore(baseScore + focusBoost);
        reason = focusBoost > 0 && !reasons.length ? 'focus' : (reasons[0] || 'general');
      }

      if (mode === 'metadata' && focusBoost > 0) {
        score = _clampScore(score + focusBoost);
      }

      if (score < minScore) continue;
      var tier = _tierForScore(score);

      scoreByKey.set(key, score);
      tierByKey.set(key, tier);
      reasonByKey.set(key, reason);
      allItems.push({
        key: key,
        word: word,
        score: score,
        tier: tier,
        count: occ,
        level: cefr,
        reason: reason,
        focusMatched: focusBoost > 0,
        register: (aiEntry && aiEntry.register) || ''
      });
    }

    allItems.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.count !== a.count) return b.count - a.count;
      return a.word.localeCompare(b.word);
    });

    var items = (topN > 0) ? allItems.slice(0, topN) : allItems;
    var matchedKeys = items.map(function (it) { return it.key; });

    return {
      resolvedMode: mode,
      totalRecords: list.length,
      candidateCount: allItems.length,
      matchedKeys: matchedKeys,
      scoreByKey: scoreByKey,
      tierByKey: tierByKey,
      reasonByKey: reasonByKey,
      items: items
    };
  }

  /**
   * Optional Local AI pass: rates each word 1-5 on general everyday usage / teaching priority.
   * Returns Map<recordKey, { score: 1..5, register: string }>.
   */
  async function rateWithLocalAi(records, options) {
    options = options || {};
    var list = Array.isArray(records) ? records : [];
    var slm = options.slmService || (root && root.SlmService);
    var onProgress = typeof options.onProgress === 'function' ? options.onProgress : function () {};
    var onPartial = typeof options.onPartial === 'function' ? options.onPartial : null;
    var batchSize = Math.max(10, parseInt(options.batchSize, 10) || DEFAULT_BATCH_SIZE);
    var ratings = new Map();
    var sampleRated = [];

    if (!list.length || !slm || typeof slm.generateJson !== 'function') {
      return { ok: false, ratings: ratings, fallbackReason: 'slm_unavailable' };
    }

    var compact = [];
    for (var i = 0; i < list.length; i++) {
      var rec = list[i];
      if (!rec) continue;
      var word = _cleanStr(rec.word || rec.term || rec.w || '');
      if (!word) continue;
      compact.push({
        key: _recordKey(rec, i),
        word: word,
        pos: _cleanStr(rec.partOfSpeech || rec.pos || '')
      });
    }

    var focusStr = _cleanStr(options.focusKeyword || '');
    var totalBatches = Math.ceil(compact.length / batchSize);
    var completedBatches = 0;
    var systemPrompt =
      'You are a language teacher prioritizing vocabulary by general everyday frequency' +
      (focusStr ? (' and usefulness for the focus keyword/topic "' + focusStr + '"') : '') + '.\n' +
      'Rate each numbered word from 1 (rare/literary/less relevant) to 5 (essential everyday high-frequency word' +
      (focusStr ? (' strongly useful for "' + focusStr + '"') : '') + ').\n' +
      'Return ONLY valid JSON: {"ratings":[{"i":1,"s":5,"r":"everyday"}]}\n' +
      'Where "i" is the integer item number, "s" is 1-5, and "r" is one of: everyday, common, academic, literary, technical.';

    try {
      for (var bi = 0; bi < totalBatches; bi++) {
        if (options.signal && options.signal.aborted) {
          if (ratings.size > 0) {
            onProgress({
              phase: 'stopped',
              batchIndex: completedBatches,
              totalBatches: totalBatches,
              done: Math.min(compact.length, completedBatches * batchSize),
              total: compact.length,
              ratedCount: ratings.size,
              discoveredNames: sampleRated.slice()
            });
            return { ok: true, stopped: true, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: '' };
          }
          var abortErr = new Error('aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        var offset = bi * batchSize;
        var batch = compact.slice(offset, offset + batchSize);
        var batchWords = batch.map(function (item) { return item.word; });
        onProgress({
          phase: 'rating',
          batchIndex: bi,
          totalBatches: totalBatches,
          done: offset,
          total: compact.length,
          batchSize: batch.length,
          batchWords: batchWords.slice(0, 12),
          ratedCount: ratings.size,
          discoveredNames: sampleRated.slice()
        });

        var lines = batch.map(function (item, idx) {
          return (offset + idx + 1) + '. ' + item.word + (item.pos ? ' [' + item.pos + ']' : '');
        }).join('\n');

        var res = await slm.generateJson({
          modelId: options.modelId || undefined,
          systemPrompt: systemPrompt,
          userPrompt: 'Words:\n' + lines,
          expectObject: true,
          maxNewTokens: Math.min(1200, 180 + batch.length * 16),
          temperature: 0.1,
          signal: options.signal,
          promptDownloadIfMissing: options.promptDownloadIfMissing !== false
        });

        if (res && res.aborted) {
          if (ratings.size > 0) {
            onProgress({
              phase: 'stopped',
              batchIndex: completedBatches,
              totalBatches: totalBatches,
              done: Math.min(compact.length, completedBatches * batchSize),
              total: compact.length,
              ratedCount: ratings.size,
              discoveredNames: sampleRated.slice()
            });
            return { ok: true, stopped: true, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: '' };
          }
          var e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        }
        completedBatches++;
        if (!res || !res.ok || !res.data || !Array.isArray(res.data.ratings)) {
          if (bi === 0) return { ok: false, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: (res && res.error) || 'invalid_json' };
          continue;
        }

        res.data.ratings.forEach(function (entry) {
          if (!entry || typeof entry !== 'object') return;
          var num = parseInt(entry.i, 10);
          var score = Math.max(1, Math.min(5, parseInt(entry.s, 10)));
          if (!Number.isFinite(num) || !Number.isFinite(score)) return;
          var localIdx = num - 1 - offset;
          var target = (localIdx >= 0 && localIdx < batch.length) ? batch[localIdx] : batch[num - 1];
          if (!target) return;
          ratings.set(target.key, {
            score: score,
            register: _cleanStr(entry.r || 'general').toLowerCase()
          });
          if (score >= 4 && sampleRated.length < 10) {
            sampleRated.push(target.word + ' (' + score + '/5)');
          }
        });

        if (onPartial && ratings.size > 0) {
          onPartial(ratings);
        }

        onProgress({
          phase: bi + 1 < totalBatches ? 'rating' : 'finalize',
          batchIndex: bi,
          totalBatches: totalBatches,
          done: Math.min(compact.length, offset + batch.length),
          total: compact.length,
          batchSize: batch.length,
          batchWords: batchWords.slice(0, 12),
          batchCompleted: true,
          ratedCount: ratings.size,
          discoveredNames: sampleRated.slice()
        });
      }

      onProgress({
        phase: 'done',
        batchIndex: totalBatches,
        totalBatches: totalBatches,
        done: compact.length,
        total: compact.length,
        ratedCount: ratings.size,
        discoveredNames: sampleRated.slice()
      });
      return { ok: ratings.size > 0, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: ratings.size > 0 ? '' : 'empty_ratings' };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (ratings.size > 0) return { ok: true, stopped: true, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: '' };
        throw err;
      }
      return { ok: ratings.size > 0, ratings: ratings, completedBatches: completedBatches, totalBatches: totalBatches, fallbackReason: (err && err.message) || 'ai_error' };
    }
  }

  return {
    scoreGeneralFrequency: scoreGeneralFrequency,
    rateWithLocalAi: rateWithLocalAi
  };
});
