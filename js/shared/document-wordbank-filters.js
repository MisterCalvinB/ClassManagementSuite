(function (root) {
  'use strict';

  var BASIC_STOPWORDS = {
    en: ['the','be','to','of','and','a','in','that','have','i','it','for','not','on','with','he','as','you','do','at','this','but','his','by','from','they','we','say','her','she','or','an','will','my','one','all','would','there','their','what','so','up','out','if','about','who','get','which','go','me','when','make','can','like','time','no','just','him','know','take','into','your','good','some','could','them','see','other','than','then','now','look','only','come','its','over','think','also','back','after','use','two','how','our','work','well','way','even','new','want','because','any','these','give','day','most','us','is','are','was','were','been','has','had','did'],
    fr: ['le','la','les','de','des','du','un','une','et','est','en','que','qui','dans','il','elle','ils','elles','je','tu','nous','vous','on','ne','pas','plus','par','pour','sur','avec','ce','cette','ces','son','sa','ses','mon','ma','mes','ton','ta','tes','au','aux','ou','mais','donc','car','ni','se','si','tout','tous','toute','toutes','etre','avoir','faire','dire','aller','voir','savoir','pouvoir','falloir','vouloir','a','ont','ai','as','avons','avez','suis','es','sommes','etes','sont','etait','etaient','fut'],
    de: ['der','die','das','und','in','den','von','zu','mit','sich','des','auf','fuer','für','ist','im','dem','nicht','ein','eine','als','auch','es','an','werden','aus','er','hat','dass','sie','nach','wird','bei','einer','um','am','sind','noch','wie','einem','ueber','über','einen','so','zum','war','haben','nur','oder','aber','vor','zur','bis','mehr','durch','man','sein','wurde','sei','ich','du','wir','ihr'],
    it: ['il','lo','la','i','gli','le','di','a','da','in','con','su','per','tra','fra','un','uno','una','e','che','non','si','del','della','dei','delle','al','alla','ai','alle','dal','dalla','nel','nella','sul','sulla','sono','era','stato','ha','hanno','ho','hai','abbiamo','avete','ma','o','se','come','piu','più','anche','questo','questa','quello','quella','io','tu','lui','lei','noi','voi','loro']
  };

  var COMMON_ADDITIONS = {
    en: [
      'am','being','does','doing','done','having','had','did','doing',
      'wasn','weren','isn','aren','hasn','haven','hadn','doesn','didn','don','won','wouldn','couldn','shouldn','can','cannot','cant',
      'may','might','must','shall','should','ought',
      'goes','going','went','gone','says','saying','said','makes','making','made',
      'gets','getting','got','gotten','knows','knowing','knew','known',
      'takes','taking','took','taken','sees','seeing','saw','seen',
      'comes','coming','came','thinks','thinking','thought','looks','looking','looked',
      'wants','wanting','wanted','gives','giving','gave','given','uses','using','used',
      'finds','finding','found','tells','telling','told','asks','asking','asked',
      'works','working','worked','seems','seeming','seemed','feels','feeling','felt',
      'tries','trying','tried','leaves','leaving','left','calls','calling','called',
      'keeps','keeping','kept','lets','letting','begins','beginning','began','begun',
      'shows','showing','showed','shown','hears','hearing','heard','plays','playing','played',
      'runs','running','ran','moves','moving','moved','likes','liking','liked',
      'lives','living','lived','believes','believing','believed','brings','bringing','brought',
      'happens','happening','happened','writes','writing','wrote','written',
      'sits','sitting','sat','stands','standing','stood','loses','losing','lost',
      'pays','paying','paid','meets','meeting','met','includes','including','included',
      'continues','continuing','continued','sets','setting','learns','learning','learned',
      'myself','yourself','himself','herself','itself','ourselves','themselves',
      'mine','yours','hers','ours','theirs','whom','whose','where','why','while',
      'before','during','under','above','below','between','through','against','among','within','without',
      'until','unless','though','although','whether','since','however','therefore','already','yet','still','always','never','often','sometimes','usually','really','very','quite','rather','too','enough','much','many','more','few','little','less','least','every','each','either','neither','both','such','same','own','here','again','once','twice','away','off','down','around','near','far'
    ],
    fr: [
      'être','avoir','était','étaient','étions','étiez','serai','sera','seront','serait','seraient','furent','soit','soient',
      'avait','avaient','avions','aviez','aurai','aura','auront','aurait','auraient','eut','eurent','eu',
      'fait','faits','faite','faites','fais','faisait','faisaient','ferai','fera','feront','fasse',
      'dit','dits','dite','dites','dis','disait','disaient','dirai','dira','diront',
      'va','vas','vais','allons','allez','vont','allait','allaient','irai','ira','iront','allé','allée',
      'voit','voient','voyait','verra','vu','vue','sait','savent','savait','su','peut','peuvent','pouvait','pourra','pu',
      'veut','veulent','voulait','voudra','voulu','faut','fallait','faudra','fallu',
      'doit','doivent','devait','devra','dû','prend','prennent','prenait','pris','prise',
      'met','mettent','mettait','mis','mise','vient','viennent','venait','venu','venue',
      'donne','donnent','donnait','donné','trouve','trouvent','trouvait','trouvé',
      'parle','parlent','parlait','parlé','aime','aiment','aimait','aimé',
      'passe','passent','passait','passé','reste','restent','restait','resté',
      'moi','toi','lui','eux','soi','leur','leurs','notre','nos','votre','vos',
      'celui','celle','ceux','celles','lequel','laquelle','lesquels','lesquelles','dont','où',
      'chez','vers','entre','sous','devant','derrière','après','avant','pendant','depuis','contre','selon','sans','avec','hors',
      'aussi','très','trop','peu','beaucoup','assez','bien','mal','mieux','encore','toujours','jamais','souvent','parfois','déjà','maintenant','alors','ensuite','puis','donc','car','pourtant','cependant','quand','comment','pourquoi','combien','rien','personne','aucun','aucune','quelque','quelques','chaque','autre','autres','même','mêmes','ici','là'
    ],
    de: [
      'bin','bist','seid','sind','war','waren','warst','wart','gewesen','wäre','wären',
      'habe','hast','hat','haben','habt','hatte','hatten','hattest','hätte','hätten','gehabt',
      'werde','wirst','wird','werden','werdet','wurde','wurden','würde','würden','geworden',
      'kann','kannst','können','könnt','konnte','konnten','könnte',
      'muss','musst','müssen','müsst','musste','mussten','müsste',
      'soll','sollst','sollen','sollt','sollte','sollten',
      'will','willst','wollen','wollt','wollte','wollten',
      'darf','darfst','dürfen','dürft','durfte','durften','mag','möchte','möchten',
      'geht','gehen','ging','gingen','gegangen','kommt','kommen','kam','kamen','gekommen',
      'macht','machen','machte','machten','gemacht','sagt','sagen','sagte','sagten','gesagt',
      'gibt','geben','gab','gaben','gegeben','nimmt','nehmen','nahm','nahmen','genommen',
      'sieht','sehen','sah','sahen','gesehen','steht','stehen','stand','standen','gestanden',
      'findet','finden','fand','fanden','gefunden','bleibt','bleiben','blieb','blieben','geblieben',
      'weiß','wissen','wusste','wussten','gewusst','denkt','denken','dachte','gedacht',
      'mich','mir','dich','dir','ihn','ihm','ihr','ihnen','uns','euch',
      'mein','meine','meinen','meiner','dein','deine','sein','seine','seinen','ihre','ihren','unser','unsere',
      'dieser','diese','dieses','diesem','diesen','jener','jede','jeder','jedes','alle','alles','allen','viel','viele','wenig','mehrere',
      'unter','über','zwischen','neben','hinter','vor','gegen','ohne','wegen','während','seit','bis','nach','bei',
      'immer','nie','oft','manchmal','schon','noch','jetzt','dann','danach','hier','dort','sehr','ganz','gar','kaum','etwas','nichts','jemand','niemand','weil','wenn','ob','obwohl','damit','dass','denn','sondern','jedoch'
    ],
    it: [
      'sono','sei','è','siamo','siete','ero','eri','era','erano','fui','fu','furono','sarò','sarà','saranno','sarei','sarebbe','stata','stati','state',
      'ho','hai','ha','abbiamo','avete','hanno','avevo','aveva','avevano','ebbi','ebbe','avrò','avrà','avuto',
      'faccio','fai','fa','facciamo','fate','fanno','facevo','faceva','fatto','fatta','fatti','fatte',
      'vado','vai','va','andiamo','andate','vanno','andava','andato','andata',
      'dico','dici','dice','diciamo','dite','dicono','diceva','detto','detta',
      'posso','puoi','può','possiamo','potete','possono','poteva','potuto',
      'voglio','vuoi','vuole','vogliamo','volete','vogliono','voleva','voluto',
      'devo','devi','deve','dobbiamo','dovete','devono','doveva','dovuto',
      'so','sai','sa','sappiamo','sapete','sanno','sapeva','saputo',
      'vedo','vedi','vede','vediamo','vedete','vedono','vide','visto',
      'vengo','vieni','viene','veniamo','venite','vengono','venne','venuto',
      'prendo','prendi','prende','preso','presa','metto','metti','mette','messo',
      'do','dai','dà','danno','dato','sto','stai','sta','stanno','stato',
      'mi','ti','ci','vi','gli','le','ne','me','te','sé','loro',
      'mio','mia','miei','mie','tuo','tua','tuoi','tue','suo','sua','suoi','sue','nostro','nostra','vostro','vostra',
      'questi','queste','quelli','quelle','ciascuno','ogni','tutto','tutti','tutte','molto','molti','molte','poco','pochi','altro','altra','altri','altre',
      'sopra','sotto','dentro','fuori','prima','dopo','durante','contro','verso','senza','presso','fino','oltre',
      'sempre','mai','spesso','già','ancora','ora','adesso','poi','dopo','qui','qua','lì','là','molto','troppo','abbastanza','bene','male','meglio','peggio','perché','quando','dove','mentre','però','quindi','dunque','oppure','niente','nulla','qualcosa','qualcuno','nessuno'
    ]
  };

  var EXTENDED_ADDITIONS = {
    en: [
      'one','two','three','four','five','six','seven','eight','nine','ten','hundred','thousand','first','second','third','last','next',
      'today','tomorrow','yesterday','morning','afternoon','evening','night','week','month','year','hour','minute','moment',
      'man','men','woman','women','child','children','person','people','friend','family','mother','father','brother','sister',
      'house','home','room','door','window','table','chair','bed','book','books','word','words','name','place','world','country','city','street','school','class',
      'hand','hands','head','eye','eyes','face','voice','heart','body','life','death','water','food','money','thing','things','part','side','end','number',
      'big','small','large','little','long','short','old','young','new','good','bad','great','high','low','right','wrong','true','false','real','sure','early','late','easy','hard','full','empty','open','close','dark','light','hot','cold'
    ],
    fr: [
      'un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','cent','mille','premier','première','dernier','dernière','prochain',
      'aujourd','demain','hier','matin','soir','nuit','semaine','mois','année','an','heure','minute','moment','fois','jour','jours',
      'homme','hommes','femme','femmes','enfant','enfants','gens','personne','ami','amie','famille','mère','père','frère','sœur',
      'maison','chambre','porte','fenêtre','table','chaise','lit','livre','livres','mot','mots','nom','lieu','monde','pays','ville','rue','école','classe',
      'main','mains','tête','œil','yeux','visage','voix','cœur','corps','vie','mort','eau','pain','argent','chose','choses','part','côté','fin','nombre',
      'grand','grande','petit','petite','long','longue','court','vieux','vieille','jeune','nouveau','nouvelle','bon','bonne','mauvais','haut','bas','vrai','faux','facile','difficile','plein','vide','ouvert','fermé','noir','blanc'
    ],
    de: [
      'eins','zwei','drei','vier','fünf','sechs','sieben','acht','neun','zehn','hundert','tausend','erste','zweite','dritte','letzte','nächste',
      'heute','morgen','gestern','abend','nacht','woche','monat','jahr','jahre','stunde','minute','tag','tage','zeit',
      'mann','männer','frau','frauen','kind','kinder','mensch','menschen','leute','freund','familie','mutter','vater','bruder','schwester',
      'haus','zimmer','tür','fenster','tisch','stuhl','bett','buch','bücher','wort','wörter','name','ort','welt','land','stadt','straße','schule','klasse',
      'hand','hände','kopf','auge','augen','gesicht','stimme','herz','körper','leben','tod','wasser','geld','ding','dinge','teil','seite','ende','zahl',
      'groß','klein','lang','kurz','alt','jung','neu','gut','schlecht','hoch','niedrig','richtig','falsch','wahr','früh','spät','leicht','schwer','voll','leer','offen','hell','dunkel'
    ],
    it: [
      'uno','due','tre','quattro','cinque','sei','sette','otto','nove','dieci','cento','mille','primo','prima','secondo','ultimo','prossimo',
      'oggi','domani','ieri','mattina','sera','notte','settimana','mese','anno','anni','ora','minuto','momento','volta','giorno','giorni',
      'uomo','uomini','donna','donne','bambino','bambini','persona','persone','gente','amico','famiglia','madre','padre','fratello','sorella',
      'casa','stanza','porta','finestra','tavolo','sedia','letto','libro','libri','parola','parole','nome','posto','mondo','paese','città','strada','scuola','classe',
      'mano','mani','testa','occhio','occhi','viso','voce','cuore','corpo','vita','morte','acqua','pane','soldi','cosa','cose','parte','lato','fine','numero',
      'grande','piccolo','lungo','corto','vecchio','giovane','nuovo','buono','cattivo','alto','basso','giusto','sbagliato','vero','falso','facile','difficile','pieno','vuoto','aperto','chiuso'
    ]
  };

  var IRREGULAR_LEMMAS = {
    en: {
      children: 'child', men: 'man', women: 'woman', people: 'person', mice: 'mouse', geese: 'goose',
      teeth: 'tooth', feet: 'foot', knives: 'knife', wives: 'wife', lives: 'life', leaves: 'leaf',
      wolves: 'wolf', shelves: 'shelf', halves: 'half', loaves: 'loaf', stories: 'story', cities: 'city',
      was: 'be', were: 'be', been: 'be', being: 'be', am: 'be', is: 'be', are: 'be',
      had: 'have', has: 'have', having: 'have', did: 'do', does: 'do', doing: 'do', done: 'do',
      went: 'go', gone: 'go', goes: 'go', going: 'go',
      said: 'say', says: 'say', saying: 'say', made: 'make', makes: 'make', making: 'make',
      got: 'get', gotten: 'get', gets: 'get', getting: 'get',
      knew: 'know', known: 'know', knows: 'know', knowing: 'know',
      took: 'take', taken: 'take', takes: 'take', taking: 'take',
      saw: 'see', seen: 'see', sees: 'see', seeing: 'see',
      came: 'come', comes: 'come', coming: 'come',
      thought: 'think', thinks: 'think', thinking: 'think',
      gave: 'give', given: 'give', gives: 'give', giving: 'give',
      found: 'find', finds: 'find', finding: 'find',
      told: 'tell', tells: 'tell', telling: 'tell',
      felt: 'feel', feels: 'feel', feeling: 'feel',
      left: 'leave', leaves: 'leave', leaving: 'leave',
      kept: 'keep', keeps: 'keep', keeping: 'keep',
      brought: 'bring', brings: 'bring', bringing: 'bring',
      wrote: 'write', written: 'write', writes: 'write', writing: 'write',
      sat: 'sit', sits: 'sit', sitting: 'sit', stood: 'stand', stands: 'stand', standing: 'stand',
      lost: 'lose', loses: 'lose', losing: 'lose', met: 'meet', meets: 'meet', meeting: 'meet',
      ran: 'run', runs: 'run', running: 'run', began: 'begin', begun: 'begin', begins: 'begin', beginning: 'begin',
      spoke: 'speak', spoken: 'speak', speaks: 'speak', speaking: 'speak',
      ate: 'eat', eaten: 'eat', eats: 'eat', eating: 'eat',
      drank: 'drink', drunk: 'drink', drinks: 'drink', drinking: 'drink',
      slept: 'sleep', sleeps: 'sleep', sleeping: 'sleep',
      bought: 'buy', buys: 'buy', buying: 'buy',
      caught: 'catch', catches: 'catch', catching: 'catch',
      taught: 'teach', teaches: 'teach', teaching: 'teach'
    },
    fr: {
      suis: 'être', es: 'être', est: 'être', sommes: 'être', êtes: 'être', sont: 'être',
      étais: 'être', était: 'être', étaient: 'être', été: 'être',
      ai: 'avoir', as: 'avoir', a: 'avoir', avons: 'avoir', avez: 'avoir', ont: 'avoir',
      avais: 'avoir', avait: 'avoir', avaient: 'avoir', eu: 'avoir',
      vais: 'aller', vas: 'aller', va: 'aller', allons: 'aller', allez: 'aller', vont: 'aller', allé: 'aller',
      fais: 'faire', fait: 'faire', faisons: 'faire', faites: 'faire', font: 'faire',
      dis: 'dire', dit: 'dire', disons: 'dire', dites: 'dire', disent: 'dire',
      yeux: 'œil', travaux: 'travail', chevaux: 'cheval', journaux: 'journal', animaux: 'animal',
      eaux: 'eau', feux: 'feu', jeux: 'jeu', lieux: 'lieu'
    },
    de: {
      bin: 'sein', bist: 'sein', ist: 'sein', sind: 'sein', seid: 'sein', war: 'sein', waren: 'sein', gewesen: 'sein',
      habe: 'haben', hast: 'haben', hat: 'haben', hatte: 'haben', hatten: 'haben', gehabt: 'haben',
      wird: 'werden', wirst: 'werden', wurde: 'werden', wurden: 'werden', geworden: 'werden',
      ging: 'gehen', gingen: 'gehen', gegangen: 'gehen', kam: 'kommen', kamen: 'kommen', gekommen: 'kommen',
      gab: 'geben', gaben: 'geben', gegeben: 'geben', nahm: 'nehmen', nahmen: 'nehmen', genommen: 'nehmen',
      sah: 'sehen', sahen: 'sehen', gesehen: 'sehen', fand: 'finden', fanden: 'finden', gefunden: 'finden',
      männer: 'mann', frauen: 'frau', kinder: 'kind', bücher: 'buch', wörter: 'wort', hände: 'hand', häuser: 'haus'
    },
    it: {
      sono: 'essere', sei: 'essere', è: 'essere', siamo: 'essere', siete: 'essere', era: 'essere', erano: 'essere', stato: 'essere',
      ho: 'avere', hai: 'avere', ha: 'avere', abbiamo: 'avere', avete: 'avere', hanno: 'avere', aveva: 'avere', avuto: 'avere',
      faccio: 'fare', fai: 'fare', fa: 'fare', fanno: 'fare', fatto: 'fare',
      vado: 'andare', vai: 'andare', va: 'andare', vanno: 'andare', andato: 'andare',
      dico: 'dire', dici: 'dire', dice: 'dire', dicono: 'dire', detto: 'dire',
      uomini: 'uomo', donne: 'donna', mani: 'mano'
    }
  };

  var _tierCache = {};

  function getCommonWordSet(lang, tier) {
    var l = String(lang || 'en').trim().toLowerCase();
    var t = String(tier || 'none').trim().toLowerCase();
    if (t === 'none' || !t) return null;
    if (!BASIC_STOPWORDS[l]) l = 'en';

    var cacheKey = l + '::' + t;
    if (_tierCache[cacheKey]) return _tierCache[cacheKey];

    var set = new Set(BASIC_STOPWORDS[l] || []);
    if (t === 'common' || t === 'extended') {
      (COMMON_ADDITIONS[l] || []).forEach(function (w) { set.add(w); });
    }
    if (t === 'extended') {
      (EXTENDED_ADDITIONS[l] || []).forEach(function (w) { set.add(w); });
    }
    _tierCache[cacheKey] = set;
    return set;
  }

  function normalizeInflection(word, lang, knownWordsSet) {
    var w = String(word || '').toLowerCase();
    if (!w || w.length <= 2) return w;
    var l = String(lang || 'en').trim().toLowerCase();

    var irr = IRREGULAR_LEMMAS[l];
    if (irr && irr[w]) return irr[w];

    var commonDict = getCommonWordSet(l, 'all');
    var hasKnown = Boolean(knownWordsSet && knownWordsSet.size);

    function pickCandidate(candidates, allowBlindFallback) {
      if (hasKnown) {
        for (var i = 0; i < candidates.length; i++) {
          if (candidates[i] && candidates[i].length >= 2 && knownWordsSet.has(candidates[i])) {
            return candidates[i];
          }
        }
      }
      if (commonDict && commonDict.size) {
        for (var j = 0; j < candidates.length; j++) {
          if (candidates[j] && candidates[j].length >= 2 && commonDict.has(candidates[j])) {
            return candidates[j];
          }
        }
      }
      if (hasKnown && !allowBlindFallback) {
        return w;
      }
      return candidates[0] || w;
    }

    if (l === 'en') {
      if (w.length > 4 && w.endsWith('ies')) return pickCandidate([w.slice(0, -3) + 'y', w], !hasKnown);
      if (w.length > 4 && w.endsWith('ied')) return pickCandidate([w.slice(0, -3) + 'y', w], !hasKnown);
      if (w.length > 5 && w.endsWith('ing')) {
        var rIng = w.slice(0, -3);
        if (rIng.length >= 3 && rIng[rIng.length - 1] === rIng[rIng.length - 2]) {
          return pickCandidate([rIng.slice(0, -1), rIng], false);
        }
        return pickCandidate([rIng, rIng + 'e'], false);
      }
      if (w.length > 4 && w.endsWith('ed')) {
        var rEd = w.slice(0, -2);
        if (rEd.length >= 3 && rEd[rEd.length - 1] === rEd[rEd.length - 2]) {
          return pickCandidate([rEd.slice(0, -1), rEd], false);
        }
        return pickCandidate([rEd, w.slice(0, -1)], false);
      }
      if (w.length > 4 && w.endsWith('es')) {
        var rEs = w.slice(0, -2);
        var last2 = rEs.slice(-2);
        var last1 = rEs[rEs.length - 1];
        if (last2 === 'ch' || last2 === 'sh' || last2 === 'ss' || last1 === 'x' || last1 === 'z') {
          return pickCandidate([rEs, w], !hasKnown);
        }
        return pickCandidate([w.slice(0, -1), rEs], false);
      }
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is') && !w.endsWith('os')) {
        return w.slice(0, -1);
      }
      return w;
    }

    if (l === 'fr') {
      var frVerbEnds = ['aient', 'erons', 'eront', 'erez', 'ions', 'iez', 'ais', 'ait', 'ent', 'ons', 'ez'];
      for (var fi = 0; fi < frVerbEnds.length; fi++) {
        var suf = frVerbEnds[fi];
        if (w.length > suf.length + 2 && w.endsWith(suf)) {
          var stem = w.slice(0, -suf.length);
          return pickCandidate([stem + 'er', stem + 'e', stem]);
        }
      }
      if (w.length > 4 && w.endsWith('aux')) return pickCandidate([w.slice(0, -3) + 'al', w]);
      if (w.length > 3 && (w.endsWith('s') || w.endsWith('x')) && !w.endsWith('ss')) {
        return w.slice(0, -1);
      }
      return w;
    }

    if (l === 'de') {
      var deEnds = ['ten', 'tet', 'te', 'st', 'en'];
      for (var di = 0; di < deEnds.length; di++) {
        var dsuf = deEnds[di];
        if (w.length > dsuf.length + 2 && w.endsWith(dsuf)) {
          var dstem = w.slice(0, -dsuf.length);
          return pickCandidate([dstem + 'en', dstem]);
        }
      }
      if (w.length > 4 && w.endsWith('e')) return pickCandidate([w.slice(0, -1), w]);
      return w;
    }

    if (l === 'it') {
      var itEnds = ['avano', 'evano', 'ivano', 'ando', 'endo', 'iamo', 'ate', 'ete', 'ite', 'ato', 'ito', 'uto'];
      for (var ii = 0; ii < itEnds.length; ii++) {
        var isuf = itEnds[ii];
        if (w.length > isuf.length + 2 && w.endsWith(isuf)) {
          var istem = w.slice(0, -isuf.length);
          return pickCandidate([istem + 'are', istem + 'ere', istem + 'ire', istem + 'a', istem + 'o']);
        }
      }
      if (w.length > 3 && (w.endsWith('i') || w.endsWith('e'))) {
        return pickCandidate([w.slice(0, -1) + 'o', w.slice(0, -1) + 'a', w]);
      }
      return w;
    }

    return w;
  }

  function compileExcludeRules(rulesText) {
    var raw = String(rulesText || '').trim();
    if (!raw) return null;
    var lines = raw.split(/[\n,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) return null;

    var matchers = [];
    for (var i = 0; i < lines.length; i++) {
      var rule = lines[i];
      if (rule.length >= 2 && rule[0] === '/' && rule.lastIndexOf('/') > 0) {
        var lastSlash = rule.lastIndexOf('/');
        var pattern = rule.slice(1, lastSlash);
        var flags = rule.slice(lastSlash + 1) || 'i';
        try {
          var re = new RegExp(pattern, flags);
          matchers.push((function (r) {
            return function (w) { return r.test(w); };
          })(re));
        } catch (_) {}
      } else {
        var lowerRule = rule.toLowerCase();
        if (lowerRule.indexOf('*') !== -1) {
          var escaped = lowerRule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
          try {
            var globRe = new RegExp('^' + escaped + '$', 'i');
            matchers.push((function (r) {
              return function (w) { return r.test(w); };
            })(globRe));
          } catch (_) {}
        } else {
          matchers.push((function (exact) {
            return function (w) { return w === exact; };
          })(lowerRule));
        }
      }
    }

    if (!matchers.length) return null;
    return {
      count: matchers.length,
      match: function (word) {
        var lw = String(word || '').toLowerCase();
        for (var m = 0; m < matchers.length; m++) {
          if (matchers[m](lw)) return true;
        }
        return false;
      }
    };
  }

  function getPresetRules(lang) {
    var l = String(lang || 'en').trim().toLowerCase();
    var map = {
      en: ['*s', '*es', '*ed', '*ing', '*ly'],
      fr: ['*s', '*ait', '*aient', '*ent', '*ement'],
      de: ['*en', '*te', '*ten', '*ung', '*keit'],
      it: ['*i', '*e', '*ato', '*ando', '*mente']
    };
    return map[l] || map.en;
  }

  function parseAffixList(str) {
    return String(str || '')
      .split(/[\n,;]+/)
      .map(function (s) { return s.trim().replace(/^\*+|\*+$/g, '').toLowerCase(); })
      .filter(Boolean);
  }

  function compileAffixFilter(startsWithStr, endsWithStr) {
    var prefixes = parseAffixList(startsWithStr);
    var suffixes = parseAffixList(endsWithStr);
    if (!prefixes.length && !suffixes.length) return null;
    return {
      prefixes: prefixes,
      suffixes: suffixes,
      match: function (word) {
        var lw = String(word || '').toLowerCase();
        if (!lw) return false;
        for (var i = 0; i < prefixes.length; i++) {
          if (lw.startsWith(prefixes[i])) return true;
        }
        for (var j = 0; j < suffixes.length; j++) {
          if (lw.endsWith(suffixes[j])) return true;
        }
        return false;
      }
    };
  }

  function createTokenFilter(options) {
    var opts = options || {};
    var lang = String(opts.lang || opts.sourceLanguage || 'en').trim().toLowerCase();
    var tier = opts.commonWordTier != null ? String(opts.commonWordTier).trim().toLowerCase() : 'basic';
    var inflectionMode = String(opts.inflectionMode || 'off').trim().toLowerCase();
    var stopSet = (tier && tier !== 'none') ? getCommonWordSet(lang, tier) : null;
    var fallbackSet = (tier && tier !== 'none' && opts.fallbackStopwords instanceof Set) ? opts.fallbackStopwords : null;
    var excludeWordSet = new Set(
      String(opts.excludeWords || '')
        .split(/[\s,;]+/)
        .map(function (s) { return s.trim().toLowerCase(); })
        .filter(Boolean)
    );
    var ruleMatcher = compileExcludeRules(opts.excludeRules || '');
    var affixMatcher = compileAffixFilter(opts.excludeStartsWith || '', opts.excludeEndsWith || '');

    return {
      lang: lang,
      tier: tier,
      inflectionMode: inflectionMode,
      stopSet: stopSet,
      isExcluded: function (word) {
        var lw = String(word || '').toLowerCase();
        if (!lw) return true;
        if (stopSet && stopSet.has(lw)) return true;
        if (fallbackSet && fallbackSet.has(lw)) return true;
        if (excludeWordSet.size && excludeWordSet.has(lw)) return true;
        if (ruleMatcher && ruleMatcher.match(lw)) return true;
        if (affixMatcher && affixMatcher.match(lw)) return true;
        return false;
      },
      normalize: function (word, knownSet) {
        var lw = String(word || '').toLowerCase();
        if (inflectionMode === 'off') return lw;
        return normalizeInflection(lw, lang, knownSet);
      }
    };
  }

  function computeWordStem(word) {
    var w = String(word || '').replace(/\([^)]*\)/g, '').trim().toLowerCase()
      .replace(/[^a-z0-9\u00c0-\u024f-]/g, '');
    if (w.length < 4) return w;
    var suffixes = [
      'ingly', 'edly', 'ation', 'ition', 'ments', 'ment', 'ness', 'ables', 'ible',
      'able', 'less', 'fully', 'ful', 'ings', 'ing', 'ages', 'age', 'ied', 'ies',
      'ed', 'es', 'ly', 'ers', 'er', 'ors', 'or', 's'
    ];
    for (var i = 0; i < suffixes.length; i++) {
      var suf = suffixes[i];
      if (w.length - suf.length >= 4 && w.endsWith(suf)) {
        w = w.slice(0, w.length - suf.length);
        if (w.length >= 5 && w[w.length - 1] === w[w.length - 2] && !/[aeiou]/.test(w[w.length - 1])) {
          w = w.slice(0, -1);
        }
        break;
      }
    }
    if (w.length >= 5 && (w.endsWith('y') || w.endsWith('i'))) {
      w = w.slice(0, -1);
    }
    return w;
  }

  function commonPrefixLen(a, b) {
    var len = Math.min(a.length, b.length);
    var i = 0;
    while (i < len && a[i] === b[i]) i++;
    return i;
  }

  function mergeRootGroup(groupEntries, explicitRoot) {
    if (!Array.isArray(groupEntries) || !groupEntries.length) return null;
    if (groupEntries.length === 1) {
      var single = Object.assign({}, groupEntries[0]);
      if (explicitRoot && !single.root) single.root = explicitRoot;
      return single;
    }
    var sorted = groupEntries.slice().sort(function (a, b) {
      var la = String(a.word || '').length;
      var lb = String(b.word || '').length;
      if (la !== lb) return la - lb;
      if ((b.occurrences || 0) !== (a.occurrences || 0)) return (b.occurrences || 0) - (a.occurrences || 0);
      return String(a.word || '').localeCompare(String(b.word || ''));
    });
    var primary = Object.assign({}, sorted[0]);
    var totalOcc = 0;
    var totalPct = 0;
    var maxPctl = primary.percentile || 0;
    var examples = [];
    var seenEx = new Set();
    function pushExamples(val) {
      if (!val) return;
      var arr = Array.isArray(val) ? val : [val];
      for (var ei = 0; ei < arr.length; ei++) {
        var s = String(arr[ei] || '').trim();
        if (!s || seenEx.has(s)) continue;
        seenEx.add(s);
        examples.push(s);
      }
    }
    pushExamples(primary.exampleSentence);
    var seenForms = new Set([String(primary.word || '').toLowerCase()]);
    var otherForms = [];

    function pushForm(f) {
      var s = String(f || '').trim();
      var low = s.toLowerCase();
      if (!s || seenForms.has(low)) return;
      seenForms.add(low);
      otherForms.push(s);
    }

    if (Array.isArray(primary.otherForms)) {
      primary.otherForms.forEach(pushForm);
    }

    for (var i = 0; i < sorted.length; i++) {
      var item = sorted[i];
      totalOcc += Number(item.occurrences) || 0;
      totalPct += Number(item.percentage) || 0;
      if ((Number(item.percentile) || 0) > maxPctl) maxPctl = Number(item.percentile) || 0;
      pushExamples(item.exampleSentence);
      if (i > 0) pushForm(item.word);
      if (Array.isArray(item.otherForms)) item.otherForms.forEach(pushForm);
    }

    primary.occurrences = totalOcc;
    primary.percentage = Math.round(totalPct * 10000) / 10000;
    primary.percentile = maxPctl;
    if (examples.length === 1) primary.exampleSentence = examples[0];
    else if (examples.length > 1) primary.exampleSentence = examples;
    primary.root = explicitRoot || primary.root || primary.word;
    if (otherForms.length) primary.otherForms = otherForms;
    return primary;
  }

  function combineEntriesByRoot(entries) {
    var list = Array.isArray(entries) ? entries : [];
    if (list.length <= 1) return { entries: list.slice(), mergedGroups: 0, combinedWords: 0 };

    var stemBuckets = new Map();
    var passthrough = [];

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      var stem = computeWordStem(entry.word);
      if (!stem || stem.length < 4) {
        passthrough.push(entry);
        continue;
      }
      if (!stemBuckets.has(stem)) stemBuckets.set(stem, []);
      stemBuckets.get(stem).push(entry);
    }

    var stems = Array.from(stemBuckets.keys()).sort();
    var mergedStems = new Map();
    for (var si = 0; si < stems.length; si++) {
      var st = stems[si];
      var targetKey = null;
      var existingKeys = Array.from(mergedStems.keys());
      for (var ei = 0; ei < existingKeys.length; ei++) {
        var ek = existingKeys[ei];
        var pref = commonPrefixLen(st, ek);
        var minLen = Math.min(st.length, ek.length);
        if (pref >= 4 && pref / minLen >= 0.75) {
          targetKey = ek;
          break;
        }
      }
      if (!targetKey) {
        mergedStems.set(st, stemBuckets.get(st).slice());
      } else {
        Array.prototype.push.apply(mergedStems.get(targetKey), stemBuckets.get(st));
      }
    }

    var combined = passthrough.slice();
    var mergedGroups = 0;
    var combinedWords = 0;
    mergedStems.forEach(function (group) {
      if (group.length > 1) {
        mergedGroups++;
        combinedWords += group.length - 1;
      }
      combined.push(mergeRootGroup(group));
    });

    return {
      entries: combined,
      mergedGroups: mergedGroups,
      combinedWords: combinedWords
    };
  }

  function detectLanguage(text) {
    var sample = String(text || '').slice(0, 12000).toLowerCase();
    var counts = { en: 0, fr: 0, de: 0, it: 0 };
    var langs = ['en', 'fr', 'de', 'it'];
    if (!sample.trim()) return { lang: 'en', confidence: 0, counts: counts };
    var matches = sample.match(/[\p{L}]{1,}/gu);
    if (!matches || !matches.length) return { lang: 'en', confidence: 0, counts: counts };
    var limit = Math.min(matches.length, 1500);
    var stopSets = {};
    for (var li = 0; li < langs.length; li++) {
      stopSets[langs[li]] = getCommonWordSet(langs[li], 'basic');
    }
    for (var i = 0; i < limit; i++) {
      var tok = matches[i];
      for (var lj = 0; lj < langs.length; lj++) {
        var code = langs[lj];
        if (stopSets[code] && stopSets[code].has(tok)) {
          counts[code]++;
        }
      }
    }
    var ranked = langs.slice().sort(function (a, b) { return counts[b] - counts[a]; });
    var bestLang = ranked[0];
    var bestCount = counts[bestLang];
    var secondCount = counts[ranked[1]];
    var totalHits = counts.en + counts.fr + counts.de + counts.it;
    if (bestCount < 3 || bestCount <= secondCount) {
      return { lang: 'en', confidence: 0, counts: counts };
    }
    var conf = totalHits > 0 ? Math.round((bestCount / totalHits) * 100) / 100 : 0;
    return { lang: bestLang, confidence: conf, counts: counts };
  }

  root.DocumentWordbankFilters = {
    BASIC_STOPWORDS: BASIC_STOPWORDS,
    IRREGULAR_LEMMAS: IRREGULAR_LEMMAS,
    getCommonWordSet: getCommonWordSet,
    detectLanguage: detectLanguage,
    normalizeInflection: normalizeInflection,
    compileExcludeRules: compileExcludeRules,
    compileAffixFilter: compileAffixFilter,
    getPresetRules: getPresetRules,
    createTokenFilter: createTokenFilter,
    computeWordStem: computeWordStem,
    mergeRootGroup: mergeRootGroup,
    combineEntriesByRoot: combineEntriesByRoot
  };
})(typeof window !== 'undefined' ? window : globalThis);
