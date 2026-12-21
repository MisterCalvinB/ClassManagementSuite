/**
 * js/learning-tools/lt-ai-game-specs.js
 * Per-game AI generation specs for Learning Tools: one entry per game with its
 * target section, bank kind, option set, prompt builder, and record normalizer
 * (AI output -> the exact schema the game reads).
 */
(function (global) {
  'use strict';

  var WORD_FIELDS_HELP = 'word, partOfSpeech (noun|verb|adj|adv), definition (under 12 words), example (one simple sentence), translation, synonyms (comma-separated), antonyms (comma-separated), ipa, clues (array of 3 short progressive hints), level';

  // kind: 'words' | 'gaps' | 'errors' | 'order' | 'dictations' | 'missing'
  var SPECS = {
    scramble: { kind: 'words', section: 'scramble-game-section', labelKey: 'titleScramble', label: 'Scrambled Word', opts: ['length'], fields: 'word, definition, clues (array of 3 short progressive hints), level', perItem: 90 },
    hangman: { kind: 'words', section: 'hangman-game-section', labelKey: 'titleHangman', label: 'Hangman', opts: ['length'], fields: 'word, definition, clues (array of 3 short progressive hints), level', perItem: 90 },
    wordsearch: { kind: 'words', section: 'wordsearch-game-section', labelKey: 'titleWordSearch', label: 'Word Search', opts: ['length'], fields: 'word, definition, level', perItem: 50 },
    flip: { kind: 'words', section: 'flip-game-section', labelKey: 'titleFlashCards', label: 'Flash Cards', opts: [], fields: 'word, partOfSpeech, definition, translation, ipa, level', perItem: 90 },
    match: { kind: 'words', section: 'match-game-section', labelKey: 'ltAiGameMatch', label: 'Match', opts: ['matchMode'], fields: 'word, partOfSpeech, definition, translation, synonyms, ipa, level', perItem: 110 },
    clue: { kind: 'words', section: 'clue-game-section', labelKey: 'ltAiGameClue', label: 'Word Quest', opts: [], fields: 'word, definition, clues (array of 3 short progressive hints, from vague to obvious), level', perItem: 100 },
    sentence: { kind: 'words', section: 'sentence-game-section', labelKey: 'titleSentence', label: 'Sentence Builder', opts: [], fields: 'word, partOfSpeech, definition, example (5 to 11 words, classroom-friendly), level', perItem: 100 },
    ipa: { kind: 'words', section: 'ipa-game-section', labelKey: 'ltAiGameIpa', label: 'Phonetics', opts: [], fields: 'word, partOfSpeech, ipa (e.g. /wɜːd/), definition, level', perItem: 70 },
    synonym: { kind: 'words', section: 'synonym-game-section', labelKey: 'titleSynAnt', label: 'Synonyms & Antonyms', opts: [], fields: 'word, partOfSpeech, synonyms (2-3, comma-separated), antonyms (1-2, comma-separated), definition, level', perItem: 90 },
    describe: { kind: 'words', section: 'describe-game-section', labelKey: 'titleDescribeGuess', label: 'Describe & Guess', opts: [], fields: 'word, partOfSpeech, definition, synonyms (3-4 forbidden words, comma-separated), antonyms (1-2, comma-separated), level', perItem: 100 },
    gap: { kind: 'gaps', section: 'gap-game-section', labelKey: 'titleGapFill', label: 'Gap Fill', opts: ['grammar'], perItem: 100 },
    error: { kind: 'errors', section: 'error-game-section', labelKey: 'titleFindError', label: 'Find the Error', opts: [], perItem: 130 },
    order: { kind: 'order', section: 'order-sentences-section', labelKey: 'ltAiGameOrder', label: 'Order Sentences', opts: ['sentCount'], perItem: 260 },
    dictation: { kind: 'dictations', section: 'dictation-section', labelKey: 'titleDictation', label: 'Dictation', opts: ['dictLen'], perItem: 220 },
    missing: { kind: 'missing', section: null, labelKey: 'ltAiTabMissing', label: 'Fill Missing', opts: ['missing'], perItem: 150 }
  };

  var ORDER = ['scramble', 'hangman', 'wordsearch', 'flip', 'match', 'clue', 'sentence', 'ipa', 'synonym', 'describe', 'gap', 'error', 'order', 'dictation', 'missing'];

  var LEGACY_TAB_MAP = { sentences: 'sentence', match: 'match', missing: 'missing' };
  var LEGACY_BANK_MAP = { gaps: 'gap', errors: 'error', sentences: 'order', dictations: 'dictation' };

  function resolveGame(options) {
    options = options || {};
    if (options.game && SPECS[options.game]) return options.game;
    if (options.tab === 'banks') return LEGACY_BANK_MAP[options.bankType] || 'gap';
    if (options.tab && LEGACY_TAB_MAP[options.tab]) return LEGACY_TAB_MAP[options.tab];
    if (options.tab && SPECS[options.tab]) return options.tab;
    return 'scramble';
  }

  function _str(v) { return String(v == null ? '' : v).trim(); }
  function _csv(v) { return Array.isArray(v) ? v.map(_str).filter(Boolean).join(', ') : _str(v); }

  function buildPrompt(game, o) {
    var spec = SPECS[game] || SPECS.scramble;
    var count = Math.max(1, o.count || 5);
    var level = o.level && o.level !== 'any' ? 'CEFR ' + o.level : 'mixed CEFR levels';
    var topic = o.topic ? 'about the theme "' + o.topic + '"' : 'about everyday life and school';
    var words = o.words && o.words.length ? ' Use exactly these target words: ' + o.words.join(', ') + '.' : '';
    var sysJson = 'You are an ESL/language teacher assistant. Output ONLY a valid JSON array, no markdown or commentary.';
    var out = { system: sysJson, maxTokens: Math.min(1400, Math.max(300, spec.perItem * count)) };

    if (spec.kind === 'words') {
      var lenHint = '';
      if (spec.opts.indexOf('length') !== -1) {
        if (o.minLen) lenHint += ' Each word must have at least ' + o.minLen + ' letters.';
        if (o.maxLen) lenHint += ' Each word must have at most ' + o.maxLen + ' letters.';
        lenHint += ' Use single words only (no spaces or hyphens).';
      }
      var modeHint = '';
      if (game === 'match') {
        modeHint = o.matchMode === 'trans'
          ? ' Always include an accurate "translation" in ' + o.langName + '.'
          : (o.matchMode === 'syn' ? ' Always include "synonyms" and "ipa".' : ' Always include a concise "definition".');
      }
      if (game === 'flip') modeHint = ' Provide "translation" in ' + o.langName + '.';
      out.user = 'Generate ' + count + ' distinct vocabulary words for the "' + spec.label + '" game, ' + level + ', ' + topic + '.'
        + words + lenHint + modeHint + '\n'
        + 'Fields per item: ' + spec.fields + '.\n'
        + 'Return a JSON array of objects, e.g. [{"word":"...", ...}].';
      return out;
    }
    if (spec.kind === 'gaps') {
      var gram = o.grammar ? ' Focus on this grammar point: ' + o.grammar + '.' : '';
      out.user = 'Create ' + count + ' Gap Fill sentences, ' + level + ', ' + topic + '.' + gram + '\n'
        + 'Write each sentence COMPLETE (do not insert blanks). "removedWord" is the exact word that students must fill in and it must appear in the sentence. Optionally include "acceptedAnswers" (array) if other answers are also valid.\n'
        + 'Return JSON array: [{"sentence":"She goes to school every day.","removedWord":"goes","acceptedAnswers":[],"infinitive":"go","grammarType":"Present Simple","level":"A2"}]';
      return out;
    }
    if (spec.kind === 'errors') {
      out.user = 'Create ' + count + ' Find the Error items, ' + level + ', ' + topic + '.\n'
        + 'Return JSON array: [{"correct":"He does not like coffee.","erroneous":"He do not like coffee.","explanation":"Use does not with he/she/it.","category":"Grammar","level":"A2"}]';
      return out;
    }
    if (spec.kind === 'order') {
      var n = o.sentCount || 5;
      out.user = 'Create ' + count + ' short coherent stories of exactly ' + n + ' ordered sentences each, ' + level + ', ' + topic + ', for an Order Sentences game.\n'
        + 'Return JSON array: [{"title":"Story title","sentences":["First sentence.","Second sentence."]}]';
      out.maxTokens = Math.min(1400, 120 * n * count + 100);
      return out;
    }
    if (spec.kind === 'dictations') {
      var dl = o.dictLen || 3;
      out.user = 'Create ' + count + ' dictation passages of ' + dl + ' short clear sentences each, ' + level + ', ' + topic + '.\n'
        + 'Return JSON array: [{"title":"Passage title","text":"Sentence one. Sentence two.","level":"A2","theme":' + JSON.stringify(_str(o.topic || 'daily life')) + '}]';
      out.maxTokens = Math.min(1400, 70 * dl * count + 100);
      return out;
    }
    return out;
  }

  function _slug(s) {
    return _str(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }

  function normalizeItem(game, raw, level) {
    var spec = SPECS[game];
    if (!spec || !raw || typeof raw !== 'object') return null;
    var lvl = _str(raw.level) || (level && level !== 'any' ? level : '');

    if (spec.kind === 'words' || spec.kind === 'missing') {
      var word = _str(raw.word);
      if (!word) return null;
      var rec = Object.assign({}, raw, { word: word });
      if (lvl) rec.level = lvl;
      if (Array.isArray(rec.synonyms)) rec.synonyms = _csv(rec.synonyms);
      if (Array.isArray(rec.antonyms)) rec.antonyms = _csv(rec.antonyms);
      return rec;
    }
    if (spec.kind === 'gaps') {
      var sentence = _str(raw.sentence);
      var removed = _str(raw.removedWord || raw.answer);
      if (!sentence || !removed) return null;
      if (sentence.indexOf('___') !== -1) sentence = sentence.replace(/_{3,}/, removed);
      if (sentence.toLowerCase().indexOf(removed.toLowerCase()) === -1) return null;
      var rawAcc = raw.acceptedAnswers || raw.answers;
      var accList = [];
      var seenAcc = Object.create(null);
      seenAcc[removed.toLowerCase().replace(/\s+/g, ' ')] = true;
      (Array.isArray(rawAcc) ? rawAcc : (typeof rawAcc === 'string' ? rawAcc.split(/[,;/|]+/) : [])).forEach(function (a) {
        var s = _str(a);
        var k = s.toLowerCase().replace(/\s+/g, ' ');
        if (s && !seenAcc[k]) {
          seenAcc[k] = true;
          accList.push(s);
        }
      });
      var gapRec = {
        sentence: sentence,
        removedWord: removed,
        infinitive: _str(raw.infinitive),
        grammarType: _str(raw.grammarType || raw.grammar),
        level: lvl
      };
      if (accList.length) gapRec.acceptedAnswers = accList;
      return gapRec;
    }
    if (spec.kind === 'errors') {
      var correct = _str(raw.correct);
      var erroneous = _str(raw.erroneous || raw.incorrect);
      if (!correct || !erroneous || correct === erroneous) return null;
      return { correct: correct, erroneous: erroneous, explanation: _str(raw.explanation), category: _str(raw.category), level: lvl };
    }
    if (spec.kind === 'order') {
      var list = Array.isArray(raw.sentences) ? raw.sentences.map(_str).filter(Boolean) : [];
      for (var n = 1; n <= 8 && !Array.isArray(raw.sentences); n++) {
        if (_str(raw['part' + n])) list.push(_str(raw['part' + n]));
      }
      list = list.slice(0, 8);
      if (list.length < 2) return null;
      var set = { title: _str(raw.title) || 'AI Story', level: lvl };
      list.forEach(function (s, i) { set['part' + (i + 1)] = s; });
      return set;
    }
    if (spec.kind === 'dictations') {
      var text = _str(raw.text);
      if (!text) return null;
      var title = _str(raw.title) || 'AI Dictation';
      return {
        id: 'ai-' + (_slug(title) || 'dictation') + '-' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36),
        title: title,
        text: text,
        level: lvl,
        theme: _str(raw.theme)
      };
    }
    return null;
  }

  function dedupKey(kind, item) {
    if (!item) return '';
    if (kind === 'words' || kind === 'missing') return _str(item.word).toLowerCase();
    if (kind === 'gaps') return _str(item.sentence).toLowerCase();
    if (kind === 'errors') return _str(item.correct).toLowerCase();
    if (kind === 'order') return (_str(item.title) + '|' + _str(item.part1)).toLowerCase();
    if (kind === 'dictations') return _str(item.text).toLowerCase();
    return '';
  }

  /** Remove items whose key already exists in `existing` (array) or earlier in `items`. */
  function dedupe(kind, items, existing) {
    var seen = Object.create(null);
    (existing || []).forEach(function (e) { var k = dedupKey(kind, e); if (k) seen[k] = true; });
    return (items || []).filter(function (it) {
      var k = dedupKey(kind, it);
      if (!k || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  /** Bank type id used by CustomBankUtils for a game kind. */
  function bankTypeFor(kind) {
    return { words: 'words', missing: 'words', gaps: 'gaps', errors: 'errors', order: 'sentences', dictations: 'dictations' }[kind] || 'words';
  }

  function sanitizeFilename(name, fallback) {
    var base = _str(name).replace(/\.js$/i, '').replace(/[^A-Za-z0-9 _-]+/g, '').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    if (!base) base = fallback || 'ai-generated';
    return base + '.js';
  }

  global.LtAiGameSpecs = {
    SPECS: SPECS,
    ORDER: ORDER,
    resolveGame: resolveGame,
    buildPrompt: buildPrompt,
    normalizeItem: normalizeItem,
    dedupKey: dedupKey,
    dedupe: dedupe,
    bankTypeFor: bankTypeFor,
    sanitizeFilename: sanitizeFilename
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.LtAiGameSpecs;
})(typeof window !== 'undefined' ? window : globalThis);
