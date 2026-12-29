/**
 * js/shared/document-wordbank-ai.js
 * Batched local-SLM scoring helper for the Document-to-Wordbank Wizard.
 * Evaluates extracted candidate words against a teacher's theme/keyword/phrase prompt.
 */
(function (root) {
  'use strict';

  var DEFAULT_BATCH_SIZE = 35;
  var MIN_RELEVANCE_SCORE = 40;

  var LANG_NAMES = {
    en: 'English',
    fr: 'French',
    de: 'German',
    it: 'Italian'
  };

  function tr(key, fallback) {
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function addNormalizedScore(batchScores, batchLookup, rawWord, rawScore) {
    var clean = String(rawWord || '').trim().toLowerCase();
    if (!clean) return;
    var canonical = batchLookup[clean];
    if (!canonical) return;
    var parsedScore = Number(rawScore);
    if (isNaN(parsedScore)) parsedScore = 75;
    var clamped = Math.max(0, Math.min(100, Math.round(parsedScore)));
    if (clamped >= MIN_RELEVANCE_SCORE) {
      if (!batchScores[canonical] || clamped > batchScores[canonical]) {
        batchScores[canonical] = clamped;
      }
    }
  }

  function normalizeScoresFromPayload(payload, batchLookup) {
    var batchScores = {};
    if (!payload) return batchScores;

    // Compact map format: {"scores":{"word":85}} or flat {"word":85}
    var scoreMap = null;
    if (typeof payload === 'object' && !Array.isArray(payload)) {
      if (payload.scores && typeof payload.scores === 'object' && !Array.isArray(payload.scores)) {
        scoreMap = payload.scores;
      } else if (!payload.matches && !payload.words && !payload.terms && !payload.results) {
        scoreMap = payload;
      }
    }
    if (scoreMap) {
      var mapKeys = Object.keys(scoreMap);
      for (var m = 0; m < mapKeys.length; m++) {
        var mk = mapKeys[m];
        var mv = scoreMap[mk];
        if (typeof mv === 'number' || (typeof mv === 'string' && mv.trim() !== '' && !isNaN(Number(mv)))) {
          addNormalizedScore(batchScores, batchLookup, mk, mv);
        }
      }
      if (Object.keys(batchScores).length > 0) return batchScores;
    }

    // Legacy array formats: [{"w":"word","s":85}] or ["word"]
    var list = [];
    if (Array.isArray(payload)) {
      list = payload;
    } else if (typeof payload === 'object') {
      if (Array.isArray(payload.matches)) list = payload.matches;
      else if (Array.isArray(payload.words)) list = payload.words;
      else if (Array.isArray(payload.terms)) list = payload.terms;
      else if (Array.isArray(payload.results)) list = payload.results;
    }

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      if (typeof item === 'string') {
        addNormalizedScore(batchScores, batchLookup, item, 75);
      } else if (typeof item === 'object') {
        var rawWord = item.w || item.word || item.term || '';
        var rawScore = item.s !== undefined ? item.s : (item.score !== undefined ? item.score : 75);
        addNormalizedScore(batchScores, batchLookup, rawWord, rawScore);
      }
    }
    return batchScores;
  }

  function buildBatchPrompt(words, prompt, sourceLanguage, excerpt) {
    var langLabel = LANG_NAMES[sourceLanguage] || sourceLanguage || 'English';
    var lines = [
      'Language: ' + langLabel,
      'Teacher prompt / theme / keywords: "' + prompt + '"'
    ];
    if (excerpt) {
      lines.push('Document excerpt: "' + excerpt + '"');
    }
    lines.push('Candidate words (' + words.length + '): ' + words.join(', '));
    lines.push(
      'Select ONLY the candidate words from the list above that are important or relevant to the teacher prompt. ' +
      'Score each selected word from ' + MIN_RELEVANCE_SCORE + ' to 100 (100 = core match). ' +
      'Ignore generic/unrelated words. Return JSON: {"matches":[{"w":"word","s":85}]}.'
    );
    return lines.join('\n');
  }

  /**
   * Score extracted wordbank entries in batches using SlmService.
   * @param {Array} entries - Wordbank entries with `.word`
   * @param {Object} options
   * @returns {Promise<{ok:boolean, aborted?:boolean, scoresMap:Object, matchedCount:number, evaluatedCount:number, error?:string}>}
   */
  async function scoreEntries(entries, options) {
    var opts = options || {};
    var prompt = String(opts.prompt || '').trim();
    if (!prompt) {
      return {
        ok: false,
        scoresMap: {},
        matchedCount: 0,
        evaluatedCount: 0,
        error: tr('docWbAiErrNoPrompt', 'Please enter a theme, keyword, or phrase first.')
      };
    }

    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return {
        ok: false,
        scoresMap: {},
        matchedCount: 0,
        evaluatedCount: 0,
        error: tr('docWbAiErrSlmMissing', 'Local AI service is not available.')
      };
    }

    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({ promptDownloadIfMissing: true });
      if (!ready || !ready.ok) {
        return {
          ok: false,
          scoresMap: {},
          matchedCount: 0,
          evaluatedCount: 0,
          error: (ready && ready.error) || tr('docWbAiErrNoModel', 'No local AI model is ready.')
        };
      }
    }

    var list = Array.isArray(entries) ? entries : [];
    if (!list.length) {
      return { ok: true, scoresMap: {}, matchedCount: 0, evaluatedCount: 0 };
    }

    var batchSize = Math.max(10, Math.min(60, Number(opts.batchSize) || DEFAULT_BATCH_SIZE));
    var totalBatches = Math.ceil(list.length / batchSize);
    var scoresMap = {};
    var matchedCount = 0;
    var evaluatedCount = 0;
    var excerpt = String(opts.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 360);
    var sysPrompt =
      'You are a vocabulary curator for teachers. ' +
      'Given candidate words from a text and a teacher prompt, pick only words that fit the prompt or are key terms for that topic. ' +
      'Only return words that appear verbatim in the candidate list.';

    for (var b = 0; b < totalBatches; b++) {
      if (opts.signal && opts.signal.aborted) {
        return {
          ok: true,
          aborted: true,
          scoresMap: scoresMap,
          matchedCount: matchedCount,
          evaluatedCount: evaluatedCount
        };
      }

      var chunk = list.slice(b * batchSize, (b + 1) * batchSize);
      var batchLookup = {};
      var words = [];
      for (var i = 0; i < chunk.length; i++) {
        var w = chunk[i].word;
        words.push(w);
        batchLookup[String(w).toLowerCase()] = w;
      }

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluatedCount,
          total: list.length,
          matched: matchedCount
        });
      }

      var res = await root.SlmService.generateJson({
        systemPrompt: sysPrompt,
        userPrompt: buildBatchPrompt(words, prompt, opts.sourceLanguage, b === 0 ? excerpt : excerpt.slice(0, 600)),
        expectObject: true,
        maxNewTokens: 560,
        temperature: 0.1,
        doSample: false,
        enableThinking: false,
        signal: opts.signal,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== undefined ? Boolean(opts.promptDownloadIfMissing) : true
      });

      if (res && res.aborted) {
        return {
          ok: true,
          aborted: true,
          scoresMap: scoresMap,
          matchedCount: matchedCount,
          evaluatedCount: evaluatedCount
        };
      }

      evaluatedCount += chunk.length;

      if (res && res.ok && res.data) {
        var batchScores = normalizeScoresFromPayload(res.data, batchLookup);
        var keys = Object.keys(batchScores);
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          if (!scoresMap[key]) matchedCount++;
          scoresMap[key] = batchScores[key];
        }
        if (typeof opts.onBatchResult === 'function') {
          opts.onBatchResult(batchScores, scoresMap);
        }
      }

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluatedCount,
          total: list.length,
          matched: matchedCount
        });
      }
    }

    return {
      ok: true,
      aborted: false,
      scoresMap: scoresMap,
      matchedCount: matchedCount,
      evaluatedCount: evaluatedCount
    };
  }

  var SUFFIX_4GRAMS = new Set([
    'tion', 'atio', 'ment', 'ness', 'able', 'ible', 'ings', 'edly',
    'ance', 'ence', 'ally', 'ical', 'less', 'hood', 'ship', 'ward', 'ious'
  ]);

  function getTrigrams(s) {
    var set = new Set();
    for (var i = 0; i <= s.length - 3; i++) {
      set.add(s.slice(i, i + 3));
    }
    return set;
  }

  function trigramDice(aSet, bSet) {
    if (!aSet.size || !bSet.size) return 0;
    var inter = 0;
    aSet.forEach(function (g) {
      if (bSet.has(g)) inter++;
    });
    return (2 * inter) / (aSet.size + bSet.size);
  }

  /**
   * Cluster entries by shared core 4-grams + 3-gram Dice similarity (>= 0.35)
   * so prefix/suffix/infix relatives (e.g. happy/unhappy, connect/disconnect)
   * land in the same AI batch, and pack clusters into batches up to batchSize.
   */
  function buildSimilarityBatches(entries, batchSize) {
    var n = entries.length;
    var norms = new Array(n);
    var trigrams = new Array(n);
    var gramIndex = new Map();

    for (var i = 0; i < n; i++) {
      var w = String(entries[i].word || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]/g, '');
      norms[i] = w;
      trigrams[i] = w.length >= 3 ? getTrigrams(w) : new Set();
      if (w.length >= 4) {
        for (var j = 0; j <= w.length - 4; j++) {
          var g4 = w.slice(j, j + 4);
          if (SUFFIX_4GRAMS.has(g4)) continue;
          if (!gramIndex.has(g4)) gramIndex.set(g4, []);
          gramIndex.get(g4).push(i);
        }
      }
    }

    var parent = new Array(n);
    for (var p = 0; p < n; p++) parent[p] = p;
    function find(x) {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    }
    function unite(a, b) {
      var ra = find(a);
      var rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }

    gramIndex.forEach(function (bucket) {
      if (bucket.length < 2 || bucket.length > 80) return;
      for (var a = 0; a < bucket.length; a++) {
        var ia = bucket[a];
        for (var b = a + 1; b < bucket.length; b++) {
          var ib = bucket[b];
          if (find(ia) === find(ib)) continue;
          if (trigramDice(trigrams[ia], trigrams[ib]) >= 0.35) {
            unite(ia, ib);
          }
        }
      }
    });

    var clusterMap = new Map();
    for (var k = 0; k < n; k++) {
      var rootId = find(k);
      if (!clusterMap.has(rootId)) clusterMap.set(rootId, []);
      clusterMap.get(rootId).push(entries[k]);
    }

    var batches = [];
    var passthrough = [];
    var currentBatch = [];

    clusterMap.forEach(function (cluster) {
      if (cluster.length < 2) {
        passthrough.push(cluster[0]);
        return;
      }
      if (cluster.length > batchSize) {
        if (currentBatch.length) {
          batches.push(currentBatch);
          currentBatch = [];
        }
        for (var s = 0; s < cluster.length; s += batchSize) {
          batches.push(cluster.slice(s, s + batchSize));
        }
        return;
      }
      if (currentBatch.length + cluster.length > batchSize) {
        batches.push(currentBatch);
        currentBatch = [];
      }
      Array.prototype.push.apply(currentBatch, cluster);
    });

    if (currentBatch.length) batches.push(currentBatch);
    return { batches: batches, passthrough: passthrough };
  }

  async function groupByRoot(entries, options) {
    var opts = options || {};
    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return { ok: false, entries: entries || [], mergedGroups: 0, combinedWords: 0, error: tr('docWbAiErrSlmMissing', 'Local AI service is not available.') };
    }
    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({ promptDownloadIfMissing: true });
      if (!ready || !ready.ok) {
        return { ok: false, entries: entries || [], mergedGroups: 0, combinedWords: 0, error: (ready && ready.error) || tr('docWbAiErrNoModel', 'No local AI model is ready.') };
      }
    }

    var list = Array.isArray(entries) ? entries.slice() : [];
    if (list.length <= 1) {
      return { ok: true, aborted: false, entries: list, mergedGroups: 0, combinedWords: 0 };
    }

    var batchSize = Math.max(15, Math.min(70, Number(opts.batchSize) || 50));
    var plan = buildSimilarityBatches(list, batchSize);
    var batches = plan.batches;
    var totalBatches = batches.length;
    var langLabel = LANG_NAMES[opts.sourceLanguage] || opts.sourceLanguage || 'English';
    var sysPrompt =
      'You are a morphology expert. Group words from the candidate list that share the same root/word family ' +
      '(including prefixes/suffixes, e.g. happy, unhappy, happiness -> root "happy"; marry, married, marriage -> root "marry"). ' +
      'Only include groups with 2 or more words from the list.';

    var mergeFn = (root.DocumentWordbankFilters && typeof root.DocumentWordbankFilters.mergeRootGroup === 'function')
      ? root.DocumentWordbankFilters.mergeRootGroup
      : null;

    var resultEntries = plan.passthrough.slice();
    var mergedGroups = 0;
    var combinedWords = 0;
    var evaluatedCount = plan.passthrough.length;

    for (var b = 0; b < totalBatches; b++) {
      var chunk = batches[b];
      if (opts.signal && opts.signal.aborted) {
        for (var rem = b; rem < totalBatches; rem++) {
          Array.prototype.push.apply(resultEntries, batches[rem]);
        }
        return {
          ok: true,
          aborted: true,
          entries: resultEntries,
          mergedGroups: mergedGroups,
          combinedWords: combinedWords
        };
      }

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluatedCount,
          total: list.length,
          matched: mergedGroups
        });
      }

      var byLower = {};
      var words = [];
      for (var i = 0; i < chunk.length; i++) {
        var w = chunk[i].word;
        words.push(w);
        byLower[String(w).toLowerCase()] = chunk[i];
      }

      var userPrompt =
        'Language: ' + langLabel + '\n' +
        'Words (' + words.length + '): ' + words.join(', ') + '\n' +
        'Group words sharing the same root/lemma. Return JSON: {"groups":[{"root":"base","words":["w1","w2"]}]}.';

      var res = await root.SlmService.generateJson({
        modelId: opts.modelId || undefined,
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        expectObject: true,
        maxNewTokens: 520,
        temperature: 0.1,
        doSample: false,
        enableThinking: false,
        signal: opts.signal,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== undefined ? Boolean(opts.promptDownloadIfMissing) : true
      });

      if (res && res.aborted) {
        for (var rem2 = b; rem2 < totalBatches; rem2++) {
          Array.prototype.push.apply(resultEntries, batches[rem2]);
        }
        return {
          ok: true,
          aborted: true,
          entries: resultEntries,
          mergedGroups: mergedGroups,
          combinedWords: combinedWords
        };
      }

      evaluatedCount += chunk.length;
      var used = new Set();
      var groups = (res && res.ok && res.data && Array.isArray(res.data.groups)) ? res.data.groups : [];
      for (var gi = 0; gi < groups.length; gi++) {
        var g = groups[gi];
        if (!g || !Array.isArray(g.words)) continue;
        var groupEntries = [];
        for (var wi = 0; wi < g.words.length; wi++) {
          var lw = String(g.words[wi] || '').trim().toLowerCase();
          if (!lw || used.has(lw) || !byLower[lw]) continue;
          used.add(lw);
          groupEntries.push(byLower[lw]);
        }
        if (groupEntries.length >= 2 && mergeFn) {
          var rootHint = g.root ? String(g.root).trim() : '';
          var merged = mergeFn(groupEntries, rootHint);
          if (merged) {
            resultEntries.push(merged);
            mergedGroups++;
            combinedWords += groupEntries.length - 1;
          }
        } else {
          for (var ui = 0; ui < groupEntries.length; ui++) {
            used.delete(String(groupEntries[ui].word).toLowerCase());
          }
        }
      }

      for (var ci = 0; ci < chunk.length; ci++) {
        var cw = String(chunk[ci].word || '').toLowerCase();
        if (!used.has(cw)) {
          resultEntries.push(chunk[ci]);
        }
      }

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluatedCount,
          total: list.length,
          matched: mergedGroups
        });
      }
    }

    return {
      ok: true,
      aborted: false,
      entries: resultEntries,
      mergedGroups: mergedGroups,
      combinedWords: combinedWords
    };
  }

  function cleanStringList(rawList, excludeSet, stopSet) {
    var out = [];
    var seen = new Set();
    if (!Array.isArray(rawList)) return out;
    for (var i = 0; i < rawList.length; i++) {
      var s = String(rawList[i] || '').trim().replace(/^["']|["']$/g, '');
      if (!s || s.length < 2) continue;
      var low = s.toLowerCase();
      if (seen.has(low)) continue;
      if (excludeSet && excludeSet.has(low)) continue;
      if (stopSet && stopSet.has(low)) continue;
      seen.add(low);
      out.push(s);
    }
    return out;
  }

  async function ensureSlmReadyOrFail() {
    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return { ok: false, error: tr('docWbAiErrSlmMissing', 'Local AI service is not available.') };
    }
    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({ promptDownloadIfMissing: true });
      if (!ready || !ready.ok) {
        return { ok: false, error: (ready && ready.error) || tr('docWbAiErrNoModel', 'No local AI model is ready.') };
      }
    }
    return { ok: true };
  }

  /**
   * Pass 1: Generate a targeted vocabulary list + follow-up search suggestions
   * from the user's description/theme to scan against the book.
   */
  async function generateTopicWordList(options) {
    var opts = options || {};
    var prompt = String(opts.prompt || '').trim();
    if (!prompt) {
      return { ok: false, words: [], suggestions: [], error: tr('docWbAiErrNoPrompt', 'Please enter a theme, keyword, or phrase first.') };
    }
    var readyRes = await ensureSlmReadyOrFail();
    if (!readyRes.ok) return { ok: false, words: [], suggestions: [], error: readyRes.error };

    var langLabel = LANG_NAMES[opts.sourceLanguage] || opts.sourceLanguage || 'English';
    var targetCount = Math.max(20, Math.min(100, Number(opts.targetCount) || 60));
    var bookTitle = String(opts.bookTitle || '').trim();

    var sysPrompt =
      'You are a vocabulary curator helping a teacher find relevant words inside a book. ' +
      'Generate concrete content words/lemmas (nouns, meaningful verbs, adjectives, adverbs) in the target language ' +
      'that strictly match the teacher\'s description. ' +
      'NEVER include stopwords, prepositions, conjunctions, pronouns, or question words (e.g. before, after, where, how, about, that, with).';

    var lines = [
      'Target language: ' + langLabel,
      'Teacher description / theme: "' + prompt + '"'
    ];
    if (bookTitle) lines.push('Book title: "' + bookTitle + '"');
    lines.push(
      'Generate around ' + targetCount + ' content words/base forms specifically related to "' + prompt + '", ' +
      'and 4 short follow-up search suggestions (2-5 words each). ' +
      'Return JSON: {"words":["word1","word2"],"suggestions":["sub-theme 1","sub-theme 2"]}.'
    );

    var res = await root.SlmService.generateJson({
      systemPrompt: sysPrompt,
      userPrompt: lines.join('\n'),
      expectObject: true,
      maxNewTokens: 850,
      temperature: 0.35,
      doSample: true,
      enableThinking: false,
      signal: opts.signal,
      promptDownloadIfMissing: false
    });

    if (!res || !res.ok) {
      return {
        ok: false,
        aborted: Boolean(res && res.aborted),
        words: [],
        suggestions: [],
        error: (res && res.error) || tr('docWbAiErrFailed', 'AI analysis failed.')
      };
    }

    var data = res.data || {};
    var excludeSet = opts.excludeSet instanceof Set ? opts.excludeSet : null;
    var stopSet = (root.DocumentWordbankFilters && typeof root.DocumentWordbankFilters.getCommonWordSet === 'function')
      ? root.DocumentWordbankFilters.getCommonWordSet(opts.sourceLanguage || 'en', 'basic')
      : null;
    var rawWords = Array.isArray(data) ? data : (data.words || data.terms || data.vocabulary || []);
    var words = cleanStringList(rawWords, excludeSet, stopSet);
    var suggestions = cleanStringList(data.suggestions || data.ideas || [], null, null).slice(0, 5);

    return { ok: true, aborted: false, words: words, suggestions: suggestions };
  }

  /**
   * Pass 2: Expand/complete the discovered list and propose new search angles
   * based on what was already found or missing in the book.
   */
  async function refineTopicWordList(options) {
    var opts = options || {};
    var prompt = String(opts.prompt || '').trim();
    var followUp = String(opts.followUp || '').trim();
    if (!prompt && !followUp) {
      return { ok: false, words: [], suggestions: [], error: tr('docWbAiErrNoPrompt', 'Please enter a theme, keyword, or phrase first.') };
    }
    var readyRes = await ensureSlmReadyOrFail();
    if (!readyRes.ok) return { ok: false, words: [], suggestions: [], error: readyRes.error };

    var langLabel = LANG_NAMES[opts.sourceLanguage] || opts.sourceLanguage || 'English';
    var foundSample = Array.isArray(opts.foundWords) ? opts.foundWords.slice(0, 35) : [];
    var excludeSet = new Set(
      (Array.isArray(opts.foundWords) ? opts.foundWords : [])
        .concat(Array.isArray(opts.notFoundWords) ? opts.notFoundWords : [])
        .map(function (w) { return String(w || '').toLowerCase(); })
    );
    var sysPrompt =
      'You are a vocabulary curator doing a second pass to complete a book vocabulary list. ' +
      'Suggest NEW related content words/lemmas (synonyms, collocations, contrasting terms, or other parts of speech) ' +
      'NOT already listed, plus 3 to 5 fresh follow-up search suggestions. ' +
      'NEVER include stopwords, prepositions, conjunctions, or question words (e.g. before, where, how, about).';

    var lines = [
      'Target language: ' + langLabel,
      'Original description: "' + prompt + '"'
    ];
    if (followUp) lines.push('Follow-up focus: "' + followUp + '"');
    if (foundSample.length) lines.push('Already found in book: ' + foundSample.join(', '));
    lines.push(
      'Generate 45 NEW content words/base forms to complete this list (do not repeat already found words), ' +
      'and 4 new short search suggestions (2-5 words each) for what else to search in the book. ' +
      'Return JSON: {"words":["new1","new2"],"suggestions":["angle 1","angle 2"]}.'
    );

    var res = await root.SlmService.generateJson({
      systemPrompt: sysPrompt,
      userPrompt: lines.join('\n'),
      expectObject: true,
      maxNewTokens: 850,
      temperature: 0.4,
      doSample: true,
      enableThinking: false,
      signal: opts.signal,
      promptDownloadIfMissing: false
    });

    if (!res || !res.ok) {
      return {
        ok: false,
        aborted: Boolean(res && res.aborted),
        words: [],
        suggestions: [],
        error: (res && res.error) || tr('docWbAiErrFailed', 'AI analysis failed.')
      };
    }

    var data = res.data || {};
    var stopSet2 = (root.DocumentWordbankFilters && typeof root.DocumentWordbankFilters.getCommonWordSet === 'function')
      ? root.DocumentWordbankFilters.getCommonWordSet(opts.sourceLanguage || 'en', 'basic')
      : null;
    var rawWords = Array.isArray(data) ? data : (data.words || data.terms || data.vocabulary || []);
    var words = cleanStringList(rawWords, excludeSet, stopSet2);
    var suggestions = cleanStringList(data.suggestions || data.ideas || [], null, null).slice(0, 5);

    return { ok: true, aborted: false, words: words, suggestions: suggestions };
  }

  async function checkWordsSpelling(entries, options) {
    var opts = options || {};
    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return { ok: false, issuesByWord: {}, flaggedCount: 0, error: tr('docWbAiUnavailable', 'Local AI service unavailable.') };
    }
    var list = Array.isArray(entries) ? entries.filter(function (e) { return e && e.word; }) : [];
    if (!list.length) {
      return { ok: true, aborted: false, issuesByWord: {}, flaggedCount: 0 };
    }

    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({
        modelId: opts.modelId || undefined,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== undefined ? Boolean(opts.promptDownloadIfMissing) : true
      });
      if (!ready || !ready.ok) {
        return {
          ok: false,
          aborted: Boolean(ready && ready.cancelled),
          issuesByWord: {},
          flaggedCount: 0,
          error: (ready && ready.error) || tr('docWbAiErrNoModel', 'No local AI model is ready.')
        };
      }
    }

    var langName = LANG_NAMES[String(opts.sourceLanguage || 'en').toLowerCase()] || 'English';
    var batchSize = Math.max(8, Math.min(25, Number(opts.batchSize) || 16));
    var batches = [];
    for (var i = 0; i < list.length; i += batchSize) {
      batches.push(list.slice(i, i + batchSize));
    }

    var issuesByWord = {};
    var flaggedCount = 0;
    var evaluatedCount = 0;

    var sysPrompt = [
      'You are an expert ' + langName + ' lexicographer and proofreader.',
      'Inspect the given list of words for misspellings, OCR typos, or mangled/truncated stems (e.g. "wholehearte" instead of "wholehearted", "sprinte" instead of "sprint", "recieve" instead of "receive").',
      'Do NOT flag valid standard ' + langName + ' words, proper nouns, or valid inflected forms.',
      'Return ONLY a JSON object with this exact shape:',
      '{"issues": [{"word": "<exact word from input>", "reason": "<short reason in ' + langName + '>", "suggestions": ["<correction1>", "<correction2>"]}]}',
      'If all words in the batch are valid, return {"issues": []}.'
    ].join('\n');

    for (var b = 0; b < batches.length; b++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: true, aborted: true, issuesByWord: issuesByWord, flaggedCount: flaggedCount };
      }
      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: batches.length,
          evaluated: evaluatedCount,
          total: list.length,
          matched: flaggedCount
        });
      }
      var chunk = batches[b];
      var byLower = {};
      var wordList = [];
      for (var k = 0; k < chunk.length; k++) {
        var wStr = String(chunk[k].word || '').trim();
        var lw = wStr.toLowerCase();
        if (!lw || byLower[lw]) continue;
        byLower[lw] = wStr;
        wordList.push(wStr);
      }

      var userPrompt = 'Language: ' + langName + '\nWords to check:\n' + JSON.stringify(wordList);
      var res = await root.SlmService.generateJson({
        modelId: opts.modelId || undefined,
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        expectObject: true,
        maxNewTokens: 520,
        temperature: 0.1,
        doSample: false,
        enableThinking: false,
        onToken: typeof opts.onToken === 'function' ? opts.onToken : undefined,
        signal: opts.signal,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== undefined ? Boolean(opts.promptDownloadIfMissing) : true
      });

      if (res && res.aborted) {
        return { ok: true, aborted: true, issuesByWord: issuesByWord, flaggedCount: flaggedCount };
      }

      if (!res || !res.ok) {
        return {
          ok: false,
          aborted: false,
          issuesByWord: issuesByWord,
          flaggedCount: flaggedCount,
          error: (res && res.error) || tr('docWbAiErrFailed', 'AI analysis failed.')
        };
      }

      evaluatedCount += chunk.length;
      var rawData = res.data || null;
      var rawIssues = [];
      if (Array.isArray(rawData)) {
        rawIssues = rawData;
      } else if (rawData && typeof rawData === 'object') {
        var arrCand = rawData.issues || rawData.misspelled || rawData.corrections || rawData.errors || rawData.flagged || rawData.words;
        if (Array.isArray(arrCand)) {
          rawIssues = arrCand;
        } else {
          Object.keys(rawData).forEach(function (rk) {
            var rLow = String(rk).trim().toLowerCase();
            if (byLower[rLow]) {
              var rv = rawData[rk];
              rawIssues.push({
                word: rk,
                suggestions: Array.isArray(rv) ? rv : (typeof rv === 'string' ? [rv] : [])
              });
            }
          });
        }
      }

      for (var j = 0; j < rawIssues.length; j++) {
        var iss = rawIssues[j];
        if (!iss || typeof iss !== 'object') continue;
        var issWord = iss.word || iss.term || iss.original || iss.input;
        if (!issWord) continue;
        var key = String(issWord).trim().toLowerCase();
        if (!byLower[key] || issuesByWord[key]) continue;
        var rawSug = Array.isArray(iss.suggestions)
          ? iss.suggestions
          : (Array.isArray(iss.corrections) ? iss.corrections : (iss.correction || iss.suggestion || iss.fixed ? [iss.correction || iss.suggestion || iss.fixed] : []));
        var sugs = [];
        var seenSug = new Set([key]);
        for (var s = 0; s < rawSug.length; s++) {
          var cand = String(rawSug[s] || '').replace(/^["'`\s]+|["'`.,!?;:\s]+$/g, '').trim();
          var candLow = cand.toLowerCase();
          if (!cand || seenSug.has(candLow)) continue;
          seenSug.add(candLow);
          sugs.push(cand);
          if (sugs.length >= 4) break;
        }
        var reasonTxt = String(iss.reason || iss.note || iss.type || '').trim();
        if (!sugs.length) continue;
        if (reasonTxt && /^(?:valid|correct|none|ok|no\s+error|spelled\s+correctly)\b/i.test(reasonTxt)) continue;
        issuesByWord[key] = {
          word: byLower[key],
          reason: reasonTxt || tr('docWbAiSpellDefaultReason', 'Possible misspelling'),
          suggestions: sugs
        };
        flaggedCount++;
      }

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: batches.length,
          evaluated: evaluatedCount,
          total: list.length,
          matched: flaggedCount
        });
      }
    }

    return { ok: true, aborted: false, issuesByWord: issuesByWord, flaggedCount: flaggedCount };
  }

  root.DocumentWordbankAi = {
    scoreEntries: scoreEntries,
    groupByRoot: groupByRoot,
    buildSimilarityBatches: buildSimilarityBatches,
    generateTopicWordList: generateTopicWordList,
    refineTopicWordList: refineTopicWordList,
    checkWordsSpelling: checkWordsSpelling,
    MIN_RELEVANCE_SCORE: MIN_RELEVANCE_SCORE
  };
})(typeof window !== 'undefined' ? window : globalThis);
