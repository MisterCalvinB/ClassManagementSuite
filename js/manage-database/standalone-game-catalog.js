// Standalone Playable Games — Game Catalog & Data Normalizers
(function (global) {
  'use strict';

  const GAME_CATALOG = [
    // Word Bank games
    {
      id: 'flashcards',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameFlashcards',
      fallbackTitle: 'Flash Cards',
      descKey: 'mdbGameFlashcardsDesc',
      fallbackDesc: 'Flip cards to review words, definitions, IPA, and translations.',
      minItems: 1,
      filterFn: (r) => Boolean(r.word && (r.definition.length || r.english || r.french || r.german || r.italian))
    },
    {
      id: 'defmatch',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameDefMatch',
      fallbackTitle: 'Definition Match',
      descKey: 'mdbGameDefMatchDesc',
      fallbackDesc: 'Match each word to its definition, translation, or synonym.',
      minItems: 4,
      filterFn: (r) => Boolean(r.word && (r.definition.length || r.english || r.french || r.german || r.italian))
    },
    {
      id: 'hangman',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameHangman',
      fallbackTitle: 'Hangman',
      descKey: 'mdbGameHangmanDesc',
      fallbackDesc: 'Guess the hidden word letter by letter before running out of tries.',
      minItems: 1,
      filterFn: (r) => Boolean(r.word && r.word.replace(/[^a-zA-Z\u00C0-\u024F]/g, '').length >= 2)
    },
    {
      id: 'scramble',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameScramble',
      fallbackTitle: 'Scrambled Word',
      descKey: 'mdbGameScrambleDesc',
      fallbackDesc: 'Unscramble jumbled letters using definition and part-of-speech clues.',
      minItems: 1,
      filterFn: (r) => Boolean(r.word && r.word.trim().length >= 3)
    },
    {
      id: 'wordquest',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameWordQuest',
      fallbackTitle: 'Word Quest',
      descKey: 'mdbGameWordQuestDesc',
      fallbackDesc: 'Reveal progressive clues (POS, length, definition, example) to guess the word.',
      minItems: 1,
      filterFn: (r) => Boolean(r.word && (r.definition.length || r.exampleSentence.length))
    },
    {
      id: 'ipa',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameIpa',
      fallbackTitle: 'Phonetic Guess (IPA)',
      descKey: 'mdbGameIpaDesc',
      fallbackDesc: 'Read the IPA transcription and identify the matching word.',
      minItems: 2,
      filterFn: (r) => Boolean(r.word && r.ipa)
    },
    {
      id: 'synant',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameSynAnt',
      fallbackTitle: 'Synonyms & Antonyms',
      descKey: 'mdbGameSynAntDesc',
      fallbackDesc: 'Identify the correct synonym or antonym for each target word.',
      minItems: 2,
      filterFn: (r) => Boolean(r.word && (r.synonyms.length || r.antonyms.length))
    },
    {
      id: 'wordsearch',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameWordSearch',
      fallbackTitle: 'Word Search',
      descKey: 'mdbGameWordSearchDesc',
      fallbackDesc: 'Find hidden vocabulary words in an interactive letter grid.',
      minItems: 3,
      filterFn: (r) => Boolean(r.word && /^[a-zA-Z\u00C0-\u024F]{3,14}$/.test(r.word.trim()))
    },
    {
      id: 'sentencebuilder',
      typeKey: 'wordbanks',
      category: 'vocab',
      titleKey: 'mdbGameSentenceBuilder',
      fallbackTitle: 'Sentence Builder',
      descKey: 'mdbGameSentenceBuilderDesc',
      fallbackDesc: 'Arrange jumbled word tiles to rebuild example sentences.',
      minItems: 1,
      filterFn: (r) => Boolean(r.word && r.exampleSentence.length > 0)
    },
    // Sentence, Grammar & Quiz games
    {
      id: 'quiz',
      typeKey: 'quizzes',
      category: 'quiz',
      titleKey: 'mdbGameQuiz',
      fallbackTitle: 'Quiz',
      descKey: 'mdbGameQuizDesc',
      fallbackDesc: 'Answer multiple-choice questions with instant feedback and review.',
      minItems: 1,
      filterFn: (r) => Boolean(r.question && r.answers.length >= 2)
    },
    {
      id: 'gapfill',
      typeKey: 'gapfillbanks',
      category: 'grammar',
      titleKey: 'mdbGameGapFill',
      fallbackTitle: 'Gap Fill',
      descKey: 'mdbGameGapFillDesc',
      fallbackDesc: 'Complete sentences by filling in the missing word using grammar hints.',
      minItems: 1,
      filterFn: (r) => Boolean(r.sentence && r.removedWord)
    },
    {
      id: 'finderror',
      typeKey: 'errorbanks',
      category: 'grammar',
      titleKey: 'mdbGameFindError',
      fallbackTitle: 'Find the Error',
      descKey: 'mdbGameFindErrorDesc',
      fallbackDesc: 'Spot the mistake in a sentence and see the correction with explanation.',
      minItems: 1,
      filterFn: (r) => Boolean(r.erroneous && r.correct)
    },
    {
      id: 'ordersentences',
      typeKey: 'sentencebanks',
      category: 'sentence',
      titleKey: 'mdbGameOrderSentences',
      fallbackTitle: 'Order Sentences',
      descKey: 'mdbGameOrderSentencesDesc',
      fallbackDesc: 'Reorder jumbled sentence parts into a coherent paragraph or story.',
      minItems: 1,
      filterFn: (r) => Boolean(r.parts && r.parts.length >= 2)
    },
    {
      id: 'grammar',
      typeKey: 'grammarbanks',
      category: 'grammar',
      titleKey: 'mdbGameGrammar',
      fallbackTitle: 'Grammar Practice',
      descKey: 'mdbGameGrammarDesc',
      fallbackDesc: 'Practice grammar rules, syntax patterns, and common mistakes.',
      minItems: 1,
      filterFn: (r) => Boolean(r.topic || r.common_mistake || r.syntax)
    },
    {
      id: 'quote',
      typeKey: 'quotebanks',
      category: 'text',
      titleKey: 'mdbGameQuote',
      fallbackTitle: 'Quote Analyser',
      descKey: 'mdbGameQuoteDesc',
      fallbackDesc: 'Match quotes to their authors or themes and study explanations.',
      minItems: 1,
      filterFn: (r) => Boolean(r.quote)
    },
    {
      id: 'story',
      typeKey: 'storybanks',
      category: 'text',
      titleKey: 'mdbGameStory',
      fallbackTitle: 'Choose Your Story',
      descKey: 'mdbGameStoryDesc',
      fallbackDesc: 'Read interactive branching stories and make choices.',
      minItems: 1,
      filterFn: (r) => Boolean(r.title && r.stages && Object.keys(r.stages).length > 0)
    },
    {
      id: 'dictation',
      typeKey: 'dictations',
      category: 'text',
      titleKey: 'mdbGameDictation',
      fallbackTitle: 'Dictation',
      descKey: 'mdbGameDictationDesc',
      fallbackDesc: 'Listen using device speech synthesis and type what you hear.',
      minItems: 1,
      filterFn: (r) => Boolean(r.text)
    }
  ];

  function toStringArray(val) {
    if (Array.isArray(val)) return val.map(v => String(v || '').trim()).filter(Boolean);
    if (typeof val === 'string') {
      return val.split(/\s*;\s*|\n/).map(s => s.trim()).filter(Boolean);
    }
    return [];
  }

  function normalizeRecordForType(typeKey, raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeKey === 'wordbanks') {
      const r = (typeof global.WordbankSchema !== 'undefined' && typeof global.WordbankSchema.normalizeRecord === 'function')
        ? global.WordbankSchema.normalizeRecord(raw)
        : raw;
      return {
        word: String(r.word || r.w || r.term || '').trim(),
        ipa: String(r.ipa || '').trim(),
        partOfSpeech: String(r.partOfSpeech || r.pos || '').trim(),
        level: String(r.level || r.lvl || '').trim(),
        theme: String(r.theme || r.thm || '').trim(),
        english: String(r.english || r.en || '').trim(),
        french: String(r.french || r.fr || '').trim(),
        german: String(r.german || r.de || '').trim(),
        italian: String(r.italian || r.it || '').trim(),
        definition: toStringArray(r.definition || r.def),
        exampleSentence: toStringArray(r.exampleSentence || r.ex || r.examples),
        synonyms: toStringArray(r.synonyms || r.syn),
        antonyms: toStringArray(r.antonyms || r.ant)
      };
    }
    if (typeKey === 'quizzes') {
      const answers = [
        raw['answer 1'], raw['answer 2'], raw['answer 3'], raw['answer 4'],
        raw.answer1, raw.answer2, raw.answer3, raw.answer4
      ].map(v => String(v || '').trim()).filter(Boolean);
      const uniqueAnswers = Array.isArray(raw.answers) && raw.answers.length
        ? raw.answers.map(v => String(v || '').trim()).filter(Boolean)
        : answers;
      let correctRaw = String(raw.correctAnswer ?? raw.correct ?? '').trim();
      let correctIndex = -1;
      if (/^[1-4]$/.test(correctRaw)) {
        correctIndex = parseInt(correctRaw, 10) - 1;
      } else if (correctRaw) {
        correctIndex = uniqueAnswers.findIndex(a => a.toLowerCase() === correctRaw.toLowerCase());
      }
      if (correctIndex < 0 || correctIndex >= uniqueAnswers.length) correctIndex = 0;
      return {
        question: String(raw.question || '').trim(),
        answers: uniqueAnswers,
        correctIndex,
        theme: String(raw.theme || '').trim(),
        keyword: String(raw.keyword || '').trim()
      };
    }
    if (typeKey === 'gapfillbanks') {
      return {
        sentence: String(raw.sentence || '').trim(),
        removedWord: String(raw.removedWord || '').trim(),
        infinitive: String(raw.infinitive || '').trim(),
        grammarType: String(raw.grammarType || '').trim(),
        level: String(raw.level || '').trim()
      };
    }
    if (typeKey === 'errorbanks') {
      return {
        erroneous: String(raw.erroneous || '').trim(),
        correct: String(raw.correct || '').trim(),
        explanation: String(raw.explanation || '').trim(),
        category: String(raw.category || '').trim()
      };
    }
    if (typeKey === 'sentencebanks') {
      const parts = Array.isArray(raw.parts)
        ? raw.parts.map(p => String(p || '').trim()).filter(Boolean)
        : ['part1', 'part2', 'part3', 'part4', 'part5', 'part6', 'part7', 'part8']
            .map(k => String(raw[k] || '').trim())
            .filter(Boolean);
      return {
        title: String(raw.title || '').trim(),
        parts
      };
    }
    if (typeKey === 'grammarbanks') {
      return {
        id: String(raw.id || '').trim(),
        level: String(raw.level || '').trim(),
        topic: String(raw.topic || '').trim(),
        category: String(raw.category || '').trim(),
        common_mistake: String(raw.common_mistake || '').trim(),
        syntax: raw.syntax || null
      };
    }
    if (typeKey === 'quotebanks') {
      return {
        quote: String(raw.quote || '').trim(),
        author: String(raw.author || '').trim(),
        theme: String(raw.theme || '').trim(),
        explanation: String(raw.explanation || '').trim(),
        keywords: toStringArray(raw.keywords)
      };
    }
    if (typeKey === 'storybanks') {
      return {
        id: String(raw.id || '').trim(),
        title: String(raw.title || '').trim(),
        theme: String(raw.theme || '').trim(),
        level: String(raw.level || '').trim(),
        synopsis: String(raw.synopsis || '').trim(),
        stages: (raw.stages && typeof raw.stages === 'object') ? raw.stages : {}
      };
    }
    if (typeKey === 'dictations') {
      return {
        id: String(raw.id || '').trim(),
        title: String(raw.title || '').trim(),
        level: String(raw.level || '').trim(),
        theme: String(raw.theme || '').trim(),
        text: String(raw.text || '').trim()
      };
    }
    return raw;
  }

  function normalizeBankForType(typeKey, records) {
    if (!Array.isArray(records)) return [];
    return records.map(r => normalizeRecordForType(typeKey, r)).filter(Boolean);
  }

  function countEligibleForGame(game, normalizedRecords) {
    if (!game || !Array.isArray(normalizedRecords)) return 0;
    if (typeof game.filterFn !== 'function') return normalizedRecords.length;
    return normalizedRecords.filter(game.filterFn).length;
  }

  global.StandaloneGameCatalog = {
    GAME_CATALOG,
    normalizeRecordForType,
    normalizeBankForType,
    countEligibleForGame
  };
})(window);
