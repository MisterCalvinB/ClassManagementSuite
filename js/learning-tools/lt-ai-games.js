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

  function _openGameIfNeeded(gameKey, sectionId) {
    if (_isSectionVisible(sectionId)) return;
    if (typeof global.showGame === 'function') {
      try { global.showGame(gameKey); } catch (_) {}
    }
  }

  function applyGeneratedItems(ctx, items) {
    if (!Array.isArray(items) || !items.length) return;
    var tab = (ctx && ctx.tab) || 'sentences';

    if (tab === 'sentences') {
      _mergeIntoVocabBank(items, false);
      _openGameIfNeeded('sentence', 'sentence-game-section');
      if (typeof global.selectRandomSentence === 'function') {
        global.selectRandomSentence();
      }
    } else if (tab === 'match') {
      _mergeIntoVocabBank(items, false);
      if (ctx && ctx.matchMode && typeof global.matchSetMode === 'function') {
        global.matchSetMode(ctx.matchMode);
      } else if (typeof global.initMatchGame === 'function') {
        _openGameIfNeeded('match', 'match-game-section');
        global.initMatchGame();
      }
    } else if (tab === 'missing') {
      _mergeIntoVocabBank(items, true);
      if (_isSectionVisible('clue-game-section') && typeof global.initClueGame === 'function') global.initClueGame();
      if (_isSectionVisible('ipa-game-section') && typeof global.initIpaGame === 'function') global.initIpaGame();
      if (_isSectionVisible('synonym-game-section') && typeof global.initSynGame === 'function') global.initSynGame();
    } else if (tab === 'banks') {
      var bankType = (ctx && ctx.bankType) || 'gaps';
      if (bankType === 'gaps') {
        if (!Array.isArray(global.gapFillBank)) global.gapFillBank = [];
        items.forEach(function (it) {
          if (it && it.sentence && it.answer) {
            global.gapFillBank.unshift(Object.assign({ _aiGenerated: true, _source: 'gapfillbank' }, it));
          }
        });
        _openGameIfNeeded('gap', 'gap-game-section');
        if (typeof global.initGapGame === 'function') global.initGapGame();
      } else if (bankType === 'errors') {
        if (!Array.isArray(global.errorBank)) global.errorBank = [];
        items.forEach(function (it) {
          if (it && it.correct && it.incorrect) {
            global.errorBank.unshift(Object.assign({ _aiGenerated: true, _source: 'errorbank' }, it));
          }
        });
        _openGameIfNeeded('error', 'error-game-section');
        if (typeof global.initErrorGame === 'function') global.initErrorGame();
      } else if (bankType === 'sentences') {
        if (!Array.isArray(global.orderSentences)) global.orderSentences = [];
        items.forEach(function (it) {
          if (it && Array.isArray(it.sentences) && it.sentences.length >= 2) {
            global.orderSentences.unshift(Object.assign({ _aiGenerated: true, _source: 'ordersentences' }, it));
          }
        });
        _openGameIfNeeded('order', 'order-sentences-section');
        if (typeof global.osInit === 'function') global.osInit();
      } else if (bankType === 'dictations') {
        if (!Array.isArray(global.dictationBank)) global.dictationBank = [];
        items.forEach(function (it) {
          if (it && it.text) {
            global.dictationBank.unshift(Object.assign({ _aiGenerated: true, _source: 'dictation' }, it));
          }
        });
        _openGameIfNeeded('dictation', 'dictation-section');
        if (typeof global.dictRenderSetup === 'function') global.dictRenderSetup();
      }
    }

    if (typeof global.showToast === 'function') {
      global.showToast(_t('ltAiAppliedToast', 'Loaded {count} AI items into the game!').replace('{count}', String(items.length)));
    }
  }

  function _resolveBankTypeAndFile(ctx) {
    var tab = (ctx && ctx.tab) || 'sentences';
    if (tab === 'sentences' || tab === 'match' || tab === 'missing') {
      return { type: 'words', filename: 'ai-generated-words.js' };
    }
    var bType = (ctx && ctx.bankType) || 'gaps';
    var map = {
      gaps: { type: 'gaps', filename: 'ai-generated-gaps.js' },
      errors: { type: 'errors', filename: 'ai-generated-errors.js' },
      sentences: { type: 'sentences', filename: 'ai-generated-sentences.js' },
      dictations: { type: 'dictations', filename: 'ai-generated-dictations.js' }
    };
    return map[bType] || { type: 'gaps', filename: 'ai-generated-gaps.js' };
  }

  function _prepareItemsForSave(type, items) {
    if (type !== 'words') {
      return items.map(function (it) {
        var copy = Object.assign({}, it);
        delete copy._aiGenerated;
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

  async function saveGeneratedItems(ctx, items) {
    if (!Array.isArray(items) || !items.length) return false;
    var target = _resolveBankTypeAndFile(ctx);
    var toSave = _prepareItemsForSave(target.type, items);

    try {
      if (global.CustomBankUtils && global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron()) {
        var existing = [];
        try {
          var loaded = await global.CustomBankUtils.readCustomBankFile(target.type, target.filename);
          if (Array.isArray(loaded)) existing = loaded;
        } catch (_) {}

        var merged = existing.slice();
        for (var i = 0; i < toSave.length; i++) {
          var rec = toSave[i];
          if (target.type === 'words' && rec.word) {
            var idx = merged.findIndex(function (e) {
              return e && e.word && String(e.word).toLowerCase() === String(rec.word).toLowerCase();
            });
            if (idx !== -1) merged[idx] = rec;
            else merged.push(rec);
          } else {
            merged.push(rec);
          }
        }

        await global.CustomBankUtils.saveCustomBankFile(target.type, target.filename, merged);
        if (typeof global.awLoadFileBackedCustomBanks === 'function') {
          await global.awLoadFileBackedCustomBanks();
        }
      } else {
        // Browser fallback via localStorage helpers
        if (target.type === 'words' && typeof global.awGetCustomWords === 'function' && typeof global.awSaveCustomWords === 'function') {
          var cw = global.awGetCustomWords();
          toSave.forEach(function (r) {
            var idx = cw.findIndex(function (e) { return e && e.word && e.word.toLowerCase() === r.word.toLowerCase(); });
            if (idx !== -1) cw[idx] = r;
            else cw.push(r);
          });
          global.awSaveCustomWords(cw);
        } else if (target.type === 'gaps' && typeof global.awGetCustomGaps === 'function' && typeof global.awSaveCustomGaps === 'function') {
          global.awSaveCustomGaps(global.awGetCustomGaps().concat(toSave));
        } else if (target.type === 'errors' && typeof global.awGetCustomErrors === 'function' && typeof global.awSaveCustomErrors === 'function') {
          global.awSaveCustomErrors(global.awGetCustomErrors().concat(toSave));
        }
      }

      if (typeof global.showToast === 'function') {
        global.showToast(_t('ltAiSavedToast', 'Saved {count} items to custom database!').replace('{count}', String(toSave.length)));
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
    saveGeneratedItems: saveGeneratedItems
  };
})(typeof window !== 'undefined' ? window : this);
