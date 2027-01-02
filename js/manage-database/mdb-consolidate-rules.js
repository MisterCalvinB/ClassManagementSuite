/**
 * mdb-consolidate-rules.js — Pure linguistic rule tables for Consolidate Database.
 *
 * Covers EN, FR, DE, IT, ES:
 *  - High-frequency irregular verb/plural/comparative families
 *  - US <-> UK spelling variants
 *  - Contractions & abbreviations
 *  - Negation prefixes (antonym families)
 *  - Derivational suffixes (adj/adv/noun/verb)
 *  - Gender suffixes (FR/IT/ES/DE)
 *  - Phrasal verb particles
 *
 * Zero DOM coupling — unit-testable in Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbConsolidateRules = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const CEFR_RANK = Object.freeze({ A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 });

  const IRREGULAR_VERBS = Object.freeze({
    en: {
      be: ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
      go: ['goes', 'going', 'went', 'gone'],
      do: ['does', 'doing', 'did', 'done'],
      have: ['has', 'having', 'had'],
      say: ['says', 'saying', 'said'],
      make: ['makes', 'making', 'made'],
      get: ['gets', 'getting', 'got', 'gotten'],
      know: ['knows', 'knowing', 'knew', 'known'],
      take: ['takes', 'taking', 'took', 'taken'],
      see: ['sees', 'seeing', 'saw', 'seen'],
      come: ['comes', 'coming', 'came'],
      think: ['thinks', 'thinking', 'thought'],
      give: ['gives', 'giving', 'gave', 'given'],
      find: ['finds', 'finding', 'found'],
      tell: ['tells', 'telling', 'told'],
      become: ['becomes', 'becoming', 'became'],
      leave: ['leaves', 'leaving', 'left'],
      feel: ['feels', 'feeling', 'felt'],
      put: ['puts', 'putting'],
      bring: ['brings', 'bringing', 'brought'],
      begin: ['begins', 'beginning', 'began', 'begun'],
      keep: ['keeps', 'keeping', 'kept'],
      hold: ['holds', 'holding', 'held'],
      write: ['writes', 'writing', 'wrote', 'written'],
      stand: ['stands', 'standing', 'stood'],
      hear: ['hears', 'hearing', 'heard'],
      let: ['lets', 'letting'],
      mean: ['means', 'meaning', 'meant'],
      set: ['sets', 'setting'],
      meet: ['meets', 'meeting', 'met'],
      run: ['runs', 'running', 'ran'],
      pay: ['pays', 'paying', 'paid'],
      sit: ['sits', 'sitting', 'sat'],
      speak: ['speaks', 'speaking', 'spoke', 'spoken'],
      lie: ['lies', 'lying', 'lay', 'lain'],
      lead: ['leads', 'leading', 'led'],
      read: ['reads', 'reading'],
      grow: ['grows', 'growing', 'grew', 'grown'],
      lose: ['loses', 'losing', 'lost'],
      fall: ['falls', 'falling', 'fell', 'fallen'],
      send: ['sends', 'sending', 'sent'],
      build: ['builds', 'building', 'built'],
      understand: ['understands', 'understanding', 'understood'],
      draw: ['draws', 'drawing', 'drew', 'drawn'],
      break: ['breaks', 'breaking', 'broke', 'broken'],
      spend: ['spends', 'spending', 'spent'],
      cut: ['cuts', 'cutting'],
      rise: ['rises', 'rising', 'rose', 'risen'],
      drive: ['drives', 'driving', 'drove', 'driven'],
      buy: ['buys', 'buying', 'bought'],
      wear: ['wears', 'wearing', 'wore', 'worn'],
      choose: ['chooses', 'choosing', 'chose', 'chosen'],
      eat: ['eats', 'eating', 'ate', 'eaten'],
      drink: ['drinks', 'drinking', 'drank', 'drunk'],
      sleep: ['sleeps', 'sleeping', 'slept'],
      swim: ['swims', 'swimming', 'swam', 'swum'],
      sing: ['sings', 'singing', 'sang', 'sung'],
      catch: ['catches', 'catching', 'caught'],
      teach: ['teaches', 'teaching', 'taught'],
      fly: ['flies', 'flying', 'flew', 'flown'],
      throw: ['throws', 'throwing', 'threw', 'thrown'],
      forget: ['forgets', 'forgetting', 'forgot', 'forgotten'],
      sell: ['sells', 'selling', 'sold'],
      win: ['wins', 'winning', 'won'],
      fight: ['fights', 'fighting', 'fought'],
      hide: ['hides', 'hiding', 'hid', 'hidden'],
      shake: ['shakes', 'shaking', 'shook', 'shaken'],
      steal: ['steals', 'stealing', 'stole', 'stolen'],
      wake: ['wakes', 'waking', 'woke', 'woken'],
      bite: ['bites', 'biting', 'bit', 'bitten'],
      blow: ['blows', 'blowing', 'blew', 'blown'],
      freeze: ['freezes', 'freezing', 'froze', 'frozen'],
      ring: ['rings', 'ringing', 'rang', 'rung'],
      shut: ['shuts', 'shutting'],
      show: ['shows', 'showing', 'showed', 'shown'],
      hurt: ['hurts', 'hurting'],
      hit: ['hits', 'hitting']
    },
    fr: {
      aller: ['vais', 'vas', 'va', 'allons', 'allez', 'vont', 'allais', 'allait', 'allions', 'alliez', 'allaient', 'irai', 'iras', 'ira', 'irons', 'irez', 'iront', 'allé', 'allée', 'allés', 'allées', 'allant'],
      être: ['suis', 'es', 'est', 'sommes', 'êtes', 'sont', 'étais', 'était', 'étions', 'étiez', 'étaient', 'serai', 'seras', 'sera', 'serons', 'serez', 'seront', 'été', 'étant', 'sois', 'soit', 'soyons', 'soyez', 'soient'],
      avoir: ['ai', 'as', 'a', 'avons', 'avez', 'ont', 'avais', 'avait', 'avions', 'aviez', 'avaient', 'aurai', 'auras', 'aura', 'aurons', 'aurez', 'auront', 'eu', 'eue', 'eus', 'eues', 'ayant'],
      faire: ['fais', 'fait', 'faisons', 'faites', 'font', 'faisais', 'faisait', 'ferai', 'fera', 'feront', 'fasse', 'faisant', 'faite', 'faits', 'faites'],
      dire: ['dis', 'dit', 'disons', 'dites', 'disent', 'disais', 'disait', 'dirai', 'dira', 'disant', 'dite', 'dits'],
      voir: ['vois', 'voit', 'voyons', 'voyez', 'voient', 'voyais', 'voyait', 'verrai', 'verra', 'vu', 'vue', 'vus', 'vues', 'voyant'],
      pouvoir: ['peux', 'peut', 'pouvons', 'pouvez', 'peuvent', 'pouvais', 'pouvait', 'pourrai', 'pourra', 'pu', 'puisse', 'pouvant'],
      vouloir: ['veux', 'veut', 'voulons', 'voulez', 'veulent', 'voulais', 'voulait', 'voudrai', 'voudra', 'voulu', 'veuille', 'voulant'],
      devoir: ['dois', 'doit', 'devons', 'devez', 'doivent', 'devais', 'devait', 'devrai', 'devra', 'dû', 'due', 'dus', 'dues', 'devant'],
      savoir: ['sais', 'sait', 'savons', 'savez', 'savent', 'savais', 'savait', 'saurai', 'saura', 'su', 'sache', 'sachant'],
      prendre: ['prends', 'prend', 'prenons', 'prenez', 'prennent', 'prenais', 'prenait', 'prendrai', 'pris', 'prise', 'prises', 'prenant'],
      venir: ['viens', 'vient', 'venons', 'venez', 'viennent', 'venais', 'venait', 'viendrai', 'venu', 'venue', 'venus', 'venues', 'venant'],
      mettre: ['mets', 'met', 'mettons', 'mettez', 'mettent', 'mettais', 'mettait', 'mis', 'mise', 'mises', 'mettant']
    },
    de: {
      sein: ['bin', 'bist', 'ist', 'sind', 'seid', 'war', 'warst', 'waren', 'wart', 'gewesen', 'wäre', 'wären'],
      haben: ['habe', 'hast', 'hat', 'habt', 'hatte', 'hattest', 'hatten', 'hattet', 'gehabt', 'hätte', 'hätten'],
      werden: ['werde', 'wirst', 'wird', 'werdet', 'wurde', 'wurdest', 'wurden', 'wurdet', 'geworden', 'würde', 'würden'],
      gehen: ['gehe', 'gehst', 'geht', 'ging', 'gingen', 'gegangen'],
      kommen: ['komme', 'kommst', 'kommt', 'kam', 'kamen', 'gekommen'],
      sehen: ['sehe', 'siehst', 'sieht', 'sah', 'sahen', 'gesehen'],
      geben: ['gebe', 'gibst', 'gibt', 'gab', 'gaben', 'gegeben'],
      nehmen: ['nehme', 'nimmst', 'nimmt', 'nahm', 'nahmen', 'genommen'],
      lesen: ['lese', 'liest', 'las', 'lasen', 'gelesen'],
      sprechen: ['spreche', 'sprichst', 'spricht', 'sprach', 'sprachen', 'gesprochen'],
      essen: ['esse', 'isst', 'aß', 'aßen', 'gegessen'],
      trinken: ['trinke', 'trinkst', 'trinkt', 'trank', 'tranken', 'getrunken'],
      schreiben: ['schreibe', 'schreibst', 'schreibt', 'schrieb', 'schrieben', 'geschrieben'],
      finden: ['finde', 'findest', 'findet', 'fand', 'fanden', 'gefunden'],
      denken: ['denke', 'denkst', 'denkt', 'dachte', 'dachten', 'gedacht'],
      wissen: ['weiß', 'weißt', 'wisst', 'wusste', 'wussten', 'gewusst'],
      können: ['kann', 'kannst', 'könnt', 'konnte', 'konnten', 'gekonnt'],
      müssen: ['muss', 'musst', 'müsst', 'musste', 'mussten', 'gemusst'],
      wollen: ['will', 'willst', 'wollt', 'wollte', 'wollten', 'gewollt']
    },
    it: {
      essere: ['sono', 'sei', 'è', 'siamo', 'siete', 'ero', 'eri', 'era', 'erano', 'fui', 'fu', 'stato', 'stata', 'stati', 'state'],
      avere: ['ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno', 'avevo', 'aveva', 'ebbi', 'avuto'],
      andare: ['vado', 'vai', 'va', 'andiamo', 'andate', 'vanno', 'andava', 'andato', 'andata', 'andati', 'andate', 'andando'],
      fare: ['faccio', 'fai', 'fa', 'facciamo', 'fate', 'fanno', 'facevo', 'fatto', 'fatta', 'fatti', 'fatte', 'facendo'],
      dire: ['dico', 'dici', 'dice', 'diciamo', 'dite', 'dicono', 'dicevo', 'detto', 'detta', 'dicendo'],
      venire: ['vengo', 'vieni', 'viene', 'veniamo', 'venite', 'vengono', 'venne', 'venuto', 'venuta', 'venendo'],
      vedere: ['vedo', 'vedi', 'vede', 'vediamo', 'vedete', 'vedono', 'vide', 'visto', 'vista', 'vedendo'],
      potere: ['posso', 'puoi', 'può', 'possiamo', 'potete', 'possono', 'potuto'],
      volere: ['voglio', 'vuoi', 'vuole', 'vogliamo', 'volete', 'vogliono', 'voluto'],
      dovere: ['devo', 'devi', 'deve', 'dobbiamo', 'dovete', 'devono', 'dovuto'],
      sapere: ['so', 'sai', 'sa', 'sappiamo', 'sapete', 'sanno', 'saputo'],
      prendere: ['prendo', 'prendi', 'prende', 'preso', 'presa', 'prendendo']
    },
    es: {
      ser: ['soy', 'eres', 'es', 'somos', 'sois', 'son', 'era', 'fue', 'fueron', 'sido'],
      estar: ['estoy', 'estás', 'está', 'estamos', 'están', 'estuvo', 'estado'],
      ir: ['voy', 'vas', 'va', 'vamos', 'vais', 'van', 'iba', 'fue', 'ido', 'yendo'],
      tener: ['tengo', 'tienes', 'tiene', 'tenemos', 'tienen', 'tuve', 'tenido'],
      hacer: ['hago', 'haces', 'hace', 'hacemos', 'hacen', 'hice', 'hecho', 'haciendo'],
      decir: ['digo', 'dices', 'dice', 'decimos', 'dicen', 'dije', 'dicho', 'diciendo']
    }
  });

  const IRREGULAR_MORPHOLOGY = Object.freeze({
    en: {
      // Irregular plurals
      child: ['children'],
      person: ['people'],
      man: ['men'],
      woman: ['women'],
      mouse: ['mice'],
      tooth: ['teeth'],
      foot: ['feet'],
      goose: ['geese'],
      leaf: ['leaves'],
      knife: ['knives'],
      wife: ['wives'],
      life: ['lives'],
      wolf: ['wolves'],
      shelf: ['shelves'],
      loaf: ['loaves'],
      ox: ['oxen'],
      cactus: ['cacti'],
      focus: ['foci'],
      // Comparatives & superlatives
      good: ['better', 'best'],
      bad: ['worse', 'worst'],
      far: ['farther', 'farthest', 'further', 'furthest'],
      little: ['less', 'least'],
      much: ['more', 'most'],
      many: ['more', 'most'],
      old: ['older', 'oldest', 'elder', 'eldest'],
      well: ['better', 'best']
    },
    fr: {
      bon: ['bonne', 'bons', 'bonnes', 'meilleur', 'meilleure', 'meilleurs', 'meilleures'],
      mauvais: ['mauvaise', 'pire', 'pires'],
      beau: ['belle', 'beaux', 'belles', 'bel'],
      nouveau: ['nouvelle', 'nouveaux', 'nouvelles', 'nouvel'],
      vieux: ['vieille', 'vieilles', 'vieil'],
      oeil: ['yeux'],
      'œil': ['yeux'],
      cheval: ['chevaux'],
      travail: ['travaux'],
      journal: ['journaux'],
      animal: ['animaux']
    },
    de: {
      gut: ['besser', 'besten', 'beste'],
      viel: ['mehr', 'meisten', 'meiste'],
      gern: ['lieber', 'liebsten'],
      buch: ['bücher', 'büchern'],
      haus: ['häuser', 'häusern'],
      kind: ['kinder', 'kindern'],
      mann: ['männer', 'männern'],
      frau: ['frauen'],
      hand: ['hände', 'händen'],
      stadt: ['städte', 'städten'],
      wort: ['wörter', 'worte'],
      baum: ['bäume', 'bäumen'],
      apfel: ['äpfel', 'äpfeln'],
      vater: ['väter'],
      mutter: ['mütter'],
      bruder: ['brüder']
    },
    it: {
      buono: ['buona', 'buoni', 'buone', 'migliore', 'migliori'],
      cattivo: ['cattiva', 'cattivi', 'cattive', 'peggiore', 'peggiori'],
      uomo: ['uomini'],
      uovo: ['uova'],
      braccio: ['braccia'],
      dito: ['dita'],
      bello: ['bella', 'belli', 'belle', 'bei', 'begli']
    }
  });

  // Pairs ordered [preferred/US-or-UK, alternate] — matched symmetrically
  const US_UK_PAIRS = Object.freeze([
    ['color', 'colour'], ['favorite', 'favourite'], ['honor', 'honour'],
    ['humor', 'humour'], ['labor', 'labour'], ['neighbor', 'neighbour'],
    ['flavor', 'flavour'], ['behavior', 'behaviour'], ['rumor', 'rumour'],
    ['center', 'centre'], ['theater', 'theatre'], ['liter', 'litre'],
    ['meter', 'metre'], ['fiber', 'fibre'], ['realize', 'realise'],
    ['organize', 'organise'], ['analyze', 'analyse'], ['apologize', 'apologise'],
    ['recognize', 'recognise'], ['criticize', 'criticise'], ['memorize', 'memorise'],
    ['summarize', 'summarise'], ['customize', 'customise'], ['prioritize', 'prioritise'],
    ['traveling', 'travelling'], ['traveled', 'travelled'], ['traveler', 'traveller'],
    ['canceling', 'cancelling'], ['canceled', 'cancelled'], ['labeling', 'labelling'],
    ['modeling', 'modelling'], ['dialog', 'dialogue'], ['catalog', 'catalogue'],
    ['program', 'programme'], ['check', 'cheque'], ['gray', 'grey'],
    ['defense', 'defence'], ['offense', 'offence'], ['license', 'licence'],
    ['practice', 'practise'], ['jewelry', 'jewellery'], ['tire', 'tyre'],
    ['curb', 'kerb'], ['plow', 'plough'], ['pajamas', 'pyjamas'],
    ['aluminum', 'aluminium'], ['airplane', 'aeroplane'], ['donut', 'doughnut'],
    ['fulfill', 'fulfil'], ['skillful', 'skilful'], ['enrollment', 'enrolment']
  ]);

  const CONTRACTION_ABBR_PAIRS = Object.freeze([
    ["can't", 'cannot'], ["won't", 'will not'], ["don't", 'do not'],
    ["doesn't", 'does not'], ["didn't", 'did not'], ["isn't", 'is not'],
    ["aren't", 'are not'], ["wasn't", 'was not'], ["weren't", 'were not'],
    ["haven't", 'have not'], ["hasn't", 'has not'], ["hadn't", 'had not'],
    ["wouldn't", 'would not'], ["couldn't", 'could not'], ["shouldn't", 'should not'],
    ["it's", 'it is'], ["that's", 'that is'], ["there's", 'there is'],
    ["i'm", 'i am'], ["you're", 'you are'], ["we're", 'we are'], ["they're", 'they are'],
    ["let's", 'let us'],
    ['info', 'information'], ['exam', 'examination'], ['approx.', 'approximately'],
    ['approx', 'approximately'], ['dept.', 'department'], ['dept', 'department'],
    ['env.', 'environment'], ['esp.', 'especially'], ['etc.', 'et cetera'],
    ['fig.', 'figure'], ['govt', 'government'], ['govt.', 'government'],
    ['max', 'maximum'], ['min', 'minimum'], ['photo', 'photograph'],
    ['ad', 'advertisement'], ['lab', 'laboratory'], ['gym', 'gymnasium'],
    ['bike', 'bicycle'], ['flu', 'influenza'], ['fridge', 'refrigerator'],
    ['phone', 'telephone'], ['vet', 'veterinarian'], ['vocab', 'vocabulary'],
    ['prof', 'professor'], ['prof.', 'professor'], ['uni', 'university'],
    ['maths', 'mathematics'], ['math', 'mathematics'], ['tv', 'television']
  ]);

  const NEGATION_PREFIXES = Object.freeze({
    en: ['un', 'im', 'in', 'il', 'ir', 'dis', 'non'],
    fr: ['dés', 'des', 'dé', 'in', 'im', 'il', 'ir', 'mal', 'mé'],
    de: ['un', 'miss', 'in', 'im'],
    it: ['in', 'im', 'il', 'ir', 'dis', 's'],
    es: ['des', 'in', 'im', 'il', 'ir']
  });

  const PHRASAL_PARTICLES = Object.freeze([
    'up', 'down', 'out', 'in', 'on', 'off', 'away', 'back', 'over',
    'under', 'through', 'around', 'along', 'across', 'apart', 'aside',
    'forward', 'about', 'after', 'into', 'onto', 'upon', 'with', 'for'
  ]);

  const DERIVATION_SUFFIXES = Object.freeze({
    en: [
      { suf: 'ily', replace: 'y', minBase: 3, label: 'adv/adj' },
      { suf: 'ly', replace: '', minBase: 3, label: 'adv/adj' },
      { suf: 'iness', replace: 'y', minBase: 3, label: 'noun/adj' },
      { suf: 'ness', replace: '', minBase: 3, label: 'noun/adj' },
      { suf: 'ation', replace: 'e', minBase: 3, label: 'noun/verb' },
      { suf: 'ation', replace: '', minBase: 3, label: 'noun/verb' },
      { suf: 'tion', replace: 'te', minBase: 3, label: 'noun/verb' },
      { suf: 'tion', replace: 't', minBase: 3, label: 'noun/verb' },
      { suf: 'ment', replace: '', minBase: 3, label: 'noun/verb' },
      { suf: 'able', replace: '', minBase: 3, label: 'adj/verb' },
      { suf: 'ible', replace: '', minBase: 3, label: 'adj/verb' },
      { suf: 'er', replace: '', minBase: 3, label: 'agent/verb' },
      { suf: 'or', replace: '', minBase: 3, label: 'agent/verb' },
      { suf: 'ity', replace: '', minBase: 3, label: 'noun/adj' },
      { suf: 'ful', replace: '', minBase: 3, label: 'adj/noun' },
      { suf: 'less', replace: '', minBase: 3, label: 'adj/noun' }
    ],
    fr: [
      { suf: 'ement', replace: 'e', minBase: 3, label: 'adv/adj' },
      { suf: 'ement', replace: '', minBase: 3, label: 'adv/adj' },
      { suf: 'ment', replace: '', minBase: 3, label: 'adv/adj' },
      { suf: 'tion', replace: 'r', minBase: 3, label: 'noun/verb' },
      { suf: 'ité', replace: '', minBase: 3, label: 'noun/adj' },
      { suf: 'eur', replace: 'er', minBase: 3, label: 'agent/verb' }
    ],
    de: [
      { suf: 'keit', replace: '', minBase: 3, label: 'noun/adj' },
      { suf: 'heit', replace: '', minBase: 3, label: 'noun/adj' },
      { suf: 'ung', replace: 'en', minBase: 3, label: 'noun/verb' },
      { suf: 'lich', replace: '', minBase: 3, label: 'adj/root' }
    ],
    it: [
      { suf: 'mente', replace: 'o', minBase: 3, label: 'adv/adj' },
      { suf: 'mente', replace: 'e', minBase: 3, label: 'adv/adj' },
      { suf: 'mente', replace: '', minBase: 3, label: 'adv/adj' },
      { suf: 'zione', replace: 're', minBase: 3, label: 'noun/verb' },
      { suf: 'ità', replace: '', minBase: 3, label: 'noun/adj' }
    ]
  });

  const GENDER_SUFFIX_PAIRS = Object.freeze({
    fr: [
      ['trice', 'teur'],
      ['euse', 'eur'],
      ['ère', 'er'],
      ['ienne', 'ien'],
      ['onne', 'on'],
      ['elle', 'eau'],
      ['ive', 'if'],
      ['e', '']
    ],
    it: [
      ['trice', 'tore'],
      ['essa', 'e'],
      ['a', 'o'],
      ['e', 'o']
    ],
    de: [
      ['innen', ''],
      ['in', '']
    ],
    es: [
      ['dora', 'dor'],
      ['a', 'o']
    ]
  });

  // Precompute fast reverse lookup maps: form -> base
  function buildReverseMap(dictByLang) {
    const rev = {};
    Object.keys(dictByLang).forEach(function (lang) {
      const m = Object.create(null);
      const langDict = dictByLang[lang];
      Object.keys(langDict).forEach(function (base) {
        const forms = langDict[base];
        for (let i = 0; i < forms.length; i++) {
          m[String(forms[i]).toLowerCase()] = base;
        }
      });
      rev[lang] = m;
    });
    return rev;
  }

  const IRREGULAR_VERB_REVERSE = buildReverseMap(IRREGULAR_VERBS);
  const IRREGULAR_MORPH_REVERSE = buildReverseMap(IRREGULAR_MORPHOLOGY);

  const US_UK_MAP = (function () {
    const m = Object.create(null);
    US_UK_PAIRS.forEach(function (pair) {
      m[pair[0].toLowerCase()] = pair[1].toLowerCase();
      m[pair[1].toLowerCase()] = pair[0].toLowerCase();
    });
    return m;
  })();

  const CONTRACTION_MAP = (function () {
    const m = Object.create(null);
    CONTRACTION_ABBR_PAIRS.forEach(function (pair) {
      m[pair[0].toLowerCase()] = pair[1].toLowerCase();
    });
    return m;
  })();

  function getIrregularVerbBase(word, lang) {
    const code = String(lang || 'en').toLowerCase().slice(0, 2);
    const w = String(word || '').trim().toLowerCase();
    if (!w) return '';
    const map = IRREGULAR_VERB_REVERSE[code] || IRREGULAR_VERB_REVERSE.en;
    return map[w] || '';
  }

  function getIrregularMorphBase(word, lang) {
    const code = String(lang || 'en').toLowerCase().slice(0, 2);
    const w = String(word || '').trim().toLowerCase();
    if (!w) return '';
    const map = IRREGULAR_MORPH_REVERSE[code] || IRREGULAR_MORPH_REVERSE.en;
    return map[w] || '';
  }

  return {
    CEFR_RANK,
    IRREGULAR_VERBS,
    IRREGULAR_MORPHOLOGY,
    US_UK_PAIRS,
    US_UK_MAP,
    CONTRACTION_ABBR_PAIRS,
    CONTRACTION_MAP,
    NEGATION_PREFIXES,
    PHRASAL_PARTICLES,
    DERIVATION_SUFFIXES,
    GENDER_SUFFIX_PAIRS,
    getIrregularVerbBase,
    getIrregularMorphBase
  };
});
