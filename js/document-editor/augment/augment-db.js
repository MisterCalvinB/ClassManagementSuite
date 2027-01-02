/**
 * js/document-editor/augment/augment-db.js
 * Wordbank linking (LinksService), reading/writing (WordbankSchema),
 * multi-field indexing, and cross-database search for Word Annotations.
 */
(function (global) {
  'use strict';

  const Store = () => global.DeAugmentStore;

  let _linkedWordbanks = [];
  let _availableWordbanks = [];
  let _loadedEntries = [];
  let _loadedUrn = '';
  let _loadedRawVarName = 'customVocabBank';
  let _otherDbCache = new Map();
  let _indexCache = null;

  function _getDocUrn() {
    return typeof global.getDeActiveDocUrn === 'function' ? global.getDeActiveDocUrn() : null;
  }

  function _fileNameFromUrn(urn) {
    const raw = String(urn || '');
    const parts = raw.split(':');
    const id = parts.length >= 3 ? parts.slice(2).join(':') : raw;
    return id.replace(/^customWordbanks\//i, '').replace(/\\/g, '/').trim();
  }

  function _foldWord(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function fieldValue(entry, field) {
    if (!entry || !field) return '';
    const v = entry[field];
    if (v == null) return '';
    if (Array.isArray(v)) return v.filter(Boolean).map(String).join(', ').trim();
    return String(v).trim();
  }

  function extractLayerValuesFromEntry(entry, cfg) {
    const out = {};
    if (!entry || typeof entry !== 'object') return out;
    const transField = (cfg && cfg.layers && cfg.layers.translation && cfg.layers.translation.field) || 'french';
    const tr = fieldValue(entry, transField);
    if (tr) out.translation = tr;
    const def = fieldValue(entry, 'definition');
    if (def) out.definition = def;
    const ipa = fieldValue(entry, 'ipa');
    if (ipa) out.ipa = ipa;
    const pos = fieldValue(entry, 'partOfSpeech');
    const forms = fieldValue(entry, 'otherForms');
    const gram = [pos, forms ? ('(' + forms + ')') : ''].filter(Boolean).join(' ').trim();
    if (gram) out.grammar = gram;
    return out;
  }

  function _parseWordbankPayload(rawText) {
    let source = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!source) return { entries: [], varName: 'customVocabBank' };
    let varName = 'customVocabBank';
    const varMatch = source.match(/(?:window\.(\w+)|window\[['"](\w+)['"]\]|(?:const|let|var)\s+(\w+))\s*=/);
    if (varMatch) varName = varMatch[1] || varMatch[2] || varMatch[3] || 'customVocabBank';
    let cm;
    while ((cm = /^\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(source))) {
      source = source.slice(cm[0].length);
    }
    if (source.startsWith('{')) {
      try {
        const parsed = JSON.parse(source);
        const list = Array.isArray(parsed.entries) ? parsed.entries
          : (Array.isArray(parsed.words) ? parsed.words
            : (Array.isArray(parsed.data) ? parsed.data : []));
        if (list.length) return { entries: list, varName };
      } catch (_) {}
    }
    const start = source.indexOf('[');
    const end = source.lastIndexOf(']');
    if (start >= 0 && end > start) {
      const slice = source.slice(start, end + 1);
      try {
        const parsed = JSON.parse(slice);
        if (Array.isArray(parsed)) return { entries: parsed, varName };
      } catch (_) {}
      try {
        const fn = new Function('"use strict"; return (' + slice + ');');
        const arr = fn();
        if (Array.isArray(arr)) return { entries: arr, varName };
      } catch (_) {}
    }
    return { entries: [], varName };
  }

  async function _readWordbankFile(target, relPath) {
    let rawText = '';
    const t = target || 'customWordbanks';
    try {
      if (global.Desktop && typeof global.Desktop.readByPath === 'function') {
        const r = await global.Desktop.readByPath(t, relPath);
        rawText = typeof r === 'string' ? r : (r && typeof r.content === 'string' ? r.content : '');
      }
      if (!rawText && global.Desktop && typeof global.Desktop.readText === 'function') {
        const r = await global.Desktop.readText(t, relPath);
        rawText = typeof r === 'string' ? r : (r && typeof r.content === 'string' ? r.content : '');
      }
    } catch (_) {}
    return rawText;
  }

  async function listAvailableWordbanks() {
    const out = [];
    const seen = new Set();
    const pushFiles = (res, target, prefixSubdir) => {
      const files = Array.isArray(res) ? res : (res && Array.isArray(res.files) ? res.files : []);
      files.forEach(f => {
        const rawRel = typeof f === 'string' ? f : (f && (f.relativePath || f.fileName || f.name));
        if (!rawRel || !/\.(js|json)$/i.test(rawRel)) return;
        let clean = String(rawRel).replace(/\\/g, '/').replace(/^\/+/, '');
        if (prefixSubdir && !clean.startsWith(prefixSubdir + '/')) clean = prefixSubdir + '/' + clean;
        const urn = target === 'data' ? ('cmt:wordbank:data/' + clean) : ('cmt:wordbank:' + clean);
        if (seen.has(urn)) return;
        seen.add(urn);
        out.push({
          urn,
          target,
          fileName: clean.split('/').pop(),
          relPath: clean,
          label: clean.split('/').pop().replace(/\.(js|json)$/i, '') + (target === 'data' ? ' (built-in)' : '')
        });
      });
    };
    try {
      if (global.Desktop && typeof global.Desktop.listFiles === 'function') {
        const userRes = await global.Desktop.listFiles('customWordbanks', { recursive: true });
        pushFiles(userRes, 'customWordbanks', '');
        try {
          const dataRes = await global.Desktop.listFiles('data', { subdir: 'wordbanks', recursive: true });
          pushFiles(dataRes, 'data', 'wordbanks');
        } catch (_) {}
      }
    } catch (_) {}
    _availableWordbanks = out;
    return out;
  }

  function getActiveWordbankUrn() {
    const cfg = Store().getConfig();
    if (cfg.wordbankUrn) return cfg.wordbankUrn;
    if (_linkedWordbanks.length > 0) return _linkedWordbanks[0].urn;
    return '';
  }

  async function refreshLinkedWordbanks() {
    const linked = [];
    const docUrn = _getDocUrn();
    if (docUrn && global.LinksService && typeof global.LinksService.getLinksFor === 'function') {
      try {
        const links = await global.LinksService.getLinksFor(docUrn);
        links.forEach(l => {
          if (!l || !l.otherUrn) return;
          const u = String(l.otherUrn);
          if (u.startsWith('cmt:wordbank:') || u.startsWith('cmt:wordbanks:')) {
            const rel = _fileNameFromUrn(u);
            linked.push({
              urn: u.startsWith('cmt:wordbanks:') ? ('cmt:wordbank:' + rel) : u,
              fileName: rel.split('/').pop(),
              relPath: rel,
              label: (l.meta && l.meta.label) || rel.replace(/\.(js|json)$/i, '')
            });
          }
        });
      } catch (_) {}
    }
    _linkedWordbanks = linked;
    await listAvailableWordbanks();
    const targetUrn = getActiveWordbankUrn();
    if (targetUrn && targetUrn !== _loadedUrn) {
      await loadWordbankEntries(targetUrn, true);
    }
    return _linkedWordbanks;
  }

  async function loadWordbankEntries(urn, force) {
    const targetUrn = urn || getActiveWordbankUrn();
    if (!targetUrn) {
      _loadedEntries = [];
      _loadedUrn = '';
      _indexCache = null;
      return [];
    }
    if (!force && targetUrn === _loadedUrn && _loadedEntries.length > 0) return _loadedEntries;
    let relPath = _fileNameFromUrn(targetUrn);
    let target = 'customWordbanks';
    if (relPath.startsWith('data/')) {
      target = 'data';
      relPath = relPath.slice('data/'.length);
    }
    const rawText = await _readWordbankFile(target, relPath);
    const parsed = _parseWordbankPayload(rawText);
    _loadedRawVarName = parsed.varName || 'customVocabBank';
    let entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankArray === 'function') {
      entries = global.WordbankSchema.normalizeWordbankArray(entries, { inPlace: false });
    }
    _loadedEntries = entries;
    _loadedUrn = targetUrn;
    _indexCache = null;
    return _loadedEntries;
  }

  async function saveWordbankEntries(urn, entries) {
    const targetUrn = urn || getActiveWordbankUrn();
    if (!targetUrn) return { ok: false, error: 'No wordbank selected' };
    const relPath = _fileNameFromUrn(targetUrn);
    const outEntries = (global.WordbankSchema && typeof global.WordbankSchema.compactWordbankRecord === 'function')
      ? entries.map(e => global.WordbankSchema.compactWordbankRecord(e))
      : entries;
    const isJson = /\.json$/i.test(relPath);
    const payload = isJson
      ? JSON.stringify(outEntries, null, 2)
      : ('window.' + (_loadedRawVarName || 'customVocabBank') + ' = ' + JSON.stringify(outEntries, null, 2) + ';\n');
    try {
      if (global.Desktop && typeof global.Desktop.saveText === 'function') {
        await global.Desktop.saveText('customWordbanks', relPath, payload);
      } else {
        return { ok: false, error: 'File saving requires Electron desktop app' };
      }
      _loadedEntries = entries.slice();
      _loadedUrn = targetUrn;
      _indexCache = null;
      return { ok: true, urn: targetUrn, relPath };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  }

  async function linkWordbankToCurrentDoc(urn) {
    const docUrn = _getDocUrn();
    if (docUrn && urn && global.LinksService && typeof global.LinksService.addLink === 'function') {
      try { await global.LinksService.addLink(docUrn, urn, { kind: 'wordbank' }); } catch (_) {}
    }
    Store().getConfig().wordbankUrn = urn || '';
    Store().persistConfigToEditor();
    await refreshLinkedWordbanks();
    await loadWordbankEntries(urn, true);
    if (global.DeAugmentPanel && typeof global.DeAugmentPanel.syncControls === 'function') {
      global.DeAugmentPanel.syncControls();
    }
    if (typeof global.updateDeDocLinksBadge === 'function') {
      try { global.updateDeDocLinksBadge(); } catch (_) {}
    }
    Store().schedulePreviewRender();
  }

  function invalidateIndex() {
    _indexCache = null;
  }

  function buildIndex() {
    if (_indexCache) return _indexCache;
    const store = Store();
    const cfg = store.getConfig();
    const hiddenSet = new Set(cfg.hiddenWords);
    const srcField = cfg.sourceField || 'word';
    const single = new Map();
    const multi = [];
    const seenMultiKey = new Set();

    const mergeInto = (existing, incoming, isItem) => {
      const out = Object.assign({}, existing);
      store.LAYER_KEYS.forEach(k => {
        if (incoming[k] && (isItem || !out[k])) out[k] = incoming[k];
      });
      if (isItem) out.overridden = true;
      return out;
    };

    const register = (phrase, canonical, values, isItem) => {
      const lower = phrase.toLowerCase();
      if (hiddenSet.has(lower) || hiddenSet.has(canonical)) return;
      const toks = store.tokenize(phrase);
      if (!toks.length) return;
      if (toks.length === 1) {
        const cur = single.get(lower);
        single.set(lower, cur ? mergeInto(cur, values, isItem) : Object.assign({ canonical, display: phrase, overridden: Boolean(isItem) }, values));
      } else {
        const mKey = toks.map(t => t.lower).join(' ');
        if (seenMultiKey.has(mKey)) {
          const hit = multi.find(x => x.key === mKey);
          if (hit) Object.assign(hit, mergeInto(hit, values, isItem));
        } else {
          seenMultiKey.add(mKey);
          multi.push(Object.assign({
            key: mKey,
            tokens: toks.map(t => t.lower),
            canonical,
            display: phrase,
            overridden: Boolean(isItem)
          }, values));
        }
      }
    };

    // 1. Wordbank entries (base layer)
    for (let i = 0; i < _loadedEntries.length; i++) {
      const e = _loadedEntries[i];
      if (!e || typeof e !== 'object') continue;
      const primary = fieldValue(e, srcField) || fieldValue(e, 'word');
      if (!primary) continue;
      const vals = extractLayerValuesFromEntry(e, cfg);
      if (!store.LAYER_KEYS.some(k => Boolean(vals[k]))) continue;
      const canonical = primary.toLowerCase();
      register(primary, canonical, vals, false);
      if (Array.isArray(e.otherForms)) {
        e.otherForms.forEach(f => {
          const s = String(f || '').trim();
          if (s) register(s, canonical, vals, false);
        });
      }
    }

    // 2. Document-specific items (always override matching fields)
    Object.keys(cfg.items || {}).forEach(k => {
      const it = cfg.items[k];
      if (!it || typeof it !== 'object') return;
      const vals = {};
      store.LAYER_KEYS.forEach(lk => { if (it[lk]) vals[lk] = it[lk]; });
      if (!store.LAYER_KEYS.some(lk => Boolean(vals[lk]))) return;
      register(it.display || k, k, vals, true);
    });

    multi.sort((a, b) => b.tokens.length - a.tokens.length);
    _indexCache = { single, multi, maxLen: multi.length ? multi[0].tokens.length : 1 };
    return _indexCache;
  }

  function lookupItemInActiveDb(lower) {
    const cfg = Store().getConfig();
    const srcField = cfg.sourceField || 'word';
    for (let i = 0; i < _loadedEntries.length; i++) {
      const e = _loadedEntries[i];
      if (!e || typeof e !== 'object') continue;
      const primary = (fieldValue(e, srcField) || fieldValue(e, 'word')).toLowerCase();
      const hit = primary === lower || (Array.isArray(e.otherForms) && e.otherForms.some(f => String(f || '').trim().toLowerCase() === lower));
      if (hit) return { entry: e, index: i, values: extractLayerValuesFromEntry(e, cfg) };
    }
    return null;
  }

  async function searchAllDatabasesForItem(lower, displayWord) {
    const cfg = Store().getConfig();
    const srcField = cfg.sourceField || 'word';
    const foldedQuery = _foldWord(lower);
    const activeUrn = getActiveWordbankUrn();
    const aggregated = { translation: '', definition: '', ipa: '', grammar: '', sources: [] };
    const chips = [];
    const seenChip = new Set();

    const mergeValues = (vals, label) => {
      let used = false;
      Store().LAYER_KEYS.forEach(k => {
        if (!vals[k]) return;
        if (!aggregated[k]) {
          aggregated[k] = vals[k];
          used = true;
        }
      });
      if (vals.translation && !seenChip.has(vals.translation.toLowerCase())) {
        seenChip.add(vals.translation.toLowerCase());
        chips.push({ translation: vals.translation, sourceLabel: label || '', values: vals });
      }
      if (used && label && !aggregated.sources.includes(label)) aggregated.sources.push(label);
    };

    const matchEntry = (e) => {
      const cands = [
        fieldValue(e, srcField),
        fieldValue(e, 'word'),
        fieldValue(e, 'english'),
        fieldValue(e, 'french'),
        fieldValue(e, 'german'),
        fieldValue(e, 'italian')
      ];
      if (Array.isArray(e.otherForms)) e.otherForms.forEach(f => cands.push(String(f || '')));
      return cands.some(c => {
        if (!c) return false;
        const cl = c.trim().toLowerCase();
        return cl === lower || _foldWord(cl) === foldedQuery;
      });
    };

    // 1. Active linked wordbank
    const activeHit = lookupItemInActiveDb(lower);
    if (activeHit) mergeValues(activeHit.values, 'Active DB');

    // 2. Other available wordbanks
    if (!_availableWordbanks.length) await listAvailableWordbanks();
    for (let i = 0; i < _availableWordbanks.length; i++) {
      const wb = _availableWordbanks[i];
      if (!wb || wb.urn === activeUrn) continue;
      let entries = _otherDbCache.get(wb.urn);
      if (!entries) {
        try {
          const rawText = await _readWordbankFile(wb.target || 'customWordbanks', wb.relPath);
          const parsed = _parseWordbankPayload(rawText);
          entries = Array.isArray(parsed.entries) ? parsed.entries : [];
          if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankArray === 'function') {
            entries = global.WordbankSchema.normalizeWordbankArray(entries, { inPlace: false });
          }
          _otherDbCache.set(wb.urn, entries);
        } catch (_) { entries = []; }
      }
      for (let j = 0; j < entries.length; j++) {
        const e = entries[j];
        if (!e || typeof e !== 'object' || !matchEntry(e)) continue;
        mergeValues(extractLayerValuesFromEntry(e, cfg), wb.label || wb.fileName);
        if (aggregated.translation && aggregated.definition && aggregated.ipa && aggregated.grammar) break;
      }
      if (aggregated.translation && aggregated.definition && aggregated.ipa && aggregated.grammar) break;
    }

    // 3. Dictionary worker IPC fallback for missing definition/ipa/grammar
    if ((!aggregated.definition || !aggregated.ipa || !aggregated.grammar) &&
        global.electronApi && typeof global.electronApi.dictionarySearch === 'function') {
      try {
        const dRes = await global.electronApi.dictionarySearch({ q: displayWord || lower, scope: 'word', limit: 4 });
        if (dRes && dRes.ok && Array.isArray(dRes.results)) {
          dRes.results.forEach(item => {
            if (!item) return;
            const vals = {};
            if (item.definition) vals.definition = String(item.definition).trim().slice(0, 140);
            if (item.ipa) vals.ipa = String(item.ipa).trim();
            if (item.partOfSpeech || item.pos) vals.grammar = String(item.partOfSpeech || item.pos).trim();
            mergeValues(vals, item.bank || 'Dictionary');
          });
        }
      } catch (_) {}
    }

    return { values: aggregated, chips };
  }

  async function searchAllDatabasesForWord(lower, displayWord) {
    const res = await searchAllDatabasesForItem(lower, displayWord);
    return res.chips;
  }

  global.DeAugmentDb = {
    fieldValue,
    extractLayerValuesFromEntry,
    listAvailableWordbanks,
    getLinkedWordbanks: () => _linkedWordbanks.slice(),
    getAvailableWordbanks: () => _availableWordbanks.slice(),
    getLoadedEntries: () => _loadedEntries.slice(),
    getActiveWordbankUrn,
    refreshLinkedWordbanks,
    loadWordbankEntries,
    saveWordbankEntries,
    linkWordbankToCurrentDoc,
    invalidateIndex,
    buildIndex,
    lookupItemInActiveDb,
    searchAllDatabasesForItem,
    searchAllDatabasesForWord,
    clearLoadedState: () => { _loadedEntries = []; _loadedUrn = ''; _indexCache = null; }
  };
})(typeof window !== 'undefined' ? window : this);
