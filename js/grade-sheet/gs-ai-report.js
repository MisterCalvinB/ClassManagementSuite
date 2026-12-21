/**
 * js/grade-sheet/gs-ai-report.js
 * AI Test Report generator, live preview modal, test persistence, and exports
 * (Markdown, Semantic Light Neobrutalist HTML, PDF) for Grade Sheet.
 */
(function (global) {
  'use strict';

  var _activeCtx = null; // { mode: 'test'|'classSummary'|'compareClasses', classObj, sem, testIndex }
  var _isGenerating = false;
  var _activeReqId = 0;
  var _viewMode = 'preview'; // 'preview' | 'edit'
  var _aiPopover = null;
  var _navAiState = 'idle';
  var _navAiLoadTimer = null;
  var _navAiLoadStartedAt = 0;
  var _navAiPct = null;
  var _rafRenderPending = false;
  var _pendingMarkdownBuffer = '';
  var _lastGenOpts = null;

  var _FOCUS_BY_MODE = {
    test: {
      toolKey: 'gradeSheet',
      options: [
        { id: 'performance', labelKey: 'gsAiPillPerformance', label: 'Performance & Skew', section: 'Performance Diagnosis' },
        { id: 'criteria', labelKey: 'gsAiPillCriteria', label: 'Criteria & Bottlenecks', section: 'Criteria Mastery & Bottlenecks' },
        { id: 'observations', labelKey: 'gsAiPillObservations', label: 'Observation Chips', section: 'Observation Chip Patterns' },
        { id: 'recommendations', labelKey: 'gsAiPillRecs', label: 'Teaching Next Steps', section: 'Actionable Teaching Recommendations' }
      ]
    },
    classSummary: {
      toolKey: 'gradeSheetClassSummary',
      options: [
        { id: 'semesterTrends', labelKey: 'gsAiPillSemesterTrends', label: 'Semester Trends', section: 'Overall & Semester Trends' },
        { id: 'testProgression', labelKey: 'gsAiPillTestProgression', label: 'Test Progression', section: 'Test-by-Test Progression' },
        { id: 'distribution', labelKey: 'gsAiPillDistribution', label: 'Spread & Pass Rate', section: 'Grade Spread & Pass Rate' },
        { id: 'recommendations', labelKey: 'gsAiPillRecs', label: 'Teaching Next Steps', section: 'Actionable Teaching Recommendations' }
      ]
    },
    compareClasses: {
      toolKey: 'gradeSheetCompare',
      options: [
        { id: 'ranking', labelKey: 'gsAiPillRanking', label: 'Class Ranking & Gaps', section: 'Cross-Class Ranking & Gaps' },
        { id: 'equity', labelKey: 'gsAiPillEquity', label: 'Spread & Pass Equity', section: 'Spread & Pass Rate Equity' },
        { id: 'patterns', labelKey: 'gsAiPillPatterns', label: 'Observation Patterns', section: 'Observation & Criteria Patterns' },
        { id: 'recommendations', labelKey: 'gsAiPillRecs', label: 'Teaching Next Steps', section: 'Actionable Teaching Recommendations' }
      ]
    }
  };

  function _t(key, fallback) {
    if (typeof global.t === 'function') {
      var v = global.t(key);
      if (v && v !== key) return v;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v2 = global.i18n.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _fmt(num, decimals) {
    if (num == null || isNaN(num)) return '-';
    var d = typeof decimals === 'number' ? decimals : 2;
    return Number(num).toFixed(d).replace(/\.00$/, '');
  }

  function _getReportLang() {
    if (global.ExportLangService && typeof global.ExportLangService.getLang === 'function') {
      var l = global.ExportLangService.getLang('gradeSheet');
      if (l) return String(l).toLowerCase().slice(0, 2);
    }
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      return String(global.i18n.getLang() || 'en').toLowerCase().slice(0, 2);
    }
    return 'en';
  }

  function _getLangName(lang) {
    if (lang === 'fr') return 'French';
    if (lang === 'de') return 'German';
    if (lang === 'it') return 'Italian';
    return 'English';
  }

  function _getPassThreshold(config) {
    var scaleMax = (config && config.maxGrade != null && !isNaN(Number(config.maxGrade))) ? Number(config.maxGrade) : 6;
    if (config && config.passGrade != null && !isNaN(Number(config.passGrade))) {
      return Number(config.passGrade);
    }
    return scaleMax >= 10 ? scaleMax / 2 : 4;
  }

  /**
   * Collects aggregate-only statistics for a test (no student names).
   */
  function collectTestAiReportPayload(classObj, sem, testIndex) {
    if (!classObj || sem == null || testIndex == null) return null;
    if (typeof ensureClassStructures === 'function') ensureClassStructures(classObj);
    var config = typeof getTestConfig === 'function' ? getTestConfig(classObj, sem, testIndex) : {};
    var testNo = Number(testIndex) + 1;
    var testName = (config && config.testName) ? String(config.testName).trim() : ('T' + testNo);
    var testDate = (config && config.date) ? String(config.date).trim() : '';
    var students = Array.isArray(classObj.students) ? classObj.students : [];

    var validGrades = [];
    var absentOrUngraded = 0;
    students.forEach(function (s) {
      var arr = sem === 'sem1' ? s.sem1Tests : s.sem2Tests;
      var val = arr ? arr[testIndex] : null;
      if (val != null && !isNaN(Number(val))) {
        validGrades.push(Number(val));
      } else {
        absentOrUngraded++;
      }
    });

    var compStats = typeof calcComprehensiveStats === 'function'
      ? calcComprehensiveStats(validGrades)
      : {
          count: validGrades.length,
          mean: validGrades.length ? validGrades.reduce(function (a, b) { return a + b; }, 0) / validGrades.length : null,
          median: null,
          min: validGrades.length ? Math.min.apply(null, validGrades) : null,
          max: validGrades.length ? Math.max.apply(null, validGrades) : null
        };

    var passThreshold = _getPassThreshold(config);
    var scaleMax = (config && config.maxGrade != null && !isNaN(Number(config.maxGrade)))
      ? Number(config.maxGrade)
      : (classObj && classObj.scaleMax != null && !isNaN(Number(classObj.scaleMax)) ? Number(classObj.scaleMax) : 6);
    var passCount = validGrades.filter(function (g) { return g >= passThreshold; }).length;
    var passRate = validGrades.length ? Math.round((passCount / validGrades.length) * 100) : null;

    var sortedGrades = validGrades.slice().sort(function (a, b) { return a - b; });
    var _pctAt = function (p) {
      if (!sortedGrades.length) return null;
      var idx = (sortedGrades.length - 1) * p;
      var lo = Math.floor(idx);
      var hi = Math.ceil(idx);
      if (lo === hi) return sortedGrades[lo];
      return sortedGrades[lo] + (sortedGrades[hi] - sortedGrades[lo]) * (idx - lo);
    };
    var q1 = _pctAt(0.25);
    var q3 = _pctAt(0.75);
    var iqr = (q1 != null && q3 != null) ? Number(_fmt(q3 - q1)) : null;
    var strongCutoff = passThreshold + (scaleMax - passThreshold) * 0.5;
    var belowPassCount = validGrades.filter(function (g) { return g < passThreshold; }).length;
    var midPassCount = validGrades.filter(function (g) { return g >= passThreshold && g < strongCutoff; }).length;
    var strongPassCount = validGrades.filter(function (g) { return g >= strongCutoff; }).length;

    var exStats = typeof calcTestExerciseClassStats === 'function'
      ? calcTestExerciseClassStats(classObj, sem, testIndex, config)
      : { criteriaStats: {}, classMeanTotalScored: null };

    var criteriaList = (config.criteria || []).map(function (cr) {
      var st = (exStats.criteriaStats && exStats.criteriaStats[cr.id]) || {};
      var maxPts = Number(cr.maxPoints) || 0;
      var avgPts = (st.avgPts != null && !isNaN(st.avgPts)) ? Number(st.avgPts) : null;
      var pct = (avgPts != null && maxPts > 0) ? Math.round((avgPts / maxPts) * 100) : null;
      return {
        id: cr.id,
        name: cr.name || 'Criterion',
        isBonus: Boolean(cr.isBonus),
        maxPts: maxPts,
        avgPts: avgPts,
        pct: pct,
        count: st.count || 0
      };
    });

    var scoredCriteria = criteriaList.filter(function (c) { return c.pct != null && !c.isBonus; });
    scoredCriteria.sort(function (a, b) { return a.pct - b.pct; });
    var weakestCriteria = scoredCriteria.slice(0, 3);
    var strongestCriteria = scoredCriteria.slice().reverse().slice(0, 3);

    var topChips = typeof getTopObservationChips === 'function'
      ? getTopObservationChips(classObj, { semester: sem, testIndex: testIndex, limit: 15 })
      : [];

    var strengthChips = [];
    var improveChips = [];
    var otherChips = [];
    (Array.isArray(topChips) ? topChips : []).forEach(function (ch) {
      var item = {
        name: ch.name,
        category: ch.category || ch.label || '',
        kind: ch.kind || '',
        occurrences: ch.occurrences || 0,
        studentCount: ch.studentCount || 0,
        percentage: ch.percentage || 0
      };
      if (item.kind === 'goodPoints') strengthChips.push(item);
      else if (item.kind === 'toRemedy') improveChips.push(item);
      else otherChips.push(item);
    });

    return {
      className: classObj.name || 'Class',
      semester: sem === 'sem1' ? 'S1' : 'S2',
      testName: testName,
      testDate: testDate,
      totalStudents: students.length,
      gradedCount: validGrades.length,
      absentOrUngraded: absentOrUngraded,
      scaleMax: scaleMax,
      passThreshold: passThreshold,
      passCount: passCount,
      passRate: passRate,
      mean: compStats.mean,
      median: compStats.median,
      q1: q1,
      q3: q3,
      iqr: iqr,
      distributionBuckets: {
        belowPass: belowPassCount,
        solidPass: midPassCount,
        highAchieving: strongPassCount
      },
      min: compStats.min,
      max: compStats.max,
      criteria: criteriaList,
      weakestCriteria: weakestCriteria,
      strongestCriteria: strongestCriteria,
      strengthChips: strengthChips.slice(0, 6),
      improveChips: improveChips.slice(0, 6),
      otherChips: otherChips.slice(0, 6),
      allTopChips: (Array.isArray(topChips) ? topChips : []).slice(0, 10)
    };
  }

  /**
   * Builds an analytical bullet-point Markdown report interpreting the numbers
   * (used as instant summary or when no AI model is loaded).
   */
  function buildFallbackBulletReport(payload, lang, opts) {
    if (!payload) return '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : ['performance', 'criteria', 'observations', 'recommendations'];
    var hasFocus = function (id) { return focusIds.indexOf(id) !== -1; };
    var L = {
      en: {
        title: 'Test Analysis Report',
        perfTitle: 'Performance Diagnosis',
        noGrades: 'No graded scores are recorded yet, so performance patterns cannot be evaluated.',
        masteryHigh: 'Overall mastery is strong: most of the class met the pass bar',
        masteryMid: 'Overall mastery is moderate: a noticeable share of the class fell below the pass bar',
        masteryLow: 'Overall mastery is concerning: a large portion of the class did not reach the pass bar',
        skewLow: 'The mean sits noticeably below the median, indicating that a few very low scores are pulling the class average down while the typical student performed better',
        skewHigh: 'The mean sits above the median, meaning a small group of high achievers is lifting the average while most students scored lower',
        skewBalanced: 'The mean and median align closely, showing a symmetric distribution without extreme skew',
        spreadWide: 'Results are widely polarized across the class, suggesting uneven readiness and a need for differentiated follow-up',
        spreadTight: 'Scores are tightly clustered, indicating uniform class-wide pacing and shared understanding',
        ungradedNote: 'Some students remain ungraded or absent, so class totals may shift once completed',
        critTitle: 'Criteria Mastery & Bottlenecks',
        noCrit: 'No grading criteria are configured for this test.',
        critGapWide: 'Performance varies sharply across criteria: students excelled on',
        critGapVs: 'but struggled on',
        critGapBalanced: 'Mastery is relatively consistent across all graded criteria, with no single extreme outlier',
        critReteach: 'Core bottleneck(s) needing reteaching',
        critSolid: 'Well-mastered skill(s) ready to build upon',
        chipsTitle: 'Observation Chip Patterns',
        noChips: 'No custom observation chips were recorded for this test.',
        chipWideImprove: 'Class-wide recurring issue(s) affecting a large share of students',
        chipLocalImprove: 'Targeted improvement area(s) affecting a smaller subset of students',
        chipStrengths: 'Consistent class strengths frequently noted in feedback',
        chipOther: 'Other notable recurring observations',
        recTitle: 'Actionable Teaching Recommendations',
        recReteach: 'Prioritize a short whole-class review and worked examples on',
        recChips: 'Directly address the most widespread feedback patterns in the next lesson warm-up:',
        recPolarized: 'Use tiered or small-group remediation to support struggling students without slowing down top performers.',
        recTargeted: 'Offer brief targeted check-ins for the few students below the pass threshold.',
        recAdvance: 'With solid overall mastery, move forward while weaving quick retrieval practice on weaker sub-skills.'
      },
      fr: {
        title: 'Rapport d\'analyse du test',
        perfTitle: 'Diagnostic de performance',
        noGrades: 'Aucune note n\'est encore enregistrée pour analyser les tendances de la classe.',
        masteryHigh: 'La maîtrise globale est solide : la grande majorité de la classe atteint le seuil de réussite',
        masteryMid: 'La maîtrise globale est contrastée : une part notable de la classe reste sous le seuil de réussite',
        masteryLow: 'La maîtrise globale est fragile : une large proportion d\'élèves n\'atteint pas le seuil de réussite',
        skewLow: 'La moyenne est nettement inférieure à la médiane, ce qui montre que quelques notes très basses tirent la moyenne vers le bas alors que le groupe central réussit mieux',
        skewHigh: 'La moyenne dépasse la médiane : quelques très bons résultats tirent la moyenne vers le haut tandis que la majorité se situe plus bas',
        skewBalanced: 'La moyenne et la médiane sont proches, signe d\'une répartition équilibrée sans déséquilibre majeur',
        spreadWide: 'Les résultats sont très dispersés, révélant des écarts de niveau importants qui appellent une différenciation',
        spreadTight: 'Les notes sont regroupées, signe d\'un niveau homogène dans l\'ensemble de la classe',
        ungradedNote: 'Des élèves restent absents ou non évalués, ce qui pourra légèrement modifier ces tendances',
        critTitle: 'Maîtrise des critères & points de blocage',
        noCrit: 'Aucun critère d\'évaluation n\'est configuré pour ce test.',
        critGapWide: 'La réussite est très inégale selon les critères : les élèves maîtrisent bien',
        critGapVs: 'mais peinent nettement sur',
        critGapBalanced: 'La maîtrise reste relativement homogène d\'un critère à l\'autre, sans décrochage marqué',
        critReteach: 'Point(s) de blocage prioritaires à retravailler',
        critSolid: 'Compétence(s) bien acquises sur lesquelles s\'appuyer',
        chipsTitle: 'Tendances des étiquettes d\'observation',
        noChips: 'Aucune étiquette d\'observation n\'a été enregistrée pour ce test.',
        chipWideImprove: 'Difficulté(s) récurrente(s) à l\'échelle de la classe',
        chipLocalImprove: 'Point(s) d\'amélioration ciblés concernant un sous-groupe d\'élèves',
        chipStrengths: 'Points forts régulièrement observés dans les copies',
        chipOther: 'Autres observations récurrentes',
        recTitle: 'Recommandations pédagogiques',
        recReteach: 'Prévoir une reprise collective avec exemples guidés sur',
        recChips: 'Traiter en priorité les remarques les plus répandues lors de la prochaine mise en train :',
        recPolarized: 'Mettre en place une remédiation différenciée pour accompagner les élèves en difficulté sans freiner le reste du groupe.',
        recTargeted: 'Proposer un suivi ciblé aux quelques élèves situés sous le seuil de réussite.',
        recAdvance: 'Les acquis étant globalement solides, poursuivre la progression tout en consolidant les sous-compétences plus faibles.'
      },
      de: {
        title: 'Testanalyse-Bericht',
        perfTitle: 'Leistungsdiagnose',
        noGrades: 'Noch keine Noten erfasst; eine Leistungsanalyse ist daher noch nicht möglich.',
        masteryHigh: 'Insgesamt starke Beherrschung: Der Großteil der Klasse erreicht die Bestehensgrenze',
        masteryMid: 'Gemischtes Gesamtbild: Ein spürbarer Teil der Klasse liegt unter der Bestehensgrenze',
        masteryLow: 'Kritischer Gesamteindruck: Ein großer Teil der Klasse verfehlt die Bestehensgrenze',
        skewLow: 'Der Durchschnitt liegt deutlich unter dem Median – einzelne sehr schwache Ergebnisse ziehen den Schnitt nach unten, während die Klassenmitte besser abschneidet',
        skewHigh: 'Der Durchschnitt liegt über dem Median – einige Spitzenleistungen heben den Schnitt, während die Mehrheit darunter liegt',
        skewBalanced: 'Durchschnitt und Median liegen eng beieinander, was auf eine symmetrische Verteilung ohne starke Ausreißer hinweist',
        spreadWide: 'Die Noten streuen stark, was auf sehr unterschiedliche Lernstände und Bedarf an Binnendifferenzierung hinweist',
        spreadTight: 'Die Ergebnisse liegen eng beieinander – ein Zeichen für ein homogenes Leistungsniveau in der Klasse',
        ungradedNote: 'Einige Schüler sind noch abwesend oder unbewertet, sodass sich das Gesamtbild noch verschieben kann',
        critTitle: 'Kriterien-Beherrschung & Engpässe',
        noCrit: 'Für diesen Test sind keine Bewertungskriterien konfiguriert.',
        critGapWide: 'Die Leistung schwankt stark zwischen den Kriterien: Sicher beherrscht wird',
        critGapVs: 'während deutliche Schwierigkeiten bestehen bei',
        critGapBalanced: 'Die Leistung ist über alle Kriterien hinweg recht ausgeglichen ohne extreme Ausreißer',
        critReteach: 'Zentrale Engpässe mit Wiederholungsbedarf',
        critSolid: 'Gut gefestigte Teilkompetenzen',
        chipsTitle: 'Muster bei Beobachtungs-Chips',
        noChips: 'Keine Beobachtungs-Chips für diesen Test erfasst.',
        chipWideImprove: 'Klassenweite häufige Stolpersteine',
        chipLocalImprove: 'Gezielte Verbesserungsbereiche bei einer kleineren Schülergruppe',
        chipStrengths: 'Wiederkehrende Stärken in den Rückmeldungen',
        chipOther: 'Weitere häufige Beobachtungen',
        recTitle: 'Pädagogische Handlungsempfehlungen',
        recReteach: 'Kurze gemeinsame Wiederholung mit Musterbeispielen einplanen für',
        recChips: 'Die häufigsten Rückmeldungen direkt im nächsten Unterrichtseinstieg aufgreifen:',
        recPolarized: 'Differenzierte Förderangebote für schwächere Schüler einsetzen, ohne leistungsstarke Lernende auszubremsen.',
        recTargeted: 'Gezielte Einzelgespräche für die wenigen Schüler unterhalb der Bestehensgrenze anbieten.',
        recAdvance: 'Bei insgesamt solider Beherrschung im Stoff vorangehen und schwächere Teilkompetenzen kurz auffrischen.'
      },
      it: {
        title: 'Report di analisi della verifica',
        perfTitle: 'Diagnosi del rendimento',
        noGrades: 'Non ci sono ancora voti registrati per analizzare l\'andamento della classe.',
        masteryHigh: 'Padronanza complessiva solida: la maggior parte della classe supera la soglia di sufficienza',
        masteryMid: 'Rendimento intermedio: una quota significativa della classe resta sotto la sufficienza',
        masteryLow: 'Quadro critico: gran parte della classe non raggiunge la sufficienza',
        skewLow: 'La media è sensibilmente inferiore alla mediana: pochi voti molto bassi abbassano la media, mentre il gruppo centrale ha risultati migliori',
        skewHigh: 'La media supera la mediana: alcuni punteggi molto alti alzano la media rispetto al rendimento della maggioranza',
        skewBalanced: 'Media e mediana coincidono quasi, indicando una distribuzione equilibrata senza forti squilibri',
        spreadWide: 'I risultati sono molto polarizzati, segnale di livelli eterogenei che richiedono un recupero differenziato',
        spreadTight: 'I voti sono concentrati in un intervallo ristretto, indice di comprensione uniforme nella classe',
        ungradedNote: 'Alcuni studenti risultano assenti o non valutati; il quadro potrebbe variare al completamento',
        critTitle: 'Padronanza dei criteri e criticità',
        noCrit: 'Nessun criterio di valutazione configurato per questa verifica.',
        critGapWide: 'Il rendimento varia molto tra i criteri: la classe padroneggia bene',
        critGapVs: 'ma incontra chiare difficoltà su',
        critGapBalanced: 'La padronanza è piuttosto uniforme tra tutti i criteri, senza cali isolati',
        critReteach: 'Criticità principali da riprendere',
        critSolid: 'Competenze consolidate su cui fare leva',
        chipsTitle: 'Andamento delle etichette di osservazione',
        noChips: 'Nessuna etichetta di osservazione registrata per questa verifica.',
        chipWideImprove: 'Difficoltà ricorrenti diffuse su gran parte della classe',
        chipLocalImprove: 'Aspetti da migliorare mirati a un gruppo ristretto di studenti',
        chipStrengths: 'Punti di forza ricorrenti rilevati nelle correzioni',
        chipOther: 'Altre osservazioni frequenti',
        recTitle: 'Raccomandazioni didattiche',
        recReteach: 'Dedicare un breve ripasso guidato con esempi svolti a',
        recChips: 'Affrontare i feedback più diffusi all\'inizio della prossima lezione:',
        recPolarized: 'Prevedere attività di recupero a livelli per sostenere chi è in difficoltà senza rallentare il resto della classe.',
        recTargeted: 'Programmare un supporto mirato per i pochi studenti sotto la sufficienza.',
        recAdvance: 'Con una base complessivamente buona, proseguire il programma richiamando brevemente i sotto-obiettivi più deboli.'
      }
    }[lang] || {};

    if (!L.title) return buildFallbackBulletReport(payload, 'en');

    var lines = [];
    lines.push('# ' + L.title + ' — ' + payload.testName);
    lines.push('- **' + payload.className + '** (' + payload.semester + (payload.testDate ? ', ' + payload.testDate : '') + ')');
    lines.push('');

    if (hasFocus('performance')) {
      lines.push('## ' + L.perfTitle);
      if (payload.gradedCount > 0) {
        if (payload.passRate >= 80) {
          lines.push('- ' + L.masteryHigh + ' (' + payload.passRate + '% pass, avg ' + _fmt(payload.mean) + '/' + _fmt(payload.scaleMax) + ').');
        } else if (payload.passRate >= 55) {
          lines.push('- ' + L.masteryMid + ' (' + payload.passRate + '% pass, avg ' + _fmt(payload.mean) + '/' + _fmt(payload.scaleMax) + ').');
        } else {
          lines.push('- ' + L.masteryLow + ' (' + payload.passRate + '% pass, avg ' + _fmt(payload.mean) + '/' + _fmt(payload.scaleMax) + ').');
        }

        if (payload.mean != null && payload.median != null) {
          var diff = payload.mean - payload.median;
          if (diff <= -0.25) {
            lines.push('- ' + L.skewLow + ' (' + _fmt(payload.mean) + ' vs ' + _fmt(payload.median) + ').');
          } else if (diff >= 0.25) {
            lines.push('- ' + L.skewHigh + ' (' + _fmt(payload.mean) + ' vs ' + _fmt(payload.median) + ').');
          } else {
            lines.push('- ' + L.skewBalanced + ' (' + _fmt(payload.mean) + ' vs ' + _fmt(payload.median) + ').');
          }
        }

        var coreSpread = payload.iqr != null ? payload.iqr : (payload.min != null && payload.max != null ? (payload.max - payload.min) : null);
        if (coreSpread != null) {
          var wideThreshold = payload.iqr != null
            ? (payload.passThreshold >= 5 ? 1.75 : 1.0)
            : (payload.passThreshold >= 5 ? 3.5 : 2.0);
          var spreadLabel = payload.iqr != null
            ? ('IQR ' + _fmt(payload.q1) + '–' + _fmt(payload.q3) + ', range ' + _fmt(payload.min) + '–' + _fmt(payload.max))
            : (_fmt(payload.min) + '–' + _fmt(payload.max));
          if (coreSpread >= wideThreshold) {
            lines.push('- ' + L.spreadWide + ' (' + spreadLabel + ').');
          } else {
            lines.push('- ' + L.spreadTight + ' (' + spreadLabel + ').');
          }
        }
        if (payload.absentOrUngraded > 0) {
          lines.push('- ' + L.ungradedNote + ' (' + payload.absentOrUngraded + '/' + payload.totalStudents + ').');
        }
      } else {
        lines.push('- ' + L.noGrades);
      }
      lines.push('');
    }

    if (hasFocus('criteria')) {
      lines.push('## ' + L.critTitle);
      if (payload.criteria.length > 0) {
        var topC = payload.strongestCriteria[0];
        var botC = payload.weakestCriteria[0];
        if (topC && botC && (topC.pct - botC.pct) >= 18) {
          lines.push('- ' + L.critGapWide + ' **' + topC.name + '** (' + topC.pct + '%) ' + L.critGapVs + ' **' + botC.name + '** (' + botC.pct + '%).');
        } else if (topC && botC) {
          lines.push('- ' + L.critGapBalanced + ' (' + botC.pct + '%–' + topC.pct + '%).');
        }
        var weakList = payload.criteria.filter(function (c) { return !c.isBonus && c.pct != null && c.pct < 65; });
        if (weakList.length > 0) {
          lines.push('- **' + L.critReteach + ':** ' + weakList.map(function (c) { return c.name + ' (' + c.pct + '%)'; }).join(', ') + '.');
        }
        var strongList = payload.criteria.filter(function (c) { return !c.isBonus && c.pct != null && c.pct >= 75; });
        if (strongList.length > 0) {
          lines.push('- **' + L.critSolid + ':** ' + strongList.map(function (c) { return c.name + ' (' + c.pct + '%)'; }).join(', ') + '.');
        }
      } else {
        lines.push('- ' + L.noCrit);
      }
      lines.push('');
    }

    if (hasFocus('observations')) {
      lines.push('## ' + L.chipsTitle);
      if (payload.allTopChips.length > 0) {
        var wideImp = payload.improveChips.filter(function (c) { return c.percentage >= 35; });
        var localImp = payload.improveChips.filter(function (c) { return c.percentage < 35; });
        if (wideImp.length > 0) {
          lines.push('- **' + L.chipWideImprove + ':** ' + wideImp.map(function (c) { return c.name + ' (' + c.percentage + '%)'; }).join('; ') + '.');
        }
        if (localImp.length > 0) {
          lines.push('- **' + L.chipLocalImprove + ':** ' + localImp.map(function (c) { return c.name + ' (' + c.percentage + '%)'; }).join('; ') + '.');
        }
        if (payload.strengthChips.length > 0) {
          lines.push('- **' + L.chipStrengths + ':** ' + payload.strengthChips.slice(0, 4).map(function (c) { return c.name + ' (' + c.percentage + '%)'; }).join('; ') + '.');
        }
        if (payload.otherChips.length > 0 && !wideImp.length && !localImp.length && !payload.strengthChips.length) {
          lines.push('- **' + L.chipOther + ':** ' + payload.otherChips.slice(0, 4).map(function (c) { return c.name + ' (' + c.percentage + '%)'; }).join('; ') + '.');
        }
      } else {
        lines.push('- ' + L.noChips);
      }
      lines.push('');
    }

    if (hasFocus('recommendations')) {
      lines.push('## ' + L.recTitle);
      var reteachTargets = payload.weakestCriteria.filter(function (c) { return c.pct < 70; });
      if (reteachTargets.length > 0) {
        lines.push('- ' + L.recReteach + ' **' + reteachTargets.map(function (c) { return c.name; }).join(', ') + '**.');
      }
      if (payload.improveChips.length > 0) {
        lines.push('- ' + L.recChips + ' ' + payload.improveChips.slice(0, 3).map(function (c) { return c.name; }).join(', ') + '.');
      }
      var isWide = payload.iqr != null
        ? (payload.iqr >= (payload.passThreshold >= 5 ? 1.75 : 1.0))
        : (payload.min != null && payload.max != null && (payload.max - payload.min) >= (payload.passThreshold >= 5 ? 3.5 : 2.0));
      if (isWide) {
        lines.push('- ' + L.recPolarized);
      } else if (payload.passRate != null && payload.passRate < 75) {
        lines.push('- ' + L.recTargeted);
      } else {
        lines.push('- ' + L.recAdvance);
      }
    }

    return lines.join('\n');
  }

  function collectClassSummaryAiReportPayload(classObj) {
    if (!classObj) return null;
    if (typeof ensureClassStructures === 'function') ensureClassStructures(classObj);
    var students = Array.isArray(classObj.students) ? classObj.students : [];
    var s1Avgs = [];
    var s2Avgs = [];
    var yearAvgs = [];
    students.forEach(function (st) {
      if (typeof computeStudent === 'function') {
        var c = computeStudent(st, classObj);
        if (c.sem1Avg != null && !isNaN(c.sem1Avg)) s1Avgs.push(Number(c.sem1Avg));
        if (c.sem2Avg != null && !isNaN(c.sem2Avg)) s2Avgs.push(Number(c.sem2Avg));
        if (c.yearAvg != null && !isNaN(c.yearAvg)) yearAvgs.push(Number(c.yearAvg));
      }
    });
    var yearStats = typeof calcComprehensiveStats === 'function' ? calcComprehensiveStats(yearAvgs) : { mean: null, median: null, min: null, max: null };
    var s1Stats = typeof calcComprehensiveStats === 'function' ? calcComprehensiveStats(s1Avgs) : { mean: null, median: null };
    var s2Stats = typeof calcComprehensiveStats === 'function' ? calcComprehensiveStats(s2Avgs) : { mean: null, median: null };
    var passThreshold = (typeof _getPassThreshold === 'function' && classObj.scaleConfig)
      ? _getPassThreshold(classObj.scaleConfig)
      : ((classObj.scaleMax >= 10) ? (classObj.scaleMax / 2) : 4);
    var passCount = yearAvgs.filter(function (v) { return v >= passThreshold; }).length;
    var passRate = yearAvgs.length ? Math.round((passCount / yearAvgs.length) * 100) : null;

    var testProgression = [];
    ['sem1', 'sem2'].forEach(function (sem) {
      var count = (classObj.testCounts && classObj.testCounts[sem]) || 0;
      for (var i = 0; i < count; i++) {
        var cfg = typeof getTestConfig === 'function' ? getTestConfig(classObj, sem, i) : {};
        var vals = [];
        students.forEach(function (st) {
          var arr = sem === 'sem1' ? st.sem1Tests : st.sem2Tests;
          var v = arr ? arr[i] : null;
          if (v != null && !isNaN(Number(v))) vals.push(Number(v));
        });
        if (vals.length) {
          var tStats = typeof calcComprehensiveStats === 'function' ? calcComprehensiveStats(vals) : null;
          var tMean = tStats ? tStats.mean : (vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
          var tPassThresh = _getPassThreshold(cfg);
          var tPassRate = Math.round((vals.filter(function (v) { return v >= tPassThresh; }).length / vals.length) * 100);
          testProgression.push({
            semester: sem === 'sem1' ? 'S1' : 'S2',
            testName: (cfg && cfg.testName) ? cfg.testName : ('T' + (i + 1)),
            mean: Number(_fmt(tMean)),
            median: tStats && tStats.median != null ? Number(_fmt(tStats.median)) : null,
            passRatePct: tPassRate,
            graded: vals.length
          });
        }
      }
    });

    var topChips = typeof getTopObservationChips === 'function'
      ? getTopObservationChips(classObj, { semester: 'all', limit: 10 })
      : [];

    return {
      mode: 'classSummary',
      className: classObj.name || 'Class',
      level: classObj.level || '',
      year: classObj.year || '',
      totalStudents: students.length,
      scaleMax: classObj.scaleMax != null ? Number(classObj.scaleMax) : 6,
      passThreshold: passThreshold,
      yearMean: yearStats.mean,
      yearMedian: yearStats.median,
      yearMin: yearStats.min,
      yearMax: yearStats.max,
      passRate: passRate,
      s1Mean: s1Stats.mean,
      s2Mean: s2Stats.mean,
      tests: testProgression,
      topChips: (Array.isArray(topChips) ? topChips : []).slice(0, 8).map(function (ch) {
        return { name: ch.name, kind: ch.kind || '', percentage: ch.percentage || 0 };
      })
    };
  }

  function _buildClassSummaryFallbackReport(payload, lang, opts) {
    if (!payload) return '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : ['semesterTrends', 'testProgression', 'distribution', 'recommendations'];
    var hasFocus = function (id) { return focusIds.indexOf(id) !== -1; };
    var lines = ['# ' + _t('gsAiClassSummaryTitle', 'AI Class Summary Report') + ': ' + payload.className];
    if (opts && opts.customQuestion) {
      lines.push('');
      lines.push('> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing relevant class metrics for your question:') + '** ' + opts.customQuestion);
    }
    lines.push('');
    if (hasFocus('semesterTrends')) {
      lines.push('## ' + _t('gsAiPillSemesterTrends', 'Semester Trends'));
      if (payload.s1Mean != null || payload.s2Mean != null) {
        lines.push('- ' + _t('gsAiFbSemLine', 'S1 mean: {s1} | S2 mean: {s2} | Year mean: {year}.')
          .replace('{s1}', '**' + _fmt(payload.s1Mean) + '**')
          .replace('{s2}', '**' + _fmt(payload.s2Mean) + '**')
          .replace('{year}', '**' + _fmt(payload.yearMean) + '**'));
      } else {
        lines.push('- ' + _t('gsAiFbNoSem', 'No semester averages available yet.'));
      }
      lines.push('');
    }
    if (hasFocus('testProgression')) {
      lines.push('## ' + _t('gsAiPillTestProgression', 'Test Progression'));
      if (payload.tests.length) {
        payload.tests.forEach(function (tItem) {
          lines.push('- ' + _t('gsAiFbTestLine', '{sem} {name}: mean {mean} ({graded}/{total} graded).')
            .replace('{sem}', '**' + tItem.semester)
            .replace('{name}', tItem.testName + '**')
            .replace('{mean}', _fmt(tItem.mean))
            .replace('{graded}', String(tItem.graded))
            .replace('{total}', String(payload.totalStudents)));
        });
      } else {
        lines.push('- ' + _t('gsAiFbNoTests', 'No graded tests recorded yet.'));
      }
      lines.push('');
    }
    if (hasFocus('distribution')) {
      lines.push('## ' + _t('gsAiPillDistribution', 'Spread & Pass Rate'));
      lines.push('- ' + _t('gsAiFbDistLine', 'Pass rate: {pass} (threshold {thresh}), median {median}, range {min}–{max}.')
        .replace('{pass}', '**' + (payload.passRate != null ? payload.passRate + '%' : '-') + '**')
        .replace('{thresh}', _fmt(payload.passThreshold))
        .replace('{median}', '**' + _fmt(payload.yearMedian) + '**')
        .replace('{min}', '**' + _fmt(payload.yearMin))
        .replace('{max}', _fmt(payload.yearMax) + '**'));
      lines.push('');
    }
    if (hasFocus('recommendations')) {
      lines.push('## ' + _t('gsAiPillRecs', 'Teaching Next Steps'));
      if (payload.passRate != null && payload.passRate < 75) {
        lines.push('- ' + _t('gsAiFbRecSupport', 'Prioritize targeted support for students below the pass threshold ({thresh}).')
          .replace('{thresh}', _fmt(payload.passThreshold)));
      } else {
        lines.push('- ' + _t('gsAiFbRecMaintain', 'Maintain current pacing and reinforce skills from weaker tests.'));
      }
    }
    return lines.join('\n');
  }

  function _buildCompareFallbackReport(payload, lang, opts) {
    if (!payload || !Array.isArray(payload.classes)) return '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : ['ranking', 'equity', 'patterns', 'recommendations'];
    var hasFocus = function (id) { return focusIds.indexOf(id) !== -1; };
    var sorted = payload.classes.slice().sort(function (a, b) { return (b.mean || -999) - (a.mean || -999); });
    var lines = ['# ' + _t('gsAiCompareTitle', 'AI Class Comparison Report') + ' (' + payload.scope.toUpperCase() + ')'];
    if (opts && opts.customQuestion) {
      lines.push('');
      lines.push('> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing relevant comparison metrics for your question:') + '** ' + opts.customQuestion);
    }
    lines.push('');
    if (hasFocus('ranking')) {
      lines.push('## ' + _t('gsAiPillRanking', 'Class Ranking & Gaps'));
      sorted.forEach(function (c, i) {
        lines.push('- ' + _t('gsAiFbRankLine', '#{rank} {name}: mean {mean}, median {median} ({graded}/{total} graded).')
          .replace('{rank}', '**' + (i + 1))
          .replace('{name}', c.className + '**')
          .replace('{mean}', _fmt(c.mean))
          .replace('{median}', _fmt(c.median))
          .replace('{graded}', String(c.gradedCount))
          .replace('{total}', String(c.studentCount)));
      });
      lines.push('');
    }
    if (hasFocus('equity')) {
      lines.push('## ' + _t('gsAiPillEquity', 'Spread & Pass Equity'));
      sorted.forEach(function (c) {
        lines.push('- ' + _t('gsAiFbEquityLine', '{name}: pass rate {pass}, range {min}–{max}.')
          .replace('{name}', '**' + c.className + '**')
          .replace('{pass}', c.passRate != null ? c.passRate + '%' : '-')
          .replace('{min}', _fmt(c.min))
          .replace('{max}', _fmt(c.max)));
      });
      lines.push('');
    }
    if (hasFocus('patterns')) {
      lines.push('## ' + _t('gsAiPillPatterns', 'Observation Patterns'));
      sorted.forEach(function (c) {
        if (c.topChips && c.topChips.length) {
          lines.push('- **' + c.className + '**: ' + c.topChips.slice(0, 3).map(function (ch) { return ch.name + ' (' + ch.percentage + '%)'; }).join(', ') + '.');
        }
      });
      lines.push('');
    }
    if (hasFocus('recommendations')) {
      lines.push('## ' + _t('gsAiPillRecs', 'Teaching Next Steps'));
      if (sorted.length >= 2 && sorted[0].mean != null && sorted[sorted.length - 1].mean != null) {
        lines.push('- ' + _t('gsAiFbCompareRec', 'Compare instructional pacing between {top} and {bottom} to align support.')
          .replace('{top}', '**' + sorted[0].className + '**')
          .replace('{bottom}', '**' + sorted[sorted.length - 1].className + '**'));
      } else {
        lines.push('- ' + _t('gsAiFbCompareRecDefault', 'Review class-by-class pass rates and focus remediation where spread is widest.'));
      }
    }
    return lines.join('\n');
  }

  function _buildSlmPrompt(payload, lang, opts) {
    var langName = _getLangName(lang);
    var mode = (_activeCtx && _activeCtx.mode) || 'test';
    var customQ = (opts && opts.customQuestion) ? String(opts.customQuestion).trim() : '';
    var focusCfg = _FOCUS_BY_MODE[mode] || _FOCUS_BY_MODE.test;
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : focusCfg.options.map(function (o) { return o.id; });

    var summary = payload;
    if (mode === 'test') {
      var spread = (payload.min != null && payload.max != null) ? Number(_fmt(payload.max - payload.min)) : null;
      var skew = (payload.mean != null && payload.median != null) ? Number(_fmt(payload.mean - payload.median)) : null;
      summary = {
        test: payload.testName,
        class: payload.className,
        semester: payload.semester,
        graded: payload.gradedCount + '/' + payload.totalStudents,
        absentOrUngraded: payload.absentOrUngraded,
        average: payload.mean != null ? Number(_fmt(payload.mean)) : null,
        median: payload.median != null ? Number(_fmt(payload.median)) : null,
        q1: payload.q1 != null ? Number(_fmt(payload.q1)) : null,
        q3: payload.q3 != null ? Number(_fmt(payload.q3)) : null,
        iqr: payload.iqr != null ? Number(_fmt(payload.iqr)) : null,
        meanMinusMedian: skew,
        min: payload.min != null ? Number(_fmt(payload.min)) : null,
        max: payload.max != null ? Number(_fmt(payload.max)) : null,
        spread: spread,
        scaleMax: payload.scaleMax,
        passRatePct: payload.passRate,
        passThreshold: payload.passThreshold,
        distributionBuckets: payload.distributionBuckets,
        criteria: payload.criteria.map(function (c) {
          return { name: c.name, pct: c.pct, avg: c.avgPts != null ? Number(_fmt(c.avgPts)) : null, max: c.maxPts, bonus: c.isBonus || undefined };
        }),
        topStrengthChips: payload.strengthChips.map(function (c) { return c.name + ' (' + c.percentage + '%)'; }),
        topImproveChips: payload.improveChips.map(function (c) { return c.name + ' (' + c.percentage + '%)'; }),
        otherChips: payload.otherChips.map(function (c) { return c.name + ' (' + c.percentage + '%)'; })
      };
    } else if (mode === 'classSummary') {
      summary = Object.assign({}, payload, {
        s1ToS2Delta: (payload.s1Mean != null && payload.s2Mean != null) ? Number(_fmt(payload.s2Mean - payload.s1Mean)) : null,
        yearSpread: (payload.yearMin != null && payload.yearMax != null) ? Number(_fmt(payload.yearMax - payload.yearMin)) : null
      });
    } else if (mode === 'compareClasses' && Array.isArray(payload.classes)) {
      var sortedCmp = payload.classes.slice().sort(function (a, b) {
        return (b.mean != null ? b.mean : -999) - (a.mean != null ? a.mean : -999);
      });
      var topMean = sortedCmp.length && sortedCmp[0].mean != null ? sortedCmp[0].mean : null;
      var botMean = sortedCmp.length && sortedCmp[sortedCmp.length - 1].mean != null ? sortedCmp[sortedCmp.length - 1].mean : null;
      var passVals = sortedCmp.map(function (c) { return c.passRate; }).filter(function (v) { return v != null; });
      summary = Object.assign({}, payload, {
        meanGapTopToBottom: (topMean != null && botMean != null) ? Number(_fmt(topMean - botMean)) : null,
        avgPassRatePct: passVals.length ? Math.round(passVals.reduce(function (a, b) { return a + b; }, 0) / passVals.length) : null,
        classes: sortedCmp.map(function (c, idx) {
          return Object.assign({}, c, {
            rank: idx + 1,
            gapFromTop: (topMean != null && c.mean != null) ? Number(_fmt(c.mean - topMean)) : null,
            spread: (c.min != null && c.max != null) ? Number(_fmt(c.max - c.min)) : null
          });
        })
      });
    }

    if (customQ) {
      var qSysPrompt = 'You are an experienced pedagogical analyst. Answer the teacher\'s specific question in ' + langName + ' concisely and directly, ' +
        'strictly grounded in the provided JSON data. Interpret what the numbers mean rather than listing raw statistics. Never invent data or student names. If the data is empty or insufficient to answer, state that clearly.';
      if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
        qSysPrompt = global.AiReportHelpers.resolveSystemPromptForTool('grade-sheet', qSysPrompt);
      }
      var qUserPrompt = 'Answer in ' + langName + '.\nTeacher question:\n"""\n' + customQ + '\n"""\n\nData:\n' + JSON.stringify(summary);
      return { systemPrompt: qSysPrompt, userPrompt: qUserPrompt };
    }

    var selectedSections = focusCfg.options
      .filter(function (o) { return focusIds.indexOf(o.id) !== -1; })
      .map(function (o, idx) { return (idx + 1) + ') ' + o.section; });

    var systemPrompt = 'You are an experienced pedagogical analyst. Write a concise, insightful bullet-point analysis in ' + langName + '. ' +
      'IMPORTANT: Focus on INTERPRETING what the numbers mean, NOT listing raw statistics. Never write bullets that merely recite a number. ' +
      'Cite numbers only briefly in parentheses as evidence. Never invent data or student names. If the data is empty or insufficient, state that clearly. ' +
      'Include ONLY these Markdown ## sections (translate section headings into ' + langName + '): ' + selectedSections.join(', ') + '.';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
      systemPrompt = global.AiReportHelpers.resolveSystemPromptForTool('grade-sheet', systemPrompt);
    }

    var userPrompt = 'Interpret and analyze this classroom data in ' + langName + ':\n' + JSON.stringify(summary);
    return { systemPrompt: systemPrompt, userPrompt: userPrompt };
  }

  function _renderMarkdownToHtml(md) {
    var text = String(md || '').trim();
    if (!text) return '<p class="gs-ai-empty">' + _esc(_t('gsAiReportEmpty', 'No report generated yet.')) + '</p>';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.renderMarkdownToHtml === 'function') {
      return global.AiReportHelpers.renderMarkdownToHtml(text);
    }
    if (global.marked && typeof global.marked.parse === 'function') {
      try {
        return global.marked.parse(text);
      } catch (_) {}
    }
    var lines = text.split(/\r?\n/);
    var out = [];
    var inList = false;
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        if (inList) { out.push('</ul>'); inList = false; }
        return;
      }
      if (trimmed.indexOf('# ') === 0) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h1>' + _esc(trimmed.slice(2)) + '</h1>');
      } else if (trimmed.indexOf('## ') === 0) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h2>' + _esc(trimmed.slice(3)) + '</h2>');
      } else if (trimmed.indexOf('- ') === 0 || trimmed.indexOf('* ') === 0) {
        if (!inList) { out.push('<ul>'); inList = true; }
        var item = _esc(trimmed.slice(2)).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        out.push('<li>' + item + '</li>');
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        var para = _esc(trimmed).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        out.push('<p>' + para + '</p>');
      }
    });
    if (inList) out.push('</ul>');
    return out.join('\n');
  }

  function _syncPreviewFromMarkdown(md) {
    var previewEl = document.getElementById('gs-ai-report-preview');
    var editorEl = document.getElementById('gs-ai-report-editor');
    if (editorEl && editorEl.value !== md) editorEl.value = md;
    if (previewEl) previewEl.innerHTML = _renderMarkdownToHtml(md);
  }

  function _scheduleStreamRender() {
    if (_rafRenderPending) return;
    _rafRenderPending = true;
    requestAnimationFrame(function () {
      _rafRenderPending = false;
      _syncPreviewFromMarkdown(_pendingMarkdownBuffer);
    });
  }

  function _setModalModeBadge(text, isAi) {
    var badge = document.getElementById('gs-ai-report-mode-badge');
    if (!badge) return;
    badge.textContent = text || '';
    badge.classList.toggle('is-ai', Boolean(isAi));
    badge.classList.toggle('is-fallback', !isAi);
  }

  function _setGeneratingUi(generating) {
    _isGenerating = Boolean(generating);
    var stopBtn = document.getElementById('gs-ai-report-stop');
    var regenBtn = document.getElementById('gs-ai-report-regen');
    var fallbackBtn = document.getElementById('gs-ai-report-template');
    var optEl = document.getElementById('gs-ai-report-options');
    if (stopBtn) stopBtn.classList.toggle('hidden', !_isGenerating);
    if (regenBtn) regenBtn.disabled = _isGenerating;
    if (fallbackBtn) fallbackBtn.disabled = _isGenerating;
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.setBusy === 'function') {
      global.AiReportOptions.setBusy(optEl, _isGenerating);
    }
  }

  function _setViewMode(mode) {
    _viewMode = mode === 'edit' ? 'edit' : 'preview';
    var previewEl = document.getElementById('gs-ai-report-preview');
    var editorEl = document.getElementById('gs-ai-report-editor');
    var tabPreview = document.getElementById('gs-ai-report-tab-preview');
    var tabEdit = document.getElementById('gs-ai-report-tab-edit');
    if (previewEl) previewEl.classList.toggle('hidden', _viewMode !== 'preview');
    if (editorEl) editorEl.classList.toggle('hidden', _viewMode !== 'edit');
    if (tabPreview) tabPreview.classList.toggle('active', _viewMode === 'preview');
    if (tabEdit) tabEdit.classList.toggle('active', _viewMode === 'edit');
    if (_viewMode === 'preview' && editorEl && previewEl) {
      previewEl.innerHTML = _renderMarkdownToHtml(editorEl.value);
    }
  }

  function _updateSavedBadge(config) {
    var savedBadge = document.getElementById('gs-ai-report-saved-badge');
    if (!savedBadge) return;
    var hasSaved = Boolean(config && config.aiReport && config.aiReport.markdown);
    savedBadge.classList.toggle('hidden', !hasSaved);
  }

  function _getCurrentMarkdown() {
    var editorEl = document.getElementById('gs-ai-report-editor');
    return editorEl ? editorEl.value : _pendingMarkdownBuffer;
  }

  function _buildActivePayload() {
    if (!_activeCtx) return null;
    if (_activeCtx.mode === 'classSummary') {
      return collectClassSummaryAiReportPayload(_activeCtx.classObj);
    }
    if (_activeCtx.mode === 'compareClasses') {
      return typeof global.getCompareAiSnapshot === 'function' ? global.getCompareAiSnapshot() : null;
    }
    return collectTestAiReportPayload(_activeCtx.classObj, _activeCtx.sem, _activeCtx.testIndex);
  }

  function _buildActiveFallback(payload, lang, opts) {
    var mode = (_activeCtx && _activeCtx.mode) || 'test';
    if (mode === 'classSummary') return _buildClassSummaryFallbackReport(payload, lang, opts);
    if (mode === 'compareClasses') return _buildCompareFallbackReport(payload, lang, opts);
    var md = buildFallbackBulletReport(payload, lang, opts);
    if (opts && opts.customQuestion) {
      md = '> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing relevant test metrics for your question:') + '** ' + opts.customQuestion + '\n\n' + md;
    }
    return md;
  }

  async function _runGeneration(forceTemplate, opts) {
    if (!_activeCtx) return;
    var payload = _buildActivePayload();
    if (!payload) return;
    var lang = _getReportLang();
    var mode = _activeCtx.mode || 'test';
    var focusCfg = _FOCUS_BY_MODE[mode] || _FOCUS_BY_MODE.test;
    var effectiveOpts = opts || _lastGenOpts || {
      focusIds: (global.AiReportOptions ? global.AiReportOptions.getSelectedFocusIds(focusCfg.toolKey, focusCfg.options) : focusCfg.options.map(function (o) { return o.id; }))
    };
    _lastGenOpts = effectiveOpts;

    if (_isGenerating && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }

    var hasSlm = Boolean(!forceTemplate && global.SlmService && typeof global.SlmService.generateText === 'function');
    if (!hasSlm) {
      var fallbackMd = _buildActiveFallback(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = fallbackMd;
      _syncPreviewFromMarkdown(fallbackMd);
      _setGeneratingUi(false);
      _setModalModeBadge(_t('gsAiReportModeInstant', 'Instant Summary'), false);
      return;
    }

    var reqId = ++_activeReqId;
    _setGeneratingUi(true);

    if (typeof global.SlmService.ensureReady === 'function') {
      var readyRes = await global.SlmService.ensureReady({ promptDownloadIfMissing: false });
      if (reqId !== _activeReqId) return;
      if (!readyRes || !readyRes.ok) {
        var noModelMd = _buildActiveFallback(payload, lang, effectiveOpts);
        _pendingMarkdownBuffer = noModelMd;
        _syncPreviewFromMarkdown(noModelMd);
        _setGeneratingUi(false);
        _setModalModeBadge(_t('gsAiReportModeInstant', 'Instant Summary'), false);
        return;
      }
    }

    var prompts = _buildSlmPrompt(payload, lang, effectiveOpts);
    var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _pendingMarkdownBuffer = '';
    var previewEl = document.getElementById('gs-ai-report-preview');
    var editorEl = document.getElementById('gs-ai-report-editor');
    if (editorEl) editorEl.value = '';
    if (previewEl) {
      previewEl.innerHTML = '<p class="gs-ai-empty">' + _esc(alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…')) + '</p>';
    }
    var activeModel = (global.SlmService.getActiveModel && global.SlmService.getActiveModel()) || 'AI';
    _setModalModeBadge(_t('gsAiReportModeAi', 'AI') + ': ' + activeModel, true);

    var unsubStatus = null;
    if (typeof global.SlmService.onStatusChange === 'function') {
      unsubStatus = global.SlmService.onStatusChange(function (evt) {
        if (reqId !== _activeReqId || !evt || _pendingMarkdownBuffer) return;
        var st = evt.state || evt.status;
        if (st === 'loading' && previewEl) {
          var pct = typeof evt.progress === 'number' ? (' ' + Math.round(evt.progress) + '%') : '';
          previewEl.innerHTML = '<p class="gs-ai-empty">' + _esc(_t('slmStatusWarmingUp', 'Warming up AI model…') + pct) + '</p>';
        }
      });
    }

    try {
      var res = await global.SlmService.generateText({
        userPrompt: prompts.userPrompt,
        systemPrompt: prompts.systemPrompt,
        maxNewTokens: 750,
        temperature: 0.35,
        topK: 30,
        repetitionPenalty: 1.1,
        enableThinking: false,
        promptDownloadIfMissing: false,
        onToken: function (token, fullText) {
          if (reqId !== _activeReqId) return;
          _pendingMarkdownBuffer = fullText != null ? String(fullText) : (_pendingMarkdownBuffer + String(token || ''));
          _scheduleStreamRender();
        }
      });
      if (reqId !== _activeReqId) return;
      if (!res || res.ok === false) {
        if (res && res.aborted) return;
        throw new Error((res && res.error) || 'SLM generation failed');
      }
      var finalText = (res && res.text) ? String(res.text).trim() : _pendingMarkdownBuffer.trim();
      if (!finalText) finalText = _buildActiveFallback(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = finalText;
      _syncPreviewFromMarkdown(finalText);
    } catch (err) {
      if (reqId !== _activeReqId) return;
      var fb = _buildActiveFallback(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = fb;
      _syncPreviewFromMarkdown(fb);
      _setModalModeBadge(_t('gsAiReportModeInstant', 'Instant Summary'), false);
      if (typeof showToast === 'function' && err && !/abort/i.test(String(err.message || err))) {
        showToast(_t('gsAiReportFallbackNotice', 'AI generation failed; loaded instant summary instead.'), true);
      }
    } finally {
      if (typeof unsubStatus === 'function') {
        try { unsubStatus(); } catch (_) {}
      }
      if (reqId === _activeReqId) {
        _setGeneratingUi(false);
      }
    }
  }

  function _mountOptionsForMode(mode) {
    var optEl = document.getElementById('gs-ai-report-options');
    var focusCfg = _FOCUS_BY_MODE[mode] || _FOCUS_BY_MODE.test;
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.mount === 'function') {
      global.AiReportOptions.mount(optEl, {
        toolKey: focusCfg.toolKey,
        focusOptions: focusCfg.options,
        onGenerate: function (focusIds) {
          _runGeneration(false, { focusIds: focusIds });
        },
        onAskQuestion: function (questionText, focusIds) {
          _runGeneration(false, { focusIds: focusIds, customQuestion: questionText });
        }
      });
    }
  }

  function _showReadyPrompt() {
    _pendingMarkdownBuffer = '';
    var editorEl = document.getElementById('gs-ai-report-editor');
    var previewEl = document.getElementById('gs-ai-report-preview');
    if (editorEl) editorEl.value = '';
    if (previewEl) {
      previewEl.innerHTML = '<p class="gs-ai-empty">' + _esc(_t('aiOptReadyPrompt', 'Select focus areas above or ask a custom question, then click Generate.')) + '</p>';
    }
    _setGeneratingUi(false);
    _setModalModeBadge(_t('gsAiReportModeReady', 'Ready'), false);
  }

  function openTestAiReportModal(classObj, sem, testIndex) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiGradeSheet')) return;
    if (!classObj || sem == null || testIndex == null) {
      if (typeof getActiveClass === 'function') classObj = getActiveClass();
      if (global.appState && global.appState.activeTest) {
        sem = global.appState.activeTest.semester;
        testIndex = global.appState.activeTest.testIndex;
      }
    }
    if (!classObj || sem == null || testIndex == null) {
      if (typeof showToast === 'function') showToast(_t('gsAiReportNoTest', 'Open a test first to generate an AI report.'), true);
      return;
    }

    _activeCtx = { mode: 'test', classObj: classObj, sem: sem, testIndex: testIndex };
    _lastGenOpts = null;
    var config = typeof getTestConfig === 'function' ? getTestConfig(classObj, sem, testIndex) : {};
    var titleEl = document.getElementById('gs-ai-report-title');
    if (titleEl) {
      var tName = (config && config.testName) ? config.testName : ('T' + (Number(testIndex) + 1));
      titleEl.textContent = _t('gsAiReportTitle', 'AI Test Report') + ' — ' + tName;
    }
    var saveBtn = document.getElementById('gs-ai-report-save-test');
    if (saveBtn) saveBtn.classList.remove('hidden');
    _updateSavedBadge(config);
    _setViewMode('preview');
    _mountOptionsForMode('test');

    var overlay = document.getElementById('gs-ai-report-overlay');
    if (overlay) overlay.classList.remove('hidden');

    if (config && config.aiReport && config.aiReport.markdown) {
      _pendingMarkdownBuffer = config.aiReport.markdown;
      _syncPreviewFromMarkdown(config.aiReport.markdown);
      _setGeneratingUi(false);
      _setModalModeBadge(
        config.aiReport.mode === 'ai' ? _t('gsAiReportModeAi', 'AI') : _t('gsAiReportModeInstant', 'Instant Summary'),
        config.aiReport.mode === 'ai'
      );
    } else {
      _showReadyPrompt();
    }
  }

  function openClassSummaryAiReportModal(classObj) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiGradeSheet')) return;
    if (!classObj && typeof getActiveClass === 'function') classObj = getActiveClass();
    if (!classObj) return;

    _activeCtx = { mode: 'classSummary', classObj: classObj, sem: null, testIndex: null };
    _lastGenOpts = null;
    var titleEl = document.getElementById('gs-ai-report-title');
    if (titleEl) {
      titleEl.textContent = _t('gsAiClassSummaryTitle', 'AI Class Summary Report') + ' — ' + (classObj.name || 'Class');
    }
    var saveBtn = document.getElementById('gs-ai-report-save-test');
    if (saveBtn) saveBtn.classList.add('hidden');
    _updateSavedBadge(null);
    _setViewMode('preview');
    _mountOptionsForMode('classSummary');

    var overlay = document.getElementById('gs-ai-report-overlay');
    if (overlay) overlay.classList.remove('hidden');
    _showReadyPrompt();
  }

  function openCompareAiReportModal() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiGradeSheet')) return;
    var snap = typeof global.getCompareAiSnapshot === 'function' ? global.getCompareAiSnapshot() : null;
    if (!snap || !snap.classes || !snap.classes.length) {
      if (typeof showToast === 'function') showToast(_t('gsCmpNoClassesSelected', 'Please select at least one class to compare.'), true);
      return;
    }

    _activeCtx = { mode: 'compareClasses', classObj: null, sem: null, testIndex: null };
    _lastGenOpts = null;
    var titleEl = document.getElementById('gs-ai-report-title');
    if (titleEl) {
      titleEl.textContent = _t('gsAiCompareTitle', 'AI Class Comparison Report') + ' (' + snap.classCount + ')';
    }
    var saveBtn = document.getElementById('gs-ai-report-save-test');
    if (saveBtn) saveBtn.classList.add('hidden');
    _updateSavedBadge(null);
    _setViewMode('preview');
    _mountOptionsForMode('compareClasses');

    var overlay = document.getElementById('gs-ai-report-overlay');
    if (overlay) overlay.classList.remove('hidden');
    _showReadyPrompt();
  }

  function closeTestAiReportModal() {
    if (_isGenerating && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }
    _activeReqId++;
    _setGeneratingUi(false);
    var overlay = document.getElementById('gs-ai-report-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function saveAiReportToTest() {
    if (!_activeCtx || _activeCtx.mode !== 'test') return;
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var config = typeof getTestConfig === 'function' ? getTestConfig(_activeCtx.classObj, _activeCtx.sem, _activeCtx.testIndex) : null;
    if (!config) return;
    var badge = document.getElementById('gs-ai-report-mode-badge');
    var isAi = Boolean(badge && badge.classList.contains('is-ai'));
    config.aiReport = {
      markdown: md,
      updatedAt: new Date().toISOString(),
      mode: isAi ? 'ai' : 'instant',
      lang: _getReportLang()
    };
    if (typeof saveState === 'function') {
      saveState(_activeCtx.classObj.id, _activeCtx.sem, _activeCtx.testIndex);
    }
    _updateSavedBadge(config);
    if (typeof showToast === 'function') {
      showToast(_t('gsAiReportSavedToast', 'Report saved to test data.'));
    }
  }

  function _buildSafeFilename(ext) {
    if (_activeCtx && _activeCtx.mode === 'compareClasses') {
      return 'class-comparison-ai-report.' + ext;
    }
    var className = (_activeCtx && _activeCtx.classObj && _activeCtx.classObj.name) ? _activeCtx.classObj.name : 'class';
    if (_activeCtx && _activeCtx.mode === 'classSummary') {
      var sumRaw = (className + '-summary-ai-report').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
      return (sumRaw || 'class-summary-ai-report') + '.' + ext;
    }
    var cfg = (_activeCtx && typeof getTestConfig === 'function') ? getTestConfig(_activeCtx.classObj, _activeCtx.sem, _activeCtx.testIndex) : {};
    var testName = (cfg && cfg.testName) ? cfg.testName : ('T' + ((_activeCtx ? _activeCtx.testIndex : 0) + 1));
    var raw = (className + '-' + testName + '-ai-report').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return (raw || 'test-ai-report') + '.' + ext;
  }

  function buildSemanticReportHtml(md, titleText) {
    if (global.AiReportHelpers && typeof global.AiReportHelpers.buildSemanticReportHtml === 'function') {
      return global.AiReportHelpers.buildSemanticReportHtml(md, titleText || 'AI Test Report', _getReportLang());
    }
    var bodyHtml = _renderMarkdownToHtml(md);
    return '<!DOCTYPE html>\n<html lang="' + _esc(_getReportLang()) + '">\n<head>\n' +
      '  <meta charset="UTF-8" />\n' +
      '  <title>' + _esc(titleText || 'AI Test Report') + '</title>\n' +
      '  <style>\n' +
      '    body { font-family: "Lexend", "Segoe UI", sans-serif; background: #f5f5f0; color: #1e1e1e; margin: 0; padding: 32px; line-height: 1.55; }\n' +
      '    .report-card { max-width: 820px; margin: 0 auto; background: #ffffff; border: 2px solid #333333; border-radius: 10px; box-shadow: 4px 4px 0 #555555; padding: 28px 32px; }\n' +
      '    h1 { margin: 0 0 12px 0; font-size: 1.45rem; border-bottom: 2px solid #333333; padding-bottom: 8px; }\n' +
      '    h2 { margin: 20px 0 8px 0; font-size: 1.05rem; color: #1e1e1e; background: #e2c96e; display: inline-block; padding: 3px 10px; border: 1.5px solid #333333; border-radius: 6px; }\n' +
      '    ul { margin: 8px 0 12px 20px; padding: 0; }\n' +
      '    li { margin-bottom: 6px; }\n' +
      '    p { margin: 6px 0; }\n' +
      '    @media print { body { background: #ffffff; padding: 0; } .report-card { box-shadow: none; border-width: 1.5px; } }\n' +
      '  </style>\n' +
      '</head>\n<body>\n  <main class="report-card">\n' + bodyHtml + '\n  </main>\n</body>\n</html>';
  }

  async function exportAiReportMarkdown() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('md');
    if (global.saveExportWithDestination) {
      await global.saveExportWithDestination({
        filename: filename,
        content: md,
        encoding: 'utf8',
        toolKey: 'gradeSheet',
        mimeType: 'text/markdown;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: 'Markdown Files', extensions: ['md'] }, { name: 'All Files', extensions: ['*'] }]
      });
      return;
    }
    if (typeof downloadTextFile === 'function') {
      await downloadTextFile(md, filename, 'text/markdown;charset=utf-8');
    }
  }

  async function exportAiReportHtml() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('html');
    var titleEl = document.getElementById('gs-ai-report-title');
    var html = buildSemanticReportHtml(md, titleEl ? titleEl.textContent : 'AI Test Report');
    if (global.saveExportWithDestination) {
      await global.saveExportWithDestination({
        filename: filename,
        content: html,
        encoding: 'utf8',
        toolKey: 'gradeSheet',
        mimeType: 'text/html;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: 'HTML Files', extensions: ['html'] }, { name: 'All Files', extensions: ['*'] }]
      });
      return;
    }
    if (typeof downloadTextFile === 'function') {
      await downloadTextFile(html, filename, 'text/html;charset=utf-8');
    }
  }

  async function exportAiReportPdf() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('pdf');
    var titleEl = document.getElementById('gs-ai-report-title');
    var html = buildSemanticReportHtml(md, titleEl ? titleEl.textContent : 'AI Test Report');
    if (typeof openGsPdfExportModal === 'function' && global.Desktop && Desktop.isElectron() && typeof Desktop.exportPdfFromHtml === 'function') {
      var choice = await openGsPdfExportModal({ defaultFilename: filename });
      if (!choice) return;
      var dest = choice.destination;
      var targetFile = choice.filename || filename;
      var res = await Desktop.exportPdfFromHtml(html, targetFile, {
        destination: dest,
        toolKey: 'gradeSheet',
        landscape: false
      });
      if (res && res.ok) {
        if (typeof showExportSuccessPopup === 'function' && res.path) {
          showExportSuccessPopup(res.path, res.name || targetFile);
        } else if (typeof showToast === 'function') {
          showToast(_t('gsReportPdfSavedToast', 'PDF saved.'));
        }
      }
      return;
    }
    var win = global.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(function () { win.print(); }, 250);
    }
  }

  async function copyAiReportMarkdown() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(md);
        if (typeof showToast === 'function') showToast(_t('gsAiReportCopiedToast', 'Report copied to clipboard.'));
      }
    } catch (_) {}
  }

  // --- AI Studio Nav Marker & Popover ---
  function _paintNavAiLoading(marker, lblEl) {
    if (!lblEl) return;
    var elapsedSec = _navAiLoadStartedAt ? Math.max(0, Math.floor((Date.now() - _navAiLoadStartedAt) / 1000)) : 0;
    var pctPart = (_navAiPct != null && _navAiPct >= 0) ? (Math.round(_navAiPct) + '%') : '';
    var text = pctPart ? ('AI ' + pctPart + ' (' + elapsedSec + 's)') : ('AI (' + elapsedSec + 's)');
    if (lblEl.textContent !== text) lblEl.textContent = text;
  }

  function _updateNavAiMarker(state, progress, meta) {
    var marker = document.getElementById('gs-ai-nav-marker');
    if (!marker) return;
    var lblEl = marker.querySelector('span:last-child');
    function setCls(cls) {
      marker.classList.remove('is-idle', 'is-loading', 'is-ready');
      marker.classList.add(cls);
    }
    if (state === 'loading') {
      _navAiState = 'loading';
      setCls('is-loading');
      if (typeof progress === 'number') _navAiPct = progress;
      var timing = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
      _navAiLoadStartedAt = (meta && meta.loadStartedAt) || timing.loadStartedAt || _navAiLoadStartedAt || Date.now();
      _paintNavAiLoading(marker, lblEl);
      if (!_navAiLoadTimer) {
        _navAiLoadTimer = setInterval(function () {
          if (_navAiState !== 'loading') {
            clearInterval(_navAiLoadTimer); _navAiLoadTimer = null; return;
          }
          _paintNavAiLoading(marker, lblEl);
        }, 500);
      }
      return;
    }
    if (_navAiLoadTimer) { clearInterval(_navAiLoadTimer); _navAiLoadTimer = null; }
    _navAiLoadStartedAt = 0;
    _navAiPct = null;
    if (state === 'ready' || state === 'generating') {
      _navAiState = 'ready';
      setCls('is-ready');
      if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
      marker.setAttribute('data-hover-help', _t('boardAiMarkerReady', 'AI model loaded and ready'));
    } else {
      _navAiState = 'idle';
      setCls('is-idle');
      if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
      marker.setAttribute('data-hover-help', _t('boardAiMarkerIdle', 'AI model not loaded (click to open AI Studio)'));
    }
  }

  function _ensureAiPopover() {
    if (_aiPopover) return _aiPopover;
    if (global.AiStudioPopover && typeof global.AiStudioPopover.create === 'function') {
      _aiPopover = global.AiStudioPopover.create({
        toolId: 'grade-sheet',
        popoverId: 'gs-ai-popover',
        resolveContext: function () {
          var payload = _buildActivePayload();
          if (!payload && global.appState && global.appState.activeTest && typeof getActiveClass === 'function') {
            payload = collectTestAiReportPayload(getActiveClass(), global.appState.activeTest.semester, global.appState.activeTest.testIndex);
          }
          if (!payload) return { pills: [], primaryWords: [], textContext: '', hasContext: false };
          var lbl = payload.mode === 'compareClasses'
            ? (_t('gsAiCompareTitle', 'Class Comparison') + ' (' + (payload.classCount || 0) + ')')
            : payload.mode === 'classSummary'
              ? (payload.className + ' — ' + _t('gsAiClassSummaryTitle', 'Class Summary'))
              : (payload.className + ' — ' + payload.testName);
          return {
            pills: [{ label: lbl, isNote: true }],
            primaryWords: [],
            textContext: JSON.stringify(payload),
            hasContext: true
          };
        }
      });
    }
    return _aiPopover;
  }

  function initGsAiReport() {
    var marker = document.getElementById('gs-ai-nav-marker');
    if (marker && !marker.dataset.gsAiBound) {
      marker.dataset.gsAiBound = '1';
      marker.addEventListener('click', function () {
        if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiGradeSheet')) return;
        var pop = _ensureAiPopover();
        if (pop && typeof pop.openPopover === 'function') {
          pop.openPopover(marker);
        } else if (global.SlmModelModal && typeof global.SlmModelModal.open === 'function') {
          global.SlmModelModal.open();
        }
      });
    }
    if (marker && global.SlmService) {
      if (global.SlmService.isReady && global.SlmService.isReady()) _updateNavAiMarker('ready');
      else if (global.SlmService.isLoading && global.SlmService.isLoading()) _updateNavAiMarker('loading');
      else _updateNavAiMarker('idle');

      if (!marker.dataset.gsAiSubBound && typeof global.SlmService.onStatusChange === 'function') {
        marker.dataset.gsAiSubBound = '1';
        global.SlmService.onStatusChange(function (evt) {
          if (!evt) return;
          var st = evt.state || evt.status;
          if (st === 'loading') _updateNavAiMarker('loading', evt.progress, evt);
          else if (st === 'ready' || st === 'generating') _updateNavAiMarker('ready', null, evt);
          else if (st === 'idle' || st === 'error') _updateNavAiMarker('idle');
        });
      }
    }

    var bind = function (id, fn) {
      var el = document.getElementById(id);
      if (el && !el.dataset.gsAiBound) {
        el.dataset.gsAiBound = '1';
        el.addEventListener('click', fn);
      }
    };

    bind('btn-test-ai-report', function () { openTestAiReportModal(); });
    bind('btn-class-ai-report', function () { openClassSummaryAiReportModal(); });
    bind('btn-compare-ai-report', function () { openCompareAiReportModal(); });
    bind('gs-ai-report-close', closeTestAiReportModal);
    bind('gs-ai-report-close-footer', closeTestAiReportModal);
    bind('gs-ai-report-regen', function () {
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(false, _lastGenOpts);
    });
    bind('gs-ai-report-template', function () {
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(true, _lastGenOpts);
    });
    bind('gs-ai-report-stop', function () {
      if (global.SlmService && typeof global.SlmService.abort === 'function') {
        try { global.SlmService.abort(); } catch (_) {}
      }
      _activeReqId++;
      _setGeneratingUi(false);
    });
    bind('gs-ai-report-copy', copyAiReportMarkdown);
    bind('gs-ai-report-save-test', saveAiReportToTest);
    bind('gs-ai-report-export-md', exportAiReportMarkdown);
    bind('gs-ai-report-export-html', exportAiReportHtml);
    bind('gs-ai-report-export-pdf', exportAiReportPdf);
    bind('gs-ai-report-tab-preview', function () { _setViewMode('preview'); });
    bind('gs-ai-report-tab-edit', function () { _setViewMode('edit'); });

    var overlay = document.getElementById('gs-ai-report-overlay');
    if (overlay && !overlay.dataset.gsAiBound) {
      overlay.dataset.gsAiBound = '1';
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeTestAiReportModal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
          closeTestAiReportModal();
        }
      });
    }
  }

  global.openTestAiReportModal = openTestAiReportModal;
  global.openClassSummaryAiReportModal = openClassSummaryAiReportModal;
  global.openCompareAiReportModal = openCompareAiReportModal;
  global.closeTestAiReportModal = closeTestAiReportModal;
  global.initGsAiReport = initGsAiReport;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGsAiReport);
  } else {
    initGsAiReport();
  }
})(typeof window !== 'undefined' ? window : this);
