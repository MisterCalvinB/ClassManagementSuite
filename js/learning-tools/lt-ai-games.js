/**
 * js/learning-tools/lt-ai-games.js
 * In-game AI hooks, missing-element scanner, Play-First injection,
 * and one-click Save to Custom Database for Learning Tools.
 */
(function (global) {
  'use strict';

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof global.t === 'function') {
      var val2 = global.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return fallback || key;
  }

  function _isFieldEmpty(val) {
    if (val == null) return true;
    if (Array.isArray(val)) return val.filter(function (x) { return String(x || '').trim(); }).length === 0;
    return String(val).trim() === '';
  }

  function _getActiveWords() {
    if (typeof global.getFilteredBank === 'function') {
      var filtered = global.getFilteredBank();
      if (Array.isArray(filtered)) return filtered;
    }
    return Array.isArray(global.vocabBank) ? global.vocabBank : [];
  }

  function scanMissingElements(fields) {
    var targetFields = Array.isArray(fields) && fields.length
      ? fields
      : ['definition', 'example', 'synonyms'];
    var bank = _getActiveWords();
    var incompleteRecords = [];

    for (var i = 0; i < bank.length; i++) {
      var rec = bank[i];
      if (!rec || !rec.word) continue;
      var missing = [];
      for (var j = 0; j < targetFields.length; j++) {
        var f = targetFields[j];
        if (f === 'translation') {
          var tr = typeof global.getTranslation === 'function' ? global.getTranslation(rec) : rec.translation;
          if (_isFieldEmpty(tr)) missing.push(f);
        } else if (_isFieldEmpty(rec[f])) {
          missing.push(f);
        }
      }
      if (missing.length > 0) {
        incompleteRecords.push({ record: rec, missing: missing });
      }
    }

    return {
      total: bank.length,
      incompleteRecords: incompleteRecords
    };
  }

  function _findVocabEntry(wordStr) {
    if (!Array.isArray(global.vocabBank) || !wordStr) return null;
    var needle = String(wordStr).trim().toLowerCase();
    for (var i = 0; i < global.vocabBank.length; i++) {
      var r = global.vocabBank[i];
      if (r && r.word && String(r.word).trim().toLowerCase() === needle) {
        return r;
      }
    }
    return null;
  }

  function _normalizeWordRecord(raw) {
    var rec = Object.assign({}, raw, { _aiGenerated: true });
    if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankRecord === 'function') {
      global.WordbankSchema.normalizeWordbankRecord(rec, { inPlace: true });
    }
    return rec;
  }

  function _mergeIntoVocabBank(items, onlyMissing) {
    if (!Array.isArray(global.vocabBank)) global.vocabBank = [];
    var touched = 0;

    for (var i = 0; i < items.length; i++) {
      var src = items[i];
      if (!src || !src.word) continue;
      var existing = _findVocabEntry(src.word);
      if (existing) {
        var fields = ['partOfSpeech', 'definition', 'example', 'translation', 'synonyms', 'antonyms', 'ipa', 'clues', 'level'];
        for (var j = 0; j < fields.length; j++) {
          var k = fields[j];
          if (src[k] === undefined || _isFieldEmpty(src[k])) continue;
          if (onlyMissing && !_isFieldEmpty(existing[k])) continue;
          if (k === 'example' && !onlyMissing && !_isFieldEmpty(existing.example)) {
            if (Array.isArray(existing.example)) {
              if (existing.example.indexOf(src.example) === -1) existing.example.push(src.example);
            } else if (String(existing.example).trim() !== String(src.example).trim()) {
              existing.example = [String(existing.example).trim(), String(src.example).trim()];
            }
          } else {
            existing[k] = src[k];
          }
        }
        existing._aiGenerated = true;
        touched++;
      } else if (!onlyMissing) {
        var created = _normalizeWordRecord(src);
        created._source = created._source || 'custom';
        global.vocabBank.push(created);
        touched++;
      }
    }
    return touched;
  }

  function _isSectionVisible(id) {
    var el = document.getElementById(id);
    return Boolean(el && !el.classList.contains('hidden'));
  }

  /** Open the game section (navTo) or refresh it when it is already on screen. */
  function _launchGame(sectionId) {
    if (!sectionId) return;
    try {
      if (_isSectionVisible(sectionId)) {
        if (typeof global.refreshCurrentGame === 'function') global.refreshCurrentGame();
      } else if (typeof global.navTo === 'function') {
        global.navTo(sectionId);
      }
    } catch (_) { /* game start is best-effort */ }
  }

  function _specs() { return global.LtAiGameSpecs; }

  // --- AI play pool: while ltAiPlayPoolId is set, games only draw items tagged with it ---
  var _poolSeq = 0;
  var _poolCount = 0;

  function _pushBank(globalName, items, source, poolId) {
    var kind = { gapFillBank: 'gaps', errorBank: 'errors', orderSentences: 'order', dictationBank: 'dictations' }[globalName];
    var S = _specs();
    if (!Array.isArray(global[globalName])) global[globalName] = [];
    var bank = global[globalName];
    var byKey = Object.create(null);
    bank.forEach(function (e) { var k = S.dedupKey(kind, e); if (k) byKey[k] = e; });
    var added = 0;
    items.slice().reverse().forEach(function (it) {
      var k = S.dedupKey(kind, it);
      if (k && byKey[k]) { byKey[k]._aiPlaySet = poolId; return; }
      var rec = Object.assign({ _aiGenerated: true, _source: source, _aiPlaySet: poolId }, it);
      bank.unshift(rec);
      if (k) byKey[k] = rec;
      added++;
    });
    return added;
  }

  function _renderPoolChip() {
    var chip = document.getElementById('lt-ai-pool-chip');
    if (!global.ltAiPlayPoolId) {
      if (chip) chip.remove();
      return;
    }
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'lt-ai-pool-chip';
      chip.className = 'lt-ai-pool-chip';
      var txt = document.createElement('span');
      txt.id = 'lt-ai-pool-chip-text';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'lt-ai-pool-clear-btn';
      btn.className = 'lt-ai-mini-btn';
      btn.textContent = _t('ltAiPoolClear', 'Use all words');
      btn.addEventListener('click', function () { clearPlayPool(); });
      chip.appendChild(txt);
      chip.appendChild(btn);
      document.body.appendChild(chip);
    }
    document.getElementById('lt-ai-pool-chip-text').textContent =
      _t('ltAiPoolChip', 'Playing AI set: {count} items').replace('{count}', String(_poolCount));
  }

  function clearPlayPool() {
    if (!global.ltAiPlayPoolId) return;
    global.ltAiPlayPoolId = null;
    _poolCount = 0;
    _renderPoolChip();
    var sec = document.querySelector('.game:not(.hidden)');
    if (sec && sec.id !== 'main-menu' && typeof global.refreshCurrentGame === 'function') {
      try { global.refreshCurrentGame(); } catch (_) { /* best effort */ }
    }
  }

  function _activatePlayPool(kind, items, poolId) {
    if (kind === 'words') {
      var n = 0;
      items.forEach(function (it) {
        var entry = _findVocabEntry(it.word);
        if (entry) { entry._aiPlaySet = poolId; n++; }
      });
      _poolCount = n;
    } else {
      _poolCount = items.length;
    }
    global.ltAiPlayPoolId = poolId;
    _renderPoolChip();
  }

  function applyGeneratedItems(ctx, items) {
    if (!Array.isArray(items) || !items.length) return;
    var S = _specs();
    var game = (ctx && ctx.game) || 'scramble';
    var spec = (S && S.SPECS[game]) || { kind: 'words', section: null };
    var loaded = items.length;
    var poolId = 'ai-' + (++_poolSeq) + '-' + Date.now().toString(36);

    if (spec.kind === 'words') {
      _mergeIntoVocabBank(items, false);
      _activatePlayPool('words', items, poolId);
    } else if (spec.kind === 'missing') {
      _mergeIntoVocabBank(items, true);
    } else {
      var bankName = { gaps: 'gapFillBank', errors: 'errorBank', order: 'orderSentences', dictations: 'dictationBank' }[spec.kind];
      var srcName = { gaps: 'gapfillbank', errors: 'errorbank', order: 'ordersentences', dictations: 'dictation' }[spec.kind];
      if (bankName) {
        loaded = _pushBank(bankName, items, srcName, poolId);
        _activatePlayPool(spec.kind, items, poolId);
      }
    }

    if (game === 'match' && ctx && ctx.matchMode && typeof global.matchSetMode === 'function') {
      _launchGame(spec.section);
      global.matchSetMode(ctx.matchMode);
    } else if (spec.kind === 'missing') {
      _launchGame(['clue-game-section', 'ipa-game-section', 'synonym-game-section'].filter(_isSectionVisible)[0] || null);
    } else {
      _launchGame(spec.section);
    }

    if (typeof global.showToast === 'function') {
      global.showToast(_t('ltAiAppliedToast', 'Loaded {count} AI items into the game!').replace('{count}', String(loaded)));
    }
  }

  function _resolveTarget(ctx) {
    var S = _specs();
    var spec = (S && S.SPECS[(ctx && ctx.game) || 'scramble']) || { kind: 'words' };
    var type = S.bankTypeFor(spec.kind);
    return { type: type, kind: spec.kind, filename: S.sanitizeFilename(ctx && ctx.filename, 'ai-generated-' + type) };
  }

  function _prepareItemsForSave(target, items) {
    if (target.type !== 'words') {
      return items.map(function (it) {
        var copy = Object.assign({}, it);
        Object.keys(copy).forEach(function (k) { if (k.charAt(0) === '_') delete copy[k]; });
        return copy;
      });
    }
    return items.map(function (it) {
      var full = _findVocabEntry(it.word) || it;
      var clean = _normalizeWordRecord(full);
      delete clean._aiGenerated;
      return clean;
    });
  }

  function _mergeForFile(target, existing, toSave) {
    var S = _specs();
    var merged = existing.slice();
    if (target.type === 'words') {
      toSave.forEach(function (rec) {
        var key = String(rec.word || '').toLowerCase();
        var idx = merged.findIndex(function (e) { return e && String(e.word || '').toLowerCase() === key; });
        if (idx !== -1) merged[idx] = rec; else merged.push(rec);
      });
      return { merged: merged, added: toSave.length };
    }
    var fresh = S.dedupe(target.kind, toSave, existing);
    return { merged: merged.concat(fresh), added: fresh.length };
  }

  function _downloadBankFile(target, entries) {
    var cfg = global.CustomBankUtils && typeof global.CustomBankUtils.getConfig === 'function'
      ? global.CustomBankUtils.getConfig(target.type) : null;
    var varName = cfg ? cfg.fileVarName : 'customBank';
    var content = '// ' + target.filename + '\nconst ' + varName + ' = ' + JSON.stringify(entries, null, 2) + ';\n';
    var blob = new Blob([content], { type: 'text/javascript' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = target.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function listTargetFiles(ctx) {
    var target = _resolveTarget(ctx);
    if (!global.CustomBankUtils || typeof global.CustomBankUtils.listCustomFiles !== 'function') return [];
    var files = await global.CustomBankUtils.listCustomFiles(target.type);
    return (files || []).map(function (f) { return typeof f === 'string' ? f : (f && (f.name || f.filename)) || ''; })
      .filter(function (n) { return n && /\.js$/i.test(n); });
  }

  async function saveGeneratedItems(ctx, items) {
    if (!Array.isArray(items) || !items.length) return false;
    var target = _resolveTarget(ctx);
    var toSave = _prepareItemsForSave(target, items);
    var added = toSave.length;

    try {
      if (global.CustomBankUtils && global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron()) {
        var existing = [];
        try {
          var loadedFile = await global.CustomBankUtils.readCustomBankFile(target.type, target.filename);
          if (Array.isArray(loadedFile)) existing = loadedFile;
        } catch (_) { /* new file */ }

        var res = _mergeForFile(target, existing, toSave);
        added = res.added;
        var result = await global.CustomBankUtils.saveCustomBankFile(target.type, target.filename, res.merged);
        if (!result || result.ok === false) {
          throw new Error((result && result.error) || 'Write failed');
        }
        if (typeof global.awLoadFileBackedCustomBanks === 'function') {
          await global.awLoadFileBackedCustomBanks();
        }
      } else if (target.type === 'words' && typeof global.awGetCustomWords === 'function' && typeof global.awSaveCustomWords === 'function') {
        var cw = global.awGetCustomWords();
        added = _mergeForFile(target, cw, toSave).added;
        global.awSaveCustomWords(_mergeForFile(target, cw, toSave).merged);
      } else if (target.type === 'gaps' && typeof global.awGetCustomGaps === 'function') {
        var g = _mergeForFile(target, global.awGetCustomGaps(), toSave);
        added = g.added;
        global.awSaveCustomGaps(g.merged);
      } else if (target.type === 'errors' && typeof global.awGetCustomErrors === 'function') {
        var er = _mergeForFile(target, global.awGetCustomErrors(), toSave);
        added = er.added;
        global.awSaveCustomErrors(er.merged);
      } else {
        // No browser storage for this bank type: hand the user a file instead of failing silently.
        _downloadBankFile(target, toSave);
      }

      if (typeof global.showToast === 'function') {
        global.showToast(_t('ltAiSavedToastFile', 'Saved {count} items to {file}')
          .replace('{count}', String(added))
          .replace('{file}', target.filename));
      }
      return true;
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('ltAiSaveFailedToast', 'Could not save to custom database: ') + (err && err.message ? err.message : ''), true);
      }
      return false;
    }
  }

  global.LtAiGames = {
    scanMissingElements: scanMissingElements,
    applyGeneratedItems: applyGeneratedItems,
    saveGeneratedItems: saveGeneratedItems,
    listTargetFiles: listTargetFiles,
    clearPlayPool: clearPlayPool
  };
})(typeof window !== 'undefined' ? window : this);
