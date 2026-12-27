/**
 * js/participation-tracker/pt-ai-report.js
 * AI Participation Report generator (Group Overview & Selected Student scopes),
 * live preview modal, SLM streaming + analytical deterministic fallback,
 * and Markdown / Semantic HTML / PDF exports for Participation Tracker.
 */
(function (global) {
  'use strict';

  var _activeScope = 'group'; // 'group' | 'student'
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

  var _PT_FOCUS_OPTIONS = [
    { id: 'engagement', labelKey: 'ptAiPillEngagement', label: 'Engagement & Momentum', section: 'Engagement & Participation Diagnosis' },
    { id: 'equity', labelKey: 'ptAiPillEquity', label: 'Pick Equity & Attendance', section: 'Equity, Attendance & Pick Distribution' },
    { id: 'badges', labelKey: 'ptAiPillBadges', label: 'Badge Patterns', section: 'Badge & Session Tag Patterns' },
    { id: 'recommendations', labelKey: 'ptAiPillRecs', label: 'Teaching Next Steps', section: 'Actionable Teaching Recommendations' }
  ];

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

  function _percentile(nums, p) {
    if (!Array.isArray(nums) || !nums.length) return null;
    var sorted = nums.slice().sort(function (a, b) { return a - b; });
    var idx = (sorted.length - 1) * p;
    var lo = Math.floor(idx);
    var hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function _median(nums) {
    return _percentile(nums, 0.5);
  }

  function _getReportLang() {
    if (global.ExportLangService && typeof global.ExportLangService.getLang === 'function') {
      var l = global.ExportLangService.getLang('participationTracker');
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

  function _notifyToast(msg, isError) {
    if (typeof global.showMessage === 'function') {
      global.showMessage(msg, isError ? 'error' : 'success');
    } else if (typeof global.showToast === 'function') {
      global.showToast(msg, isError);
    }
  }

  function _resolveBadgeLabel(badge) {
    if (typeof global.resolveBadgeData === 'function') {
      var rb = global.resolveBadgeData(badge);
      return (rb && (rb.label || rb.name)) || '';
    }
    if (badge && typeof badge === 'object') return badge.label || badge.name || '';
    return String(badge || '');
  }

  function _collectTopBadges(rows, totalStudents) {
    var posMap = {};
    var negMap = {};
    (rows || []).forEach(function (row) {
      var seenPos = {};
      var seenNeg = {};
      (row.badges || []).forEach(function (b) {
        var label = _resolveBadgeLabel(b).trim();
        if (!label) return;
        var sent = typeof global.getBadgeSentiment === 'function' ? global.getBadgeSentiment(b) : 'neutral';
        var targetMap = sent === 'negative' ? negMap : posMap;
        var seenMap = sent === 'negative' ? seenNeg : seenPos;
        if (!targetMap[label]) {
          targetMap[label] = { name: label, occurrences: 0, students: 0 };
        }
        targetMap[label].occurrences++;
        if (!seenMap[label]) {
          seenMap[label] = true;
          targetMap[label].students++;
        }
      });
    });
    var denom = totalStudents > 0 ? totalStudents : 1;
    function toSorted(map) {
      return Object.keys(map).map(function (k) {
        var item = map[k];
        return {
          name: item.name,
          occurrences: item.occurrences,
          studentCount: item.students,
          percentage: Math.round((item.students / denom) * 100)
        };
      }).sort(function (a, b) {
        return (b.studentCount - a.studentCount) || (b.occurrences - a.occurrences);
      }).slice(0, 6);
    }
    return {
      positive: toSorted(posMap),
      negative: toSorted(negMap)
    };
  }

  /**
   * Collects analytical payload for either 'group' (aggregate-only, no student names)
   * or 'student' (when currentStudentName is selected).
   */
  function collectPtAiReportPayload(scope) {
    if (typeof currentGroupId === 'undefined' || !currentGroupId) return null;
    var groupName = typeof groupDisplayName === 'function' ? groupDisplayName(currentGroupId) : currentGroupId;
    var sessions = typeof getFilteredSessions === 'function' ? getFilteredSessions() : [];
    var rows = Array.isArray(global.classOverviewData) ? global.classOverviewData : [];
    var summary = typeof getClassOverviewSummary === 'function' ? getClassOverviewSummary() : null;
    var dateRange = typeof getDateRange === 'function' ? getDateRange() : { from: null, to: null };
    var examSessionsCount = sessions.filter(function (s) {
      return typeof isExamSession === 'function' && isExamSession(s, currentGroupId);
    }).length;

    // Chronological half-split momentum
    var timeline = typeof aggregateMetrics === 'function' ? aggregateMetrics(sessions) : [];
    var momentum = 'steady';
    if (timeline.length >= 4) {
      var mid = Math.floor(timeline.length / 2);
      var firstHalf = timeline.slice(0, mid);
      var secondHalf = timeline.slice(mid);
      var avgNet = function (arr) {
        var sum = arr.reduce(function (acc, m) {
          return acc + (m.pluses + m.teamPluses + m.badgePositive) - (m.minuses + m.teamMinuses + m.badgeNegative);
        }, 0);
        return arr.length ? sum / arr.length : 0;
      };
      var n1 = avgNet(firstHalf);
      var n2 = avgNet(secondHalf);
      if (n2 - n1 >= 1.5) momentum = 'improving';
      else if (n1 - n2 >= 1.5) momentum = 'declining';
    }

    if (scope === 'student' && typeof currentStudentName !== 'undefined' && currentStudentName) {
      var stuRow = rows.find(function (r) {
        return String(r.name || '').toUpperCase() === String(currentStudentName).toUpperCase();
      });
      if (!stuRow) return null;
      var stuNet = typeof getClassOverviewNet === 'function' ? getClassOverviewNet(stuRow) : 0;
      var classNets = rows.map(function (r) { return typeof getClassOverviewNet === 'function' ? getClassOverviewNet(r) : 0; });
      var classAvgNet = summary ? summary.averages.net : 0;
      var classMedNet = _median(classNets);
      var classAvgPicks = summary ? summary.averages.picks : 0;
      var stuDetails = typeof calculateStudentProvisionalGradeDetails === 'function' ? calculateStudentProvisionalGradeDetails(stuRow) : null;
      var stuEff = (stuDetails && window.PtGradingScale && typeof PtGradingScale.getEffectiveGradeResult === 'function')
        ? PtGradingScale.getEffectiveGradeResult(stuDetails, null, { groupId: currentGroupId })
        : null;
      var stuGrade = stuEff ? stuEff.displayGrade : (typeof calculateStudentProvisionalGrade === 'function' ? calculateStudentProvisionalGrade(stuRow) : null);
      var stuRawGrade = stuEff ? stuEff.rawGrade : stuGrade;
      var stuBadges = _collectTopBadges([stuRow], 1);

      var stuSessionNets = [];
      sessions.forEach(function (sess) {
        var list = (sess.groups && sess.groups[currentGroupId]) || [];
        var st = list.find(function (x) { return String(x.name || '').toUpperCase() === String(currentStudentName).toUpperCase(); });
        if (st && !st.isAbsent) {
          stuSessionNets.push(typeof getStudentSessionNet === 'function' ? getStudentSessionNet(st) : ((st.pluses || 0) - (st.minuses || 0)));
        }
      });
      var trendDir = typeof computeTrend === 'function' ? computeTrend(stuSessionNets) : 'flat';

      return {
        scope: 'student',
        studentName: stuRow.displayName || stuRow.name || currentStudentName,
        groupName: groupName,
        halfGroup: (typeof currentHalfGroup !== 'undefined' && currentHalfGroup) ? currentHalfGroup : null,
        dateFrom: dateRange.from || null,
        dateTo: dateRange.to || null,
        sessionCount: sessions.length,
        attendedSessions: stuRow.attendedSessions || 0,
        absentCount: stuRow.absent || 0,
        picks: stuRow.picks || 0,
        classAvgPicks: classAvgPicks,
        net: stuNet,
        classAvgNet: classAvgNet,
        classMedNet: classMedNet,
        pluses: stuRow.pluses || 0,
        minuses: stuRow.minuses || 0,
        teamPluses: stuRow.teamPluses || 0,
        teamMinuses: stuRow.teamMinuses || 0,
        badgePositive: stuRow.badgePositive || 0,
        badgeNegative: stuRow.badgeNegative || 0,
        provisionalGrade: stuGrade,
        rawProvisionalGrade: stuRawGrade,
        gradeScaleSource: stuEff ? stuEff.source : 'raw',
        classAvgGrade: summary ? summary.averages.provisionalGrade : null,
        trendDir: trendDir,
        topPositiveBadges: stuBadges.positive,
        topNegativeBadges: stuBadges.negative
      };
    }

    // Group scope (aggregate-only, zero student names)
    var nets = rows.map(function (r) { return typeof getClassOverviewNet === 'function' ? getClassOverviewNet(r) : 0; });
    var picksList = rows.map(function (r) { return r.picks || 0; });
    var negOrZeroCount = nets.filter(function (n) { return n <= 0; }).length;
    var medNet = _median(nets);
    var q1Net = _percentile(nets, 0.25);
    var q3Net = _percentile(nets, 0.75);
    var minNet = nets.length ? Math.min.apply(null, nets) : null;
    var maxNet = nets.length ? Math.max.apply(null, nets) : null;
    var q1Picks = _percentile(picksList, 0.25);
    var q3Picks = _percentile(picksList, 0.75);
    var minPicks = picksList.length ? Math.min.apply(null, picksList) : null;
    var maxPicks = picksList.length ? Math.max.apply(null, picksList) : null;
    var uncalledCount = picksList.filter(function (p) { return p === 0; }).length;
    var avgPicksNum = summary && summary.averages ? Number(summary.averages.picks || 0) : 0;
    var lowPickCount = avgPicksNum > 0
      ? picksList.filter(function (p) { return p > 0 && p < avgPicksNum * 0.5; }).length
      : 0;
    var badges = _collectTopBadges(rows, rows.length);

    var tagCounts = {};
    sessions.forEach(function (s) {
      if (!s) return;
      var tags = Array.isArray(s.tags) ? s.tags : (s.tag ? [s.tag] : []);
      if (s.topic && !tags.length) tags = [s.topic];
      tags.forEach(function (tg) {
        var name = String(tg || '').trim();
        if (!name) return;
        tagCounts[name] = (tagCounts[name] || 0) + 1;
      });
    });
    var topSessionTags = Object.keys(tagCounts).map(function (k) {
      return { tag: k, sessions: tagCounts[k] };
    }).sort(function (a, b) { return b.sessions - a.sessions; }).slice(0, 6);

    return {
      scope: 'group',
      groupName: groupName,
      halfGroup: (typeof currentHalfGroup !== 'undefined' && currentHalfGroup) ? currentHalfGroup : null,
      dateFrom: dateRange.from || null,
      dateTo: dateRange.to || null,
      studentCount: rows.length,
      sessionCount: sessions.length,
      examSessionsCount: examSessionsCount,
      avgNet: summary ? summary.averages.net : null,
      medNet: medNet,
      q1Net: q1Net != null ? Number(_fmt(q1Net)) : null,
      q3Net: q3Net != null ? Number(_fmt(q3Net)) : null,
      minNet: minNet,
      maxNet: maxNet,
      negOrZeroPct: rows.length ? Math.round((negOrZeroCount / rows.length) * 100) : 0,
      avgPicks: summary ? summary.averages.picks : null,
      q1Picks: q1Picks != null ? Number(_fmt(q1Picks, 1)) : null,
      q3Picks: q3Picks != null ? Number(_fmt(q3Picks, 1)) : null,
      minPicks: minPicks,
      maxPicks: maxPicks,
      uncalledCount: uncalledCount,
      lowPickCount: lowPickCount,
      avgAbsent: summary ? summary.averages.absent : null,
      totalPluses: summary ? summary.totals.pluses : 0,
      totalMinuses: summary ? summary.totals.minuses : 0,
      totalTeamPluses: summary ? summary.totals.teamPluses : 0,
      totalTeamMinuses: summary ? summary.totals.teamMinuses : 0,
      totalBadgePos: summary ? summary.totals.badgePositive : 0,
      totalBadgeNeg: summary ? summary.totals.badgeNegative : 0,
      avgProvisionalGrade: summary ? summary.averages.provisionalGrade : null,
      momentum: momentum,
      topSessionTags: topSessionTags,
      topPositiveBadges: badges.positive,
      topNegativeBadges: badges.negative
    };
  }

  /**
   * Builds an analytical bullet-point Markdown report interpreting the numbers.
   */
  function buildPtFallbackBulletReport(payload, lang, opts) {
    if (!payload) return '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : ['engagement', 'equity', 'badges', 'recommendations'];
    var hasFocus = function (id) { return focusIds.indexOf(id) !== -1; };
    var L = {
      en: {
        groupTitle: 'Participation Analysis Report',
        studentTitle: 'Student Participation Analysis',
        noData: 'No recorded sessions match the current group and date filter.',
        secEng: 'Engagement & Participation Diagnosis',
        secEq: 'Equity, Attendance & Pick Distribution',
        secBadges: 'Badge & Session Tag Patterns',
        secRec: 'Actionable Teaching Recommendations',
        engPositive: 'Overall class engagement is positive, with most students contributing constructively',
        engMixed: 'Class engagement is mixed: constructive contributions are offset by a noticeable share of zero or negative net participation',
        engNegative: 'Class engagement is strained: negative or passive participation outweighs positive contributions',
        skewHigh: 'Mean net participation sits above the median, showing a small core of highly active students lifting the class average while the typical student participates less',
        skewLow: 'Mean net participation sits below the median, indicating a few students with frequent minuses/penalties are pulling the average down',
        skewBalanced: 'Mean and median net participation align closely, reflecting a balanced engagement profile across the class',
        momUp: 'Chronological momentum is improving across recent sessions compared to earlier ones',
        momDown: 'Chronological momentum has dipped in recent sessions compared to earlier ones',
        momSteady: 'Engagement momentum has remained steady across the filtered sessions',
        picksWide: 'Turn-taking is uneven across the class: some students are called far more often than others',
        picksEven: 'Cold-calling and turn-taking are distributed fairly evenly across the roster',
        uncalledNote: 'Some students have zero recorded picks in this period and need deliberate inclusion',
        absNote: 'Absences are noticeable across sessions, which reduces opportunities for live participation',
        examNote: 'Exam-tagged sessions are included in this period, which naturally shifts individual participation counts',
        badgePos: 'Consistent positive habits reinforced by badges',
        badgeNeg: 'Recurring behavioral or focus bottlenecks flagged by negative badges',
        badgeNone: 'No participation badges were recorded in this period.',
        teamActive: 'Team-based scoring contributes meaningfully alongside individual participation',
        recBalance: 'Use random-pick or equity tracking to bring uncalled and low-participation students into class discussions.',
        recBadges: 'Address the most widespread negative badge patterns with brief expectations reset:',
        recMomentum: 'Introduce short, low-stakes pair/group prompts early in upcoming lessons to rebuild positive momentum.',
        recMaintain: 'Maintain current routines while continuing to recognize constructive habits with targeted positive badges.',
        // Student scope
        stuAbove: 'Net participation is above the class median, showing strong, consistent engagement',
        stuBelow: 'Net participation trails the class median, indicating room to increase active contributions',
        stuAligned: 'Net participation tracks closely with the class median',
        stuTrendUp: 'Recent sessions show upward momentum in participation',
        stuTrendDown: 'Recent sessions show a downward dip compared to earlier sessions',
        stuTrendFlat: 'Participation has remained consistent across attended sessions',
        stuAbs: 'Missed sessions reduce total participation opportunities and warrant a quick check-in',
        stuPicksLow: 'Called on less often than the class average; deliberate cold-calling could help',
        stuPicksHigh: 'Called on frequently relative to peers, keeping engagement visible',
        stuRecSupport: 'Schedule a brief check-in and use low-stakes prompts to encourage more frequent contributions.',
        stuRecKeep: 'Continue reinforcing strengths and inviting peer-modeling in group activities.'
      },
      fr: {
        groupTitle: 'Rapport d\'analyse de la participation',
        studentTitle: 'Analyse individuelle de participation',
        noData: 'Aucune séance enregistrée ne correspond au groupe et au filtre actuels.',
        secEng: 'Diagnostic d\'engagement et de participation',
        secEq: 'Équité des prises de parole et assiduité',
        secBadges: 'Tendances des badges et séances',
        secRec: 'Recommandations pédagogiques',
        engPositive: 'L\'engagement global de la classe est positif, avec une majorité de contributions constructives',
        engMixed: 'L\'engagement est contrasté : les apports positifs sont tempérés par une part notable d\'élèves à bilan nul ou négatif',
        engNegative: 'Le climat de participation est tendu : les remarques négatives ou la passivité pèsent davantage que les apports positifs',
        skewHigh: 'La moyenne dépasse la médiane : un petit noyau d\'élèves très actifs tire la moyenne vers le haut tandis que le groupe central participe moins',
        skewLow: 'La moyenne est inférieure à la médiane : quelques élèves accumulant des moins tirent la moyenne vers le bas',
        skewBalanced: 'La moyenne et la médiane sont proches, signe d\'une participation équilibrée dans la classe',
        momUp: 'La dynamique est en hausse sur les séances récentes par rapport au début de période',
        momDown: 'La dynamique s\'est essoufflée sur les séances récentes par rapport au début de période',
        momSteady: 'La dynamique de participation est restée stable sur l\'ensemble des séances',
        picksWide: 'La répartition des tours de parole est inégale : certains élèves sont sollicités bien plus souvent que d\'autres',
        picksEven: 'Les sollicitations et tours de parole sont répartis de manière assez équitable',
        uncalledNote: 'Plusieurs élèves n\'ont aucune sollicitation enregistrée sur cette période et doivent être intégrés activement',
        absNote: 'Les absences pèsent sur certaines séances, réduisant les occasions de participation orale',
        examNote: 'Des séances marquées comme examens sont incluses, ce qui modifie naturellement le volume de participation',
        badgePos: 'Points positifs régulièrement valorisés par les badges',
        badgeNeg: 'Freins récurrents signalés par les badges négatifs',
        badgeNone: 'Aucun badge de participation n\'a été attribué sur cette période.',
        teamActive: 'Les points d\'équipe jouent un rôle notable aux côtés de la participation individuelle',
        recBalance: 'Utiliser le tirage au sort équitable pour solliciter les élèves peu appelés ou restés en retrait.',
        recBadges: 'Recadrer brièvement en début de cours les comportements récurrents signalés :',
        recMomentum: 'Introduire de courtes activités en binôme en début de séance pour relancer la dynamique positive.',
        recMaintain: 'Maintenir les routines actuelles tout en continuant à valoriser les attitudes constructives.',
        stuAbove: 'La participation nette dépasse la médiane de la classe, traduisant un engagement solide',
        stuBelow: 'La participation nette reste sous la médiane de la classe, montrant une marge de progression',
        stuAligned: 'La participation nette se situe dans la norme de la classe',
        stuTrendUp: 'Les dernières séances montrent une progression encourageante',
        stuTrendDown: 'Les dernières séances montrent un léger fléchissement par rapport au début',
        stuTrendFlat: 'La participation reste régulière sur les séances suivies',
        stuAbs: 'Les absences réduisent les occasions de participation et méritent un suivi rapide',
        stuPicksLow: 'Élève moins sollicité que la moyenne de la classe ; des questions ciblées peuvent l\'aider à s\'impliquer',
        stuPicksHigh: 'Élève fréquemment sollicité par rapport au groupe, maintenant une présence active',
        stuRecSupport: 'Prévoir un bref échange individuel et proposer des prises de parole guidées à faible enjeu.',
        stuRecKeep: 'Continuer à valoriser ses points forts et son rôle moteur lors des travaux de groupe.'
      },
      de: {
        groupTitle: 'Analysebericht zur Mitarbeit',
        studentTitle: 'Individuelle Mitarbeitsanalyse',
        noData: 'Keine erfassten Sitzungen entsprechen der aktuellen Gruppen- und Datumsauswahl.',
        secEng: 'Engagement- & Mitarbeitsdiagnose',
        secEq: 'Chancengleichheit, Anwesenheit & Aufrufe',
        secBadges: 'Badge- & Sitzungsmuster',
        secRec: 'Pädagogische Handlungsempfehlungen',
        engPositive: 'Die Gesamtbeteiligung der Klasse ist positiv; konstruktive Beiträge überwiegen deutlich',
        engMixed: 'Die Mitarbeit ist gemischt: konstruktive Beiträge stehen einem spürbaren Anteil passiver oder negativer Bilanzen gegenüber',
        engNegative: 'Die Mitarbeitssituation ist angespannt: negative Rückmeldungen überwiegen gegenüber positiven Beiträgen',
        skewHigh: 'Der Durchschnitt liegt über dem Median – eine kleine Gruppe sehr aktiver Schüler hebt den Schnitt, während der Großteil zurückhaltender ist',
        skewLow: 'Der Durchschnitt liegt unter dem Median – einzelne Schüler mit häufigeren Minus-Einträgen ziehen den Schnitt nach unten',
        skewBalanced: 'Durchschnitt und Median liegen eng beieinander, was auf eine ausgewogene Beteiligung hinweist',
        momUp: 'Die zeitliche Entwicklung zeigt in den jüngeren Sitzungen einen Aufwärtstrend',
        momDown: 'Die Beteiligung hat in den jüngeren Sitzungen im Vergleich zum Beginn nachgelassen',
        momSteady: 'Das Engagement blieb über den gesamten Zeitraum hinweg konstant',
        picksWide: 'Die Aufrufe sind ungleich verteilt: Einige Schüler werden deutlich häufiger aufgerufen als andere',
        picksEven: 'Aufrufe und Wortmeldungen sind recht gleichmäßig über die Klasse verteilt',
        uncalledNote: 'Einige Schüler wurden in diesem Zeitraum noch gar nicht aufgerufen und sollten gezielt eingebunden werden',
        absNote: 'Fehlzeiten reduzieren spürbar die Gelegenheiten zur aktiven Mitarbeit',
        examNote: 'Prüfungssitzungen sind enthalten, was das Gesamtbild der Wortmeldungen naturgemäß beeinflusst',
        badgePos: 'Durch Badges regelmäßig bestärkte positive Verhaltensweisen',
        badgeNeg: 'Wiederkehrende Störungen oder Engpässe laut negativen Badges',
        badgeNone: 'In diesem Zeitraum wurden keine Badges vergeben.',
        teamActive: 'Teampunkte tragen neben der Einzelmitarbeit spürbar zur Gesamtdynamik bei',
        recBalance: 'Zufallsauswahl gezielt nutzen, um bisher kaum aufgerufene Schüler einzubinden.',
        recBadges: 'Die häufigsten negativen Badge-Muster zu Stundenbeginn kurz thematisieren:',
        recMomentum: 'Kurze Partnerübungen am Stundenanfang einsetzen, um die positive Dynamik neu zu beleben.',
        recMaintain: 'Bestehende Routinen beibehalten und konstruktive Beiträge weiterhin gezielt würdigen.',
        stuAbove: 'Die Netto-Mitarbeit liegt über dem Klassenmedian und zeigt ein konstant starkes Engagement',
        stuBelow: 'Die Netto-Mitarbeit liegt unter dem Klassenmedian – hier besteht Potenzial für aktivere Beteiligung',
        stuAligned: 'Die Netto-Mitarbeit bewegt sich auf Höhe des Klassenmedians',
        stuTrendUp: 'Die jüngsten Sitzungen zeigen eine positive Entwicklung',
        stuTrendDown: 'Die jüngsten Sitzungen zeigen einen leichten Rückgang gegenüber dem Beginn',
        stuTrendFlat: 'Die Beteiligung blieb über die besuchten Sitzungen hinweg stabil',
        stuAbs: 'Fehlzeiten verringern die Mitarbeitschancen und legen ein kurzes Gespräch nahe',
        stuPicksLow: 'Seltener aufgerufen als der Klassendurchschnitt; gezielte Impulsfragen können helfen',
        stuPicksHigh: 'Überdurchschnittlich oft aufgerufen, was die sichtbare Beteiligung hochhält',
        stuRecSupport: 'Kurzes Einzelgespräch führen und niedrigschwellige Einstiegsfragen anbieten.',
        stuRecKeep: 'Stärken weiter bestätigen und als Vorbild in Gruppenarbeiten einbinden.'
      },
      it: {
        groupTitle: 'Report di analisi della partecipazione',
        studentTitle: 'Analisi individuale della partecipazione',
        noData: 'Nessuna sessione registrata corrisponde al gruppo e al filtro date correnti.',
        secEng: 'Diagnosi di coinvolgimento e partecipazione',
        secEq: 'Equità delle chiamate e frequenza',
        secBadges: 'Andamento di badge e sessioni',
        secRec: 'Raccomandazioni didattiche',
        engPositive: 'Il coinvolgimento complessivo della classe è positivo, con una netta prevalenza di contributi costruttivi',
        engMixed: 'La partecipazione è disomogenea: ai contributi positivi si affianca una quota rilevante di bilanci nulli o negativi',
        engNegative: 'Il quadro partecipativo è critico: le segnalazioni negative superano gli interventi positivi',
        skewHigh: 'La media supera la mediana: un piccolo nucleo di studenti molto attivi alza la media rispetto alla maggioranza',
        skewLow: 'La media è inferiore alla mediana: pochi studenti con frequenti penalità abbassano il dato medio',
        skewBalanced: 'Media e mediana risultano allineate, indicando una partecipazione equilibrata nella classe',
        momUp: 'La tendenza temporale è in crescita nelle sessioni più recenti rispetto all\'inizio',
        momDown: 'La partecipazione è calata nelle sessioni più recenti rispetto alla fase iniziale',
        momSteady: 'Il livello di coinvolgimento è rimasto costante lungo tutto il periodo',
        picksWide: 'La distribuzione delle chiamate è sbilanciata: alcuni studenti vengono coinvolti molto più spesso di altri',
        picksEven: 'Le chiamate e i turni di parola sono distribuiti in modo piuttosto equo',
        uncalledNote: 'Alcuni studenti non hanno chiamate registrate nel periodo e vanno coinvolti attivamente',
        absNote: 'Le assenze incidono sulle opportunità di partecipazione dal vivo',
        examNote: 'Nel periodo sono incluse sessioni d\'esame, che modificano fisiologicamente i conteggi',
        badgePos: 'Abitudini positive consolidate tramite badge',
        badgeNeg: 'Criticità ricorrenti evidenziate dai badge negativi',
        badgeNone: 'Nessun badge registrato nel periodo selezionato.',
        teamActive: 'Il lavoro di squadra incide in modo significativo accanto alla partecipazione individuale',
        recBalance: 'Usare l\'estrazione casuale per includere gli studenti finora poco chiamati o in disparte.',
        recBadges: 'Affrontare con un breve richiamo le segnalazioni più diffuse:',
        recMomentum: 'Avviare la lezione con brevi attività a coppie per riattivare il coinvolgimento.',
        recMaintain: 'Mantenere le routine attuali continuando a premiare i comportamenti costruttivi.',
        stuAbove: 'La partecipazione netta supera la mediana della classe, mostrando un impegno costante',
        stuBelow: 'La partecipazione netta è sotto la mediana della classe, con margini di miglioramento',
        stuAligned: 'La partecipazione netta è in linea con la mediana della classe',
        stuTrendUp: 'Le sessioni recenti mostrano un miglioramento rispetto all\'inizio',
        stuTrendDown: 'Le sessioni recenti mostrano un lieve calo rispetto alle prime sessioni',
        stuTrendFlat: 'La partecipazione è rimasta regolare nelle sessioni seguite',
        stuAbs: 'Le assenze riducono le occasioni di intervento e meritano una breve verifica',
        stuPicksLow: 'Coinvolto meno spesso della media della classe; domande mirate possono favorire l\'intervento',
        stuPicksHigh: 'Chiamato frequentemente rispetto ai compagni, mantenendo alta la visibilità',
        stuRecSupport: 'Prevedere un breve confronto individuale e proporre interventi guidati a bassa pressione.',
        stuRecKeep: 'Continuare a valorizzare i punti di forza e il ruolo positivo nei lavori di gruppo.'
      }
    }[lang] || {};

    if (!L.groupTitle) return buildPtFallbackBulletReport(payload, 'en');

    var lines = [];
    if (payload.scope === 'student') {
      lines.push('# ' + L.studentTitle + ' — ' + payload.studentName);
      lines.push('- **' + payload.groupName + '** (' + payload.attendedSessions + '/' + payload.sessionCount + ' sessions)');
      lines.push('');

      if (payload.sessionCount === 0) {
        lines.push('- ' + L.noData);
        return lines.join('\n');
      }
      if (hasFocus('engagement')) {
        lines.push('## ' + L.secEng);
        if (payload.classMedNet != null && payload.net >= payload.classMedNet + 1) {
          lines.push('- ' + L.stuAbove + ' (net ' + _fmt(payload.net) + ' vs median ' + _fmt(payload.classMedNet) + ').');
        } else if (payload.classMedNet != null && payload.net <= payload.classMedNet - 1) {
          lines.push('- ' + L.stuBelow + ' (net ' + _fmt(payload.net) + ' vs median ' + _fmt(payload.classMedNet) + ').');
        } else {
          lines.push('- ' + L.stuAligned + ' (net ' + _fmt(payload.net) + ').');
        }
        if (payload.trendDir === 'up') lines.push('- ' + L.stuTrendUp + '.');
        else if (payload.trendDir === 'down') lines.push('- ' + L.stuTrendDown + '.');
        else lines.push('- ' + L.stuTrendFlat + '.');
        lines.push('');
      }

      if (hasFocus('equity')) {
        lines.push('## ' + L.secEq);
        if (payload.picks < payload.classAvgPicks * 0.7) {
          lines.push('- ' + L.stuPicksLow + ' (' + payload.picks + ' vs avg ' + _fmt(payload.classAvgPicks, 1) + ').');
        } else {
          lines.push('- ' + L.stuPicksHigh + ' (' + payload.picks + ' vs avg ' + _fmt(payload.classAvgPicks, 1) + ').');
        }
        if (payload.absentCount >= 2) {
          lines.push('- ' + L.stuAbs + ' (' + payload.absentCount + ' absences).');
        }
        lines.push('');
      }

      if (hasFocus('badges')) {
        lines.push('## ' + L.secBadges);
        if (payload.topPositiveBadges.length) {
          lines.push('- **' + L.badgePos + ':** ' + payload.topPositiveBadges.map(function (b) { return b.name + ' (' + b.occurrences + 'x)'; }).join(', ') + '.');
        }
        if (payload.topNegativeBadges.length) {
          lines.push('- **' + L.badgeNeg + ':** ' + payload.topNegativeBadges.map(function (b) { return b.name + ' (' + b.occurrences + 'x)'; }).join(', ') + '.');
        }
        if (!payload.topPositiveBadges.length && !payload.topNegativeBadges.length) {
          lines.push('- ' + L.badgeNone);
        }
        lines.push('');
      }

      if (hasFocus('recommendations')) {
        lines.push('## ' + L.secRec);
        if (payload.classMedNet != null && payload.net < payload.classMedNet) {
          lines.push('- ' + L.stuRecSupport);
        } else {
          lines.push('- ' + L.stuRecKeep);
        }
      }
      return lines.join('\n');
    }

    // Group overview analytical report
    lines.push('# ' + L.groupTitle + ' — ' + payload.groupName);
    lines.push('- **' + payload.groupName + '**' + (payload.halfGroup ? (' (Half ' + payload.halfGroup + ')') : '') + ' · ' + payload.sessionCount + ' sessions, ' + payload.studentCount + ' students');
    lines.push('');

    if (payload.sessionCount === 0 || payload.studentCount === 0) {
      lines.push('## ' + L.secEng);
      lines.push('- ' + L.noData);
      return lines.join('\n');
    }

    if (hasFocus('engagement')) {
      lines.push('## ' + L.secEng);
      if (payload.avgNet > 0 && payload.negOrZeroPct < 25) {
        lines.push('- ' + L.engPositive + ' (avg net ' + _fmt(payload.avgNet) + ').');
      } else if (payload.avgNet >= 0) {
        lines.push('- ' + L.engMixed + ' (' + payload.negOrZeroPct + '% at or below 0).');
      } else {
        lines.push('- ' + L.engNegative + ' (avg net ' + _fmt(payload.avgNet) + ').');
      }

      if (payload.avgNet != null && payload.medNet != null) {
        var skew = payload.avgNet - payload.medNet;
        if (skew >= 0.75) {
          lines.push('- ' + L.skewHigh + ' (' + _fmt(payload.avgNet) + ' vs ' + _fmt(payload.medNet) + ').');
        } else if (skew <= -0.75) {
          lines.push('- ' + L.skewLow + ' (' + _fmt(payload.avgNet) + ' vs ' + _fmt(payload.medNet) + ').');
        } else {
          lines.push('- ' + L.skewBalanced + ' (' + _fmt(payload.avgNet) + ' vs ' + _fmt(payload.medNet) + ').');
        }
      }

      if (payload.momentum === 'improving') lines.push('- ' + L.momUp + '.');
      else if (payload.momentum === 'declining') lines.push('- ' + L.momDown + '.');
      else lines.push('- ' + L.momSteady + '.');
      lines.push('');
    }

    if (hasFocus('equity')) {
      lines.push('## ' + L.secEq);
      var pickIqr = (payload.q1Picks != null && payload.q3Picks != null) ? (payload.q3Picks - payload.q1Picks) : null;
      var widePicks = pickIqr != null
        ? (pickIqr >= Math.max(2, (payload.avgPicks || 0) * 0.6))
        : (payload.minPicks != null && payload.maxPicks != null && (payload.maxPicks - payload.minPicks) >= Math.max(3, payload.avgPicks * 1.2));
      if (widePicks) {
        var pRange = pickIqr != null ? ('IQR ' + payload.q1Picks + '–' + payload.q3Picks + ', range ' + payload.minPicks + '–' + payload.maxPicks) : (payload.minPicks + '–' + payload.maxPicks + ' picks');
        lines.push('- ' + L.picksWide + ' (' + pRange + ').');
      } else {
        lines.push('- ' + L.picksEven + ' (avg ' + _fmt(payload.avgPicks, 1) + ' picks/student).');
      }
      if (payload.uncalledCount > 0) {
        lines.push('- ' + L.uncalledNote + ' (' + payload.uncalledCount + '/' + payload.studentCount + ').');
      }
      if (payload.avgAbsent >= 1.5) {
        lines.push('- ' + L.absNote + ' (avg ' + _fmt(payload.avgAbsent, 1) + '/student).');
      }
      if (payload.examSessionsCount > 0) {
        lines.push('- ' + L.examNote + ' (' + payload.examSessionsCount + ' exam sessions).');
      }
      lines.push('');
    }

    if (hasFocus('badges')) {
      lines.push('## ' + L.secBadges);
      if (payload.topPositiveBadges.length) {
        lines.push('- **' + L.badgePos + ':** ' + payload.topPositiveBadges.slice(0, 4).map(function (b) { return b.name + ' (' + b.percentage + '%)'; }).join('; ') + '.');
      }
      if (payload.topNegativeBadges.length) {
        lines.push('- **' + L.badgeNeg + ':** ' + payload.topNegativeBadges.slice(0, 4).map(function (b) { return b.name + ' (' + b.percentage + '%)'; }).join('; ') + '.');
      }
      if (!payload.topPositiveBadges.length && !payload.topNegativeBadges.length) {
        lines.push('- ' + L.badgeNone);
      }
      if (Array.isArray(payload.topSessionTags) && payload.topSessionTags.length) {
        lines.push('- **Session tags:** ' + payload.topSessionTags.slice(0, 4).map(function (t) { return t.tag + ' (' + t.sessions + ')'; }).join(', ') + '.');
      }
      if ((payload.totalTeamPluses + payload.totalTeamMinuses) > 0) {
        lines.push('- ' + L.teamActive + ' (+' + payload.totalTeamPluses + ' / -' + payload.totalTeamMinuses + ').');
      }
      lines.push('');
    }

    if (hasFocus('recommendations')) {
      lines.push('## ' + L.secRec);
      if (payload.uncalledCount > 0 || payload.lowPickCount > 0 || (payload.maxPicks - payload.minPicks) >= 4) {
        lines.push('- ' + L.recBalance);
      }
      if (payload.topNegativeBadges.length) {
        lines.push('- ' + L.recBadges + ' ' + payload.topNegativeBadges.slice(0, 3).map(function (b) { return b.name; }).join(', ') + '.');
      }
      if (payload.momentum === 'declining' || payload.negOrZeroPct >= 30) {
        lines.push('- ' + L.recMomentum);
      } else {
        lines.push('- ' + L.recMaintain);
      }
    }

    return lines.join('\n');
  }

  function _buildSlmPrompt(payload, lang, opts) {
    var langName = _getLangName(lang);
    var customQ = (opts && opts.customQuestion) ? String(opts.customQuestion).trim() : '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : _PT_FOCUS_OPTIONS.map(function (o) { return o.id; });

    if (customQ) {
      var qSysPrompt = 'You are an experienced pedagogical analyst. Answer the teacher\'s specific question in ' + langName + ' concisely and directly, ' +
        'strictly grounded in the provided classroom participation JSON data. Interpret what the numbers mean rather than reciting raw numbers. Never invent data or student names. If the data is empty or insufficient to answer, state that clearly.';
      if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
        qSysPrompt = global.AiReportHelpers.resolveSystemPromptForTool('participation-tracker', qSysPrompt);
      }
      var qUserPrompt = 'Answer in ' + langName + '.\nTeacher question:\n"""\n' + customQ + '\n"""\n\nData:\n' + JSON.stringify(payload);
      return { systemPrompt: qSysPrompt, userPrompt: qUserPrompt };
    }

    var selectedSections = _PT_FOCUS_OPTIONS
      .filter(function (o) { return focusIds.indexOf(o.id) !== -1; })
      .map(function (o, idx) { return (idx + 1) + ') ' + o.section; });

    var systemPrompt = 'You are an experienced pedagogical analyst. Write a concise, insightful bullet-point participation analysis in ' + langName + '. ' +
      'IMPORTANT: Focus on INTERPRETING what the numbers mean, NOT listing raw statistics. Never write bullets that merely recite a number (like "Total Pluses: 12"). ' +
      'Cite numbers only briefly in parentheses as evidence. Never invent data or student names. If there are no sessions or insufficient data, state that clearly. ' +
      'Include ONLY these Markdown ## sections (translate section headings into ' + langName + '): ' + selectedSections.join(', ') + '.';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
      systemPrompt = global.AiReportHelpers.resolveSystemPromptForTool('participation-tracker', systemPrompt);
    }

    var userPrompt = 'Interpret and analyze this classroom participation data in ' + langName + ' (focus on meaning and patterns, not raw number lists):\n' + JSON.stringify(payload);
    return { systemPrompt: systemPrompt, userPrompt: userPrompt };
  }

  function _buildPtFallbackWithOpts(payload, lang, opts) {
    var md = buildPtFallbackBulletReport(payload, lang, opts);
    if (opts && opts.customQuestion) {
      md = '> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing relevant participation metrics for your question:') + '** ' + opts.customQuestion + '\n\n' + md;
    }
    return md;
  }

  function _renderMarkdownToHtml(md) {
    var text = String(md || '').trim();
    if (!text) return '<p class="pt-ai-empty">' + _esc(_t('ptAiReportEmpty', 'No report generated yet.')) + '</p>';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.renderMarkdownToHtml === 'function') {
      return global.AiReportHelpers.renderMarkdownToHtml(text);
    }
    if (global.marked && typeof global.marked.parse === 'function') {
      try { return global.marked.parse(text); } catch (_) {}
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
    var previewEl = document.getElementById('pt-ai-report-preview');
    var editorEl = document.getElementById('pt-ai-report-editor');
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
    var badge = document.getElementById('pt-ai-report-mode-badge');
    if (!badge) return;
    badge.textContent = text || '';
    badge.classList.toggle('is-ai', Boolean(isAi));
    badge.classList.toggle('is-fallback', !isAi);
  }

  function _setGeneratingUi(generating) {
    _isGenerating = Boolean(generating);
    var stopBtn = document.getElementById('pt-ai-report-stop');
    var regenBtn = document.getElementById('pt-ai-report-regen');
    var fallbackBtn = document.getElementById('pt-ai-report-template');
    var optEl = document.getElementById('pt-ai-report-options');
    if (stopBtn) stopBtn.classList.toggle('hidden', !_isGenerating);
    if (regenBtn) regenBtn.disabled = _isGenerating;
    if (fallbackBtn) fallbackBtn.disabled = _isGenerating;
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.setBusy === 'function') {
      global.AiReportOptions.setBusy(optEl, _isGenerating);
    }
  }

  function _setViewMode(mode) {
    _viewMode = mode === 'edit' ? 'edit' : 'preview';
    var previewEl = document.getElementById('pt-ai-report-preview');
    var editorEl = document.getElementById('pt-ai-report-editor');
    var tabPreview = document.getElementById('pt-ai-report-tab-preview');
    var tabEdit = document.getElementById('pt-ai-report-tab-edit');
    if (previewEl) previewEl.classList.toggle('hidden', _viewMode !== 'preview');
    if (editorEl) {
      editorEl.classList.toggle('hidden', _viewMode !== 'edit');
      var editorWrap = editorEl.closest ? editorEl.closest('.wy-wrap') : null;
      if (editorWrap) editorWrap.classList.toggle('hidden', _viewMode !== 'edit');
    }
    if (tabPreview) tabPreview.classList.toggle('active', _viewMode === 'preview');
    if (tabEdit) tabEdit.classList.toggle('active', _viewMode === 'edit');
    if (_viewMode === 'preview' && editorEl && previewEl) {
      previewEl.innerHTML = _renderMarkdownToHtml(editorEl.value);
    }
  }

  function _syncScopeButtons() {
    var hasStudent = Boolean(typeof currentStudentName !== 'undefined' && currentStudentName);
    var scopeWrap = document.getElementById('pt-ai-report-scope-wrap');
    var grpBtn = document.getElementById('pt-ai-report-scope-group');
    var stuBtn = document.getElementById('pt-ai-report-scope-student');
    if (!hasStudent && _activeScope === 'student') _activeScope = 'group';
    if (scopeWrap) scopeWrap.classList.toggle('hidden', !hasStudent);
    if (grpBtn) grpBtn.classList.toggle('active', _activeScope === 'group');
    if (stuBtn) {
      stuBtn.classList.toggle('active', _activeScope === 'student');
      stuBtn.disabled = !hasStudent;
    }
  }

  function _getCurrentMarkdown() {
    var editorEl = document.getElementById('pt-ai-report-editor');
    return editorEl ? editorEl.value : _pendingMarkdownBuffer;
  }

  async function _runGeneration(forceTemplate, opts) {
    var payload = collectPtAiReportPayload(_activeScope);
    if (!payload) return;
    var lang = _getReportLang();
    var effectiveOpts = opts || _lastGenOpts || {
      focusIds: (global.AiReportOptions ? global.AiReportOptions.getSelectedFocusIds('participationTracker', _PT_FOCUS_OPTIONS) : _PT_FOCUS_OPTIONS.map(function (o) { return o.id; }))
    };
    _lastGenOpts = effectiveOpts;

    if (_isGenerating && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }

    var hasSlm = Boolean(!forceTemplate && global.SlmService && typeof global.SlmService.generateText === 'function');
    if (!hasSlm) {
      var fb0 = _buildPtFallbackWithOpts(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = fb0;
      _syncPreviewFromMarkdown(fb0);
      _setGeneratingUi(false);
      _setModalModeBadge(_t('ptAiReportModeInstant', 'Instant Summary'), false);
      return;
    }

    var reqId = ++_activeReqId;
    _setGeneratingUi(true);

    if (typeof global.SlmService.ensureReady === 'function') {
      var readyRes = await global.SlmService.ensureReady({ promptDownloadIfMissing: false });
      if (reqId !== _activeReqId) return;
      if (!readyRes || !readyRes.ok) {
        var noModelMd = _buildPtFallbackWithOpts(payload, lang, effectiveOpts);
        _pendingMarkdownBuffer = noModelMd;
        _syncPreviewFromMarkdown(noModelMd);
        _setGeneratingUi(false);
        _setModalModeBadge(_t('ptAiReportModeInstant', 'Instant Summary'), false);
        return;
      }
    }

    var prompts = _buildSlmPrompt(payload, lang, effectiveOpts);
    var alreadyReady = Boolean(global.SlmService.isReady && global.SlmService.isReady());
    _pendingMarkdownBuffer = '';
    var previewEl = document.getElementById('pt-ai-report-preview');
    var editorEl = document.getElementById('pt-ai-report-editor');
    if (editorEl) editorEl.value = '';
    if (previewEl) {
      previewEl.innerHTML = '<p class="pt-ai-empty">' + _esc(alreadyReady ? _t('slmStatusGenerating', 'Generating…') : _t('slmStatusWarmingUp', 'Warming up AI model…')) + '</p>';
    }
    var activeModel = (global.SlmService.getActiveModel && global.SlmService.getActiveModel()) || 'AI';
    _setModalModeBadge(_t('ptAiReportModeAi', 'AI') + ': ' + activeModel, true);

    var unsubStatus = null;
    if (typeof global.SlmService.onStatusChange === 'function') {
      unsubStatus = global.SlmService.onStatusChange(function (evt) {
        if (reqId !== _activeReqId || !evt || _pendingMarkdownBuffer) return;
        var st = evt.state || evt.status;
        if (st === 'loading' && previewEl) {
          var pct = typeof evt.progress === 'number' ? (' ' + Math.round(evt.progress) + '%') : '';
          previewEl.innerHTML = '<p class="pt-ai-empty">' + _esc(_t('slmStatusWarmingUp', 'Warming up AI model…') + pct) + '</p>';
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
      if (!finalText) finalText = _buildPtFallbackWithOpts(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = finalText;
      _syncPreviewFromMarkdown(finalText);
    } catch (err) {
      if (reqId !== _activeReqId) return;
      var fb = _buildPtFallbackWithOpts(payload, lang, effectiveOpts);
      _pendingMarkdownBuffer = fb;
      _syncPreviewFromMarkdown(fb);
      _setModalModeBadge(_t('ptAiReportModeInstant', 'Instant Summary'), false);
      if (err && !/abort/i.test(String(err.message || err))) {
        _notifyToast(_t('ptAiReportFallbackNotice', 'AI generation failed; loaded instant summary instead.'), true);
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

  function _mountPtOptions() {
    var optEl = document.getElementById('pt-ai-report-options');
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.mount === 'function') {
      global.AiReportOptions.mount(optEl, {
        toolKey: 'participationTracker',
        focusOptions: _PT_FOCUS_OPTIONS,
        onGenerate: function (focusIds) {
          _runGeneration(false, { focusIds: focusIds });
        },
        onAskQuestion: function (questionText, focusIds) {
          _runGeneration(false, { focusIds: focusIds, customQuestion: questionText });
        }
      });
    }
  }

  function openPtAiReportModal() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiParticipationTracker')) return;
    if (typeof currentGroupId === 'undefined' || !currentGroupId) {
      _notifyToast(_t('ptAiReportNoGroup', 'Select a group first to generate an AI report.'), true);
      return;
    }
    _activeScope = (typeof currentStudentName !== 'undefined' && currentStudentName) ? _activeScope : 'group';
    _lastGenOpts = null;
    _syncScopeButtons();
    _setViewMode('preview');
    _mountPtOptions();

    var titleEl = document.getElementById('pt-ai-report-title');
    if (titleEl) {
      var gName = typeof groupDisplayName === 'function' ? groupDisplayName(currentGroupId) : currentGroupId;
      titleEl.textContent = _t('ptAiReportTitle', 'AI Participation Report') + ' — ' + gName;
    }

    var overlay = document.getElementById('pt-ai-report-overlay');
    if (overlay) overlay.classList.add('active');
    _pendingMarkdownBuffer = '';
    var editorEl = document.getElementById('pt-ai-report-editor');
    var previewEl = document.getElementById('pt-ai-report-preview');
    if (editorEl) editorEl.value = '';
    if (previewEl) {
      previewEl.innerHTML = '<p class="pt-ai-empty">' + _esc(_t('aiOptReadyPrompt', 'Select focus areas above or ask a custom question, then click Generate.')) + '</p>';
    }
    _setGeneratingUi(false);
    _setModalModeBadge(_t('gsAiReportModeReady', 'Ready'), false);
  }

  function closePtAiReportModal() {
    if (_isGenerating && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
    }
    _activeReqId++;
    _setGeneratingUi(false);
    var overlay = document.getElementById('pt-ai-report-overlay');
    if (overlay) overlay.classList.remove('active');
  }

  function _buildSafeFilename(ext) {
    var gName = (typeof currentGroupId !== 'undefined' && currentGroupId && typeof groupDisplayName === 'function')
      ? groupDisplayName(currentGroupId)
      : 'participation';
    var suffix = (_activeScope === 'student' && typeof currentStudentName !== 'undefined' && currentStudentName)
      ? ('-' + currentStudentName)
      : '';
    var raw = (gName + suffix + '-ai-report').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return (raw || 'participation-ai-report') + '.' + ext;
  }

  function buildPtSemanticReportHtml(md, titleText) {
    if (global.AiReportHelpers && typeof global.AiReportHelpers.buildSemanticReportHtml === 'function') {
      return global.AiReportHelpers.buildSemanticReportHtml(md, titleText || 'AI Participation Report', _getReportLang());
    }
    var bodyHtml = _renderMarkdownToHtml(md);
    return '<!DOCTYPE html>\n<html lang="' + _esc(_getReportLang()) + '">\n<head>\n' +
      '  <meta charset="UTF-8" />\n' +
      '  <title>' + _esc(titleText || 'AI Participation Report') + '</title>\n' +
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

  async function exportPtAiReportMarkdown() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('md');
    if (global.saveExportWithDestination) {
      await global.saveExportWithDestination({
        filename: filename,
        content: md,
        encoding: 'utf8',
        toolKey: 'participationTracker',
        mimeType: 'text/markdown;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: 'Markdown Files', extensions: ['md'] }, { name: 'All Files', extensions: ['*'] }]
      });
      return;
    }
    if (typeof downloadFile === 'function') {
      await downloadFile(filename, md, 'text/markdown;charset=utf-8');
    }
  }

  async function exportPtAiReportHtml() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('html');
    var titleEl = document.getElementById('pt-ai-report-title');
    var html = buildPtSemanticReportHtml(md, titleEl ? titleEl.textContent : 'AI Participation Report');
    if (global.saveExportWithDestination) {
      await global.saveExportWithDestination({
        filename: filename,
        content: html,
        encoding: 'utf8',
        toolKey: 'participationTracker',
        mimeType: 'text/html;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: 'HTML Files', extensions: ['html'] }, { name: 'All Files', extensions: ['*'] }]
      });
      return;
    }
    if (typeof downloadFile === 'function') {
      await downloadFile(filename, html, 'text/html;charset=utf-8');
    }
  }

  async function exportPtAiReportPdf() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    var filename = _buildSafeFilename('pdf');
    var titleEl = document.getElementById('pt-ai-report-title');
    var html = buildPtSemanticReportHtml(md, titleEl ? titleEl.textContent : 'AI Participation Report');
    if (typeof openPtPdfExportModal === 'function' && global.Desktop && Desktop.isElectron() && typeof Desktop.printPdf === 'function') {
      var destination = await openPtPdfExportModal();
      if (!destination) return;
      var pdfReq = {
        html: html,
        landscape: false,
        pdfOptions: { pageSize: 'A4', landscape: false }
      };
      var ptTarget = global.cmtResolveExportTarget ? global.cmtResolveExportTarget(destination) : (destination === 'to-print' ? 'toPrint' : null);
      if (ptTarget) {
        pdfReq.target = ptTarget;
        pdfReq.filename = filename;
      } else {
        pdfReq.defaultName = filename;
      }
      var result = await Desktop.printPdf(pdfReq);
      if (result && result.ok) {
        if (global.showExportSuccessPopup && result.path) {
          global.showExportSuccessPopup(result.path, result.name || filename);
        } else {
          _notifyToast(_t('ptAiReportPdfSavedToast', 'PDF saved.'), false);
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

  async function copyPtAiReportMarkdown() {
    var md = _getCurrentMarkdown().trim();
    if (!md) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(md);
        _notifyToast(_t('ptAiReportCopiedToast', 'Report copied to clipboard.'), false);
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
    var marker = document.getElementById('pt-ai-nav-marker');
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
        toolId: 'participation-tracker',
        popoverId: 'pt-ai-popover',
        resolveContext: function () {
          var effectiveScope = (typeof currentStudentName !== 'undefined' && currentStudentName) ? 'student' : _activeScope;
          var payload = collectPtAiReportPayload(effectiveScope);
          if (!payload) return { pills: [], primaryWords: [], textContext: '', hasContext: false };
          return {
            pills: [{ label: payload.groupName + (payload.studentName ? (' — ' + payload.studentName) : ''), isNote: true }],
            primaryWords: [],
            textContext: JSON.stringify(payload),
            hasContext: true
          };
        }
      });
    }
    return _aiPopover;
  }

  function initPtAiReport() {
    var marker = document.getElementById('pt-ai-nav-marker');
    if (marker && !marker.dataset.ptAiBound) {
      marker.dataset.ptAiBound = '1';
      marker.addEventListener('click', function () {
        if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiParticipationTracker')) return;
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

      if (!marker.dataset.ptAiSubBound && typeof global.SlmService.onStatusChange === 'function') {
        marker.dataset.ptAiSubBound = '1';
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
      if (el && !el.dataset.ptAiBound) {
        el.dataset.ptAiBound = '1';
        el.addEventListener('click', fn);
      }
    };

    bind('ptAiReportBtn', openPtAiReportModal);
    bind('pt-ai-report-close', closePtAiReportModal);
    bind('pt-ai-report-close-footer', closePtAiReportModal);
    bind('pt-ai-report-regen', function () {
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(false, _lastGenOpts);
    });
    bind('pt-ai-report-template', function () {
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(true, _lastGenOpts);
    });
    bind('pt-ai-report-stop', function () {
      if (global.SlmService && typeof global.SlmService.abort === 'function') {
        try { global.SlmService.abort(); } catch (_) {}
      }
      _activeReqId++;
      _setGeneratingUi(false);
    });
    bind('pt-ai-report-copy', copyPtAiReportMarkdown);
    bind('pt-ai-report-export-md', exportPtAiReportMarkdown);
    bind('pt-ai-report-export-html', exportPtAiReportHtml);
    bind('pt-ai-report-export-pdf', exportPtAiReportPdf);
    bind('pt-ai-report-tab-preview', function () { _setViewMode('preview'); });
    bind('pt-ai-report-tab-edit', function () { _setViewMode('edit'); });
    bind('pt-ai-report-scope-group', function () {
      if (_activeScope === 'group') return;
      _activeScope = 'group';
      _syncScopeButtons();
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(false, _lastGenOpts);
    });
    bind('pt-ai-report-scope-student', function () {
      if (_activeScope === 'student' || !currentStudentName) return;
      _activeScope = 'student';
      _syncScopeButtons();
      if (_lastGenOpts && _lastGenOpts.customQuestion) _lastGenOpts = Object.assign({}, _lastGenOpts, { customQuestion: '' });
      _runGeneration(false, _lastGenOpts);
    });

    var overlay = document.getElementById('pt-ai-report-overlay');
    if (overlay && !overlay.dataset.ptAiBound) {
      overlay.dataset.ptAiBound = '1';
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closePtAiReportModal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && overlay.classList.contains('active')) {
          closePtAiReportModal();
        }
      });
    }
  }

  global.openPtAiReportModal = openPtAiReportModal;
  global.closePtAiReportModal = closePtAiReportModal;
  global.initPtAiReport = initPtAiReport;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPtAiReport);
  } else {
    initPtAiReport();
  }
})(typeof window !== 'undefined' ? window : this);
