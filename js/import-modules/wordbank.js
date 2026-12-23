window.IMPORT_MODULE_WORDBANK = {
  id: 'wordbank',
  i18nKey: 'importDestWordbank',
  hasGroupStep: false,
  hasWbStep: true,
  target: 'customWordbanks',
  varName: 'customVocabBank',
  varNames: ['customVocabBank', 'vocabBank', 'wordbank'],
  filePickerLabelKey: 'importWbPickLabel',
  fields: [
    {
      key: 'word',
      i18nKey: 'importWbFieldWord',
      required: true,
      autoMatch: ['word', 'mot', 'wort', 'parola', 'vocabulary', 'vocable', 'terme', 'term']
    },
    {
      key: 'sourceLanguage',
      i18nKey: 'importWbFieldSourceLang',
      required: false,
      autoMatch: ['source language', 'source lang', 'langue source', 'originalsprache', 'lingua originale', 'sourcelanguage', 'lang', 'language', 'src']
    },
    {
      key: 'english',
      i18nKey: 'importWbFieldEnglish',
      required: false,
      autoMatch: ['english', 'anglais', 'englisch', 'inglese', 'en', 'eng', 'english translation']
    },
    {
      key: 'french',
      i18nKey: 'importWbFieldFrench',
      required: false,
      autoMatch: ['french', 'français', 'francais', 'französisch', 'francese', 'fr', 'fra', 'traduction française']
    },
    {
      key: 'german',
      i18nKey: 'importWbFieldGerman',
      required: false,
      autoMatch: ['german', 'allemand', 'deutsch', 'tedesco', 'de', 'deu']
    },
    {
      key: 'italian',
      i18nKey: 'importWbFieldItalian',
      required: false,
      autoMatch: ['italian', 'italien', 'italienisch', 'italiano', 'it', 'ita']
    },
    {
      key: 'ipa',
      i18nKey: 'importWbFieldIpa',
      required: false,
      autoMatch: ['ipa', 'pronunciation', 'prononciation', 'aussprache', 'pronuncia', 'phonetic', 'phonetics']
    },
    {
      key: 'partOfSpeech',
      i18nKey: 'importWbFieldPos',
      required: false,
      autoMatch: ['part of speech', 'pos', 'nature', 'wortart', 'categoria grammaticale', 'grammar', 'grammatical type', 'type']
    },
    {
      key: 'level',
      i18nKey: 'importWbFieldLevel',
      required: false,
      autoMatch: ['level', 'niveau', 'stufe', 'livello', 'cefr', 'cefr level', 'lvl']
    },
    {
      key: 'theme',
      i18nKey: 'importWbFieldTheme',
      required: false,
      autoMatch: ['theme', 'thème', 'thema', 'tema', 'topic', 'category', 'catégorie', 'kategorie', 'categoria', 'subject', 'thm']
    },
    {
      key: 'definition',
      i18nKey: 'importWbFieldDefinition',
      required: false,
      autoMatch: ['definition', 'définition', 'definizione', 'meaning', 'signification', 'bedeutung', 'def']
    },
    {
      key: 'exampleSentence',
      i18nKey: 'importWbFieldExample',
      required: false,
      autoMatch: ['example', 'exemple', 'beispiel', 'esempio', 'sentence', 'phrase', 'example sentence', 'exemples', 'ex']
    },
    {
      key: 'synonyms',
      i18nKey: 'importWbFieldSynonyms',
      required: false,
      autoMatch: ['synonyms', 'synonymes', 'synonyme', 'sinonimi', 'synonym', 'syn']
    },
    {
      key: 'antonyms',
      i18nKey: 'importWbFieldAntonyms',
      required: false,
      autoMatch: ['antonyms', 'antonymes', 'antonyme', 'antonimi', 'antonym', 'opposite', 'contraire', 'ant']
    },
    {
      key: 'occurrences',
      i18nKey: 'importWbFieldOccurrences',
      required: false,
      autoMatch: ['occurrences', 'count', 'frequency', 'freq', 'occ', 'nombre', 'anzahl', 'occorrenze']
    },
    {
      key: 'percentage',
      i18nKey: 'importWbFieldPercentage',
      required: false,
      autoMatch: ['percentage', 'percent', 'pct', 'pourcentage', 'prozentsatz', 'percentuale', '%']
    },
    {
      key: 'percentile',
      i18nKey: 'importWbFieldPercentile',
      required: false,
      autoMatch: ['percentile', 'pctl', 'centile', 'perzentil']
    },
    {
      key: 'id',
      i18nKey: 'importWbFieldId',
      required: false,
      autoMatch: ['id', 'uuid', 'identifier', 'code']
    },
    {
      key: 'sense',
      i18nKey: 'importWbFieldSense',
      required: false,
      autoMatch: ['sense', 'sns', 'gloss', 'sens']
    },
    {
      key: 'root',
      i18nKey: 'importWbFieldRoot',
      required: false,
      autoMatch: ['root', 'rt', 'word family', 'racine', 'stamm']
    },
    {
      key: 'etymology',
      i18nKey: 'importWbFieldEtymology',
      required: false,
      autoMatch: ['etymology', 'ety', 'étymologie', 'origin', 'origine']
    },
    {
      key: 'otherForms',
      i18nKey: 'importWbFieldOtherForms',
      required: false,
      autoMatch: ['other forms', 'otherforms', 'frm', 'forms', 'variants', 'formes']
    },
    {
      key: 'hypernym',
      i18nKey: 'importWbFieldHypernym',
      required: false,
      autoMatch: ['hypernym', 'hyper', 'hyperonyme', 'broader term']
    },
    {
      key: 'hyponym',
      i18nKey: 'importWbFieldHyponym',
      required: false,
      autoMatch: ['hyponym', 'hypo', 'hyponyme', 'narrower term']
    },
    {
      key: 'collocations',
      i18nKey: 'importWbFieldCollocations',
      required: false,
      autoMatch: ['collocations', 'col', 'collocation', 'phrases', 'expressions']
    },
    {
      key: 'register',
      i18nKey: 'importWbFieldRegister',
      required: false,
      autoMatch: ['register', 'reg', 'registre', 'formality']
    },
    {
      key: 'region',
      i18nKey: 'importWbFieldRegion',
      required: false,
      autoMatch: ['region', 'rgn', 'dialect', 'région', 'variety']
    },
    {
      key: 'domain',
      i18nKey: 'importWbFieldDomain',
      required: false,
      autoMatch: ['domain', 'dom', 'domaine', 'field', 'subject']
    },
    {
      key: 'falseFriends',
      i18nKey: 'importWbFieldFalseFriends',
      required: false,
      autoMatch: ['false friends', 'falsefriends', 'ff', 'faux amis', 'false friend']
    },
    {
      key: 'commonMistakes',
      i18nKey: 'importWbFieldCommonMistakes',
      required: false,
      autoMatch: ['common mistakes', 'commonmistakes', 'err', 'pitfalls', 'erreurs courantes']
    },
    {
      key: 'teachingNotes',
      i18nKey: 'importWbFieldTeachingNotes',
      required: false,
      autoMatch: ['teaching notes', 'teachingnotes', 'tn', 'teacher notes', 'notes']
    },
    {
      key: 'keywords',
      i18nKey: 'importWbFieldKeywords',
      required: false,
      autoMatch: ['keywords', 'kw', 'tags', 'mots-clés']
    },
    {
      key: 'picture',
      i18nKey: 'importWbFieldPicture',
      required: false,
      autoMatch: ['picture', 'pic', 'image', 'img', 'photo']
    }
  ],
  conflictKey: function (row) {
    return (row.word || '').trim().toLowerCase();
  },
  // Called from runImport with (mappedRows, conflictDecisions, options)
  // options: { targetFile, existingWords }
  write: async function (mappedRows, conflictDecisions, options) {
    var existing = Array.isArray(options.existingWords) ? options.existingWords.slice() : [];
    if (typeof WordbankSchema !== 'undefined') {
      existing = WordbankSchema.normalizeWordbankArray(existing);
    }
    var existingByKey = {};
    existing.forEach(function (w, i) {
      var k = (w.word || '').trim().toLowerCase();
      if (k) existingByKey[k] = i;
    });

    var added = 0, updated = 0, skipped = 0;

    mappedRows.forEach(function (row, i) {
      var wordRaw = (row.word || '').trim();
      if (!wordRaw) return;
      var k = wordRaw.toLowerCase();
      var existIdx = existingByKey[k];
      var isConflict = existIdx !== undefined;
      var decision = isConflict ? (conflictDecisions[i] || 'skip') : 'new';

      if (decision === 'skip') { skipped++; return; }

      var optFields = ['id','sense','root','sourceLanguage','english','french','german','italian','ipa','partOfSpeech','level','theme','definition','exampleSentence','etymology','synonyms','antonyms','otherForms','hypernym','hyponym','collocations','register','region','domain','falseFriends','commonMistakes','teachingNotes','keywords','picture','occurrences','percentage','percentile'];
      var arrayFields = { synonyms: 1, antonyms: 1, otherForms: 1, hypernym: 1, hyponym: 1, collocations: 1, falseFriends: 1, commonMistakes: 1, keywords: 1 };
      var wordObj = { word: wordRaw };
      optFields.forEach(function (key) {
        if (row[key] !== undefined && row[key] !== '') {
          if (key === 'occurrences' || key === 'percentage' || key === 'percentile') {
            var num = Number(row[key]);
            wordObj[key] = Number.isFinite(num) ? num : row[key];
          } else if (arrayFields[key] && typeof row[key] === 'string') {
            var parts = row[key].split(/[,;/]+/).map(function (s) { return s.trim(); }).filter(Boolean);
            if (parts.length) wordObj[key] = parts;
          } else {
            wordObj[key] = row[key];
          }
        }
      });
      // Default sourceLanguage to 'en' when not mapped
      if (!wordObj.sourceLanguage) wordObj.sourceLanguage = 'en';
      if (typeof WordbankSchema !== 'undefined' && typeof WordbankSchema.normalizeWordbankRecord === 'function') {
        wordObj = WordbankSchema.normalizeWordbankRecord(wordObj);
      }

      if (decision === 'overwrite' && isConflict) {
        existing[existIdx] = Object.assign({}, existing[existIdx], wordObj);
        updated++;
      } else {
        existing.push(wordObj);
        if (!isConflict) existingByKey[k] = existing.length - 1;
        added++;
      }
    });

    var outputRecords = (typeof WordbankSchema !== 'undefined') ? WordbankSchema.compactWordbankArray(existing) : existing;
    var content = 'const customVocabBank = ' + JSON.stringify(outputRecords, null, 2) + ';\n';
    var saveResult = await Desktop.saveText(options.target || 'customWordbanks', options.targetFile, content);
    if (!saveResult || !saveResult.ok) {
      return { ok: false, error: 'Save failed' };
    }
    return { ok: true, added: added, updated: updated, skipped: skipped };
  }
};
