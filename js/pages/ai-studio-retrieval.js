/**
 * js/pages/ai-studio-retrieval.js
 * Lightweight offline section chunking & BM25-style passage retrieval for AI Studio.
 * Passes short attachments verbatim; automatically extracts the most relevant
 * passages (re-ordered in document order) when attached files exceed the model budget.
 */
(function (global) {
  'use strict';

  var DEFAULT_DIRECT_THRESHOLD = 6000;   // <= 6k chars: pass full text verbatim
  var DEFAULT_BUDGET_CHARS = 8500;       // ~2.1k tokens target for selected excerpts
  var TARGET_CHUNK_CHARS = 1000;
  var CHUNK_OVERLAP_CHARS = 140;

  var STOPWORDS = new Set([
    // EN
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
    'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its', 'may', 'new',
    'now', 'old', 'see', 'two', 'who', 'did', 'let', 'put', 'say', 'she', 'too', 'use',
    'this', 'that', 'with', 'from', 'they', 'been', 'have', 'were', 'what', 'when',
    'your', 'will', 'more', 'some', 'than', 'them', 'very', 'just', 'into', 'over',
    'also', 'about', 'after', 'could', 'there', 'their', 'which', 'would', 'these',
    'those', 'where', 'while', 'does', 'doing', 'being', 'between', 'file', 'document',
    // FR
    'les', 'des', 'une', 'est', 'dans', 'pour', 'pas', 'que', 'qui', 'sur', 'avec',
    'plus', 'par', 'mais', 'sont', 'comme', 'tout', 'tous', 'elle', 'vous', 'nous',
    'ils', 'elles', 'cette', 'ces', 'son', 'ses', 'leur', 'leurs', 'aux', 'fait',
    'etre', 'avoir', 'faire', 'sans', 'sous', 'entre', 'dont', 'fichier',
    // DE
    'der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'den', 'dem', 'des', 'mit',
    'von', 'auf', 'für', 'fur', 'nicht', 'auch', 'als', 'bei', 'noch', 'wie', 'aus',
    'nach', 'sind', 'wird', 'oder', 'aber', 'über', 'uber', 'wenn', 'dass', 'datei',
    // IT
    'che', 'per', 'una', 'con', 'non', 'del', 'della', 'dei', 'degli', 'delle', 'nel',
    'nella', 'nei', 'sono', 'come', 'piu', 'anche', 'ma', 'gli', 'loro', 'questo',
    'questa', 'questi', 'queste', 'quello', 'suo', 'sua', 'tutto', 'tutti'
  ]);

  function _normalize(str) {
    var s = String(str || '').toLowerCase();
    try {
      s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (_) {}
    return s;
  }

  function _tokenize(str, dropStopwords) {
    var norm = _normalize(str);
    var raw = norm.match(/[a-z0-9]{2,}/g) || [];
    if (!dropStopwords) return raw;
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (!STOPWORDS.has(raw[i])) out.push(raw[i]);
    }
    return out;
  }

  function _splitFileIntoChunks(fileObj) {
    var text = String((fileObj && fileObj.text) || '').replace(/\r\n/g, '\n').trim();
    if (!text) return [];
    if (text.length <= TARGET_CHUNK_CHARS + 200) {
      return [{
        relPath: fileObj.relPath || fileObj.name || 'file',
        name: fileObj.name || 'file',
        index: 0,
        totalChunks: 1,
        text: text
      }];
    }

    var chunks = [];
    var start = 0;
    var len = text.length;

    while (start < len) {
      var hardEnd = Math.min(len, start + TARGET_CHUNK_CHARS);
      var end = hardEnd;

      if (hardEnd < len) {
        var searchFloor = start + Math.floor(TARGET_CHUNK_CHARS * 0.55);
        var slice = text.slice(searchFloor, hardEnd);

        // Prefer paragraph break, then heading/line break, then sentence end
        var paraIdx = slice.lastIndexOf('\n\n');
        if (paraIdx !== -1) {
          end = searchFloor + paraIdx;
        } else {
          var lineIdx = slice.lastIndexOf('\n');
          if (lineIdx !== -1) {
            end = searchFloor + lineIdx;
          } else {
            var sentMatch = slice.match(/.*[.!?]\s+/);
            if (sentMatch && sentMatch[0]) {
              end = searchFloor + sentMatch[0].length;
            }
          }
        }
      }

      var chunkText = text.slice(start, end).trim();
      if (chunkText) {
        chunks.push({
          relPath: fileObj.relPath || fileObj.name || 'file',
          name: fileObj.name || 'file',
          index: chunks.length,
          totalChunks: 0,
          text: chunkText
        });
      }

      if (end >= len) break;
      var nextStart = Math.max(start + 1, end - CHUNK_OVERLAP_CHARS);
      // Avoid starting mid-word if possible
      var spaceAfter = text.indexOf(' ', nextStart);
      if (spaceAfter !== -1 && spaceAfter < end) {
        nextStart = spaceAfter + 1;
      }
      start = nextStart;
    }

    for (var i = 0; i < chunks.length; i++) {
      chunks[i].totalChunks = chunks.length;
    }
    // Tag chunks that overlap a <script>...</script> block so code queries can prioritize them
    var inScript = false;
    for (var j = 0; j < chunks.length; j++) {
      var low = chunks[j].text.toLowerCase();
      var hasOpen = low.indexOf('<script') !== -1;
      var hasClose = low.indexOf('</script') !== -1;
      if (inScript || hasOpen) chunks[j].inScript = true;
      var lastOpen = low.lastIndexOf('<script');
      var lastClose = low.lastIndexOf('</script');
      if (hasOpen || hasClose) {
        inScript = lastOpen > lastClose;
      }
    }
    return chunks;
  }

  function _scoreChunksBm25(allChunks, query) {
    var queryTerms = _tokenize(query, true);
    var uniqueTerms = [];
    var seen = new Set();
    for (var i = 0; i < queryTerms.length; i++) {
      if (!seen.has(queryTerms[i])) {
        seen.add(queryTerms[i]);
        uniqueTerms.push(queryTerms[i]);
      }
    }

    if (!uniqueTerms.length) {
      return allChunks.map(function (c, idx) {
        return { chunk: c, score: 0, origOrder: idx };
      });
    }

    var n = allChunks.length;
    var docTokensList = new Array(n);
    var docFreqs = Object.create(null);
    var totalLen = 0;

    for (var ci = 0; ci < n; ci++) {
      var toks = _tokenize(allChunks[ci].text, true);
      docTokensList[ci] = toks;
      totalLen += toks.length;
      var localSeen = new Set();
      for (var ti = 0; ti < toks.length; ti++) {
        var tk = toks[ti];
        if (!localSeen.has(tk)) {
          localSeen.add(tk);
          docFreqs[tk] = (docFreqs[tk] || 0) + 1;
        }
      }
    }

    var avgdl = Math.max(1, totalLen / Math.max(1, n));
    var k1 = 1.2;
    var b = 0.75;
    var normQuery = _normalize(query).trim();
    var phraseBonusTerm = (normQuery.length >= 6 && normQuery.indexOf(' ') !== -1) ? normQuery : '';
    var asksAboutScript = /\b(script|javascript|js|code|function|fonction|funktion|funzione|variable|event|handler|bug|error|erreur|fehler|errore|debug|logic|logique|logik|logica|const|let|var|dom)\b/.test(normQuery);

    var scored = new Array(n);
    for (var j = 0; j < n; j++) {
      var tokens = docTokensList[j];
      var dl = tokens.length || 1;
      var tfMap = Object.create(null);
      for (var k = 0; k < tokens.length; k++) {
        tfMap[tokens[k]] = (tfMap[tokens[k]] || 0) + 1;
      }

      var firstLine = _normalize((allChunks[j].text.split('\n')[0] || ''));
      var score = 0;
      for (var q = 0; q < uniqueTerms.length; q++) {
        var term = uniqueTerms[q];
        var tf = tfMap[term] || 0;
        if (!tf) continue;
        var df = docFreqs[term] || 0;
        var idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        var denom = tf + k1 * (1 - b + b * (dl / avgdl));
        score += idf * ((tf * (k1 + 1)) / denom);
        if (firstLine.indexOf(term) !== -1) score += 0.35 * idf;
      }

      if (phraseBonusTerm && _normalize(allChunks[j].text).indexOf(phraseBonusTerm) !== -1) {
        score += 2.0;
      }
      if (asksAboutScript && allChunks[j].inScript) {
        score += 3.0;
      }

      scored[j] = { chunk: allChunks[j], score: score, origOrder: j };
    }
    return scored;
  }

  function _pickRepresentative(allChunks, budgetChars) {
    var picked = [];
    var used = 0;
    var n = allChunks.length;
    if (n === 0) return picked;

    var maxSlots = Math.max(1, Math.floor(budgetChars / (TARGET_CHUNK_CHARS * 0.75)));
    var count = Math.min(n, maxSlots);
    var seenIdx = new Set();

    for (var s = 0; s < count; s++) {
      var idx = count === 1 ? 0 : Math.round((s * (n - 1)) / (count - 1));
      if (seenIdx.has(idx)) continue;
      seenIdx.add(idx);
      var ch = allChunks[idx];
      if (used + ch.text.length > budgetChars && picked.length > 0) break;
      picked.push({ chunk: ch, origOrder: idx });
      used += ch.text.length;
    }
    return picked;
  }

  function _getTotalChars(attachments) {
    var list = Array.isArray(attachments) ? attachments : [];
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      total += String((list[i] && list[i].text) || '').length;
    }
    return total;
  }

  function exceedsThreshold(attachments, options) {
    var opts = options || {};
    var directThreshold = typeof opts.directThreshold === 'number' ? opts.directThreshold : DEFAULT_DIRECT_THRESHOLD;
    var totalChars = _getTotalChars(attachments);
    return {
      exceeds: totalChars > directThreshold,
      totalChars: totalChars,
      threshold: directThreshold,
      fileCount: Array.isArray(attachments) ? attachments.length : 0
    };
  }

  /**
   * Build context text from an array of attached file objects:
   * [{ name, relPath, text, truncated }]
   * options.forceFull === true bypasses chunking/sampling and returns the entire context verbatim.
   */
  function buildContext(attachments, query, options) {
    var list = Array.isArray(attachments) ? attachments : [];
    if (!list.length) {
      return {
        contextText: '',
        usedRetrieval: false,
        totalChars: 0,
        selectedChars: 0,
        selectedChunks: 0,
        totalChunks: 0
      };
    }

    var opts = options || {};
    var directThreshold = typeof opts.directThreshold === 'number' ? opts.directThreshold : DEFAULT_DIRECT_THRESHOLD;
    var budgetChars = typeof opts.budgetChars === 'number' ? opts.budgetChars : DEFAULT_BUDGET_CHARS;
    var forceFull = Boolean(opts.forceFull);

    var totalChars = _getTotalChars(list);

    // Small enough or user chose full context: send full text verbatim with zero chunking
    if (forceFull || totalChars <= directThreshold) {
      var fullText = list.map(function (a) {
        return '--- File: ' + a.relPath + ' ---\n' + a.text;
      }).join('\n\n');
      return {
        contextText: fullText,
        usedRetrieval: false,
        forcedFull: forceFull && totalChars > directThreshold,
        totalChars: totalChars,
        selectedChars: totalChars,
        selectedChunks: list.length,
        totalChunks: list.length
      };
    }

    // Split all attached files into overlapping chunks
    var allChunks = [];
    for (var fi = 0; fi < list.length; fi++) {
      var fileChunks = _splitFileIntoChunks(list[fi]);
      for (var ci = 0; ci < fileChunks.length; ci++) {
        allChunks.push(fileChunks[ci]);
      }
    }

    var scored = _scoreChunksBm25(allChunks, query || '');
    var hasPositiveScore = scored.some(function (s) { return s.score > 0; });

    var chosen = [];
    var usedChars = 0;

    if (hasPositiveScore) {
      scored.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.origOrder - b.origOrder;
      });
      for (var si = 0; si < scored.length; si++) {
        var entry = scored[si];
        var len = entry.chunk.text.length;
        if (chosen.length > 0 && usedChars + len > budgetChars) continue;
        chosen.push(entry);
        usedChars += len;
        if (usedChars >= budgetChars) break;
      }
    } else {
      // Broad/summary query with no specific keyword matches: sample beginning, middle, end
      chosen = _pickRepresentative(allChunks, budgetChars);
      for (var ri = 0; ri < chosen.length; ri++) usedChars += chosen[ri].chunk.text.length;
    }

    // Re-order selected chunks into original reading order so the model reads coherently
    chosen.sort(function (a, b) { return a.origOrder - b.origOrder; });

    var parts = chosen.map(function (entry) {
      var c = entry.chunk;
      var header = c.totalChunks > 1
        ? ('--- File: ' + c.relPath + ' (excerpt ' + (c.index + 1) + '/' + c.totalChunks + ') ---')
        : ('--- File: ' + c.relPath + ' ---');
      return header + '\n' + c.text;
    });

    return {
      contextText: parts.join('\n\n'),
      usedRetrieval: true,
      totalChars: totalChars,
      selectedChars: usedChars,
      selectedChunks: chosen.length,
      totalChunks: allChunks.length
    };
  }

  global.AiStudioRetrieval = {
    DIRECT_THRESHOLD: DEFAULT_DIRECT_THRESHOLD,
    getTotalChars: _getTotalChars,
    exceedsThreshold: exceedsThreshold,
    buildContext: buildContext,
    splitFileIntoChunks: _splitFileIntoChunks
  };
})(typeof window !== 'undefined' ? window : this);
