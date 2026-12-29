/**
 * js/manage-database/ai-word-sort-engine.js
 * Pure domain engine for AI Word Sorting in Manage Database (wordbanks).
 * Supports two-phase chunked grouping via local SlmService.generateJson and a
 * fast deterministic local heuristic fallback (zero DOM coupling).
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbAiWordSortEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  var DEFAULT_BATCH_SIZE = 40;
  var DEFAULT_MAX_GROUPS = 8;
  var MIN_GROUPS = 3;
  var MAX_GROUPS = 20;

  var STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'into', 'about', 'after', 'before',
    'over', 'under', 'between', 'through', 'during', 'without', 'within', 'along', 'such',
    'have', 'has', 'had', 'does', 'did', 'done', 'being', 'been', 'were', 'was', 'are', 'not',
    'but', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'than',
    'then', 'when', 'where', 'which', 'what', 'who', 'whom', 'whose', 'how', 'why', 'very',
    'also', 'just', 'only', 'more', 'most', 'some', 'any', 'each', 'other', 'their', 'there',
    'they', 'them', 'your', 'ours', 'its', 'used', 'make', 'made', 'making', 'person', 'thing',
    'things', 'state', 'quality', 'action', 'way', 'kind', 'type', 'one', 'two', 'three',
    'someone', 'something', 'often', 'especially', 'relating', 'related', 'having', 'causes',
    'les', 'des', 'une', 'est', 'sont', 'pour', 'dans', 'par', 'sur', 'avec', 'plus', 'qui',
    'que', 'dont', 'tout', 'tous', 'autre', 'fait', 'faire', 'comme', 'très', 'sans', 'sous',
    'der', 'die', 'das', 'und', 'ein', 'eine', 'mit', 'von', 'für', 'auf', 'ist', 'sind', 'nicht',
    'che', 'del', 'della', 'per', 'con', 'una', 'uno', 'gli', 'sono', 'come', 'più', 'non'
  ]);

  function _cleanStr(val) {
    return String(val == null ? '' : val).replace(/\s+/g, ' ').trim();
  }

  function _normLabel(val) {
    return _cleanStr(val).toLowerCase();
  }

  function _titleCase(str) {
    var s = _cleanStr(str);
    if (!s) return '';
    return s.replace(/\b\p{L}/gu, function (ch) { return ch.toUpperCase(); });
  }

  function _splitList(val) {
    if (Array.isArray(val)) {
      return val.map(_cleanStr).filter(Boolean);
    }
    if (typeof val === 'string') {
      return val.split(/[;,]+/).map(_cleanStr).filter(Boolean);
    }
    return [];
  }

  function _clampMaxGroups(n) {
    var v = parseInt(n, 10);
    if (!Number.isFinite(v)) return DEFAULT_MAX_GROUPS;
    if (v < MIN_GROUPS) return MIN_GROUPS;
    if (v > MAX_GROUPS) return MAX_GROUPS;
    return v;
  }

  function _makeGroupId(prefix) {
    return (prefix || 'grp') + '_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36);
  }

  function _uniqueStrings(list) {
    var seen = new Set();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var s = _cleanStr(list[i]);
      if (!s) continue;
      var k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  function collectWordEntries(records) {
    var list = Array.isArray(records) ? records : [];
    var out = [];
    var seen = new Set();

    for (var i = 0; i < list.length; i++) {
      var rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      var fi = rec._fi !== undefined ? rec._fi : 0;
      var ri = rec._ri !== undefined ? rec._ri : i;
      var key = String(rec._key || (fi + ':' + ri));
      if (seen.has(key)) continue;

      var word = _cleanStr(rec.word || rec.term || rec.w || '');
      if (!word) continue;

      seen.add(key);
      var def = _cleanStr(rec.definition || rec.def || '');
      if (def.length > 96) def = def.slice(0, 93).trim() + '...';

      out.push({
        key: key,
        fi: fi,
        ri: ri,
        word: word,
        partOfSpeech: _cleanStr(rec.partOfSpeech || rec.pos || ''),
        level: _cleanStr(rec.level || rec.lvl || ''),
        definition: def,
        theme: _splitList(rec.theme || rec.thm || ''),
        keywords: _splitList(rec.keywords || rec.kw || []),
        domain: _cleanStr(rec.domain || rec.dom || ''),
        root: _cleanStr(rec.root || rec.rt || ''),
        synonyms: _splitList(rec.synonyms || rec.syn || []).slice(0, 5),
        hypernym: _splitList(rec.hypernym || rec.hyper || []).slice(0, 3)
      });
    }
    return out;
  }

  function _extractTokens(text) {
    var raw = String(text || '').toLowerCase()
      .replace(/[^\p{L}\p{N}\s'-]+/gu, ' ')
      .split(/\s+/);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var tok = raw[i].replace(/^['-]+|['-]+$/g, '');
      if (tok.length < 4) continue;
      if (STOP_WORDS.has(tok)) continue;
      out.push(tok);
    }
    return out;
  }

  function _stemToken(tok) {
    if (tok.length <= 5) return tok;
    return tok
      .replace(/(ization|isation|ations|ition|ement|ment|ness|able|ible|ious|eous|tion|sion|ings|ated|ator|ally|ity)$/, '')
      .replace(/(ing|ers|est|ies|ied|ion|ous|ive|ful|ism|ist|ed|es|ly|s)$/, '') || tok;
  }

  function _finalizeResult(rawGroups, allEntries, meta) {
    var validKeys = new Set();
    for (var i = 0; i < allEntries.length; i++) validKeys.add(allEntries[i].key);

    var mode = (meta && (meta.mode === 'themes' || meta.mode === 'keywords' || meta.mode === 'both'))
      ? meta.mode
      : 'themes';
    var allowMulti = Boolean(meta && meta.allowMultiGroup);

    var groupMap = new Map();
    for (var g = 0; g < rawGroups.length; g++) {
      var rg = rawGroups[g];
      if (!rg) continue;
      var name = _cleanStr(rg.name || rg.label || '');
      if (!name) continue;
      var kind = rg.kind === 'keyword' ? 'keyword' : (rg.kind === 'theme' ? 'theme' : (mode === 'keywords' ? 'keyword' : 'theme'));
      var norm = name.toLowerCase();
      if (!groupMap.has(norm)) {
        groupMap.set(norm, {
          id: rg.id || _makeGroupId(kind === 'keyword' ? 'kw' : 'th'),
          name: name,
          kind: kind,
          enabled: rg.enabled !== false,
          keywords: _uniqueStrings(Array.isArray(rg.keywords) ? rg.keywords : []),
          keys: []
        });
      }
      var target = groupMap.get(norm);
      if (Array.isArray(rg.keywords) && rg.keywords.length) {
        target.keywords = _uniqueStrings(target.keywords.concat(rg.keywords));
      }
      var incoming = Array.isArray(rg.keys) ? rg.keys : [];
      for (var k = 0; k < incoming.length; k++) {
        var rk = String(incoming[k] || '');
        if (!validKeys.has(rk)) continue;
        if (target.keys.indexOf(rk) === -1) target.keys.push(rk);
      }
    }

    var groups = Array.from(groupMap.values()).filter(function (gr) {
      return gr.keys.length > 0;
    });

    if (!allowMulti) {
      var claimed = new Set();
      groups.sort(function (a, b) { return b.keys.length - a.keys.length; });
      for (var gi = 0; gi < groups.length; gi++) {
        var filtered = [];
        for (var ki = 0; ki < groups[gi].keys.length; ki++) {
          var key = groups[gi].keys[ki];
          if (!claimed.has(key)) {
            claimed.add(key);
            filtered.push(key);
          }
        }
        groups[gi].keys = filtered;
      }
      groups = groups.filter(function (gr) { return gr.keys.length > 0; });
    }

    var assigned = new Set();
    var suggestedThemes = [];
    var suggestedKeywords = [];
    for (var j = 0; j < groups.length; j++) {
      var gr = groups[j];
      for (var m = 0; m < gr.keys.length; m++) assigned.add(gr.keys[m]);
      if (gr.kind === 'keyword') {
        suggestedKeywords.push(gr.name);
      } else {
        suggestedThemes.push(gr.name);
      }
      for (var kw = 0; kw < gr.keywords.length; kw++) {
        suggestedKeywords.push(gr.keywords[kw]);
      }
    }

    var ungroupedKeys = [];
    for (var u = 0; u < allEntries.length; u++) {
      if (!assigned.has(allEntries[u].key)) ungroupedKeys.push(allEntries[u].key);
    }

    return {
      source: (meta && meta.source) || 'heuristic',
      mode: mode,
      suggestedThemes: _uniqueStrings(suggestedThemes),
      suggestedKeywords: _uniqueStrings(suggestedKeywords),
      groups: groups,
      ungroupedKeys: ungroupedKeys,
      fallbackReason: (meta && meta.fallbackReason) || ''
    };
  }

  /**
   * Fast offline heuristic grouping using existing metadata and definition/synonym token overlap.
   */
  function runHeuristicSort(entries, options) {
    options = options || {};
    var list = Array.isArray(entries) ? entries : [];
    var mode = (options.mode === 'themes' || options.mode === 'keywords' || options.mode === 'both')
      ? options.mode
      : 'themes';
    var maxGroups = _clampMaxGroups(options.maxGroups);
    var allowMulti = Boolean(options.allowMultiGroup);

    if (!list.length) {
      return _finalizeResult([], [], { source: 'heuristic', mode: mode, allowMultiGroup: allowMulti });
    }

    var buckets = new Map();
    function addVote(label, kind, entryKey, weight) {
      var clean = _cleanStr(label);
      if (!clean || clean.length < 2) return;
      var norm = clean.toLowerCase();
      if (!buckets.has(norm)) {
        buckets.set(norm, {
          name: _titleCase(clean),
          kind: kind,
          keys: [],
          keySet: new Set(),
          score: 0
        });
      }
      var b = buckets.get(norm);
      if (!b.keySet.has(entryKey)) {
        b.keySet.add(entryKey);
        b.keys.push(entryKey);
        b.score += (weight || 1);
      }
    }

    var stemDocs = new Map(); // stem -> { displayCounts: Map<token, count>, keys: Set }

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (mode === 'themes' || mode === 'both') {
        for (var t = 0; t < e.theme.length; t++) addVote(e.theme[t], 'theme', e.key, 3);
        if (e.domain) addVote(e.domain, 'theme', e.key, 2.5);
        for (var h = 0; h < e.hypernym.length; h++) addVote(e.hypernym[h], 'theme', e.key, 2);
      }
      if (mode === 'keywords' || mode === 'both') {
        for (var k = 0; k < e.keywords.length; k++) addVote(e.keywords[k], 'keyword', e.key, 3);
        if (e.root && e.root.length >= 3) addVote(e.root, 'keyword', e.key, 2);
        for (var s = 0; s < e.synonyms.length; s++) addVote(e.synonyms[s], 'keyword', e.key, 1.5);
      }

      var tokenSource = [e.definition].concat(e.synonyms).concat(e.hypernym).join(' ');
      var tokens = _extractTokens(tokenSource);
      var seenStems = new Set();
      for (var ti = 0; ti < tokens.length; ti++) {
        var tok = tokens[ti];
        var st = _stemToken(tok);
        if (st.length < 3 || seenStems.has(st)) continue;
        seenStems.add(st);
        if (!stemDocs.has(st)) {
          stemDocs.set(st, { displayCounts: new Map(), keys: new Set() });
        }
        var sd = stemDocs.get(st);
        sd.keys.add(e.key);
        sd.displayCounts.set(tok, (sd.displayCounts.get(tok) || 0) + 1);
      }
    }

    // Promote recurring definition/synonym stems (appearing in >= 2 records)
    stemDocs.forEach(function (sd) {
      if (sd.keys.size < 2) return;
      var bestTok = '';
      var bestCount = -1;
      sd.displayCounts.forEach(function (cnt, tok) {
        if (cnt > bestCount || (cnt === bestCount && tok.length < bestTok.length)) {
          bestCount = cnt;
          bestTok = tok;
        }
      });
      if (!bestTok) return;
      var kind = mode === 'keywords' ? 'keyword' : (mode === 'themes' ? 'theme' : 'keyword');
      var norm = bestTok.toLowerCase();
      if (!buckets.has(norm)) {
        buckets.set(norm, {
          name: _titleCase(bestTok),
          kind: kind,
          keys: Array.from(sd.keys),
          keySet: new Set(sd.keys),
          score: sd.keys.size * 1.1
        });
      }
    });

    // Keep meaningful groups (size >= 2 when we have enough records) and cap to maxGroups
    var candidates = Array.from(buckets.values()).filter(function (b) {
      return list.length <= 4 ? b.keys.length >= 1 : b.keys.length >= 2;
    });

    candidates.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.keys.length - a.keys.length;
    });

    var selected = candidates.slice(0, maxGroups);
    var rawGroups = selected.map(function (b) {
      return {
        name: b.name,
        kind: b.kind,
        keywords: b.kind === 'keyword' ? [b.name.toLowerCase()] : [],
        keys: b.keys
      };
    });

    // Fallback when nothing formed pairs: group by partOfSpeech
    if (!rawGroups.length) {
      var posMap = new Map();
      for (var p = 0; p < list.length; p++) {
        var pos = _titleCase(list[p].partOfSpeech || '');
        if (!pos) continue;
        if (!posMap.has(pos)) posMap.set(pos, []);
        posMap.get(pos).push(list[p].key);
      }
      posMap.forEach(function (keys, posName) {
        if (keys.length >= 2) {
          rawGroups.push({
            name: posName,
            kind: mode === 'keywords' ? 'keyword' : 'theme',
            keywords: [],
            keys: keys
          });
        }
      });
    }

    return _finalizeResult(rawGroups, list, {
      source: 'heuristic',
      mode: mode,
      allowMultiGroup: allowMulti,
      fallbackReason: options.fallbackReason || ''
    });
  }

  function _formatBatchLines(batch, indexOffset) {
    var lines = [];
    for (var i = 0; i < batch.length; i++) {
      var e = batch[i];
      var parts = [(indexOffset + i + 1) + '. ' + e.word];
      if (e.partOfSpeech) parts.push('[' + e.partOfSpeech + ']');
      if (e.definition) parts.push('— ' + e.definition);
      lines.push(parts.join(' '));
    }
    return lines.join('\n');
  }

  function _buildSystemPrompt(mode, maxGroups, language) {
    var targetDesc = mode === 'keywords'
      ? 'concise thematic keywords/tags'
      : (mode === 'both' ? 'themes and associated keywords' : 'meaningful vocabulary themes');
    var langHint = language ? (' Write group names and keywords in language "' + language + '".') : '';
    return 'You are a curriculum vocabulary analyst. Group the numbered words into up to ' + maxGroups +
      ' ' + targetDesc + '.' + langHint +
      '\nReturn ONLY valid JSON with shape:\n' +
      '{"suggestedThemes":["..."],"suggestedKeywords":["..."],"groups":[{"name":"...","kind":"theme","keywords":["..."],"items":[1,2]}]}' +
      '\nUse ONLY the provided integer item numbers inside "items".';
  }

  function _parseAiGroupPayload(data, batch, indexOffset, defaultKind) {
    if (!data || typeof data !== 'object') return { groups: [], themes: [], keywords: [] };
    var rawGroups = Array.isArray(data.groups) ? data.groups : [];
    var themes = Array.isArray(data.suggestedThemes) ? data.suggestedThemes : [];
    var keywords = Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : [];
    var wordToKey = new Map();
    for (var w = 0; w < batch.length; w++) {
      wordToKey.set(_normLabel(batch[w].word), batch[w].key);
    }

    var parsed = [];
    for (var i = 0; i < rawGroups.length; i++) {
      var g = rawGroups[i];
      if (!g || typeof g !== 'object') continue;
      var name = _cleanStr(g.name || g.label || g.theme || '');
      if (!name) continue;
      var kind = g.kind === 'keyword' ? 'keyword' : (g.kind === 'theme' ? 'theme' : defaultKind);
      var keys = [];
      var items = Array.isArray(g.items) ? g.items : (Array.isArray(g.words) ? g.words : []);
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (typeof it === 'number' && Number.isInteger(it)) {
          var localIdx = it - 1 - indexOffset;
          if (localIdx >= 0 && localIdx < batch.length) keys.push(batch[localIdx].key);
          else if (it >= 1 && it <= batch.length) keys.push(batch[it - 1].key);
        } else if (typeof it === 'string') {
          var asNum = parseInt(it, 10);
          if (String(asNum) === it.trim()) {
            var idx = asNum - 1 - indexOffset;
            if (idx >= 0 && idx < batch.length) keys.push(batch[idx].key);
          } else {
            var mapped = wordToKey.get(_normLabel(it));
            if (mapped) keys.push(mapped);
          }
        }
      }
      if (keys.length) {
        parsed.push({
          name: name,
          kind: kind,
          keywords: _uniqueStrings(Array.isArray(g.keywords) ? g.keywords : []),
          keys: keys
        });
      }
    }
    return { groups: parsed, themes: themes, keywords: keywords };
  }

  /**
   * Two-phase chunked AI sorting via window.SlmService.generateJson.
   * Gracefully falls back to runHeuristicSort when SlmService is unavailable or fails.
   */
  async function runAiSort(entries, options) {
    options = options || {};
    var list = Array.isArray(entries) ? entries : [];
    var mode = (options.mode === 'themes' || options.mode === 'keywords' || options.mode === 'both')
      ? options.mode
      : 'themes';
    var maxGroups = _clampMaxGroups(options.maxGroups);
    var allowMulti = Boolean(options.allowMultiGroup);
    var batchSize = Math.max(10, parseInt(options.batchSize, 10) || DEFAULT_BATCH_SIZE);
    var slm = options.slmService || (root && root.SlmService);
    var onProgress = typeof options.onProgress === 'function' ? options.onProgress : function () {};
    var onPartial = typeof options.onPartial === 'function' ? options.onPartial : null;

    if (!list.length) {
      return _finalizeResult([], [], { source: 'ai', mode: mode, allowMultiGroup: allowMulti });
    }

    if (!slm || typeof slm.generateJson !== 'function') {
      return runHeuristicSort(list, Object.assign({}, options, { fallbackReason: 'slm_unavailable' }));
    }

    var totalBatches = Math.ceil(list.length / batchSize);
    var collectedGroups = [];
    var extraThemes = [];
    var extraKeywords = [];
    var establishedNames = [];
    var defaultKind = mode === 'keywords' ? 'keyword' : 'theme';
    var guidance = _cleanStr(options.customGuidance || '');
    var systemPrompt = _buildSystemPrompt(mode, maxGroups, options.language || '');
    var completedBatches = 0;

    function _buildCurrentResult(isPartial, isStopped) {
      var resObj = _finalizeResult(collectedGroups, list, {
        source: 'ai',
        mode: mode,
        allowMultiGroup: allowMulti
      });
      resObj.suggestedThemes = _uniqueStrings(resObj.suggestedThemes.concat(extraThemes));
      resObj.suggestedKeywords = _uniqueStrings(resObj.suggestedKeywords.concat(extraKeywords));
      resObj.completedBatches = completedBatches;
      resObj.totalBatches = totalBatches;
      if (isPartial) resObj.partial = true;
      if (isStopped) resObj.stopped = true;
      return resObj;
    }

    try {
      for (var bi = 0; bi < totalBatches; bi++) {
        if (options.signal && options.signal.aborted) {
          if (collectedGroups.length) {
            onProgress({
              phase: 'stopped',
              batchIndex: completedBatches,
              totalBatches: totalBatches,
              done: Math.min(list.length, completedBatches * batchSize),
              total: list.length,
              groupsCount: collectedGroups.length,
              discoveredNames: establishedNames.slice()
            });
            return _buildCurrentResult(true, true);
          }
          var abortErr = new Error('aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        var offset = bi * batchSize;
        var batch = list.slice(offset, offset + batchSize);
        var batchWords = batch.map(function (item) { return item.word; });
        onProgress({
          phase: bi === 0 ? 'discover' : 'assign',
          batchIndex: bi,
          totalBatches: totalBatches,
          done: offset,
          total: list.length,
          batchSize: batch.length,
          batchWords: batchWords.slice(0, 12),
          groupsCount: establishedNames.length,
          discoveredNames: establishedNames.slice()
        });

        var promptParts = [];
        if (guidance) promptParts.push('Focus / teacher guidance: ' + guidance);
        if (bi > 0 && establishedNames.length) {
          promptParts.push(
            'Prefer reusing these existing group names so the whole list stays coherent: ' +
            establishedNames.join(', ') +
            '. You may add at most 2 new names if clearly necessary.'
          );
        }
        promptParts.push('Words:\n' + _formatBatchLines(batch, offset));

        var res = await slm.generateJson({
          modelId: options.modelId || undefined,
          systemPrompt: systemPrompt,
          userPrompt: promptParts.join('\n\n'),
          expectObject: true,
          maxNewTokens: Math.min(1400, 320 + batch.length * 16),
          temperature: 0.2,
          signal: options.signal,
          promptDownloadIfMissing: options.promptDownloadIfMissing !== false
        });

        if (res && res.aborted) {
          if (collectedGroups.length) {
            onProgress({
              phase: 'stopped',
              batchIndex: completedBatches,
              totalBatches: totalBatches,
              done: Math.min(list.length, completedBatches * batchSize),
              total: list.length,
              groupsCount: establishedNames.length,
              discoveredNames: establishedNames.slice()
            });
            return _buildCurrentResult(true, true);
          }
          var err = new Error('aborted');
          err.name = 'AbortError';
          throw err;
        }
        completedBatches++;
        if (!res || !res.ok || !res.data) {
          if (bi === 0) {
            return runHeuristicSort(list, Object.assign({}, options, {
              fallbackReason: (res && res.error) ? String(res.error) : 'ai_failed'
            }));
          }
          continue;
        }

        var parsed = _parseAiGroupPayload(res.data, batch, offset, defaultKind);
        extraThemes = extraThemes.concat(parsed.themes);
        extraKeywords = extraKeywords.concat(parsed.keywords);
        collectedGroups = collectedGroups.concat(parsed.groups);
        for (var pi = 0; pi < parsed.groups.length; pi++) {
          var gName = parsed.groups[pi].name;
          if (establishedNames.indexOf(gName) === -1 && establishedNames.length < maxGroups + 4) {
            establishedNames.push(gName);
          }
        }

        if (onPartial && collectedGroups.length) {
          onPartial(_buildCurrentResult(true, false));
        }

        onProgress({
          phase: bi + 1 < totalBatches ? 'assign' : 'finalize',
          batchIndex: bi,
          totalBatches: totalBatches,
          done: Math.min(list.length, offset + batch.length),
          total: list.length,
          batchSize: batch.length,
          batchWords: batchWords.slice(0, 12),
          batchCompleted: true,
          groupsCount: establishedNames.length,
          discoveredNames: establishedNames.slice()
        });
      }

      onProgress({
        phase: 'done',
        batchIndex: totalBatches,
        totalBatches: totalBatches,
        done: list.length,
        total: list.length,
        groupsCount: establishedNames.length,
        discoveredNames: establishedNames.slice()
      });

      if (!collectedGroups.length) {
        return runHeuristicSort(list, Object.assign({}, options, { fallbackReason: 'empty_ai_result' }));
      }

      return _buildCurrentResult(false, false);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (collectedGroups.length) return _buildCurrentResult(true, true);
        throw err;
      }
      if (collectedGroups.length) return _buildCurrentResult(true, false);
      return runHeuristicSort(list, Object.assign({}, options, {
        fallbackReason: (err && err.message) ? err.message : 'ai_error'
      }));
    }
  }

  // ── Pure immutable group editing helpers ──────────────────────────────────

  function _cloneResult(result) {
    return {
      source: result.source,
      mode: result.mode,
      fallbackReason: result.fallbackReason || '',
      suggestedThemes: (result.suggestedThemes || []).slice(),
      suggestedKeywords: (result.suggestedKeywords || []).slice(),
      groups: (result.groups || []).map(function (g) {
        return {
          id: g.id,
          name: g.name,
          kind: g.kind,
          enabled: g.enabled !== false,
          keywords: (g.keywords || []).slice(),
          keys: (g.keys || []).slice()
        };
      }),
      ungroupedKeys: (result.ungroupedKeys || []).slice()
    };
  }

  function _syncSuggestions(next) {
    var themes = [];
    var kws = [];
    for (var i = 0; i < next.groups.length; i++) {
      var g = next.groups[i];
      if (g.kind === 'keyword') kws.push(g.name);
      else themes.push(g.name);
      for (var k = 0; k < g.keywords.length; k++) kws.push(g.keywords[k]);
    }
    next.suggestedThemes = _uniqueStrings(themes);
    next.suggestedKeywords = _uniqueStrings(kws);
    return next;
  }

  function renameGroup(result, groupId, newName) {
    var clean = _cleanStr(newName);
    if (!result || !clean) return result;
    var next = _cloneResult(result);
    for (var i = 0; i < next.groups.length; i++) {
      if (next.groups[i].id === groupId) {
        next.groups[i].name = clean;
        break;
      }
    }
    return _syncSuggestions(next);
  }

  function toggleGroupEnabled(result, groupId, enabled) {
    if (!result) return result;
    var next = _cloneResult(result);
    for (var i = 0; i < next.groups.length; i++) {
      if (next.groups[i].id === groupId) {
        next.groups[i].enabled = Boolean(enabled);
        break;
      }
    }
    return next;
  }

  function deleteGroup(result, groupId) {
    if (!result) return result;
    var next = _cloneResult(result);
    var removed = null;
    next.groups = next.groups.filter(function (g) {
      if (g.id === groupId) {
        removed = g;
        return false;
      }
      return true;
    });
    if (removed) {
      var stillAssigned = new Set();
      next.groups.forEach(function (g) {
        g.keys.forEach(function (k) { stillAssigned.add(k); });
      });
      removed.keys.forEach(function (k) {
        if (!stillAssigned.has(k) && next.ungroupedKeys.indexOf(k) === -1) {
          next.ungroupedKeys.push(k);
        }
      });
    }
    return _syncSuggestions(next);
  }

  function mergeGroups(result, sourceId, targetId) {
    if (!result || !sourceId || !targetId || sourceId === targetId) return result;
    var next = _cloneResult(result);
    var src = next.groups.find(function (g) { return g.id === sourceId; });
    var dst = next.groups.find(function (g) { return g.id === targetId; });
    if (!src || !dst) return result;

    var keySet = new Set(dst.keys);
    src.keys.forEach(function (k) {
      if (!keySet.has(k)) {
        keySet.add(k);
        dst.keys.push(k);
      }
    });
    dst.keywords = _uniqueStrings(dst.keywords.concat(src.keywords));
    next.groups = next.groups.filter(function (g) { return g.id !== sourceId; });
    return _syncSuggestions(next);
  }

  function moveWord(result, recordKey, fromGroupId, toGroupId) {
    if (!result || !recordKey) return result;
    if (fromGroupId === toGroupId) return result;
    var next = _cloneResult(result);
    var key = String(recordKey);

    if (fromGroupId && fromGroupId !== '__ungrouped__') {
      var src = next.groups.find(function (g) { return g.id === fromGroupId; });
      if (src) src.keys = src.keys.filter(function (k) { return k !== key; });
    } else {
      next.ungroupedKeys = next.ungroupedKeys.filter(function (k) { return k !== key; });
    }

    if (toGroupId && toGroupId !== '__ungrouped__') {
      var dst = next.groups.find(function (g) { return g.id === toGroupId; });
      if (dst && dst.keys.indexOf(key) === -1) dst.keys.push(key);
    } else {
      var stillInAny = next.groups.some(function (g) { return g.keys.indexOf(key) !== -1; });
      if (!stillInAny && next.ungroupedKeys.indexOf(key) === -1) {
        next.ungroupedKeys.push(key);
      }
    }
    return next;
  }

  function removeWordFromGroup(result, recordKey, groupId) {
    return moveWord(result, recordKey, groupId, '__ungrouped__');
  }

  function addCustomGroup(result, name, kind) {
    var clean = _cleanStr(name);
    if (!result || !clean) return result;
    var next = _cloneResult(result);
    var gKind = kind === 'keyword' ? 'keyword' : 'theme';
    next.groups.push({
      id: _makeGroupId(gKind === 'keyword' ? 'kw' : 'th'),
      name: clean,
      kind: gKind,
      enabled: true,
      keywords: gKind === 'keyword' ? [clean.toLowerCase()] : [],
      keys: []
    });
    return _syncSuggestions(next);
  }

  return {
    DEFAULT_BATCH_SIZE: DEFAULT_BATCH_SIZE,
    DEFAULT_MAX_GROUPS: DEFAULT_MAX_GROUPS,
    collectWordEntries: collectWordEntries,
    runHeuristicSort: runHeuristicSort,
    runAiSort: runAiSort,
    renameGroup: renameGroup,
    toggleGroupEnabled: toggleGroupEnabled,
    deleteGroup: deleteGroup,
    mergeGroups: mergeGroups,
    moveWord: moveWord,
    removeWordFromGroup: removeWordFromGroup,
    addCustomGroup: addCustomGroup
  };
});
