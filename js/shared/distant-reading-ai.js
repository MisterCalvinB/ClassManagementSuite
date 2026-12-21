/**
 * Class Management Tools — Shared Local AI Distant Reading Analysis
 * Uses window.SlmService to enrich:
 *  1. Book-specific Theme Discovery (seed-and-expand -> exact corpus hit scoring)
 *  2. Segment-by-Segment Narrative Arc (valence, tension, mood, summary, turning points)
 *
 * Development feature gated behind DevFeatures key: 'aiDistantReading'.
 */
(function (root) {
  'use strict';

  var DEV_KEY = 'aiDistantReading';

  var LANG_NAMES = {
    en: 'English',
    fr: 'French',
    de: 'German',
    it: 'Italian'
  };

  function isEnabled() {
    if (!root.DevFeatures || typeof root.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(root.DevFeatures.isEnabled(DEV_KEY));
  }

  function langName(code) {
    var c = String(code || 'en').slice(0, 2).toLowerCase();
    return LANG_NAMES[c] || 'English';
  }

  function clamp(num, min, max, fallback) {
    var n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function round2(num) {
    var n = Number(num);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }

  function extractJsonBlock(text, isArray) {
    var s = String(text || '').trim();
    if (!s) return null;

    // Prefer SlmService's battle-tested extractor/repairer when available
    if (root.SlmService && typeof root.SlmService.extractJsonFromText === 'function') {
      try {
        var repaired = root.SlmService.extractJsonFromText(s);
        if (repaired != null) {
          if (isArray && Array.isArray(repaired)) return repaired;
          if (isArray && repaired && typeof repaired === 'object') {
            var arrVal = repaired.themes || repaired.items || repaired.results || repaired.data;
            if (Array.isArray(arrVal)) return arrVal;
          }
          if (!isArray && repaired && typeof repaired === 'object' && !Array.isArray(repaired)) return repaired;
        }
      } catch (_) {}
    }

    // Strip <think>...</think> reasoning blocks if present
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    // Strip markdown fences if present
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) s = fence[1].trim();

    var openChar = isArray ? '[' : '{';
    var closeChar = isArray ? ']' : '}';
    var start = s.indexOf(openChar);
    var end = s.lastIndexOf(closeChar);
    if (start !== -1 && end > start) {
      var candidate = s.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
      try {
        return JSON.parse(candidate);
      } catch (_) {}
    }
    try {
      var parsed = JSON.parse(s.replace(/,\s*([}\]])/g, '$1'));
      if (isArray && parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
        var nested = parsed.themes || parsed.items || parsed.results || parsed.data;
        if (Array.isArray(nested)) return nested;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function sampleExcerpts(rawText, count, charsEach) {
    var clean = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    var n = Math.max(1, count || 5);
    var size = Math.max(120, charsEach || 420);
    if (clean.length <= size * n) {
      return [clean.slice(0, size * n)];
    }
    var out = [];
    var step = Math.floor((clean.length - size) / Math.max(1, n - 1));
    for (var i = 0; i < n; i++) {
      var start = i * step;
      out.push(clean.slice(start, start + size).trim());
    }
    return out;
  }

  function buildSegments(rawText, sections, targetCount) {
    var maxSegs = Math.max(4, Math.min(12, targetCount || 8));
    if (Array.isArray(sections) && sections.length >= 4 && sections.length <= maxSegs) {
      return sections.map(function (sec, idx) {
        var txt = String(sec.text || '').replace(/\s+/g, ' ').trim();
        return {
          index: idx,
          label: String(sec.title || ('S' + (idx + 1))).slice(0, 28),
          text: txt
        };
      }).filter(function (s) { return s.text.length > 40; });
    }

    var words = String(rawText || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (words.length < 40) return [];
    var segCount = Math.min(maxSegs, Math.max(4, Math.floor(words.length / 80)));
    var sliceSize = Math.ceil(words.length / segCount);
    var segments = [];
    for (var i = 0; i < segCount; i++) {
      var start = i * sliceSize;
      var end = Math.min(words.length, start + sliceSize);
      if (end <= start) break;
      segments.push({
        index: i,
        label: Math.round(((i + 0.5) / segCount) * 100) + '%',
        text: words.slice(start, end).join(' ')
      });
    }
    return segments;
  }

  function compactSegmentSnippet(text, maxChars) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    var cap = Math.max(300, maxChars || 950);
    if (clean.length <= cap) return clean;
    var part = Math.floor(cap / 3) - 10;
    var mid = Math.floor((clean.length - part) / 2);
    return clean.slice(0, part) + ' [...] ' + clean.slice(mid, mid + part) + ' [...] ' + clean.slice(clean.length - part);
  }

  async function ensureModelReady(options) {
    if (!root.SlmService || typeof root.SlmService.generateText !== 'function') {
      throw new Error('Local AI service (SlmService) is unavailable.');
    }
    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({
        promptDownloadIfMissing: Boolean(options && options.promptDownloadIfMissing)
      });
      if (!ready || !ready.ok) {
        throw new Error((ready && ready.error) || 'No local AI model is ready.');
      }
      return ready.modelId || '';
    }
    return '';
  }

  /**
   * Discover book-specific themes using local AI, then score them against the actual text.
   *
   * @param {string} rawText
   * @param {object} options - { lang, bookTitle, keyphrases, sections, maxThemes, onProgress }
   * @returns {Promise<{ aiThemes: Array, fields: Array, modelId: string }>}
   */
  async function discoverThemes(rawText, options) {
    var opts = options || {};
    var lang = String(opts.lang || 'en').slice(0, 2).toLowerCase();
    var bookTitle = String(opts.bookTitle || 'Untitled');
    var maxThemes = Math.max(4, Math.min(8, Number(opts.maxThemes) || 6));
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};

    var modelId = await ensureModelReady(opts);
    onProgress(15, 'Preparing theme evidence...');

    // Gather statistical keyphrase hints
    var kpTerms = [];
    if (opts.keyphrases) {
      var kpList = Array.isArray(opts.keyphrases)
        ? opts.keyphrases
        : (Array.isArray(opts.keyphrases.keyphrases) ? opts.keyphrases.keyphrases : []);
      var kwList = (!Array.isArray(opts.keyphrases) && Array.isArray(opts.keyphrases.keywords))
        ? opts.keyphrases.keywords
        : [];
      kpList.slice(0, 12).forEach(function (k) {
        var t = k.phrase || k.term || k.word;
        if (t) kpTerms.push(t);
      });
      kwList.slice(0, 12).forEach(function (k) {
        var t = k.term || k.phrase || k.word;
        if (t) kpTerms.push(t);
      });
    } else if (root.DistantReadingThemes && typeof root.DistantReadingThemes.extractKeyphrases === 'function') {
      try {
        var kpRes = await root.DistantReadingThemes.extractKeyphrases(rawText, { lang: lang });
        (kpRes.keyphrases || []).slice(0, 12).forEach(function (k) { if (k.phrase) kpTerms.push(k.phrase); });
        (kpRes.keywords || []).slice(0, 12).forEach(function (k) { if (k.term) kpTerms.push(k.term); });
      } catch (_) {}
    }

    var excerpts = sampleExcerpts(rawText, 5, 420);
    var titles = Array.isArray(opts.sections)
      ? opts.sections.slice(0, 16).map(function (s) { return s.title; }).filter(Boolean)
      : [];

    var systemPrompt = 'You are a literary analyst. Output ONLY a valid JSON array with no markdown commentary or extra text. Keep all JSON keys in English. Base themes strictly on the provided titles, keyphrases, and excerpts.';
    var userPrompt =
      'Identify up to ' + maxThemes + ' literary themes or motifs grounded in the provided excerpts and keyphrases' + (bookTitle ? (' from ' + JSON.stringify(bookTitle)) : '') + '. ' +
      'Write theme labels and short descriptions in ' + langName(lang) + '. ' +
      'For each theme, provide 6 to 10 single-word lowercase terms IN ' + langName(lang).toUpperCase() + ' drawn from or directly matching the provided excerpts and keyphrases so we can count exact occurrences. Do not invent plot details not present in the excerpts.\n' +
      'Return ONLY a JSON array of objects matching this schema:\n' +
      '[{"label":"Theme name","description":"One concise sentence.","terms":["word1","word2","word3"]}]\n\n' +
      (titles.length ? 'Chapter/Section titles: ' + titles.join(' | ') + '\n' : '') +
      (kpTerms.length ? 'Top statistical keyphrases: ' + kpTerms.join(', ') + '\n' : '') +
      'Representative excerpts:\n"""\n' +
      excerpts.map(function (ex, idx) { return '[' + (idx + 1) + '] ' + ex; }).join('\n') +
      '\n"""';

    onProgress(35, 'Discovering themes with local AI...');
    var response = await root.SlmService.generateText({
      systemPrompt: systemPrompt,
      userPrompt: userPrompt,
      temperature: 0.25,
      maxNewTokens: 900,
      stopOnJsonComplete: true,
      enableThinking: false,
      promptDownloadIfMissing: Boolean(opts.promptDownloadIfMissing)
    });
    if (response && response.ok === false) {
      throw new Error(response.error || 'Local AI theme discovery failed.');
    }
    var rawOut = typeof response === 'string' ? response : (response && (response.text || response.content || ''));
    var parsed = extractJsonBlock(rawOut, true);
    if (!Array.isArray(parsed) || !parsed.length) {
      console.warn('[DistantReadingAi] Raw theme discovery output:', rawOut);
      throw new Error('Local AI returned invalid JSON for theme discovery.');
    }

    var palette = ['#5b8fcc', '#6abf8e', '#e2c96e', '#8b7cc2', '#c96b6b', '#5ea6a6'];
    var normalized = parsed.slice(0, maxThemes).map(function (item, idx) {
      var label = String((item && (item.label || item.name || item.theme)) || '').trim();
      var description = String((item && item.description) || '').trim();
      var terms = Array.isArray(item && item.terms)
        ? item.terms.map(function (t) { return String(t || '').toLowerCase().trim(); }).filter(Boolean).slice(0, 12)
        : [];
      return {
        id: 'ai_theme_' + (idx + 1),
        label: label || ('Theme ' + (idx + 1)),
        description: description,
        terms: terms,
        color: palette[idx % palette.length],
        aiGenerated: true
      };
    }).filter(function (t) { return t.label && t.terms.length > 0; });

    if (!normalized.length) {
      throw new Error('No usable AI themes could be parsed.');
    }

    // Score discovered themes against the full text for grounded exact hit counts
    var fields = normalized.map(function (t) {
      return {
        id: t.id,
        label: t.label,
        description: t.description,
        terms: t.terms,
        color: t.color,
        hits: 0,
        count: 0,
        per10k: 0,
        density: 0,
        aiGenerated: true
      };
    });

    if (root.DistantReadingThemes && typeof root.DistantReadingThemes.analyzeSemanticFields === 'function') {
      var scored = await root.DistantReadingThemes.analyzeSemanticFields(rawText, normalized, { lang: lang });
      var aiMap = {};
      normalized.forEach(function (t) { aiMap[t.id] = t; });
      // Keep AI-discovered themes first, followed by highest-hit built-in themes
      var aiScored = scored.filter(function (f) { return Boolean(aiMap[f.id]); }).map(function (f) {
        var meta = aiMap[f.id];
        return Object.assign({}, f, {
          description: meta.description,
          terms: meta.terms,
          count: f.hits,
          density: f.per10k,
          aiGenerated: true
        });
      });
      var builtInScored = scored.filter(function (f) { return !aiMap[f.id]; }).slice(0, 6).map(function (f) {
        return Object.assign({}, f, { count: f.hits, density: f.per10k });
      });
      fields = aiScored.concat(builtInScored);
    }

    onProgress(100, 'AI themes ready.');
    return { aiThemes: normalized, fields: fields, modelId: modelId };
  }

  /**
   * Analyze the narrative arc segment-by-segment using local AI.
   *
   * @param {string} rawText
   * @param {object} options - { lang, bookTitle, sections, segmentCount, onProgress, shouldAbort }
   * @returns {Promise<{ arc: Array, modelId: string }>}
   */
  async function analyzeNarrativeArc(rawText, options) {
    var opts = options || {};
    var lang = String(opts.lang || 'en').slice(0, 2).toLowerCase();
    var bookTitle = String(opts.bookTitle || 'Untitled');
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var shouldAbort = typeof opts.shouldAbort === 'function' ? opts.shouldAbort : function () { return false; };

    var modelId = await ensureModelReady(opts);
    var segments = buildSegments(rawText, opts.sections, opts.segmentCount || 8);
    if (!segments.length) {
      throw new Error('Text is too short for an AI narrative arc.');
    }

    var systemPrompt = 'You are a literary analyst. Output ONLY a single valid JSON object with no markdown commentary or extra text.';
    var arc = [];

    for (var i = 0; i < segments.length; i++) {
      if (shouldAbort()) break;
      var seg = segments[i];
      var pct = Math.round(((i + 0.2) / segments.length) * 100);
      onProgress(pct, 'Analyzing arc segment ' + (i + 1) + '/' + segments.length + '...');

      var snippet = compactSegmentSnippet(seg.text, 900);
      var moodExample = lang === 'en' ? ' (e.g. wistful, tense, tender, bitter, hopeful)' : '';
      var prompt =
        'Analyze segment ' + (i + 1) + ' of ' + segments.length + ' (' + JSON.stringify(seg.label) + ')' + (bookTitle ? (' from ' + JSON.stringify(bookTitle)) : '') + '. ' +
        'Write mood and summary in ' + langName(lang) + '. Keep all JSON keys in English. Do not invent plot events not present in this excerpt.\n' +
        'Return ONLY a JSON object with these keys:\n' +
        '- valence: float from -1.0 (bleak/sad/hostile) to +1.0 (warm/hopeful/joyful). Avoid 0.0 if the passage has a clear tone (e.g. melancholy = -0.35, comfort/relief = +0.35).\n' +
        '- tension: float from 0.0 (calm/reflective) to 1.0 (urgent conflict/climax).\n' +
        '- mood: one concrete emotion adjective in ' + langName(lang) + moodExample + '.\n' +
        '- summary: one specific sentence about what happens or shifts in THIS excerpt only.\n' +
        '- isTurningPoint: true only if a major realization, reveal, or shift occurs.\n\n' +
        'Excerpt:\n"""\n' + snippet + '\n"""';

      var entry = {
        index: i,
        segment: i + 1,
        label: seg.label,
        valence: 0,
        score: 0,
        netValence: 0,
        smoothedValence: 0,
        tension: 0.5,
        mood: '',
        summary: '',
        isTurningPoint: false,
        aiGenerated: true
      };

      try {
        var resp = await root.SlmService.generateText({
          systemPrompt: systemPrompt,
          userPrompt: prompt,
          temperature: 0.2,
          maxNewTokens: 300,
          stopOnJsonComplete: true,
          enableThinking: false,
          promptDownloadIfMissing: Boolean(opts.promptDownloadIfMissing)
        });
        if (resp && resp.ok === false) {
          throw new Error(resp.error || 'Arc segment generation failed.');
        }
        var rawOut = typeof resp === 'string' ? resp : (resp && (resp.text || resp.content || ''));
        var obj = extractJsonBlock(rawOut, false);
        if (obj && typeof obj === 'object') {
          var v = clamp(obj.valence, -1, 1, 0);
          var t = clamp(obj.tension, 0, 1, 0.5);
          // Scale valence to -10..10 for compatibility with existing netValence charts
          var scaledV = round2(v * 10);
          entry.valence = round2(v);
          entry.score = scaledV;
          entry.netValence = scaledV;
          entry.smoothedValence = scaledV;
          entry.tension = round2(t);
          var rawMood = String(obj.mood || '').trim().slice(0, 32);
          entry.mood = /^(word|mood|adjective)$/i.test(rawMood) ? '' : rawMood;
          var rawSumm = String(obj.summary || '').trim().slice(0, 220);
          entry.summary = /one (?:short|specific) sentence (?:describing|about) what (?:happens or )?shifts/i.test(rawSumm) ? '' : rawSumm;
          entry.isTurningPoint = Boolean(obj.isTurningPoint);
        }
      } catch (err) {
        console.warn('[DistantReadingAi] Segment ' + (i + 1) + ' failed:', err);
      }
      arc.push(entry);
    }

    // 3-point moving average smoothing on netValence
    for (var j = 0; j < arc.length; j++) {
      var prev = j > 0 ? arc[j - 1].netValence : arc[j].netValence;
      var next = j < arc.length - 1 ? arc[j + 1].netValence : arc[j].netValence;
      arc[j].smoothedValence = round2((prev + arc[j].netValence + next) / 3);
    }

    onProgress(100, 'AI narrative arc ready.');
    return { arc: arc, modelId: modelId };
  }

  /**
   * Convenience helper running both AI Theme Discovery and AI Narrative Arc.
   */
  async function analyzeThemesAndArc(rawText, options) {
    var opts = options || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};

    onProgress(5, 'Starting AI theme discovery...');
    var themesRes = await discoverThemes(rawText, Object.assign({}, opts, {
      onProgress: function (pct, msg) {
        onProgress(Math.round(pct * 0.4), msg);
      }
    }));

    var arcRes = await analyzeNarrativeArc(rawText, Object.assign({}, opts, {
      onProgress: function (pct, msg) {
        onProgress(40 + Math.round(pct * 0.6), msg);
      }
    }));

    return {
      aiThemes: themesRes.aiThemes,
      fields: themesRes.fields,
      arc: arcRes.arc,
      modelId: arcRes.modelId || themesRes.modelId || ''
    };
  }

  var api = {
    DEV_KEY: DEV_KEY,
    isEnabled: isEnabled,
    discoverThemes: discoverThemes,
    analyzeNarrativeArc: analyzeNarrativeArc,
    analyzeThemesAndArc: analyzeThemesAndArc
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DistantReadingAi = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
