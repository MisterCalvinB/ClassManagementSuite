/**
 * js/shared/import-ai.js
 * Modular local-SLM AI data processing engine for Import Studio,
 * Data Studio Converter, and Administrative Group imports.
 * Gated behind DevFeatures key `aiImportStudio`.
 */
(function (root) {
  'use strict';

  var DEV_KEY = 'aiImportStudio';
  var DEFAULT_EXTRACT_CHUNK_CHARS = 2200;
  var DEFAULT_CLEAN_BATCH_SIZE = 12;

  function _t(key, fallback, vars) {
    var txt = fallback || key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) txt = v;
      } else if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) txt = v2;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        txt = txt.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return txt;
  }

  function isAvailable() {
    if (root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function') {
      if (!root.DevFeatures.isEnabled(DEV_KEY)) return false;
    } else {
      return false;
    }
    return Boolean(root.SlmService && typeof root.SlmService.generateJson === 'function');
  }

  async function _ensureModelReady() {
    if (root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function' && !root.DevFeatures.isEnabled(DEV_KEY)) {
      return { ok: false, error: _t('importAiDisabled', 'Enable AI Data Processing (Import Studio) in General Config -> Developer & Beta Features.') };
    }
    if (!root.SlmService || typeof root.SlmService.generateJson !== 'function') {
      return { ok: false, error: _t('docWbAiErrSlmMissing', 'Local AI service is not available.') };
    }
    if (typeof root.SlmService.ensureReady === 'function') {
      var ready = await root.SlmService.ensureReady({ promptDownloadIfMissing: true });
      if (!ready || !ready.ok) {
        return {
          ok: false,
          aborted: Boolean(ready && ready.cancelled),
          error: (ready && ready.error) || _t('docWbAiErrNoModel', 'No local AI model is ready.')
        };
      }
    }
    return { ok: true };
  }

  function _normalizeFieldList(fields) {
    return (Array.isArray(fields) ? fields : []).map(function (f) {
      var label = f.label || (f.i18nKey ? _t(f.i18nKey, f.key) : f.key);
      return {
        key: f.key,
        label: String(label || f.key),
        type: f.type || 'string',
        required: Boolean(f.required)
      };
    });
  }

  function _normStr(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function _levenshtein(a, b) {
    var m = a.length;
    var n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = new Array(n + 1);
    var curr = new Array(n + 1);
    for (var j = 0; j <= n; j++) prev[j] = j;
    for (var i = 1; i <= m; i++) {
      curr[0] = i;
      for (var k = 1; k <= n; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        curr[k] = Math.min(prev[k] + 1, curr[k - 1] + 1, prev[k - 1] + cost);
      }
      var tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[n];
  }

  function _similarity(a, b) {
    var na = _normStr(a);
    var nb = _normStr(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    var dist = _levenshtein(na, nb);
    var maxLen = Math.max(na.length, nb.length);
    return maxLen ? (1 - dist / maxLen) : 0;
  }

  function _recordLabel(rec) {
    if (!rec || typeof rec !== 'object') return '';
    if (rec.firstName || rec.lastName) {
      return ((rec.firstName || '') + ' ' + (rec.lastName || '')).trim();
    }
    return String(rec.word || rec.question || rec.name || rec.title || rec.code || rec.quote || rec.sentence || '').trim();
  }

  function _splitIntoChunks(text, maxChars) {
    var clean = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!clean) return [];
    if (clean.length <= maxChars) return [clean];
    var chunks = [];
    var paragraphs = clean.split(/\n{2,}/);
    var current = '';
    for (var i = 0; i < paragraphs.length; i++) {
      var p = paragraphs[i].trim();
      if (!p) continue;
      if (p.length > maxChars) {
        if (current) { chunks.push(current); current = ''; }
        var lines = p.split('\n');
        for (var l = 0; l < lines.length; l++) {
          var line = lines[l];
          if ((current + '\n' + line).length > maxChars && current) {
            chunks.push(current);
            current = line;
          } else {
            current = current ? (current + '\n' + line) : line;
          }
        }
        if (current) { chunks.push(current); current = ''; }
      } else if ((current + '\n\n' + p).length > maxChars && current) {
        chunks.push(current);
        current = p;
      } else {
        current = current ? (current + '\n\n' + p) : p;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  /**
   * 1. Smart Header Detection & Column Mapping
   * Builds explicitly numbered column profiles with sample values so small local SLMs
   * do not lose track of array indices and can match abbreviated PDF headers accurately.
   */
  async function detectHeaderAndMap(rawRows, headers, fields, options) {
    var opts = options || {};
    var ready = await _ensureModelReady();
    if (!ready.ok) return ready;

    var fieldMeta = _normalizeFieldList(fields);
    if (!fieldMeta.length) {
      return { ok: false, error: 'No target schema fields provided.' };
    }

    var allRows = Array.isArray(rawRows) && rawRows.length
      ? rawRows
      : (Array.isArray(headers) ? [headers] : []);
    var maxHeaderRow = Math.min(allRows.length - 1, 10);

    // Step A: Find candidate header row (use provided headers row if already aligned, else score top rows)
    var headerRowIdx = 0;
    if (Array.isArray(headers) && headers.length && allRows.length) {
      var hSig = headers.slice(0, 6).join('|').toLowerCase().trim();
      for (var ri = 0; ri <= maxHeaderRow; ri++) {
        var rSig = (allRows[ri] || []).slice(0, 6).join('|').toLowerCase().trim();
        if (hSig && rSig === hSig) {
          headerRowIdx = ri;
          break;
        }
      }
    }

    // Build explicitly numbered column summaries with header + sample data values
    var activeHeaders = (Array.isArray(headers) && headers.length)
      ? headers
      : (allRows[headerRowIdx] || []);
    var dataRows = allRows.slice(headerRowIdx + 1, headerRowIdx + 6);
    var colCount = activeHeaders.length;
    dataRows.forEach(function (r) {
      if (Array.isArray(r) && r.length > colCount) colCount = r.length;
    });

    var colLines = [];
    for (var c = 0; c < Math.min(colCount, 24); c++) {
      var hVal = String(activeHeaders[c] === null || activeHeaders[c] === undefined ? '' : activeHeaders[c])
        .replace(/\s+/g, ' ').trim().slice(0, 50);
      var samples = [];
      for (var dr = 0; dr < dataRows.length; dr++) {
        var sv = dataRows[dr] && dataRows[dr][c] !== undefined && dataRows[dr][c] !== null
          ? String(dataRows[dr][c]).replace(/\s+/g, ' ').trim().slice(0, 32)
          : '';
        if (sv && samples.indexOf(sv) === -1 && samples.length < 3) {
          samples.push(sv);
        }
      }
      colLines.push(
        'col ' + c + ': header="' + hVal + '"' + (samples.length ? ' | samples=' + JSON.stringify(samples) : '')
      );
    }

    // Compact row preview ONLY for header row detection when multiple leading rows exist
    var rowPreviewLines = allRows.slice(0, Math.min(allRows.length, 8)).map(function (r, idx) {
      var nonEmpty = (Array.isArray(r) ? r : []).slice(0, 12).map(function (v) {
        return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 24);
      });
      return 'row ' + idx + ': ' + JSON.stringify(nonEmpty);
    });

    // Compact, human-readable field list
    var fieldLines = fieldMeta.map(function (f) {
      return '- ' + f.key + ': ' + f.label + (f.type && f.type !== 'string' ? ' (' + f.type + ')' : '');
    });

    var systemPrompt =
      'You map table columns (numbered col 0, col 1, ...) to exact app field keys. ' +
      'Use BOTH the header text AND the sample values to recognize abbreviated or multilingual headers ' +
      '(e.g. Ret./Retards -> lates, Abs. -> unexcusedAbsence, DNF -> missingHomework, OM -> missingMaterial, ' +
      'Bav. -> disruptive, Excl. -> dismissals, DDN/Naissance -> dob, Resp. -> guardian1Name, DP/EXT -> regime). ' +
      'Return ONLY flat JSON.';

    var userPrompt = [
      'App field keys:',
      fieldLines.join('\n'),
      '',
      'Detected table columns:',
      colLines.join('\n'),
      '',
      'Top rows (for headerRowIdx verification):',
      rowPreviewLines.join('\n'),
      '',
      'Return JSON with headerRowIdx (0-based) and flat map of fieldKey -> colIndex integer (omit unmatched fields).',
      'Example: {"headerRowIdx":' + headerRowIdx + ',"map":{"lastName":0,"firstName":1,"lates":3}}'
    ].join('\n');

    var res = await root.SlmService.generateJson({
      systemPrompt: systemPrompt,
      userPrompt: userPrompt,
      expectObject: true,
      maxNewTokens: 450,
      temperature: 0.05,
      doSample: false,
      enableThinking: false,
      signal: opts.signal,
      promptDownloadIfMissing: true
    });

    if (res && res.aborted) return { ok: false, aborted: true };
    if (!res || !res.ok || !res.data || typeof res.data !== 'object') {
      return { ok: false, error: (res && res.error) || 'AI did not return a valid mapping.' };
    }

    var maxRow = Math.max(0, allRows.length - 1);
    var outHeaderIdx = Number(res.data.headerRowIdx);
    if (!Number.isFinite(outHeaderIdx) || outHeaderIdx < 0) outHeaderIdx = headerRowIdx;
    outHeaderIdx = Math.min(maxRow, Math.floor(outHeaderIdx));

    var validKeys = {};
    fieldMeta.forEach(function (f) { validKeys[f.key] = true; });
    var rawMapping = res.data.map || res.data.mapping || res.data;
    if (!rawMapping || typeof rawMapping !== 'object' || Array.isArray(rawMapping)) {
      rawMapping = {};
    }

    var normalizedMapping = {};
    var usedCols = {};

    function recordMatch(fieldKey, colIdx, confidence, reason) {
      if (!validKeys[fieldKey]) return;
      var ci = Number(colIdx);
      if (!Number.isFinite(ci) || ci < 0) return;
      ci = Math.floor(ci);
      if (colCount > 0 && ci >= colCount) return;
      if (usedCols[ci] || normalizedMapping[fieldKey]) return;
      usedCols[ci] = true;
      var conf = Number(confidence);
      if (!Number.isFinite(conf)) conf = 82;
      normalizedMapping[fieldKey] = {
        colIndex: ci,
        confidence: Math.max(0, Math.min(100, Math.round(conf))),
        reason: String(reason || '').slice(0, 120)
      };
    }

    Object.keys(rawMapping).forEach(function (k) {
      if (k === 'headerRowIdx' || k === 'map' || k === 'mapping') return;
      var entry = rawMapping[k];
      // Support flat {"fieldKey": 0} OR {"fieldKey": "col 0"}
      if (validKeys[k]) {
        if (typeof entry === 'number' || (typeof entry === 'string' && /^\s*(?:col\s*)?\d+\s*$/i.test(entry))) {
          var num = parseInt(String(entry).replace(/[^0-9]/g, ''), 10);
          recordMatch(k, num, 85, '');
        } else if (entry && typeof entry === 'object') {
          var colVal = entry.colIndex !== undefined ? entry.colIndex : entry.col;
          recordMatch(k, colVal, entry.confidence, entry.reason);
        }
        return;
      }
      // Also tolerate inverted {"0": "fieldKey"} or {"col 0": "fieldKey"}
      if (typeof entry === 'string' && validKeys[entry] && /^\s*(?:col\s*)?\d+\s*$/i.test(k)) {
        var idx = parseInt(k.replace(/[^0-9]/g, ''), 10);
        recordMatch(entry, idx, 82, '');
      }
    });

    return {
      ok: true,
      headerRowIdx: outHeaderIdx,
      mapping: normalizedMapping
    };
  }

  /**
   * 2. Unstructured Text / Document Extraction into Structured Rows
   */
  async function extractRowsFromText(rawText, fields, options) {
    var opts = options || {};
    var text = String(rawText || '').trim();
    if (!text) {
      return { ok: false, error: _t('importAiExtractEmpty', 'Please paste or load some text first.') };
    }
    var ready = await _ensureModelReady();
    if (!ready.ok) return ready;

    var fieldMeta = _normalizeFieldList(fields);
    if (!fieldMeta.length) {
      return { ok: false, error: 'No target schema fields provided.' };
    }

    var chunkChars = Math.max(800, Math.min(3500, Number(opts.chunkSize) || DEFAULT_EXTRACT_CHUNK_CHARS));
    var chunks = _splitIntoChunks(text, chunkChars);
    var extracted = [];
    var seen = {};
    var instruction = String(opts.instruction || '').trim();

    var sysPrompt =
      'You extract structured table records from raw text for teachers. ' +
      'Only extract facts actually present in the text. Return ONLY valid JSON.';

    for (var i = 0; i < chunks.length; i++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: false, aborted: true };
      }
      if (typeof opts.onProgress === 'function') {
        opts.onProgress({ current: i + 1, total: chunks.length, extractedCount: extracted.length });
      }

      var lines = [
        'Target schema fields: ' + JSON.stringify(fieldMeta)
      ];
      if (instruction) lines.push('Teacher instruction: ' + instruction);
      lines.push('Source text:\n' + chunks[i]);
      lines.push('Return JSON: {"rows":[{"fieldKey":"value"}]} using only the schema field keys above. Omit empty/missing fields.');

      var res = await root.SlmService.generateJson({
        systemPrompt: sysPrompt,
        userPrompt: lines.join('\n\n'),
        expectObject: true,
        maxNewTokens: 1200,
        temperature: 0.1,
        doSample: false,
        enableThinking: false,
        signal: opts.signal,
        promptDownloadIfMissing: true
      });

      if (res && res.aborted) return { ok: false, aborted: true };
      if (res && res.ok && res.data) {
        var list = Array.isArray(res.data.rows) ? res.data.rows : (Array.isArray(res.data) ? res.data : []);
        for (var r = 0; r < list.length; r++) {
          var item = list[r];
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          var normObj = {};
          var hasValue = false;
          for (var f = 0; f < fieldMeta.length; f++) {
            var fk = fieldMeta[f].key;
            var val = item[fk];
            if (val !== undefined && val !== null && String(val).trim() !== '') {
              normObj[fk] = typeof val === 'boolean' ? val : String(val).trim();
              hasValue = true;
            }
          }
          if (!hasValue) continue;
          var sig = JSON.stringify(normObj).toLowerCase();
          if (seen[sig]) continue;
          seen[sig] = true;
          extracted.push(normObj);
        }
      }
    }

    var usedKeys = fieldMeta
      .map(function (f) { return f.key; })
      .filter(function (k) {
        return extracted.some(function (row) { return row[k] !== undefined && row[k] !== ''; });
      });
    if (!usedKeys.length) {
      usedKeys = fieldMeta.map(function (f) { return f.key; });
    }

    var rows = extracted.map(function (obj) {
      return usedKeys.map(function (k) {
        return obj[k] !== undefined ? obj[k] : '';
      });
    });

    return {
      ok: true,
      headers: usedKeys,
      rows: rows,
      rawRows: [usedKeys.slice()].concat(rows),
      headerRowIdx: 0,
      extractedObjects: extracted
    };
  }

  /**
   * 3. Batched Clean, Normalize & Enrich Rows (returns non-destructive cell diffs)
   */
  async function cleanAndEnrichRows(rows, fields, options) {
    var opts = options || {};
    var inputRows = Array.isArray(rows) ? rows : [];
    if (!inputRows.length) {
      return { ok: false, error: _t('importAiErrNoRows', 'No rows available to process.') };
    }
    var ready = await _ensureModelReady();
    if (!ready.ok) return ready;

    var mode = opts.mode || 'both'; // 'clean' | 'enrich' | 'both'
    var fieldMeta = _normalizeFieldList(fields);
    var targetKeys = Array.isArray(opts.targetFields) && opts.targetFields.length
      ? opts.targetFields.slice()
      : fieldMeta.map(function (f) { return f.key; });
    var targetSet = {};
    targetKeys.forEach(function (k) { targetSet[k] = true; });

    var batchSize = Math.max(4, Math.min(20, Number(opts.batchSize) || DEFAULT_CLEAN_BATCH_SIZE));
    var totalBatches = Math.ceil(inputRows.length / batchSize);
    var instruction = String(opts.instruction || '').trim();
    var changes = [];

    var modeRule = mode === 'clean'
      ? 'Clean and normalize existing values only (casing, whitespace, ISO dates YYYY-MM-DD, consistent booleans, split full names if needed). Do NOT invent missing facts.'
      : (mode === 'enrich'
          ? 'Only fill EMPTY target fields with accurate, helpful values derived from the row (e.g., translations, IPA, CEFR level, part of speech, theme). Do NOT alter non-empty fields.'
          : 'Both normalize messy existing values AND fill EMPTY target fields when reliable information is obvious.');

    var sysPrompt =
      'You are a precise data cleaning and enrichment assistant for teachers. ' +
      modeRule + ' Return ONLY valid JSON listing cells that should change.';

    for (var b = 0; b < totalBatches; b++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: false, aborted: true };
      }
      var start = b * batchSize;
      var chunk = inputRows.slice(start, start + batchSize).map(function (row, offset) {
        return { rowIdx: start + offset, data: row };
      });

      if (typeof opts.onProgress === 'function') {
        opts.onProgress({ current: b + 1, total: totalBatches, changeCount: changes.length });
      }

      var lines = [
        'Schema fields: ' + JSON.stringify(fieldMeta),
        'Editable target field keys: ' + JSON.stringify(targetKeys)
      ];
      if (instruction) lines.push('Teacher instruction: ' + instruction);
      lines.push('Rows batch: ' + JSON.stringify(chunk));
      lines.push('Return JSON: {"changes":[{"rowIdx":0,"field":"fieldKey","value":"new value"}]}. Only include cells that actually change.');

      var res = await root.SlmService.generateJson({
        systemPrompt: sysPrompt,
        userPrompt: lines.join('\n\n'),
        expectObject: true,
        maxNewTokens: 1000,
        temperature: 0.1,
        doSample: false,
        enableThinking: false,
        signal: opts.signal,
        promptDownloadIfMissing: true
      });

      if (res && res.aborted) return { ok: false, aborted: true };
      if (res && res.ok && res.data && Array.isArray(res.data.changes)) {
        for (var c = 0; c < res.data.changes.length; c++) {
          var ch = res.data.changes[c];
          if (!ch || typeof ch !== 'object') continue;
          var rIdx = Number(ch.rowIdx);
          var fKey = String(ch.field || ch.fieldKey || '').trim();
          if (!Number.isFinite(rIdx) || rIdx < start || rIdx >= start + chunk.length) continue;
          if (!targetSet[fKey]) continue;
          var rowObj = inputRows[rIdx];
          if (!rowObj) continue;
          var beforeVal = rowObj[fKey] !== undefined && rowObj[fKey] !== null ? String(rowObj[fKey]).trim() : '';
          var afterVal = ch.value !== undefined && ch.value !== null ? String(ch.value).trim() : '';
          if (beforeVal === afterVal || afterVal === '') continue;
          if (mode === 'enrich' && beforeVal !== '') continue;
          changes.push({
            rowIdx: rIdx,
            fieldKey: fKey,
            before: beforeVal,
            after: afterVal
          });
        }
      }
    }

    return {
      ok: true,
      changes: changes,
      processedCount: inputRows.length,
      totalCount: inputRows.length
    };
  }

  /**
   * 4. Fuzzy Conflict & Duplicate Advisor
   * Fast deterministic pre-filter + local SLM adjudication on ambiguous pairs.
   */
  async function adviseConflicts(incomingRows, existingList, options) {
    var opts = options || {};
    var incoming = Array.isArray(incomingRows) ? incomingRows : [];
    var existing = Array.isArray(existingList) ? existingList : [];
    if (!incoming.length) {
      return { ok: false, error: _t('importAiErrNoRows', 'No rows available to process.') };
    }
    if (!existing.length) {
      return { ok: true, suggestions: [] };
    }
    var ready = await _ensureModelReady();
    if (!ready.ok) return ready;

    var candidates = [];
    for (var i = 0; i < incoming.length; i++) {
      var inLabel = _recordLabel(incoming[i]);
      if (!inLabel) continue;
      var bestScore = 0;
      var bestIdx = -1;
      var bestExLabel = '';
      for (var j = 0; j < existing.length; j++) {
        var exLabel = _recordLabel(existing[j]);
        if (!exLabel) continue;
        var sim = _similarity(inLabel, exLabel);
        if (sim === 0 && incoming[i].firstName && incoming[i].lastName && existing[j].firstName && existing[j].lastName) {
          var swapped = _similarity(incoming[i].lastName + ' ' + incoming[i].firstName, existing[j].firstName + ' ' + existing[j].lastName);
          if (swapped > sim) sim = swapped;
        }
        if (sim > bestScore) {
          bestScore = sim;
          bestIdx = j;
          bestExLabel = exLabel;
        }
      }
      if (bestIdx !== -1 && bestScore >= 0.58) {
        candidates.push({
          incomingIdx: i,
          existingIdx: bestIdx,
          incomingLabel: inLabel,
          existingLabel: bestExLabel,
          similarity: Math.round(bestScore * 100),
          incoming: incoming[i],
          existing: existing[bestIdx]
        });
      }
    }

    if (!candidates.length) {
      return { ok: true, suggestions: [] };
    }

    var trimmedPairs = candidates.slice(0, 40).map(function (c, idx) {
      return {
        pairIdx: idx,
        incoming: c.incomingLabel,
        existing: c.existingLabel,
        similarity: c.similarity
      };
    });

    var res = await root.SlmService.generateJson({
      systemPrompt:
        'You review potential duplicate records for teachers (students, vocabulary words, quiz items). ' +
        'For each candidate pair, recommend "skip" (same record, keep existing), "overwrite" (same record, update existing), or "new" (distinct record). Return ONLY valid JSON.',
      userPrompt:
        'Candidate pairs: ' + JSON.stringify(trimmedPairs) + '\n' +
        'Return JSON: {"suggestions":[{"pairIdx":0,"confidence":92,"decision":"skip","reason":"Likely same student (accent/hyphen difference)"}]}',
      expectObject: true,
      maxNewTokens: 900,
      temperature: 0.1,
      doSample: false,
      enableThinking: false,
      signal: opts.signal,
      promptDownloadIfMissing: true
    });

    if (res && res.aborted) return { ok: false, aborted: true };

    var aiByPair = {};
    if (res && res.ok && res.data && Array.isArray(res.data.suggestions)) {
      res.data.suggestions.forEach(function (s) {
        if (s && Number.isFinite(Number(s.pairIdx))) {
          aiByPair[Number(s.pairIdx)] = s;
        }
      });
    }

    var suggestions = candidates.slice(0, 40).map(function (c, idx) {
      var ai = aiByPair[idx] || {};
      var dec = ai.decision;
      if (dec !== 'skip' && dec !== 'overwrite' && dec !== 'new') {
        dec = c.similarity >= 90 ? 'skip' : (c.similarity >= 75 ? 'overwrite' : 'new');
      }
      var conf = Number(ai.confidence);
      if (!Number.isFinite(conf)) conf = c.similarity;
      return {
        incomingIdx: c.incomingIdx,
        existingIdx: c.existingIdx,
        incomingLabel: c.incomingLabel,
        existingLabel: c.existingLabel,
        confidence: Math.max(0, Math.min(100, Math.round(conf))),
        recommendedDecision: dec,
        reason: String(ai.reason || (c.similarity + '% similarity')).slice(0, 140)
      };
    });

    return { ok: true, suggestions: suggestions };
  }

  root.ImportAI = {
    DEV_KEY: DEV_KEY,
    isAvailable: isAvailable,
    detectHeaderAndMap: detectHeaderAndMap,
    extractRowsFromText: extractRowsFromText,
    cleanAndEnrichRows: cleanAndEnrichRows,
    adviseConflicts: adviseConflicts
  };
})(typeof window !== 'undefined' ? window : this);
