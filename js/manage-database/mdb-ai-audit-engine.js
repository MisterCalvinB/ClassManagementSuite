/**
 * mdb-ai-audit-engine.js — Pure domain engine for Wordbank AI Semantic QA.
 *
 * Evaluates loaded wordbank records in batches using local SlmService.generateJson
 * for semantic issues beyond headword spelling:
 *  - definition_pos (definition matches headword, sense, and partOfSpeech)
 *  - example_usage (example sentence uses word properly & matches level)
 *  - translations (filled en/fr/de/it accuracy for the given sense/POS)
 *  - relations (synonyms/antonyms match sense)
 *  - level_fit (CEFR level mismatch > 1 step)
 *  - polysemy (duplicate word entries needing distinct sense labels)
 *
 * High-risk fields (etymology, ipa, quotebanks.author, quiz fact-checks) are
 * tagged riskLevel: 'high' so Accept All skips them by default.
 *
 * Zero DOM coupling — fully unit-testable in Node.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbAiAuditEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const DEFAULT_BATCH_SIZE = 12;

  const WORDBANK_AUDIT_CHECKS = Object.freeze([
    { id: 'definition_pos', labelKey: 'mdbAiAuditChkDefPos', defaultLabel: 'Definition & POS' },
    { id: 'example_usage', labelKey: 'mdbAiAuditChkExample', defaultLabel: 'Example usage' },
    { id: 'translations', labelKey: 'mdbAiAuditChkTrans', defaultLabel: 'Translations' },
    { id: 'relations', labelKey: 'mdbAiAuditChkRelations', defaultLabel: 'Synonyms / Antonyms' },
    { id: 'level_fit', labelKey: 'mdbAiAuditChkLevel', defaultLabel: 'CEFR level fit' },
    { id: 'polysemy', labelKey: 'mdbAiAuditChkPolysemy', defaultLabel: 'Homographs / senses' }
  ]);

  const DEFAULT_CHECKS = Object.freeze(['definition_pos', 'example_usage', 'translations', 'relations', 'level_fit']);

  const HIGH_RISK_FIELDS_BY_TYPE = Object.freeze({
    wordbanks: new Set(['etymology', 'ipa']),
    quotebanks: new Set(['author']),
    quizzes: new Set(['correctAnswer'])
  });

  const HIGH_RISK_RULE_CODES = new Set([
    'ai_etymology',
    'ai_ipa',
    'ai_quote_author',
    'ai_quiz_fact_check',
    'ai_fact_check'
  ]);

  function normStr(val) {
    return String(val == null ? '' : val).trim();
  }

  function normKey(val) {
    return normStr(val).toLowerCase().replace(/\s+/g, ' ');
  }

  function getFieldPreview(val) {
    if (val === undefined || val === null) return '';
    if (Array.isArray(val)) return val.map(normStr).filter(Boolean).join(', ');
    return normStr(val);
  }

  function isHighRiskField(typeKey, field, ruleCode) {
    if (ruleCode && HIGH_RISK_RULE_CODES.has(String(ruleCode))) return true;
    const set = HIGH_RISK_FIELDS_BY_TYPE[String(typeKey || '')];
    if (set && field && set.has(String(field))) return true;
    return false;
  }

  function getRiskLevel(typeKey, field, ruleCode) {
    if (isHighRiskField(typeKey, field, ruleCode)) return 'high';
    if (field === 'english' || field === 'french' || field === 'german' || field === 'italian') {
      return 'medium';
    }
    return 'low';
  }

  function filterSafeAutoAccept(issues) {
    const list = Array.isArray(issues) ? issues : [];
    return list.filter(function (it) {
      if (!it || it.status === 'fixed' || it.status === 'ignored') return false;
      if (!it.fixable || it.suggestedValue === null || it.suggestedValue === undefined) return false;
      const risk = it.riskLevel || getRiskLevel(it.typeKey, it.field, it.ruleCode);
      return risk !== 'high';
    });
  }

  /**
   * Compact wordbank record snapshot sent to the local SLM (keeps prompt tokens low).
   */
  function compactRecordForPrompt(rec, checksSet) {
    const out = { w: normStr(rec.word) };
    if (normStr(rec.sense)) out.sns = normStr(rec.sense);
    if (normStr(rec.partOfSpeech)) out.pos = getFieldPreview(rec.partOfSpeech);
    if (normStr(rec.level)) out.lvl = normStr(rec.level);
    if (checksSet.has('definition_pos') || checksSet.has('level_fit') || checksSet.has('polysemy')) {
      const def = getFieldPreview(rec.definition);
      if (def) out.def = def.slice(0, 180);
    }
    if (checksSet.has('example_usage') || checksSet.has('level_fit')) {
      const ex = getFieldPreview(rec.exampleSentence);
      if (ex) out.ex = ex.slice(0, 180);
    }
    if (checksSet.has('translations')) {
      ['english', 'french', 'german', 'italian'].forEach(function (tf) {
        const tv = getFieldPreview(rec[tf]);
        if (tv) out[tf.slice(0, 2)] = tv.slice(0, 80);
      });
    }
    if (checksSet.has('relations')) {
      const syn = getFieldPreview(rec.synonyms);
      const ant = getFieldPreview(rec.antonyms);
      if (syn) out.syn = syn.slice(0, 100);
      if (ant) out.ant = ant.slice(0, 100);
    }
    return out;
  }

  function buildAuditPrompt(batchItems, checks, sourceLanguage) {
    const checksList = Array.isArray(checks) && checks.length ? checks : DEFAULT_CHECKS.slice();
    const checksSet = new Set(checksList);
    const rules = [];
    if (checksSet.has('definition_pos')) rules.push('definition_pos: definition does not match word/sense/pos');
    if (checksSet.has('example_usage')) rules.push('example_usage: exampleSentence omits word, is ungrammatical, or misuses it');
    if (checksSet.has('translations')) rules.push('translations: en/fr/de/it translation is inaccurate for this sense/pos');
    if (checksSet.has('relations')) rules.push('relations: syn/ant contains a word that is not a true synonym/antonym for this sense');
    if (checksSet.has('level_fit')) rules.push('level_fit: CEFR lvl (A1-C2) is off by >1 level');
    if (checksSet.has('polysemy')) rules.push('polysemy: record needs a clearer sense label to disambiguate homograph');

    const payload = batchItems.map(function (it) {
      return compactRecordForPrompt(it.rec, checksSet);
    });

    return [
      'Language: ' + (sourceLanguage || 'en'),
      'Audit these vocabulary entries ONLY for real semantic errors across the requested checks:',
      rules.join('\n'),
      'Skip valid entries. Return strict JSON: {"issues":[{"w":"word","field":"definition|partOfSpeech|exampleSentence|english|french|german|italian|synonyms|antonyms|level|sense","rule":"definition_pos|example_usage|translations|relations|level_fit|polysemy","reason":"short reason","suggestion":"corrected value or empty"}]}',
      'Entries JSON:',
      JSON.stringify(payload)
    ].join('\n');
  }

  const FIELD_ALIAS_MAP = {
    def: 'definition',
    pos: 'partOfSpeech',
    ex: 'exampleSentence',
    en: 'english',
    fr: 'french',
    de: 'german',
    it: 'italian',
    syn: 'synonyms',
    ant: 'antonyms',
    lvl: 'level',
    sns: 'sense',
    w: 'word'
  };

  function normalizeFieldName(raw) {
    const f = normStr(raw);
    return FIELD_ALIAS_MAP[f] || f;
  }

  function normalizeRuleCode(raw) {
    const r = normKey(raw).replace(/[^a-z0-9_]/g, '_');
    if (!r) return 'ai_semantic';
    return r.startsWith('ai_') ? r : ('ai_' + r);
  }

  /**
   * Parse SLM JSON payload and map findings back to exact target records.
   */
  function normalizeAuditPayload(payload, batchItems) {
    const rawList = Array.isArray(payload)
      ? payload
      : (payload && Array.isArray(payload.issues) ? payload.issues : []);
    if (!rawList.length) return [];

    const byWord = new Map();
    for (let i = 0; i < batchItems.length; i++) {
      const k = normKey(batchItems[i].rec && batchItems[i].rec.word);
      if (k && !byWord.has(k)) byWord.set(k, batchItems[i]);
    }

    const out = [];
    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      if (!raw || typeof raw !== 'object') continue;
      const wKey = normKey(raw.w || raw.word);
      const target = byWord.get(wKey);
      if (!target) continue;

      const field = normalizeFieldName(raw.field || 'definition');
      const ruleCode = normalizeRuleCode(raw.rule || raw.ruleCode || 'semantic');
      const reason = normStr(raw.reason || raw.message || 'Semantic issue flagged by local AI.');
      const suggestionRaw = raw.suggestion !== undefined ? raw.suggestion : raw.suggestedValue;
      const hasSuggestion = suggestionRaw !== undefined && suggestionRaw !== null && getFieldPreview(suggestionRaw) !== '';
      const currentVal = target.rec[field] !== undefined ? target.rec[field] : '';
      const riskLevel = getRiskLevel('wordbanks', field, ruleCode);

      if (hasSuggestion && normKey(getFieldPreview(suggestionRaw)) === normKey(getFieldPreview(currentVal))) {
        continue; // no-op suggestion
      }

      const wLabel = normStr(target.rec.word) + (normStr(target.rec.sense) ? (' (' + normStr(target.rec.sense) + ')') : '');
      out.push({
        typeKey: 'wordbanks',
        fileName: target.fileName || '',
        recordId: target.rec && target.rec.id ? String(target.rec.id) : '',
        recordKey: wKey,
        recordIndex: typeof target.ri === 'number' ? target.ri : -1,
        recordLabel: wLabel || ('Record #' + ((target.ri || 0) + 1)),
        category: ruleCode === 'ai_polysemy' ? 'clarity' : 'semantic',
        severity: riskLevel === 'high' ? 'warning' : 'info',
        ruleCode: ruleCode,
        field: field,
        message: '[AI] ' + reason,
        currentValue: currentVal,
        suggestedValue: hasSuggestion ? suggestionRaw : null,
        fixAction: hasSuggestion ? 'set_value' : null,
        fixable: hasSuggestion,
        riskLevel: riskLevel,
        source: 'ai_audit'
      });
    }
    return out;
  }

  /**
   * Run batched semantic audit via SlmService.generateJson.
   */
  async function auditWordbankTargets(targets, options) {
    const opts = options || {};
    const list = Array.isArray(targets) ? targets.filter(t => t && t.rec && normStr(t.rec.word)) : [];
    if (!list.length) {
      return { ok: true, issues: [], evaluated: 0, aborted: false };
    }

    const slm = opts.slmService || (root && root.SlmService ? root.SlmService : null);
    if (!slm || typeof slm.generateJson !== 'function') {
      return { ok: false, issues: [], evaluated: 0, error: 'Local AI service unavailable.' };
    }

    if (typeof slm.ensureReady === 'function') {
      const ready = await slm.ensureReady({
        modelId: opts.modelId || undefined,
        promptDownloadIfMissing: opts.promptDownloadIfMissing !== false
      });
      if (!ready || !ready.ok) {
        return { ok: false, issues: [], evaluated: 0, error: (ready && ready.error) || 'No local AI model ready.' };
      }
    }

    const checks = Array.isArray(opts.checks) && opts.checks.length ? opts.checks : DEFAULT_CHECKS.slice();
    const batchSize = Math.max(1, Math.min(30, Number(opts.batchSize) || DEFAULT_BATCH_SIZE));
    const totalBatches = Math.ceil(list.length / batchSize);
    const allIssues = [];
    let evaluated = 0;

    for (let b = 0; b < totalBatches; b++) {
      if (opts.signal && opts.signal.aborted) {
        return { ok: true, issues: allIssues, evaluated: evaluated, aborted: true };
      }
      const batch = list.slice(b * batchSize, (b + 1) * batchSize);
      const lang = opts.sourceLanguage || (batch[0] && batch[0].sourceLanguage) || 'en';
      const prompt = buildAuditPrompt(batch, checks, lang);

      const res = await slm.generateJson({
        modelId: opts.modelId || undefined,
        prompt: prompt,
        expectObject: true,
        signal: opts.signal,
        temperature: 0.1,
        maxNewTokens: 900,
        onToken: opts.onToken
      });

      if (opts.signal && opts.signal.aborted) {
        return { ok: true, issues: allIssues, evaluated: evaluated, aborted: true };
      }
      if (!res || !res.ok) {
        if (res && res.aborted) {
          return { ok: true, issues: allIssues, evaluated: evaluated, aborted: true };
        }
        return { ok: false, issues: allIssues, evaluated: evaluated, error: (res && res.error) || 'AI semantic audit failed.' };
      }

      const parsed = res.json !== undefined ? res.json : res.data;
      const batchIssues = normalizeAuditPayload(parsed, batch);
      allIssues.push.apply(allIssues, batchIssues);
      evaluated += batch.length;

      if (typeof opts.onBatchProgress === 'function') {
        opts.onBatchProgress({
          batchIndex: b + 1,
          totalBatches: totalBatches,
          evaluated: evaluated,
          total: list.length,
          flagged: allIssues.length
        });
      }
    }

    return { ok: true, issues: allIssues, evaluated: evaluated, aborted: false };
  }

  return {
    WORDBANK_AUDIT_CHECKS,
    DEFAULT_CHECKS,
    DEFAULT_BATCH_SIZE,
    isHighRiskField,
    getRiskLevel,
    filterSafeAutoAccept,
    compactRecordForPrompt,
    buildAuditPrompt,
    normalizeAuditPayload,
    auditWordbankTargets
  };
});
