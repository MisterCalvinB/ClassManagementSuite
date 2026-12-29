/**
 * js/shared/pos-highlight-engine.js
 * Shared Part-of-Speech (POS) word highlighting engine for Viewer & Board notes.
 *
 * - Wordbank source (stable): loads Manage Database `customWordbanks` .js files,
 *   normalizes via WordbankSchema, and indexes headword + inflected otherForms.
 * - AI source (dev-gated via 'aiPosHighlight'): classifies unique words in batches
 *   using window.SlmService.generateJson.
 * - Non-destructive rendering:
 *     * PDF: positioned <span class="pos-hl-box"> rects in .pos-highlight-layer
 *     * Reflowable DOM & Board notes: <mark class="pos-hl-mark pos-hl-{cat}">
 * - Zero-rebuild POS toggling via .pos-hide-{cat} classes on container elements.
 */
(function (root) {
  'use strict';

  var DEV_AI_KEY = 'aiPosHighlight';
  var WORDBANK_TARGET = 'customWordbanks';
  var AI_BATCH_SIZE = 20;

  var POS_CATEGORIES = [
    { id: 'noun',        labelKey: 'posNoun',        fallback: 'noun',        bg: 'rgba(91, 143, 204, 0.28)',  color: '#5b8fcc' },
    { id: 'verb',        labelKey: 'posVerb',        fallback: 'verb',        bg: 'rgba(106, 191, 142, 0.30)', color: '#6abf8e' },
    { id: 'adjective',   labelKey: 'posAdjective',   fallback: 'adjective',   bg: 'rgba(226, 201, 110, 0.40)', color: '#d4b445' },
    { id: 'adverb',      labelKey: 'posAdverb',      fallback: 'adverb',      bg: 'rgba(139, 124, 194, 0.30)', color: '#8b7cc2' },
    { id: 'preposition', labelKey: 'posPreposition', fallback: 'preposition', bg: 'rgba(201, 107, 107, 0.26)', color: '#c96b6b' },
    { id: 'conjunction', labelKey: 'posConjunction', fallback: 'conjunction', bg: 'rgba(94, 166, 166, 0.28)',  color: '#5ea6a6' },
    { id: 'pronoun',     labelKey: 'posPronoun',     fallback: 'pronoun',     bg: 'rgba(217, 148, 86, 0.28)',  color: '#d99456' },
    { id: 'determiner',  labelKey: 'posDeterminer',  fallback: 'determiner',  bg: 'rgba(148, 163, 184, 0.30)', color: '#64748b' }
  ];

  var POS_ALIAS_MAP = {
    n: 'noun', noun: 'noun', nouns: 'noun', nom: 'noun', nomen: 'noun',
    substantiv: 'noun', substantivo: 'noun', sostantivo: 'noun',
    'proper noun': 'noun', 'nom propre': 'noun', 'noun phrase': 'noun',

    v: 'verb', vb: 'verb', verb: 'verb', verbs: 'verb', verbe: 'verb', verbo: 'verb',
    aux: 'verb', auxiliary: 'verb', modal: 'verb', 'phrasal verb': 'verb',
    'transitive verb': 'verb', 'intransitive verb': 'verb',

    adj: 'adjective', a: 'adjective', adjective: 'adjective', adjectives: 'adjective',
    adjectif: 'adjective', adjektiv: 'adjective', aggettivo: 'adjective',

    adv: 'adverb', adverb: 'adverb', adverbs: 'adverb', adverbe: 'adverb',
    avverbio: 'adverb',

    prep: 'preposition', preposition: 'preposition', prepositions: 'preposition',
    'préposition': 'preposition', 'präposition': 'preposition', preposizione: 'preposition',

    conj: 'conjunction', conjunction: 'conjunction', conjunctions: 'conjunction',
    conjonction: 'conjunction', konjunktion: 'conjunction', congiunzione: 'conjunction',

    pron: 'pronoun', pronoun: 'pronoun', pronouns: 'pronoun',
    pronom: 'pronoun', pronomen: 'pronoun', pronome: 'pronoun',

    det: 'determiner', art: 'determiner', article: 'determiner', determiner: 'determiner',
    determiners: 'determiner', 'déterminant': 'determiner', artikel: 'determiner',
    articolo: 'determiner', determinative: 'determiner'
  };

  var VALID_POS_SET = new Set(POS_CATEGORIES.map(function (c) { return c.id; }));

  // Compact closed-class English lexicon so small local SLMs never mislabel
  // unambiguous function words (e.g. "never" -> adverb, not conjunction).
  var ENGLISH_CLOSED_CLASS_POS = Object.create(null);
  (function seedClosedClass() {
    var groups = {
      determiner: ['the', 'a', 'an', 'this', 'that', 'these', 'those', 'every', 'each', 'some', 'any', 'no', 'neither', 'either', 'both', 'several', 'many', 'much', 'few', 'little', 'all', 'enough', 'another', 'other', 'such', 'whose', 'which'],
      pronoun: ['i', 'me', 'you', 'he', 'him', 'she', 'her', 'it', 'we', 'us', 'they', 'them', 'myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'yourselves', 'themselves', 'my', 'your', 'his', 'its', 'our', 'their', 'mine', 'yours', 'hers', 'ours', 'theirs', 'who', 'whom', 'someone', 'somebody', 'something', 'anyone', 'anybody', 'anything', 'everyone', 'everybody', 'everything', 'noone', 'nobody', 'nothing'],
      preposition: ['of', 'in', 'on', 'at', 'to', 'for', 'with', 'from', 'by', 'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'under', 'over', 'within', 'without', 'among', 'across', 'behind', 'beyond', 'near', 'toward', 'towards', 'upon', 'around', 'beside', 'despite', 'except', 'inside', 'outside', 'until', 'via', 'throughout', 'beneath', 'along', 'since'],
      conjunction: ['and', 'but', 'or', 'nor', 'yet', 'so', 'because', 'although', 'though', 'unless', 'while', 'whereas', 'whether', 'if', 'as', 'than', 'once', 'whenever', 'wherever', 'when', 'where'],
      adverb: ['never', 'always', 'often', 'seldom', 'rarely', 'ever', 'usually', 'sometimes', 'frequently', 'not', 'very', 'too', 'also', 'only', 'just', 'still', 'already', 'again', 'really', 'quite', 'almost', 'nearly', 'perhaps', 'maybe', 'probably', 'actually', 'certainly', 'especially', 'hardly', 'merely', 'simply', 'practically', 'suddenly', 'immediately', 'here', 'there', 'everywhere', 'nowhere', 'somewhere', 'anywhere', 'now', 'then', 'soon', 'ago', 'away', 'today', 'tomorrow', 'yesterday', 'tonight', 'always', 'forever', 'together', 'alone', 'even', 'rather', 'instead', 'however', 'therefore', 'meanwhile', 'otherwise', 'indeed'],
      verb: ['be', 'am', 'is', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must']
    };
    Object.keys(groups).forEach(function (pos) {
      var arr = groups[pos];
      for (var i = 0; i < arr.length; i++) {
        if (!ENGLISH_CLOSED_CLASS_POS[arr[i]]) ENGLISH_CLOSED_CLASS_POS[arr[i]] = pos;
      }
    });
  })();

  var _wordRegexCache = null;

  function getWordTokenRegex() {
    if (_wordRegexCache) return _wordRegexCache;
    try {
      _wordRegexCache = new RegExp("[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*", 'gu');
    } catch (_) {
      _wordRegexCache = /[A-Za-z0-9À-ÖØ-öø-ÿ]+(?:['’-][A-Za-z0-9À-ÖØ-öø-ÿ]+)*/g;
    }
    return _wordRegexCache;
  }

  function tr(key, fallback) {
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function isAiEnabled() {
    if (!root.DevFeatures || typeof root.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(root.DevFeatures.isEnabled(DEV_AI_KEY));
  }

  function isElectronDesktop() {
    return Boolean(root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron());
  }

  function normalizePosTag(raw) {
    if (!raw) return null;
    var s = String(raw).toLowerCase().trim();
    if (!s) return null;
    // Strip trailing dots and parentheses descriptions
    var cleaned = s.replace(/\([^)]*\)/g, ' ').replace(/\./g, '').trim();
    if (POS_ALIAS_MAP[cleaned]) return POS_ALIAS_MAP[cleaned];
    var parts = cleaned.split(/[,;/|+]+/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if (POS_ALIAS_MAP[p]) return POS_ALIAS_MAP[p];
      var firstWord = p.split(/\s+/)[0];
      if (POS_ALIAS_MAP[firstWord]) return POS_ALIAS_MAP[firstWord];
    }
    return null;
  }

  function parseJsArrayRecords(content) {
    if (!content || typeof content !== 'string') return [];
    var text = content.trim();
    if (!text) return [];
    try {
      var direct = JSON.parse(text);
      return Array.isArray(direct) ? direct : [];
    } catch (_) {}

    // Extract array literal after '=' (e.g., window.customVocabBank = [...];)
    var eqIdx = text.indexOf('=');
    var start = text.indexOf('[', eqIdx >= 0 ? eqIdx : 0);
    var end = text.lastIndexOf(']');
    if (start === -1 || end <= start) return [];
    var slice = text.slice(start, end + 1);
    try {
      var parsed = JSON.parse(slice);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      try {
        // Fallback for JS object literal syntax inside user wordbank files
        var fn = new Function('return (' + slice + ');');
        var res = fn();
        return Array.isArray(res) ? res : [];
      } catch (_2) {
        return [];
      }
    }
  }

  var _wbListCache = null;
  var _wbFileCache = Object.create(null);

  async function listWordbanks(forceRefresh) {
    if (!forceRefresh && Array.isArray(_wbListCache)) return _wbListCache.slice();
    var files = [];
    if (isElectronDesktop() && typeof root.Desktop.listFiles === 'function') {
      try {
        var res = await root.Desktop.listFiles(WORDBANK_TARGET, { extensions: ['.js'] });
        if (res && res.ok && Array.isArray(res.files)) {
          files = res.files.map(function (f) {
            return typeof f === 'string' ? f : (f && (f.filename || f.name)) || '';
          }).filter(Boolean).sort();
        }
      } catch (err) {
        console.warn('[PosHighlightEngine] listWordbanks failed:', err);
      }
    } else {
      try {
        var raw = root.localStorage.getItem('cmt_s2db_web_list_' + WORDBANK_TARGET);
        var parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) files = parsed.slice().sort();
      } catch (_) {}
    }
    _wbListCache = files;
    return files.slice();
  }

  async function readWordbankRecords(filename, forceRefresh) {
    if (!filename) return [];
    if (!forceRefresh && _wbFileCache[filename]) return _wbFileCache[filename];
    var content = '';
    if (isElectronDesktop() && typeof root.Desktop.readText === 'function') {
      try {
        var res = await root.Desktop.readText(WORDBANK_TARGET, filename);
        if (res && res.ok && typeof res.content === 'string') content = res.content;
      } catch (err) {
        console.warn('[PosHighlightEngine] readWordbankRecords failed:', filename, err);
      }
    } else {
      try {
        content = root.localStorage.getItem('cmt_s2db_web_' + WORDBANK_TARGET + '_' + filename) || '';
      } catch (_) {}
    }
    var records = parseJsArrayRecords(content);
    if (root.WordbankSchema && typeof root.WordbankSchema.normalizeWordbankArray === 'function') {
      records = root.WordbankSchema.normalizeWordbankArray(records);
    }
    _wbFileCache[filename] = records;
    return records;
  }

  async function loadWordbankEntries(filenames, forceRefresh) {
    var list = Array.isArray(filenames) ? filenames : [];
    var all = [];
    for (var i = 0; i < list.length; i++) {
      var recs = await readWordbankRecords(list[i], forceRefresh);
      for (var j = 0; j < recs.length; j++) {
        all.push(recs[j]);
      }
    }
    return all;
  }

  function addFormToMap(posMap, rawForm, pos) {
    if (!rawForm || !pos) return;
    var clean = String(rawForm).trim().toLowerCase();
    if (!clean || clean.length < 1) return;
    if (!posMap[clean]) {
      posMap[clean] = pos;
    }
  }

  function buildWordPosMap(entries, sourceOut) {
    var map = Object.create(null);
    if (!Array.isArray(entries)) return map;
    for (var i = 0; i < entries.length; i++) {
      var rec = entries[i];
      if (!rec || typeof rec !== 'object') continue;
      var rawPos = rec.partOfSpeech || rec.pos || '';
      var pos = normalizePosTag(rawPos);
      if (!pos) continue;
      var bankLabel = rec._posBank ? String(rec._posBank).replace(/\.js$/i, '') : 'wordbank';

      var head = rec.word || rec.w || rec.term || rec.lemma;
      if (head) {
        var hk = String(head).trim().toLowerCase();
        if (hk && !map[hk]) {
          map[hk] = pos;
          if (sourceOut && !sourceOut[hk]) sourceOut[hk] = bankLabel;
        }
      }

      var forms = rec.otherForms || rec.frm || rec.forms;
      var formList = Array.isArray(forms)
        ? forms
        : (typeof forms === 'string' && forms.trim() ? forms.split(/[,;/]+/) : []);
      for (var f = 0; f < formList.length; f++) {
        var fk = String(formList[f] || '').trim().toLowerCase();
        if (fk && !map[fk]) {
          map[fk] = pos;
          if (sourceOut && !sourceOut[fk]) sourceOut[fk] = bankLabel;
        }
      }
    }
    return map;
  }

  async function loadWordPosData(filenames, forceRefresh) {
    var list = Array.isArray(filenames) ? filenames : [];
    var posMap = Object.create(null);
    var sourceMap = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var fname = list[i];
      var recs = await readWordbankRecords(fname, forceRefresh);
      var bankLabel = String(fname || '').replace(/\.js$/i, '');
      for (var j = 0; j < recs.length; j++) {
        var rec = recs[j];
        if (!rec || typeof rec !== 'object') continue;
        var pos = normalizePosTag(rec.partOfSpeech || rec.pos || '');
        if (!pos) continue;
        var head = rec.word || rec.w || rec.term || rec.lemma;
        if (head) {
          var hk = String(head).trim().toLowerCase();
          if (hk && !posMap[hk]) {
            posMap[hk] = pos;
            sourceMap[hk] = bankLabel;
          }
        }
        var forms = rec.otherForms || rec.frm || rec.forms;
        var formList = Array.isArray(forms)
          ? forms
          : (typeof forms === 'string' && forms.trim() ? forms.split(/[,;/]+/) : []);
        for (var f = 0; f < formList.length; f++) {
          var fk = String(formList[f] || '').trim().toLowerCase();
          if (fk && !posMap[fk]) {
            posMap[fk] = pos;
            sourceMap[fk] = bankLabel;
          }
        }
      }
    }
    return { posMap: posMap, sourceMap: sourceMap };
  }

  function applyClosedClassGuard(posMap, sourceMap) {
    if (!posMap) return posMap;
    var keys = Object.keys(ENGLISH_CLOSED_CLASS_POS);
    for (var i = 0; i < keys.length; i++) {
      var w = keys[i];
      if (Object.prototype.hasOwnProperty.call(posMap, w)) {
        if (posMap[w] !== ENGLISH_CLOSED_CLASS_POS[w]) {
          posMap[w] = ENGLISH_CLOSED_CLASS_POS[w];
          if (sourceMap) sourceMap[w] = 'lexicon';
        }
      }
    }
    return posMap;
  }

  function detectMidSentenceProperNouns(text) {
    var proper = new Set();
    var str = String(text || '');
    if (!str) return proper;
    var re = /\b([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{1,})\b/g;
    var m;
    while ((m = re.exec(str))) {
      var idx = m.index;
      var before = str.slice(Math.max(0, idx - 6), idx);
      // Skip sentence starts / opening quotes / line starts
      if (idx === 0 || /(?:^|[.!?\n]\s*["'“‘(]?|[“"‘']\s*)$/.test(before)) continue;
      var lw = m[1].toLowerCase();
      if (!ENGLISH_CLOSED_CLASS_POS[lw]) proper.add(lw);
    }
    return proper;
  }

  function extractUniqueWords(text, opts) {
    var options = opts || {};
    var maxWords = Math.max(10, Number(options.maxWords) || 400);
    var skipMap = options.skipMap || null;
    var str = String(text || '');
    if (!str) return [];
    var re = new RegExp(getWordTokenRegex().source, getWordTokenRegex().flags);
    var seen = new Set();
    var out = [];
    var m;
    while ((m = re.exec(str))) {
      var raw = m[0];
      var lower = raw.toLowerCase();
      if (/^\d+$/.test(lower)) continue;
      if (lower.length === 1 && !/^[aiy]$/i.test(lower)) continue;
      if (skipMap && skipMap[lower]) continue;
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(lower);
      if (out.length >= maxWords) break;
    }
    return out;
  }

  function extractPosEntriesFromSlm(data, rawText) {
    var out = Object.create(null);

    function ingestPair(w, label) {
      if (!w || label === undefined || label === null) return;
      var wordKey = String(w).trim().toLowerCase().replace(/^["']+|["']+$/g, '');
      if (!wordKey || wordKey === 'pos' || wordKey === 'tags' || wordKey === 'words' || wordKey === 'results') return;
      var normalized = normalizePosTag(label);
      if (normalized && VALID_POS_SET.has(normalized)) {
        out[wordKey] = normalized;
      }
    }

    function ingestObject(obj) {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) {
        for (var i = 0; i < obj.length; i++) {
          var item = obj[i];
          if (item && typeof item === 'object') {
            ingestPair(item.word || item.w || item.term, item.pos || item.partOfSpeech || item.label || item.tag || item.type);
          }
        }
        return;
      }
      var nested = obj.pos || obj.tags || obj.words || obj.results || obj.items;
      if (nested && typeof nested === 'object') {
        ingestObject(nested);
        if (Object.keys(out).length > 0) return;
      }
      var keys = Object.keys(obj);
      for (var k = 0; k < keys.length; k++) {
        var val = obj[keys[k]];
        if (typeof val === 'string') {
          ingestPair(keys[k], val);
        }
      }
    }

    if (data) ingestObject(data);

    // Fallback: recover "word": "label" pairs directly from rawText when JSON repair couldn't parse
    if (Object.keys(out).length === 0 && rawText) {
      var pairRe = /["']?([A-Za-zÀ-ÖØ-öø-ÿ'’-]+)["']?\s*[:=-]\s*["']?(noun|verb|adjective|adverb|preposition|conjunction|pronoun|determiner|adj|adv|prep|conj|pron|det|art|n|v|vb|nom|verbe|adjectif|adverbe|pronom|déterminant|nomen|substantiv|adjektiv|präposition|konjunktion|pronomen|artikel|sostantivo|verbo|aggettivo|avverbio|preposizione|congiunzione|pronome|articolo)\b["']?/gi;
      var pm;
      while ((pm = pairRe.exec(String(rawText)))) {
        ingestPair(pm[1], pm[2]);
      }
    }

    return out;
  }

  async function classifyWordsWithAi(words, opts) {
    var options = opts || {};
    if (!isAiEnabled()) {
      return { ok: false, posMap: Object.create(null), error: tr('viewerPosNoModel', 'AI POS Highlighting is disabled.') };
    }
    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return { ok: false, posMap: Object.create(null), error: tr('viewerPosNoModel', 'No local AI model is ready.') };
    }
    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({ promptDownloadIfMissing: true });
      if (!ready || !ready.ok) {
        return { ok: false, posMap: Object.create(null), error: (ready && ready.error) || tr('viewerPosNoModel', 'No local AI model is ready.') };
      }
    }

    var list = Array.isArray(words) ? words : [];
    if (!list.length) return { ok: true, posMap: Object.create(null), count: 0 };

    var posMap = Object.create(null);
    var openClassWords = [];
    for (var idx = 0; idx < list.length; idx++) {
      var lw = String(list[idx] || '').trim().toLowerCase();
      if (!lw) continue;
      if (ENGLISH_CLOSED_CLASS_POS[lw]) {
        posMap[lw] = ENGLISH_CLOSED_CLASS_POS[lw];
      } else {
        openClassWords.push(lw);
      }
    }

    if (!openClassWords.length) {
      return { ok: true, posMap: posMap, count: Object.keys(posMap).length };
    }

    var batchSize = Math.max(8, Math.min(30, Number(options.batchSize) || AI_BATCH_SIZE));
    var totalBatches = Math.ceil(openClassWords.length / batchSize);
    var done = 0;
    var lastError = '';
    var contextExcerpt = String(options.contextText || '').replace(/\s+/g, ' ').trim().slice(0, 600);

    var sysPrompt =
      'You are an accurate English/multilingual part-of-speech tagger. Classify EVERY requested word using ONLY one of these exact labels: ' +
      'noun, verb, adjective, adverb, preposition, conjunction, pronoun, determiner. ' +
      'Action words, state verbs, past-tense verbs (-ed), and present participles (-ing) are "verb" (NOT noun or adjective). ' +
      'Examples: {"know":"verb","judged":"verb","said":"verb","staying":"verb","gave":"verb","people":"noun","sister":"noun","silent":"adjective","distinct":"adjective","hardly":"adverb","never":"adverb","a":"determiner"}. ' +
      'Do NOT skip any word. Output ONLY a flat JSON object mapping each exact input word to its label.';

    async function runBatch(chunk) {
      var userLines = [];
      if (contextExcerpt) {
        userLines.push('Context excerpt (for disambiguation only):');
        userLines.push(contextExcerpt.replace(/"/g, "'"));
        userLines.push('');
      }
      userLines.push('Classify these ' + chunk.length + ' words:');
      userLines.push(chunk.join(', '));
      userLines.push('Output ONLY valid JSON mapping each word to one of: noun, verb, adjective, adverb, preposition, conjunction, pronoun, determiner.');

      var res;
      try {
        res = await root.SlmService.generateJson({
          systemPrompt: sysPrompt,
          userPrompt: userLines.join('\n'),
          expectObject: true,
          assistantPrefix: '{',
          maxNewTokens: 700,
          temperature: 0.1,
          doSample: false,
          enableThinking: false,
          signal: options.signal,
          promptDownloadIfMissing: true
        });
      } catch (err) {
        lastError = (err && err.message) || String(err);
        console.warn('[PosHighlightEngine] AI batch threw:', err);
        return { aborted: false };
      }

      if (res && res.aborted) {
        return { aborted: true };
      }

      if (res && (!res.ok || !res.data)) {
        lastError = (res && res.error) || lastError;
        console.warn('[PosHighlightEngine] AI batch failed:', res);
      }

      var extracted = extractPosEntriesFromSlm(res && res.data, res && res.rawText);
      var keys = Object.keys(extracted);
      if (keys.length === 0) {
        console.warn('[PosHighlightEngine] AI batch returned 0 POS tags. rawText:', res && res.rawText, 'data:', res && res.data);
      }
      for (var k = 0; k < keys.length; k++) {
        var wk = keys[k];
        if (!ENGLISH_CLOSED_CLASS_POS[wk]) {
          posMap[wk] = extracted[wk];
        }
      }
      return { aborted: false };
    }

    for (var b = 0; b < totalBatches; b++) {
      if (options.signal && options.signal.aborted) {
        return { ok: true, aborted: true, posMap: posMap, count: Object.keys(posMap).length };
      }
      var chunk = openClassWords.slice(b * batchSize, (b + 1) * batchSize);
      if (typeof options.onProgress === 'function') {
        options.onProgress({ done: done, total: openClassWords.length, batch: b + 1, totalBatches: totalBatches });
      }
      var stepRes = await runBatch(chunk);
      if (stepRes.aborted) {
        return { ok: true, aborted: true, posMap: posMap, count: Object.keys(posMap).length };
      }
      done += chunk.length;
      if (typeof options.onProgress === 'function') {
        options.onProgress({ done: done, total: openClassWords.length, batch: b + 1, totalBatches: totalBatches });
      }
    }

    // Automatic single retry pass for any words omitted/truncated by the SLM
    var missing = openClassWords.filter(function (w) { return !posMap[w]; });
    if (missing.length > 0 && !(options.signal && options.signal.aborted)) {
      var retrySize = 12;
      for (var r = 0; r < missing.length; r += retrySize) {
        if (options.signal && options.signal.aborted) break;
        var retryChunk = missing.slice(r, r + retrySize);
        if (typeof options.onProgress === 'function') {
          options.onProgress({ done: openClassWords.length - missing.length + r, total: openClassWords.length, batch: totalBatches, totalBatches: totalBatches });
        }
        var rRes = await runBatch(retryChunk);
        if (rRes.aborted) break;
      }
    }

    var totalCount = Object.keys(posMap).length;
    if (totalCount === 0 && lastError) {
      return { ok: false, posMap: posMap, count: 0, error: lastError };
    }
    return { ok: true, posMap: posMap, count: totalCount };
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA') {
      return true;
    }
    if (el.classList) {
      if (
        el.classList.contains('pos-hl-mark') ||
        el.classList.contains('doc-search-inline-hit') ||
        el.classList.contains('katex') ||
        el.classList.contains('wn-katex-inline') ||
        el.classList.contains('wn-katex-display')
      ) {
        return true;
      }
    }
    return false;
  }

  function clearMarksFromElement(containerEl) {
    if (!containerEl) return;
    var marks = containerEl.querySelectorAll('mark.pos-hl-mark');
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (!parent) continue;
      var textNode = parent.ownerDocument.createTextNode(mark.textContent || '');
      parent.replaceChild(textNode, mark);
      parent.normalize();
    }
  }

  function ensureIframeStyle(iframeDoc) {
    if (!iframeDoc || !iframeDoc.head) return;
    if (iframeDoc.getElementById('cmt-pos-hl-style')) return;
    var style = iframeDoc.createElement('style');
    style.id = 'cmt-pos-hl-style';
    var css = [
      'mark.pos-hl-mark{color:inherit;border-radius:3px;padding:0 1px;border-bottom:2px solid transparent;}'
    ];
    for (var i = 0; i < POS_CATEGORIES.length; i++) {
      var c = POS_CATEGORIES[i];
      css.push('mark.pos-hl-mark.pos-hl-' + c.id + '{background-color:' + c.bg + ';border-bottom-color:' + c.color + ';}');
      css.push('.pos-hide-' + c.id + ' mark.pos-hl-mark.pos-hl-' + c.id + '{background-color:transparent;border-bottom-color:transparent;padding:0;}');
    }
    style.textContent = css.join('\n');
    iframeDoc.head.appendChild(style);
  }

  function applyMarksToElement(containerEl, posMap, opts) {
    var options = opts || {};
    var counts = Object.create(null);
    if (!containerEl || !posMap) return counts;
    var doc = containerEl.ownerDocument || document;
    if (options.isIframe && doc) ensureIframeStyle(doc);

    if (options.clearFirst !== false) {
      clearMarksFromElement(containerEl);
    }

    var textNodes = [];
    var walker = doc.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = node.parentElement;
        while (p && p !== containerEl) {
          if (isSkippedElement(p)) return NodeFilter.FILTER_REJECT;
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var tn;
    while ((tn = walker.nextNode())) textNodes.push(tn);

    var reSource = getWordTokenRegex().source;
    var reFlags = getWordTokenRegex().flags;

    for (var i = 0; i < textNodes.length; i++) {
      var node = textNodes[i];
      var text = node.nodeValue || '';
      var re = new RegExp(reSource, reFlags);
      var m;
      var lastIdx = 0;
      var frag = null;

      while ((m = re.exec(text))) {
        var word = m[0];
        var lower = word.toLowerCase();
        var pos = posMap[lower];
        if (!pos || !VALID_POS_SET.has(pos)) continue;

        if (!frag) frag = doc.createDocumentFragment();
        if (m.index > lastIdx) {
          frag.appendChild(doc.createTextNode(text.slice(lastIdx, m.index)));
        }
        var mark = doc.createElement('mark');
        mark.className = 'pos-hl-mark pos-hl-' + pos;
        mark.setAttribute('data-pos', pos);
        if (options.sourceMap && options.sourceMap[lower]) {
          mark.title = word + ' — ' + pos + ' (' + options.sourceMap[lower] + ')';
        } else {
          mark.title = word + ' — ' + pos;
        }
        mark.textContent = word;
        frag.appendChild(mark);
        counts[pos] = (counts[pos] || 0) + 1;
        lastIdx = m.index + word.length;
      }

      if (frag && node.parentNode) {
        if (lastIdx < text.length) {
          frag.appendChild(doc.createTextNode(text.slice(lastIdx)));
        }
        node.parentNode.replaceChild(frag, node);
      }
    }
    return counts;
  }

  function clearPdfOverlay(pageWrap) {
    if (!pageWrap) return;
    var layer = pageWrap.querySelector('.pos-highlight-layer');
    if (layer) layer.innerHTML = '';
  }

  function renderPdfOverlay(pageWrap, posMap, opts) {
    var options = opts || {};
    var counts = Object.create(null);
    if (!pageWrap || !posMap) return counts;
    var textLayer = pageWrap.querySelector('.textLayer');
    if (!textLayer) return counts;

    var layer = pageWrap.querySelector('.pos-highlight-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'pos-highlight-layer';
      pageWrap.insertBefore(layer, textLayer);
    } else {
      layer.innerHTML = '';
    }

    var pageRect = pageWrap.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return counts;

    var doc = pageWrap.ownerDocument || document;
    var spans = textLayer.querySelectorAll('span');
    var reSource = getWordTokenRegex().source;
    var reFlags = getWordTokenRegex().flags;
    var frag = doc.createDocumentFragment();
    var range = doc.createRange();

    for (var i = 0; i < spans.length; i++) {
      var span = spans[i];
      var node = span.firstChild;
      if (!node || node.nodeType !== 3) continue;
      var text = node.nodeValue || '';
      if (!text.trim()) continue;
      var re = new RegExp(reSource, reFlags);
      var m;
      while ((m = re.exec(text))) {
        var word = m[0];
        var pos = posMap[word.toLowerCase()];
        if (!pos || !VALID_POS_SET.has(pos)) continue;
        try {
          range.setStart(node, m.index);
          range.setEnd(node, m.index + word.length);
          var rects = range.getClientRects();
          for (var r = 0; r < rects.length; r++) {
            var rc = rects[r];
            if (rc.width < 1 || rc.height < 1) continue;
            var box = doc.createElement('span');
            box.className = 'pos-hl-box';
            box.setAttribute('data-pos', pos);
            var srcLabel = options.sourceMap && options.sourceMap[word.toLowerCase()];
            box.title = word + ' — ' + pos + (srcLabel ? ' (' + srcLabel + ')' : '');
            box.style.left = (rc.left - pageRect.left) + 'px';
            box.style.top = (rc.top - pageRect.top) + 'px';
            box.style.width = rc.width + 'px';
            box.style.height = rc.height + 'px';
            frag.appendChild(box);
          }
          counts[pos] = (counts[pos] || 0) + 1;
        } catch (_) {}
      }
    }
    layer.appendChild(frag);
    return counts;
  }

  function setHiddenCategories(el, hiddenSet) {
    if (!el || !el.classList) return;
    for (var i = 0; i < POS_CATEGORIES.length; i++) {
      var id = POS_CATEGORIES[i].id;
      el.classList.toggle('pos-hide-' + id, Boolean(hiddenSet && hiddenSet.has(id)));
    }
  }

  function countCategoriesInElement(el) {
    var counts = Object.create(null);
    if (!el) return counts;
    var nodes = el.querySelectorAll('mark.pos-hl-mark[data-pos], .pos-hl-box[data-pos]');
    for (var i = 0; i < nodes.length; i++) {
      var p = nodes[i].getAttribute('data-pos');
      if (p) counts[p] = (counts[p] || 0) + 1;
    }
    return counts;
  }

  // ── Shared Floating Popover Controller ──
  var _popoverEl = null;
  var _popoverCleanup = null;
  var _activeAbort = null;

  function closePopover() {
    if (_activeAbort) {
      try { _activeAbort.abort(); } catch (_) {}
      _activeAbort = null;
    }
    if (_popoverCleanup) {
      _popoverCleanup();
      _popoverCleanup = null;
    }
    if (_popoverEl && _popoverEl.parentNode) {
      _popoverEl.parentNode.removeChild(_popoverEl);
    }
    _popoverEl = null;
  }

  function positionPopover(popEl, anchorEl) {
    if (!popEl) return;
    var MARGIN = 8;
    var navEl = document.getElementById('app-nav');
    var minTop = MARGIN;
    if (navEl && typeof navEl.getBoundingClientRect === 'function') {
      var navRect = navEl.getBoundingClientRect();
      if (navRect.bottom > 0 && navRect.bottom < window.innerHeight * 0.4) {
        minTop = Math.max(minTop, Math.round(navRect.bottom) + 6);
      }
    }
    var popW = popEl.offsetWidth || 310;
    var popH = Math.min(popEl.offsetHeight || 360, window.innerHeight - minTop - MARGIN);
    var left = MARGIN;
    var top = minTop;
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      var rect = anchorEl.getBoundingClientRect();
      left = rect.left;
      top = rect.bottom + 6;
      if (top + popH > window.innerHeight - MARGIN) {
        top = Math.max(minTop, rect.top - popH - 6);
      }
      if (left + popW > window.innerWidth - MARGIN) {
        left = Math.max(MARGIN, window.innerWidth - popW - MARGIN);
      }
    }
    popEl.style.left = Math.round(Math.max(MARGIN, left)) + 'px';
    popEl.style.top = Math.round(Math.max(minTop, top)) + 'px';
  }

  /**
   * Open the shared POS Highlight popover anchored to an element.
   * @param {Object} opts
   *   anchorEl, title, source ('wordbank'|'ai'), selectedBanks (string[]|null for all),
   *   hiddenPos (Set), counts (Object), analyzeLabel,
   *   onApplyWordbanks(filenames), onRunAi(opts), onTogglePos(posId),
   *   onSetAllPos(hiddenBool), onClear(), onSourceChange(source)
   */
  function openPopover(opts) {
    opts = opts || {};
    var sameAnchor = _popoverEl && _popoverEl._anchorEl === opts.anchorEl;
    closePopover();
    if (sameAnchor) return;

    var pop = document.createElement('div');
    pop.id = 'pos-hl-popover';
    pop.className = 'pos-hl-popover';
    pop.setAttribute('role', 'dialog');
    pop._anchorEl = opts.anchorEl || null;
    pop.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    pop.addEventListener('click', function (e) { e.stopPropagation(); });

    var aiAllowed = isAiEnabled();
    var activeSource = ((opts.source === 'ai' || opts.source === 'both') && aiAllowed) ? opts.source : 'wordbank';
    var hiddenPos = opts.hiddenPos instanceof Set ? opts.hiddenPos : new Set();
    var selectedBanks = Array.isArray(opts.selectedBanks) ? opts.selectedBanks.slice() : null; // null => ALL
    var bankFiles = [];
    var currentCounts = opts.counts || {};

    // Header
    var head = document.createElement('div');
    head.className = 'pos-hl-pop-head';
    var titleEl = document.createElement('div');
    titleEl.className = 'pos-hl-pop-title';
    titleEl.innerHTML = '<img src="../assets/icons/draw.svg" alt=""><span></span>';
    titleEl.querySelector('span').textContent = opts.title || tr('viewerPosTitle', 'POS Highlighting');
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pos-hl-pop-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML = '<img src="../assets/icons/close.svg" alt="">';
    closeBtn.addEventListener('click', closePopover);
    head.appendChild(titleEl);
    head.appendChild(closeBtn);
    pop.appendChild(head);

    // Body
    var body = document.createElement('div');
    body.className = 'pos-hl-pop-body';

    // Source tabs (AI tab hidden when dev feature disabled)
    var tabs = document.createElement('div');
    tabs.className = 'pos-hl-tabs';
    var tabWb = document.createElement('button');
    tabWb.type = 'button';
    tabWb.className = 'pos-hl-tab' + (activeSource === 'wordbank' ? ' active' : '');
    tabWb.innerHTML = '<img src="../assets/icons/book.svg" alt=""><span></span>';
    tabWb.querySelector('span').textContent = tr('viewerPosSourceWordbank', 'Wordbanks');
    tabs.appendChild(tabWb);

    var tabAi = document.createElement('button');
    tabAi.type = 'button';
    tabAi.className = 'pos-hl-tab' + (activeSource === 'ai' ? ' active' : '');
    tabAi.setAttribute('data-dev-feature', DEV_AI_KEY);
    if (!aiAllowed) tabAi.style.display = 'none';
    tabAi.innerHTML = '<img src="../assets/icons/sparkles.svg" alt=""><span></span>';
    tabAi.querySelector('span').textContent = tr('viewerPosSourceAi', 'AI');
    tabs.appendChild(tabAi);

    var tabBoth = document.createElement('button');
    tabBoth.type = 'button';
    tabBoth.className = 'pos-hl-tab' + (activeSource === 'both' ? ' active' : '');
    tabBoth.setAttribute('data-dev-feature', DEV_AI_KEY);
    if (!aiAllowed) tabBoth.style.display = 'none';
    tabBoth.innerHTML = '<img src="../assets/icons/layers.svg" alt=""><span></span>';
    tabBoth.querySelector('span').textContent = tr('viewerPosSourceBoth', 'Both');
    tabs.appendChild(tabBoth);
    body.appendChild(tabs);

    // Wordbank panel
    var wbPanel = document.createElement('div');
    wbPanel.style.display = (activeSource === 'wordbank' || activeSource === 'both') ? 'flex' : 'none';
    wbPanel.style.flexDirection = 'column';
    wbPanel.style.gap = '7px';
    var wbHint = document.createElement('div');
    wbHint.className = 'pos-hl-hint';
    wbHint.textContent = activeSource === 'both'
      ? tr('viewerPosBothHint', 'Highlights from selected wordbanks first, then uses local AI only for remaining unidentified words.')
      : tr('viewerPosWordbankHint', 'Matches headwords and inflected forms (otherForms) from selected Manage Database wordbanks.');
    wbPanel.appendChild(wbHint);
    var wbListEl = document.createElement('div');
    wbListEl.className = 'pos-hl-bank-list';
    wbListEl.innerHTML = '<div class="pos-hl-bank-empty"></div>';
    wbListEl.firstChild.textContent = tr('viewerPosLoadingBanks', 'Loading wordbanks...');
    wbPanel.appendChild(wbListEl);
    body.appendChild(wbPanel);

    // AI panel
    var aiPanel = document.createElement('div');
    aiPanel.style.display = (activeSource === 'ai' || activeSource === 'both') ? 'flex' : 'none';
    aiPanel.style.flexDirection = 'column';
    aiPanel.style.gap = '7px';
    var aiHint = document.createElement('div');
    aiHint.className = 'pos-hl-hint';
    aiHint.style.display = activeSource === 'ai' ? '' : 'none';
    aiHint.textContent = tr('viewerPosAiHint', 'Uses the local AI model to classify unique words on this page or note by part of speech.');
    aiPanel.appendChild(aiHint);
    var aiStatusEl = document.createElement('div');
    aiStatusEl.className = 'pos-hl-ai-status';
    aiStatusEl.style.display = 'none';
    var aiStatusText = document.createElement('span');
    var aiCancelBtn = document.createElement('button');
    aiCancelBtn.type = 'button';
    aiCancelBtn.className = 'pos-hl-link-btn';
    aiCancelBtn.textContent = tr('viewerPosCancel', 'Cancel');
    aiCancelBtn.addEventListener('click', function () {
      if (_activeAbort) {
        try { _activeAbort.abort(); } catch (_) {}
      }
    });
    aiStatusEl.appendChild(aiStatusText);
    aiStatusEl.appendChild(aiCancelBtn);
    aiPanel.appendChild(aiStatusEl);
    body.appendChild(aiPanel);

    // POS filter chips
    var chipsHead = document.createElement('div');
    chipsHead.className = 'pos-hl-chips-head';
    var chipsTitle = document.createElement('span');
    chipsTitle.textContent = tr('viewerPosTitle', 'POS Highlighting');
    var miniLinks = document.createElement('div');
    miniLinks.className = 'pos-hl-mini-links';
    var linkAll = document.createElement('button');
    linkAll.type = 'button';
    linkAll.className = 'pos-hl-link-btn';
    linkAll.textContent = tr('viewerPosSelectAll', 'All');
    var linkNone = document.createElement('button');
    linkNone.type = 'button';
    linkNone.className = 'pos-hl-link-btn';
    linkNone.textContent = tr('viewerPosSelectNone', 'None');
    miniLinks.appendChild(linkAll);
    miniLinks.appendChild(linkNone);
    chipsHead.appendChild(chipsTitle);
    chipsHead.appendChild(miniLinks);
    body.appendChild(chipsHead);

    var chipsWrap = document.createElement('div');
    chipsWrap.className = 'pos-hl-chips';
    var chipBtns = Object.create(null);

    function syncChips() {
      for (var i = 0; i < POS_CATEGORIES.length; i++) {
        var cat = POS_CATEGORIES[i];
        var b = chipBtns[cat.id];
        if (!b) continue;
        b.classList.toggle('is-hidden', hiddenPos.has(cat.id));
        var cntEl = b.querySelector('.pos-hl-chip-count');
        var cnt = currentCounts[cat.id] || 0;
        if (cntEl) cntEl.textContent = cnt > 0 ? String(cnt) : '';
      }
      var total = 0;
      Object.keys(currentCounts).forEach(function (k) { total += currentCounts[k] || 0; });
      statusBadge.textContent = total > 0
        ? tr('viewerPosMatchesCount', '{n} highlighted').replace('{n}', String(total))
        : '';
    }

    for (var i = 0; i < POS_CATEGORIES.length; i++) {
      (function (cat) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pos-hl-chip' + (hiddenPos.has(cat.id) ? ' is-hidden' : '');
        var sw = document.createElement('span');
        sw.className = 'pos-hl-swatch';
        sw.style.backgroundColor = cat.color;
        var lbl = document.createElement('span');
        lbl.textContent = tr(cat.labelKey, cat.fallback);
        var cnt = document.createElement('span');
        cnt.className = 'pos-hl-chip-count';
        btn.appendChild(sw);
        btn.appendChild(lbl);
        btn.appendChild(cnt);
        btn.addEventListener('click', function () {
          if (hiddenPos.has(cat.id)) hiddenPos.delete(cat.id);
          else hiddenPos.add(cat.id);
          syncChips();
          if (typeof opts.onTogglePos === 'function') opts.onTogglePos(cat.id, hiddenPos);
        });
        chipBtns[cat.id] = btn;
        chipsWrap.appendChild(btn);
      })(POS_CATEGORIES[i]);
    }
    body.appendChild(chipsWrap);
    pop.appendChild(body);

    // Footer
    var foot = document.createElement('div');
    foot.className = 'pos-hl-pop-foot';
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'pos-hl-btn danger';
    clearBtn.textContent = tr('viewerPosClear', 'Clear');
    var statusBadge = document.createElement('span');
    statusBadge.className = 'pos-hl-status-badge';
    function getApplyLabel(src) {
      if (src === 'ai') return opts.analyzeLabel || tr('viewerPosAnalyzePage', 'Analyze Page');
      if (src === 'both') return tr('viewerPosApplyBoth', 'DB + AI');
      return tr('viewerPosApply', 'Highlight');
    }

    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'pos-hl-btn primary';
    applyBtn.textContent = getApplyLabel(activeSource);

    foot.appendChild(clearBtn);
    foot.appendChild(statusBadge);
    foot.appendChild(applyBtn);
    pop.appendChild(foot);

    document.body.appendChild(pop);
    _popoverEl = pop;
    positionPopover(pop, opts.anchorEl);
    requestAnimationFrame(function () { pop.classList.add('open'); });
    syncChips();

    function setSource(src) {
      if ((src === 'ai' || src === 'both') && !isAiEnabled()) src = 'wordbank';
      activeSource = src;
      tabWb.classList.toggle('active', src === 'wordbank');
      tabAi.classList.toggle('active', src === 'ai');
      tabBoth.classList.toggle('active', src === 'both');
      wbPanel.style.display = (src === 'wordbank' || src === 'both') ? 'flex' : 'none';
      aiPanel.style.display = (src === 'ai' || src === 'both') ? 'flex' : 'none';
      wbHint.textContent = src === 'both'
        ? tr('viewerPosBothHint', 'Highlights from selected wordbanks first, then uses local AI only for remaining unidentified words.')
        : tr('viewerPosWordbankHint', 'Matches headwords and inflected forms (otherForms) from selected Manage Database wordbanks.');
      aiHint.style.display = src === 'ai' ? '' : 'none';
      applyBtn.textContent = getApplyLabel(src);
      if (typeof opts.onSourceChange === 'function') opts.onSourceChange(src);
      positionPopover(pop, opts.anchorEl);
    }

    tabWb.addEventListener('click', function () { setSource('wordbank'); });
    tabAi.addEventListener('click', function () { setSource('ai'); });
    tabBoth.addEventListener('click', function () { setSource('both'); });

    linkAll.addEventListener('click', function () {
      hiddenPos.clear();
      syncChips();
      if (typeof opts.onSetAllPos === 'function') opts.onSetAllPos(false, hiddenPos);
    });
    linkNone.addEventListener('click', function () {
      for (var k = 0; k < POS_CATEGORIES.length; k++) hiddenPos.add(POS_CATEGORIES[k].id);
      syncChips();
      if (typeof opts.onSetAllPos === 'function') opts.onSetAllPos(true, hiddenPos);
    });

    clearBtn.addEventListener('click', function () {
      if (typeof opts.onClear === 'function') opts.onClear();
      currentCounts = {};
      syncChips();
    });

    applyBtn.addEventListener('click', async function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (activeSource === 'wordbank') {
        var targets = selectedBanks === null ? bankFiles.slice() : selectedBanks.slice();
        applyBtn.disabled = true;
        try {
          if (typeof opts.onApplyWordbanks === 'function') {
            var nextCounts = await opts.onApplyWordbanks(targets);
            if (nextCounts && typeof nextCounts === 'object') currentCounts = nextCounts;
            syncChips();
          }
        } catch (err) {
          console.error('[PosHighlightEngine] onApplyWordbanks error:', err);
          if (typeof opts.onError === 'function') opts.onError(err);
        } finally {
          applyBtn.disabled = false;
        }
      } else if (activeSource === 'both') {
        if (!isAiEnabled() || typeof opts.onApplyBoth !== 'function') return;
        var bothTargets = selectedBanks === null ? bankFiles.slice() : selectedBanks.slice();
        if (_activeAbort) {
          try { _activeAbort.abort(); } catch (_) {}
        }
        var bothCtrl = new AbortController();
        _activeAbort = bothCtrl;
        applyBtn.disabled = true;
        aiStatusEl.style.display = 'flex';
        aiStatusText.textContent = tr('viewerPosAnalyzing', 'Analyzing ({done}/{total})...').replace('{done}', '0').replace('{total}', '...');
        try {
          var bothRes = await opts.onApplyBoth({
            filenames: bothTargets,
            signal: bothCtrl.signal,
            onProgress: function (p) {
              aiStatusText.textContent = tr('viewerPosAnalyzing', 'Analyzing ({done}/{total})...')
                .replace('{done}', String(p.done))
                .replace('{total}', String(p.total));
            }
          });
          if (bothRes && bothRes.counts) currentCounts = bothRes.counts;
          syncChips();
        } catch (err) {
          console.error('[PosHighlightEngine] onApplyBoth error:', err);
          if (typeof opts.onError === 'function') opts.onError(err);
        } finally {
          if (_activeAbort === bothCtrl) _activeAbort = null;
          aiStatusEl.style.display = 'none';
          applyBtn.disabled = false;
        }
      } else {
        if (!isAiEnabled() || typeof opts.onRunAi !== 'function') return;
        if (_activeAbort) {
          try { _activeAbort.abort(); } catch (_) {}
        }
        var ctrl = new AbortController();
        _activeAbort = ctrl;
        applyBtn.disabled = true;
        aiStatusEl.style.display = 'flex';
        aiStatusText.textContent = tr('viewerPosAnalyzing', 'Analyzing ({done}/{total})...').replace('{done}', '0').replace('{total}', '...');
        try {
          var res = await opts.onRunAi({
            signal: ctrl.signal,
            onProgress: function (p) {
              aiStatusText.textContent = tr('viewerPosAnalyzing', 'Analyzing ({done}/{total})...')
                .replace('{done}', String(p.done))
                .replace('{total}', String(p.total));
            }
          });
          if (res && res.counts) currentCounts = res.counts;
          syncChips();
        } catch (err) {
          console.error('[PosHighlightEngine] onRunAi error:', err);
          if (typeof opts.onError === 'function') opts.onError(err);
        } finally {
          if (_activeAbort === ctrl) _activeAbort = null;
          aiStatusEl.style.display = 'none';
          applyBtn.disabled = false;
        }
      }
    });

    function renderBankChecklist() {
      wbListEl.innerHTML = '';
      if (!bankFiles.length) {
        var empty = document.createElement('div');
        empty.className = 'pos-hl-bank-empty';
        empty.textContent = tr('viewerPosNoBanks', 'No wordbanks found in Manage Database.');
        wbListEl.appendChild(empty);
        return;
      }
      var allRow = document.createElement('label');
      allRow.className = 'pos-hl-bank-row is-all';
      var allChk = document.createElement('input');
      allChk.type = 'checkbox';
      allChk.checked = selectedBanks === null || selectedBanks.length === bankFiles.length;
      var allLbl = document.createElement('span');
      allLbl.className = 'pos-hl-bank-name';
      allLbl.textContent = tr('viewerPosAllBanks', 'All wordbanks') + ' (' + bankFiles.length + ')';
      allRow.appendChild(allChk);
      allRow.appendChild(allLbl);
      wbListEl.appendChild(allRow);

      var itemChks = [];
      allChk.addEventListener('change', function () {
        selectedBanks = allChk.checked ? null : [];
        for (var c = 0; c < itemChks.length; c++) itemChks[c].checked = allChk.checked;
        if (typeof opts.onBanksChange === 'function') opts.onBanksChange(selectedBanks);
      });

      for (var i = 0; i < bankFiles.length; i++) {
        (function (fname) {
          var row = document.createElement('label');
          row.className = 'pos-hl-bank-row';
          var chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = selectedBanks === null || selectedBanks.indexOf(fname) !== -1;
          chk.addEventListener('change', function () {
            var next = [];
            for (var x = 0; x < bankFiles.length; x++) {
              if (itemChks[x].checked) next.push(bankFiles[x]);
            }
            selectedBanks = (next.length === bankFiles.length) ? null : next;
            allChk.checked = next.length === bankFiles.length;
            if (typeof opts.onBanksChange === 'function') opts.onBanksChange(selectedBanks);
          });
          var name = document.createElement('span');
          name.className = 'pos-hl-bank-name';
          name.textContent = fname.replace(/\.js$/i, '');
          name.title = fname;
          row.appendChild(chk);
          row.appendChild(name);
          wbListEl.appendChild(row);
          itemChks.push(chk);
        })(bankFiles[i]);
      }
    }

    listWordbanks(false).then(function (files) {
      if (_popoverEl !== pop) return;
      bankFiles = files;
      renderBankChecklist();
      positionPopover(pop, opts.anchorEl);
    });

    var onDocDown = function (e) {
      if (!_popoverEl) return;
      if (_popoverEl.contains(e.target)) return;
      if (opts.anchorEl && opts.anchorEl.contains && opts.anchorEl.contains(e.target)) return;
      closePopover();
    };
    var onKey = function (e) {
      if (e.key === 'Escape') closePopover();
    };
    var unsubDev = (root.DevFeatures && typeof root.DevFeatures.onChange === 'function')
      ? root.DevFeatures.onChange(function () {
          var allowed = isAiEnabled();
          tabAi.style.display = allowed ? '' : 'none';
          tabBoth.style.display = allowed ? '' : 'none';
          if (!allowed && (activeSource === 'ai' || activeSource === 'both')) setSource('wordbank');
        })
      : function () {};

    setTimeout(function () {
      document.addEventListener('mousedown', onDocDown);
      document.addEventListener('keydown', onKey);
    }, 0);

    _popoverCleanup = function () {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
      if (typeof unsubDev === 'function') unsubDev();
    };
  }

  root.PosHighlightEngine = {
    DEV_AI_KEY: DEV_AI_KEY,
    POS_CATEGORIES: POS_CATEGORIES,
    isAiEnabled: isAiEnabled,
    normalizePosTag: normalizePosTag,
    listWordbanks: listWordbanks,
    loadWordbankEntries: loadWordbankEntries,
    loadWordPosData: loadWordPosData,
    buildWordPosMap: buildWordPosMap,
    applyClosedClassGuard: applyClosedClassGuard,
    detectMidSentenceProperNouns: detectMidSentenceProperNouns,
    ENGLISH_CLOSED_CLASS_POS: ENGLISH_CLOSED_CLASS_POS,
    extractUniqueWords: extractUniqueWords,
    classifyWordsWithAi: classifyWordsWithAi,
    applyMarksToElement: applyMarksToElement,
    clearMarksFromElement: clearMarksFromElement,
    renderPdfOverlay: renderPdfOverlay,
    clearPdfOverlay: clearPdfOverlay,
    setHiddenCategories: setHiddenCategories,
    countCategoriesInElement: countCategoriesInElement,
    openPopover: openPopover,
    closePopover: closePopover
  };
})(window);
