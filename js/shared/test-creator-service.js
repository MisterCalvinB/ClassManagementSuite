/**
 * Test Creator Service — Class Management Tools (CMT)
 *
 * Provides data modeling, exercise builders, points calculation, Group A/B variant generation,
 * student variant assignment (alternating, seating plan, manual matrix),
 * exercise database auto-saving, Grade Sheet evaluation serialization,
 * Competence Portfolio syncing, and multi-format exporters (HTML, Markdown, DOCX, Print/PDF).
 */

(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TestCreatorService = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TestCreatorService = {};

  // ── 0. i18n Resolution Helpers ─────────────────────────────────────────────
  function _currentLang(options) {
    if (options && typeof options.lang === 'string' && options.lang.trim()) {
      return options.lang.trim().toLowerCase();
    }
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.getCurrentLanguage === 'function') {
      try {
        var lang = window.i18n.getCurrentLanguage();
        if (lang) return String(lang).toLowerCase();
      } catch (_) {}
    }
    return 'en';
  }

  function _t(key, fallback, lang) {
    var targetLang = (lang && typeof lang === 'string') ? lang.toLowerCase() : _currentLang();
    if (typeof window !== 'undefined') {
      var dict = (window.i18n && window.i18n.STRINGS) || window.I18N;
      if (dict) {
        if (dict[targetLang] && dict[targetLang][key] !== undefined) {
          return dict[targetLang][key];
        }
        if (dict.en && dict.en[key] !== undefined) {
          return dict.en[key];
        }
      }
      if (window.i18n && typeof window.i18n.t === 'function') {
        try {
          var res = window.i18n.t(key, (typeof fallback === 'string' ? fallback : undefined), targetLang);
          if (res && res !== key) return res;
        } catch (_) {}
      }
    }
    return (typeof fallback === 'string') ? fallback : key;
  }

  function _tFmt(key, fallbackOrParams, langOrArg0) {
    var fallback = null;
    var params = {};
    var lang = null;
    var positionalArgs = [];

    if (fallbackOrParams && typeof fallbackOrParams === 'object' && !Array.isArray(fallbackOrParams)) {
      params = Object.assign({}, fallbackOrParams);
      lang = (typeof langOrArg0 === 'string') ? langOrArg0 : null;
    } else {
      fallback = (typeof fallbackOrParams === 'string') ? fallbackOrParams : null;
      lang = (typeof langOrArg0 === 'string') ? langOrArg0 : null;
      positionalArgs = Array.prototype.slice.call(arguments, 3);
    }

    var str = _t(key, fallback, lang);
    if (!str && str !== '') str = fallback != null ? fallback : key;
    if (typeof str !== 'string') str = String(str);

    // Replace named parameter tokens from params object
    Object.keys(params).forEach(function (k) {
      var val = (params[k] !== undefined && params[k] !== null) ? params[k] : '';
      if (val === '' && k === 'title') {
        str = str.replace(new RegExp('\\s*:\\s*\\{' + k + '\\}', 'g'), '');
      }
      str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), val);
    });

    // Replace positional arguments {0}, {1}, etc. or named objects passed as positional args
    if (positionalArgs.length) {
      positionalArgs.forEach(function (arg, idx) {
        if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
          Object.keys(arg).forEach(function (k) {
            var v = (arg[k] !== undefined && arg[k] !== null) ? arg[k] : '';
            if (v === '' && k === 'title') {
              str = str.replace(new RegExp('\\s*:\\s*\\{' + k + '\\}', 'g'), '');
            }
            str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), v);
          });
        } else {
          var val = (arg !== undefined && arg !== null) ? arg : '';
          str = str.replace(new RegExp('\\{' + idx + '\\}', 'g'), val);
        }
      });
      if (positionalArgs.length === 1 && (typeof positionalArgs[0] !== 'object' || positionalArgs[0] === null)) {
        var singleVal = (positionalArgs[0] !== undefined && positionalArgs[0] !== null) ? positionalArgs[0] : '';
        str = str.replace(/\{(variant|total|pts|count|min|scale|n|num)\}/g, singleVal);
      } else if (positionalArgs.length === 2 && typeof positionalArgs[0] !== 'object' && typeof positionalArgs[1] !== 'object') {
        str = str.replace(/\{num\}/g, positionalArgs[0] !== undefined ? positionalArgs[0] : '')
                 .replace(/\{title\}/g, positionalArgs[1] !== undefined ? positionalArgs[1] : '');
      }
    }

    return str;
  }

  var DEFAULT_LABEL_LOOKUP = {
    studentName: {
      key: 'tcHdrStudentNameLabel',
      defaults: ['student name:', 'nom de l\'élève :', 'nom de l’élève :', 'nom & prénom :', 'name des schülers:', 'nome dello studente:', 'student name', 'nom']
    },
    class: {
      key: 'tcHdrClassLabel',
      defaults: ['class / group:', 'classe / groupe :', 'classe:', 'klasse / gruppe:', 'classe / gruppo:', 'class:', 'group:']
    },
    date: {
      key: 'tcHdrDateLabel',
      defaults: ['date:', 'datum:', 'data:']
    },
    teacher: {
      key: 'tcHdrTeacherLabel',
      defaults: ['teacher:', 'enseignant :', 'enseignant(e) :', 'lehrer:', 'insegnante:']
    },
    duration: {
      key: 'tcHdrDurationLabel',
      defaults: ['duration:', 'durée :', 'dauer:', 'durata:']
    },
    materials: {
      key: 'tcHdrMaterialsLabel',
      defaults: ['materials allowed:', 'materials:', 'matériel autorisé :', 'matériel :', 'erlaubte materialien:', 'materiali ammessi:']
    },
    scope: {
      key: 'tcHdrScopeLabel',
      defaults: ['scope / topic:', 'programme / thème :', 'thema / stoff:', 'argomento / tema:']
    },
    points: {
      key: 'tcHdrPointsLabel',
      defaults: ['total points:', 'total des points :', 'gesamtpunkte:', 'punti totali:']
    },
    gradingScale: {
      key: 'tcHdrGradingScaleLabel',
      defaults: ['grading scale & score conversion:', 'grading scale:', 'barème de notation & conversion :', 'barème de notation :', 'notenskala & punkteumrechnung:', 'scala di valutazione & conversione punteggi:']
    },
    competences: {
      key: 'tcHdrCompetencesLabel',
      defaults: ['competences & curriculum objectives:', 'competences:', 'compétences & objectifs visés :', 'compétences :', 'kompetenzen & lehrplanziele:', 'competenze & obiettivi del curriculum:']
    },
    criteria: {
      key: 'tcHdrCriteriaLabel',
      defaults: ['assessment criteria & evaluation rubric:', 'criteria:', 'critères d\'évaluation & grille :', 'critères d’évaluation & grille :', 'bewertungskriterien & rubrik:', 'criteri di valutazione & rubrica:']
    }
  };

  function resolveHeaderLabel(test, elemKey, options) {
    var lang = _currentLang(options);
    var cfg = (test && test.headerConfig) || {};
    var propName = elemKey + 'Label';
    var userVal = cfg[propName];

    var meta = DEFAULT_LABEL_LOOKUP[elemKey];
    if (!meta) {
      return (userVal != null && String(userVal).trim() !== '') ? userVal : '';
    }

    var defaultTranslated = _t(meta.key, null, lang);

    if (userVal == null || String(userVal).trim() === '') {
      return defaultTranslated || (TestCreatorService.DEFAULT_HEADER_CONFIG[propName] || '');
    }

    var trimmed = String(userVal).trim().toLowerCase();
    var isDefault = meta.defaults.some(function (d) {
      return trimmed === d || trimmed === d.replace(':', '').trim();
    });

    if (isDefault) {
      return defaultTranslated || userVal;
    }
    return userVal;
  }

  var DEFAULT_INSTRUCTIONS = [
    'answer all questions clearly. write legibly and respect time constraints.',
    'répondez clairement à toutes les questions. écrivez lisiblement et respectez le temps alloué.',
    'beantworten sie alle fragen deutlich. schreiben sie leserlich und halten sie die zeitvorgaben ein.',
    'rispondi chiaramente a tutte le domande. scrivi in modo leggibile e rispetta i limiti di tempo.'
  ];

  function resolveInstructionsText(test, options) {
    var lang = _currentLang(options);
    var cfg = (test && test.headerConfig) || {};
    var val = cfg.instructionsText;
    if (val == null || String(val).trim() === '') {
      return _t('tcHdrInstructionsDefault', 'Answer all questions clearly. Write legibly and respect time constraints.', lang);
    }
    var trimmed = String(val).trim().toLowerCase();
    var isDefault = DEFAULT_INSTRUCTIONS.some(function (d) { return trimmed === d; });
    if (isDefault) {
      return _t('tcHdrInstructionsDefault', val, lang);
    }
    return val;
  }

  var MATERIAL_I18N_MAP = {
    'pen & pencil only': 'tcMatPenPencilOnly',
    'bilingual dictionary allowed': 'tcMatBilingualDictAllowed',
    'monolingual dictionary allowed': 'tcMatMonolingualDictAllowed',
    'scientific calculator allowed': 'tcMatScientificCalcAllowed',
    'basic calculator allowed': 'tcMatBasicCalcAllowed',
    'formula sheet provided': 'tcMatFormulaSheetProvided',
    'open book / course notes': 'tcMatOpenBookNotes',
    'rough paper / draft provided': 'tcMatRoughPaperProvided',
    'no electronic devices allowed': 'tcMatNoElectronicsAllowed'
  };

  function resolveMaterialText(mat, options) {
    if (!mat) return '';
    var lang = _currentLang(options);
    var key = MATERIAL_I18N_MAP[String(mat).trim().toLowerCase()];
    if (key) {
      return _t(key, mat, lang);
    }
    return mat;
  }

  var SCALE_I18N_MAP = {
    'pts_20': 'tcScaleFrench20',
    'pts_100': 'tcScalePercentage100',
    'pts_6': 'tcScaleSwissGerman6',
    'letter_af': 'tcScaleLetterAF',
    'pts_total': 'tcScaleExactPointsTotal',
    'auto': 'tcAutoScaleOption'
  };

  function resolveScaleName(scale, options) {
    if (!scale) return '';
    var lang = _currentLang(options);
    var id = (typeof scale === 'object') ? (scale.id || scale.key) : String(scale);
    if (id && SCALE_I18N_MAP[id]) {
      return _t(SCALE_I18N_MAP[id], (scale && (scale.name || scale.label)) || id, lang);
    }
    var rawName = String((scale && (scale.name || scale.label)) || scale || '').trim().toLowerCase();
    for (var sid in SCALE_I18N_MAP) {
      var d = TestCreatorService.DEFAULT_SCALES.find(function (s) { return s.id === sid; });
      if (d && (rawName === d.name.toLowerCase() || rawName === d.label.toLowerCase())) {
        return _t(SCALE_I18N_MAP[sid], (scale && (scale.name || scale.label)) || d.name, lang);
      }
    }
    return (scale && (scale.name || scale.label)) || String(scale);
  }

  function sanitizeFilename(rawName, fallback) {
    var str = String(rawName || fallback || 'Exam').trim();
    // Remove illegal filesystem characters on Windows and POSIX: \ / : * ? " < > | and control characters
    str = str.replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g, '');
    // Normalize whitespace to underscores, collapse consecutive underscores, and trim leading/trailing underscores and dots
    str = str.replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^[\._]+|[\._]+$/g, '');
    return str || fallback || 'Exam';
  }

  TestCreatorService._currentLang = _currentLang;
  TestCreatorService._t = _t;
  TestCreatorService._tFmt = _tFmt;
  TestCreatorService.sanitizeFilename = sanitizeFilename;
  TestCreatorService.resolveHeaderLabel = resolveHeaderLabel;
  TestCreatorService.resolveInstructionsText = resolveInstructionsText;
  TestCreatorService.resolveMaterialText = resolveMaterialText;
  TestCreatorService.resolveScaleName = resolveScaleName;

  // ── 1. Default Subjects & Options ──────────────────────────────────────────
  TestCreatorService.DEFAULT_SUBJECTS = [
    { id: 'English', name: 'English', icon: 'book.svg', color: '#2563eb' },
    { id: 'French', name: 'French', icon: 'french.svg', color: '#7c3aed' },
    { id: 'Science', name: 'Science', icon: 'lightbulb.svg', color: '#d97706' },
    { id: 'Mathematics', name: 'Mathematics', icon: 'table.svg', color: '#059669' },
    { id: 'History', name: 'History', icon: 'flag.svg', color: '#dc2626' },
    { id: 'Geography', name: 'Geography', icon: 'flag.svg', color: '#0891b2' },
    { id: 'Art', name: 'Art', icon: 'award.svg', color: '#e11d48' },
    { id: 'Music', name: 'Music', icon: 'award.svg', color: '#9333ea' },
    { id: 'Physical Education', name: 'Physical Education', icon: 'award.svg', color: '#16a34a' },
    { id: 'Spanish', name: 'Spanish', icon: 'flag.svg', color: '#ea580c' },
    { id: 'German', name: 'German', icon: 'flag.svg', color: '#b45309' }
  ];

  TestCreatorService.DEFAULT_MATERIALS = [
    'Pen & Pencil only',
    'Bilingual Dictionary allowed',
    'Monolingual Dictionary allowed',
    'Scientific Calculator allowed',
    'Basic Calculator allowed',
    'Formula Sheet provided',
    'Open Book / Course Notes',
    'Rough Paper / Draft provided',
    'No electronic devices allowed'
  ];

  TestCreatorService.DEFAULT_SCALES = [
    { id: 'pts_20', key: 'pts_20', name: 'French Scale (0 to 20)', label: 'French Scale (0 to 20)', max: 20 },
    { id: 'pts_100', key: 'pts_100', name: 'Percentage (0 to 100%)', label: 'Percentage (0 to 100%)', max: 100 },
    { id: 'pts_6', key: 'pts_6', name: 'Swiss / German Scale (1 to 6)', label: 'Swiss / German Scale (1 to 6)', max: 6 },
    { id: 'letter_af', key: 'letter_af', name: 'Letter Grades (A+ to F)', label: 'Letter Grades (A+ to F)', max: 100 },
    { id: 'pts_total', key: 'pts_total', name: 'Exact Points Total', label: 'Exact Points Total', max: 0 }
  ];

  // ── 2. Supported Exercise Types ───────────────────────────────────────────
  TestCreatorService.EXERCISE_TYPES = [
    { id: 'cloze', name: 'Cloze / Gap Fill', icon: 'gapfill.svg', desc: 'Fill in the missing words or phrases' },
    { id: 'mcq', name: 'Multiple Choice (MCQ)', icon: 'quiz.svg', desc: 'Single or multiple correct answers' },
    { id: 'open_question', name: 'Open Question', icon: 'file-text.svg', desc: 'Short or long answer with lines or grid' },
    { id: 'composition', name: 'Composition / Essay', icon: 'document-editor.svg', desc: 'Writing prompt with word count & rubric' },
    { id: 'matching', name: 'Matching / Pairing', icon: 'merge.svg', desc: 'Connect Column A items to Column B' },
    { id: 'transformation', name: 'Sentence Transformation', icon: 'refresh.svg', desc: 'Rewrite sentence using a clue keyword' },
    { id: 'translation', name: 'Translation', icon: 'book.svg', desc: 'Translate sentences or short texts' },
    { id: 'picture_description', name: 'Picture Description', icon: 'board.svg', desc: 'Analyze or describe an embedded image' },
    { id: 'table_completion', name: 'Table Completion', icon: 'table.svg', desc: 'Interactive grid with fillable blank cells' },
    { id: 'odd_one_out', name: 'Odd One Out', icon: 'clear.svg', desc: 'Identify the intruder and justify choice' },
    { id: 'reading_comprehension', name: 'Reading Comprehension', icon: 'book.svg', desc: 'Source passage followed by sub-questions' },
    { id: 'section_competences', name: 'Competences Block', icon: 'award.svg', desc: 'Curriculum objectives & competence table block', isSection: true },
    { id: 'section_criteria', name: 'Criteria Rubric Block', icon: 'check-circle.svg', desc: 'Assessment criteria & evaluation rubric block', isSection: true },
    { id: 'section_grading_scale', name: 'Grading Scale Block', icon: 'table.svg', desc: 'Score conversion & grade threshold table block', isSection: true },
    { id: 'section_header', name: 'Header Block', icon: 'layout.svg', desc: 'Saved exam header & materials configuration', isSection: true },
    { id: 'section_custom', name: 'Custom Block', icon: 'document-editor.svg', desc: 'Custom HTML or WYSIWYG rich text block', isSection: true },
    { id: 'section_lines', name: 'Line Block', icon: 'align-left.svg', desc: 'Customizable writing lines block', isSection: true },
    { id: 'section_checklist', name: 'Checklist', icon: 'check.svg', desc: 'Student proofreading or task checklist block', isSection: true },
    { id: 'section_pdf', name: 'PDF Document', icon: 'file-text.svg', desc: 'External PDF document or reading passage', isSection: true }
  ];

  // ── 2b. Default Header Configuration & Typography ─────────────────────────
  TestCreatorService.DEFAULT_HEADER_CONFIG = {
    // Visibility
    showTitle: true,
    showSubtitle: false,
    subtitleText: '',
    showStudentName: true,
    showClass: true,
    showDate: true,
    showTeacher: true,
    showDuration: true,
    showMaterials: true,
    showScope: true,
    showTotalPoints: true,
    showVariantBadge: true,
    showGradingScale: false,
    gradingScaleLabel: 'Grading Scale & Score Conversion:',
    gradingScaleStyle: { bold: true, italic: false, displayMode: 'table', background: 'default', padding: 'standard', border: 'solid', showGradeCol: true, showThresholdCol: true, showPointsCol: true, showNotesCol: true }, // 'table' | 'inline' | 'compact' | 'inline_grades'
    showCompetences: false,
    showCompetenceDescriptions: true,
    competencesLabel: 'Competences & Curriculum Objectives:',
    competencesStyle: {
      bold: true,
      italic: false,
      underline: false,
      displayMode: 'table', // 'table' | 'compact' | 'badges' | 'list' | 'inline'
      background: 'default',
      padding: 'standard',
      border: 'solid',
      showCodeCol: true,
      showTitleCol: true,
      showDescriptions: true,
      showLevelCol: true,
      showScoreCol: false,
      showCommentsCol: false,
      separatePage: false,
      pageOrientation: 'portrait'
    },
    showCriteria: false,
    showCriteriaDescriptions: true,
    criteriaLabel: 'Assessment Criteria & Evaluation Rubric:',
    criteriaStyle: {
      bold: true,
      italic: false,
      underline: false,
      displayMode: 'matrix', // 'matrix' | 'table' | 'compact' | 'badges' | 'list' | 'inline'
      background: 'default',
      padding: 'standard',
      border: 'solid',
      showCriterionCol: true,
      showLevelsCol: true,
      showDescriptions: true,
      showMaxCol: true,
      showScoreCol: true,
      showCommentsCol: true,
      separatePage: false,
      pageOrientation: 'portrait',
      levelSubs: {}
    },
    showInstructions: false,
    instructionsText: 'Answer all questions clearly. Write legibly and respect time constraints.',
    // Custom labels
    studentNameLabel: 'Student Name:',
    classLabel: 'Class / Group:',
    dateLabel: 'Date:',
    teacherLabel: 'Teacher:',
    durationLabel: 'Duration:',
    materialsLabel: 'Materials Allowed:',
    scopeLabel: 'Scope / Topic:',
    pointsLabel: 'Total Points:',
    // Section and metadata ordering
    sectionOrder: ['title', 'subtitle', 'metadata', 'instructions', 'gradingScale', 'competences', 'criteria'],
    metaOrder: ['studentName', 'class', 'date', 'teacher', 'duration', 'materials', 'scope', 'points', 'gradingScale', 'competences', 'criteria'],
    // Formats & typography per element: { bold, italic, underline, uppercase, size, align }
    titleStyle: { bold: true, italic: false, underline: false, uppercase: true, size: '18pt', align: 'left' },
    subtitleStyle: { bold: false, italic: true, underline: false, size: '11pt', align: 'left' },
    studentNameStyle: { bold: true, italic: false, underline: false, lineStyle: 'line' }, // 'line' | 'dotted' | 'box'
    classStyle: { bold: true, italic: false, underline: false },
    dateStyle: { bold: true, italic: false, underline: false },
    teacherStyle: { bold: true, italic: false, underline: false },
    durationStyle: { bold: true, italic: false, underline: false },
    materialsStyle: { bold: true, italic: false, underline: false, displayMode: 'inline' }, // 'inline' | 'badges'
    scopeStyle: { bold: true, italic: false, underline: false },
    pointsStyle: { bold: true, italic: false, underline: false },
    instructionsStyle: { bold: false, italic: true, underline: false, border: 'box' }, // 'box' | 'quote' | 'tint'
    // Header box layout & border
    layout: '3-columns', // '3-columns' | '2-columns' | 'compact' | 'table'
    borderStyle: 'double', // 'double' | 'neobrutalist' | 'solid' | 'dashed' | 'minimal' | 'none'
    backgroundTint: 'ivory', // 'white' | 'ivory' | 'light_gray'
    padding: 'standard' // 'compact' | 'standard' | 'spacious'
  };

  // ── 2b1. Grading Scale Parser & Converter ──────────────────────────────────
  TestCreatorService.parseScaleModelsFileContent = function (content) {
    if (!content || typeof content !== 'string') return null;
    var trimmed = content.trim();
    if (!trimmed) return null;
    try {
      var parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.scales)) return parsed.scales;
        if (Array.isArray(parsed.scaleModels)) return parsed.scaleModels;
        if (Array.isArray(parsed.XLSM_SCALE_MODELS)) return parsed.XLSM_SCALE_MODELS;
        if (Array.isArray(parsed.records)) return parsed.records;
      }
    } catch (_) {}
    try {
      var fn = new Function(content + '\n;try{return typeof XLSM_SCALE_MODELS !== "undefined" ? XLSM_SCALE_MODELS : (typeof customScaleModels !== "undefined" ? customScaleModels : (typeof scales !== "undefined" ? scales : null));}catch(e){return null;}');
      var res = fn();
      if (Array.isArray(res) && res.length) return res;
    } catch (_) {}
    try {
      var firstBracket = trimmed.indexOf('[');
      var lastBracket = trimmed.lastIndexOf(']');
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        var slice = trimmed.slice(firstBracket, lastBracket + 1);
        var fn2 = new Function('return ' + slice + ';');
        var res2 = fn2();
        if (Array.isArray(res2)) return res2;
      }
    } catch (_) {}
    return null;
  };

  TestCreatorService.calculateGradeConversionTable = function (scaleModelOrId, totalTestPoints) {
    var tPts = Number(totalTestPoints) || 0;
    var model = (scaleModelOrId && typeof scaleModelOrId === 'object') ? scaleModelOrId : null;
    var mId = (typeof scaleModelOrId === 'string') ? scaleModelOrId : (model && (model.key || model.id)) || 'pts_20';
    var scaleName = (model && (model.label || model.name)) || mId;

    // Auto scale mode (parity with Grade Sheet via GradeScaleEval)
    if (model && model.mode === 'auto') {
      var autoThresholds = [];
      if (typeof window !== 'undefined' && window.GradeScaleEval && typeof window.GradeScaleEval.getThresholdsForGrading === 'function') {
        autoThresholds = window.GradeScaleEval.getThresholdsForGrading(model, { totalPossible: tPts });
      } else {
        var aMinG = (model.minGrade != null && !isNaN(Number(model.minGrade))) ? Number(model.minGrade) : 1.5;
        var aMaxG = (model.maxGrade != null && !isNaN(Number(model.maxGrade))) ? Number(model.maxGrade) : 6;
        var aStep = (model.interval != null && Number(model.interval) > 0) ? Number(model.interval) : 0.5;
        var aCur = aMaxG;
        var aSpan = aMaxG - aMinG;
        while (aCur >= aMinG - 1e-6) {
          var gRounded = Number(aCur.toFixed(2));
          autoThresholds.push({ grade: gRounded, ratio: aSpan > 0 ? Math.max(0, Math.min(1, (gRounded - aMinG) / aSpan)) : 0 });
          aCur -= aStep;
        }
      }
      var autoRows = [];
      var prStep = (model.pointsRounding && model.pointsRounding !== 'none' && Number(model.pointsRounding) > 0) ? Number(model.pointsRounding) : 0;
      for (var ai = 0; ai < autoThresholds.length; ai++) {
        var ait = autoThresholds[ai];
        var safeRatio = Math.max(0, Math.min(1, ait.ratio || 0));
        var aPct = Math.round(safeRatio * 1000) / 10;
        var rawMinPts = safeRatio * tPts;
        var aMinPts = prStep > 0
          ? Math.round(Math.round(rawMinPts / prStep) * prStep * 10000) / 10000
          : Math.round(rawMinPts * 100) / 100;
        var aMaxPts = tPts;
        var aPtsStr;
        if (ai > 0) {
          var prevA = autoThresholds[ai - 1];
          var prevRawMin = Math.max(0, Math.min(1, prevA.ratio || 0)) * tPts;
          var prevAMinPts = prStep > 0
            ? Math.round(Math.round(prevRawMin / prStep) * prStep * 10000) / 10000
            : Math.round(prevRawMin * 100) / 100;
          if (prStep > 0) {
            aMaxPts = (prevAMinPts > aMinPts) ? Math.round((prevAMinPts - prStep) * 10000) / 10000 : aMinPts;
            if (aMaxPts < aMinPts) aMaxPts = aMinPts;
            aPtsStr = (aMinPts === aMaxPts) ? (aMinPts + ' pts') : (aMinPts + ' – ' + aMaxPts + ' pts');
          } else {
            aMaxPts = prevAMinPts;
            aPtsStr = (prevAMinPts > aMinPts) ? (aMinPts + ' – <' + prevAMinPts + ' pts') : (aMinPts + ' pts');
          }
        } else {
          aPtsStr = (aMinPts === tPts) ? (aMinPts + ' pts') : (aMinPts + ' – ' + tPts + ' pts');
        }
        var aGradeStr = String(ait.grade);
        autoRows.push({
          grade: aGradeStr,
          thresholdPct: aPct,
          pct: aPct,
          thresholdStr: '≥ ' + aPct + '%',
          minPoints: aMinPts,
          maxPoints: aMaxPts,
          pointsStr: aPtsStr,
          color: (model.colors && model.colors[aGradeStr]) || null,
          desc: (model.descriptions && model.descriptions[aGradeStr]) || ''
        });
      }
      return {
        scaleName: model.label || model.name || _t('tcAutoScaleOption', 'Auto Scale', _currentLang()),
        model: model,
        totalPoints: tPts,
        rows: autoRows,
        intervals: autoRows
      };
    }

    // Built-in lookup if model not full object
    if (!model) {
      if (mId === 'pts_6') {
        model = {
          key: 'pts_6',
          label: 'Swiss / German Scale (1 to 6)',
          minGrade: 1,
          maxGrade: 6,
          interval: 0.5,
          thresholds: {
            '6': 90, '5.5': 80, '5': 70, '4.5': 60,
            '4': 50, '3.5': 40, '3': 30, '2.5': 20,
            '2': 10, '1.5': 5, '1': 0
          }
        };
      } else if (mId === 'pts_20') {
        model = {
          key: 'pts_20',
          label: 'French Scale (0 to 20)',
          minGrade: 0,
          maxGrade: 20,
          interval: 1,
          thresholds: {
            '20': 100, '19': 95, '18': 90, '17': 85, '16': 80,
            '15': 75, '14': 70, '13': 65, '12': 60, '11': 55,
            '10': 50, '9': 45, '8': 40, '7': 35, '6': 30,
            '5': 25, '4': 20, '3': 15, '2': 10, '1': 5, '0': 0
          }
        };
      } else if (mId === 'pts_100') {
        model = {
          key: 'pts_100',
          label: 'Percentage (0 to 100%)',
          minGrade: 0,
          maxGrade: 100,
          interval: 10,
          thresholds: {
            '100%': 100, '90%': 90, '80%': 80, '70%': 70, '60%': 60,
            '50%': 50, '40%': 40, '30%': 30, '20%': 20, '10%': 10, '0%': 0
          }
        };
      } else if (mId === 'letter_af') {
        model = {
          key: 'letter_af',
          label: 'Letter Grades (A+ to F)',
          thresholds: {
            'A+': 97, 'A': 93, 'A-': 90,
            'B+': 87, 'B': 83, 'B-': 80,
            'C+': 77, 'C': 73, 'C-': 70,
            'D+': 67, 'D': 63, 'D-': 60,
            'F': 0
          }
        };
      }
    }

    scaleName = (model && (model.label || model.name)) || scaleName;
    var rows = [];

    if (model && model.thresholds) {
      var rawTh = model.thresholds;
      var parsedItems = [];
      if (Array.isArray(rawTh)) {
        rawTh.forEach(function (item) {
          if (!item) return;
          if (typeof item === 'object') {
            var g = item.grade || item.key || item.label || item.name || '';
            var p = (item.pct !== undefined) ? item.pct : ((item.value !== undefined) ? item.value : (item.minPoints !== undefined ? item.minPoints : 0));
            parsedItems.push({
              grade: String(g),
              pct: Number(p) || 0,
              desc: item.desc || item.description || item.notes || ''
            });
          }
        });
      } else if (typeof rawTh === 'object') {
        Object.keys(rawTh).forEach(function (gKey) {
          parsedItems.push({
            grade: gKey,
            pct: Number(rawTh[gKey]) || 0,
            desc: (model.descriptions && model.descriptions[gKey]) || ''
          });
        });
      }

      // Sort descending by threshold percentage
      parsedItems.sort(function (a, b) {
        if (b.pct !== a.pct) return b.pct - a.pct;
        return parseFloat(b.grade) - parseFloat(a.grade);
      });

      for (var i = 0; i < parsedItems.length; i++) {
        var it = parsedItems[i];
        var pct = it.pct;
        var minRequiredPts = Math.round((pct / 100) * tPts * 10) / 10;
        var maxPts = tPts;
        if (i > 0) {
          var prevItem = parsedItems[i - 1];
          var prevMin = Math.round((prevItem.pct / 100) * tPts * 10) / 10;
          maxPts = (prevMin > minRequiredPts) ? Math.round((prevMin - 0.5) * 10) / 10 : minRequiredPts;
          if (maxPts < minRequiredPts) maxPts = minRequiredPts;
        }
        var pointsStr = (minRequiredPts === maxPts) ? (minRequiredPts + ' pts') : (minRequiredPts + ' – ' + maxPts + ' pts');
        var color = (model.colors && model.colors[it.grade]) || null;
        rows.push({
          grade: it.grade,
          thresholdPct: pct,
          pct: pct,
          thresholdStr: '≥ ' + pct + '%',
          minPoints: minRequiredPts,
          maxPoints: maxPts,
          pointsStr: pointsStr,
          color: color,
          desc: it.desc || (model.descriptions && model.descriptions[it.grade]) || (model.description || '')
        });
      }
    } else if (model && (model.maxGrade !== undefined || model.max !== undefined)) {
      var minG = Number((model.minGrade !== undefined) ? model.minGrade : (model.min || 0));
      var maxG = Number((model.maxGrade !== undefined) ? model.maxGrade : (model.max || 20));
      var step = Number(model.interval || model.step || 1);
      if (step <= 0) step = 1;
      var currentG = maxG;
      while (currentG >= minG - 0.001) {
        var pctVal = (maxG > minG) ? Math.round(((currentG - minG) / (maxG - minG)) * 100) : 100;
        var reqPts = Math.round((pctVal / 100) * tPts * 10) / 10;
        var gDisplay = String(Math.round(currentG * 100) / 100);
        rows.push({
          grade: gDisplay,
          thresholdPct: pctVal,
          pct: pctVal,
          thresholdStr: '≥ ' + pctVal + '%',
          minPoints: reqPts,
          maxPoints: tPts,
          pointsStr: reqPts + ' pts',
          color: (model.colors && model.colors[gDisplay]) || null,
          desc: ''
        });
        currentG = Math.round((currentG - step) * 100) / 100;
      }
    }

    return {
      scaleName: scaleName,
      model: model,
      totalPoints: tPts,
      rows: rows,
      intervals: rows
    };
  };

  TestCreatorService.buildInlineGradeItems = function (tableData, totalPts, isHtml, colOpts) {
    if (!tableData || !tableData.rows || !tableData.rows.length) return [];
    var tPts = Number(totalPts) || 0;
    var cols = colOpts || {};
    var showGrade = cols.showGradeCol !== false;
    var showThreshold = cols.showThresholdCol !== false;
    var showPoints = cols.showPointsCol !== false;
    var showNotes = !!cols.showNotesCol;
    if (!showGrade && !showThreshold && !showPoints && !showNotes) {
      showGrade = true;
      showPoints = true;
    }

    return tableData.rows.map(function (row) {
      var g = String(row.grade !== undefined && row.grade !== null ? row.grade : '');
      var pts = (row.minPoints !== undefined) ? row.minPoints : (row.points !== undefined ? row.points : (parseFloat(row.pointsStr) || 0));
      var ptsNum = Math.round(Number(pts) * 10) / 10;

      var pctVal = (row.pct !== undefined && row.pct !== null) ? row.pct : ((row.thresholdPct !== undefined && row.thresholdPct !== null) ? row.thresholdPct : null);
      var pctNum;
      if (pctVal !== null && pctVal !== undefined) {
        pctNum = Math.round(Number(pctVal) * 10) / 10;
      } else if (tPts > 0) {
        pctNum = Math.round((ptsNum / tPts) * 1000) / 10;
      } else {
        pctNum = 0;
      }
      var pctStr = pctNum + '%';

      if (isHtml) {
        var colorBorder = (row.color && showGrade) ? ' style="border-left: 3px solid ' + row.color + '; padding-left: 4px;"' : '';
        var parts = [];
        if (showGrade) parts.push('<strong class="scale-inline-grade">' + escapeHtml(g) + '</strong>');
        if (showPoints) parts.push((showGrade ? '= ' : '') + ptsNum + (showGrade ? '' : ' pts'));
        if (showThreshold) parts.push('<span class="scale-inline-pct">(' + pctStr + ')</span>');
        if (showNotes && row.desc) parts.push('<span class="scale-inline-desc">[' + escapeHtml(row.desc) + ']</span>');
        return '<span class="grading-scale-inline-item"' + colorBorder + '>' + parts.join(' ') + '</span>';
      } else {
        var parts = [];
        if (showGrade) parts.push(g);
        if (showPoints) parts.push((showGrade ? '= ' : '') + ptsNum + (showGrade ? '' : ' pts'));
        if (showThreshold) parts.push('(' + pctStr + ')');
        if (showNotes && row.desc) parts.push('[' + row.desc + ']');
        return parts.join(' ');
      }
    });
  };

  TestCreatorService.formatInlineGradesString = function (test, options) {
    if (!test) return '';
    var opts = options || {};
    var totalPts = (opts.totalPoints !== undefined) ? opts.totalPoints : TestCreatorService.calculateTotalTestPoints(test);
    var scaleModel = test.scaleModel || null;
    var scaleModelId = test.scaleModelId || 'pts_20';
    var tableData = TestCreatorService.calculateGradeConversionTable(scaleModel || scaleModelId, totalPts);
    var isHtml = !!opts.html;
    var items = TestCreatorService.buildInlineGradeItems(tableData, totalPts, isHtml, {
      showGradeCol: opts.showGradeCol,
      showThresholdCol: opts.showThresholdCol,
      showPointsCol: opts.showPointsCol,
      showNotesCol: opts.showNotesCol
    });
    if (!items.length) {
      var sName = (scaleModel && (scaleModel.label || scaleModel.name)) || scaleModelId;
      return isHtml ? escapeHtml(sName) : sName;
    }
    var sep = isHtml ? '<span class="grading-scale-inline-sep"> · </span>' : ' · ';
    return items.join(sep);
  };

  // ── 2b2. Universal Multi-Unit Dimension Parser ────────────────────────────
  TestCreatorService.parseUnitValue = function (val, defaultUnit) {
    var defUnit = defaultUnit || 'px';
    if (val === undefined || val === null || val === '') {
      return { value: '', unit: defUnit, css: '' };
    }
    if (typeof val === 'number') {
      return { value: val, unit: defUnit, css: val + defUnit };
    }
    var s = String(val).trim();
    if (!s) return { value: '', unit: defUnit, css: '' };
    var m = s.match(/^([+-]?(?:\d*\.)?\d+)\s*(px|pt|cm|mm|em|rem|in|%)?$/i);
    if (m) {
      var num = parseFloat(m[1]);
      var u = m[2] ? m[2].toLowerCase() : defUnit;
      return { value: num, unit: u, css: num + u };
    }
    return { value: parseFloat(s) || 0, unit: defUnit, css: s };
  };

  TestCreatorService.ensureHeaderConfig = function (test) {
    if (!test) return JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_HEADER_CONFIG));
    if (!test.headerConfig || typeof test.headerConfig !== 'object') {
      test.headerConfig = {};
    }
    var hc = test.headerConfig;
    var d = TestCreatorService.DEFAULT_HEADER_CONFIG;
    for (var k in d) {
      if (d.hasOwnProperty(k)) {
        if (hc[k] === undefined) {
          if (Array.isArray(d[k])) {
            hc[k] = d[k].slice();
          } else if (typeof d[k] === 'object' && d[k] !== null) {
            hc[k] = Object.assign({}, d[k]);
          } else {
            hc[k] = d[k];
          }
        } else if (Array.isArray(d[k])) {
          if (!Array.isArray(hc[k])) {
            hc[k] = d[k].slice();
          } else {
            d[k].forEach(function (item) {
              if (hc[k].indexOf(item) === -1) hc[k].push(item);
            });
          }
        } else if (typeof d[k] === 'object' && d[k] !== null) {
          hc[k] = Object.assign({}, d[k], hc[k]);
        }
      }
    }
    return hc;
  };

  TestCreatorService.DEFAULT_LINE_NUMBERING = {
    format: 'decimal',   // 'decimal' | 'period' | 'parenthesis' | 'parentheses' | 'prefix_l' | 'prefix_line' | 'roman_lower' | 'roman_upper' | 'alpha_lower' | 'alpha_upper'
    size: '8pt',
    color: '#64748b',
    distance: '8px',
    weight: '700',
    italic: false,
    align: 'right',
    startAt: 1,
    interval: 1
  };

  // ── 2b3. Page Margins & Export Style Defaults ──────────────────────────────
  TestCreatorService.DEFAULT_EXPORT_STYLE = {
    theme: 'academic',
    fontSize: '11pt',
    lineHeight: 1.5,
    padding: '14px',
    numberedLines: false,
    lineNumbering: {
      format: 'decimal',
      size: '8pt',
      color: '#64748b',
      distance: '8px',
      weight: '700',
      italic: false,
      align: 'right',
      startAt: 1,
      interval: 1
    },
    margins: {
      preset: 'normal',
      top: 15,
      right: 15,
      bottom: 15,
      left: 15,
      unit: 'mm'
    }
  };

  TestCreatorService.formatLineNumber = function (num, format) {
    var n = Number(num) || 1;
    switch (format) {
      case 'period':
        return n + '.';
      case 'parenthesis':
        return n + ')';
      case 'parentheses':
        return '(' + n + ')';
      case 'prefix_l':
        return 'L' + n;
      case 'prefix_line':
        return _t('tcLinePrefix', 'Line') + ' ' + n;
      case 'roman_lower':
        return TestCreatorService.toRoman(n).toLowerCase();
      case 'roman_upper':
        return TestCreatorService.toRoman(n).toUpperCase();
      case 'alpha_lower':
        return TestCreatorService.toAlpha(n).toLowerCase();
      case 'alpha_upper':
        return TestCreatorService.toAlpha(n).toUpperCase();
      case 'decimal':
      default:
        return String(n);
    }
  };

  TestCreatorService.toRoman = function (num) {
    var roman = '';
    var lookup = { M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1 };
    var n = Math.max(1, Math.floor(num));
    for (var k in lookup) {
      while (n >= lookup[k]) {
        roman += k;
        n -= lookup[k];
      }
    }
    return roman || String(num);
  };

  TestCreatorService.toAlpha = function (num) {
    var n = Math.max(1, Math.floor(num));
    var s = '';
    while (n > 0) {
      var rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s || 'A';
  };

  TestCreatorService.MARGIN_PRESETS = {
    normal: { top: 15, right: 15, bottom: 15, left: 15, unit: 'mm', preset: 'normal' },
    narrow: { top: 10, right: 10, bottom: 10, left: 10, unit: 'mm', preset: 'narrow' },
    wide: { top: 25, right: 25, bottom: 25, left: 25, unit: 'mm', preset: 'wide' }
  };

  TestCreatorService.ensureExportStyle = function (test) {
    if (!test) return JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_EXPORT_STYLE));
    if (!test.exportStyle || typeof test.exportStyle !== 'object') {
      test.exportStyle = {};
    }
    var es = test.exportStyle;
    var d = TestCreatorService.DEFAULT_EXPORT_STYLE;
    if (!es.theme) es.theme = test.stylesheetTheme || d.theme || 'academic';
    if (!test.stylesheetTheme) test.stylesheetTheme = es.theme;
    if (!es.fontSize) es.fontSize = d.fontSize;
    if (!es.lineHeight) es.lineHeight = d.lineHeight;
    if (!es.padding) es.padding = d.padding;
    if (es.numberedLines === undefined) es.numberedLines = d.numberedLines;
    if (!es.lineNumbering || typeof es.lineNumbering !== 'object') {
      es.lineNumbering = JSON.parse(JSON.stringify(d.lineNumbering));
    } else {
      if (!es.lineNumbering.format) es.lineNumbering.format = 'decimal';
      if (!es.lineNumbering.size) es.lineNumbering.size = '8pt';
      if (!es.lineNumbering.color) es.lineNumbering.color = '#64748b';
      if (!es.lineNumbering.distance) es.lineNumbering.distance = '8px';
      if (!es.lineNumbering.weight) es.lineNumbering.weight = '700';
      if (es.lineNumbering.italic === undefined) es.lineNumbering.italic = false;
      if (!es.lineNumbering.align) es.lineNumbering.align = 'right';
      if (es.lineNumbering.startAt === undefined) es.lineNumbering.startAt = 1;
      if (es.lineNumbering.interval === undefined) es.lineNumbering.interval = 1;
    }
    if (!es.margins || typeof es.margins !== 'object') {
      es.margins = JSON.parse(JSON.stringify(d.margins));
    } else {
      if (es.margins.top === undefined || es.margins.top === null) es.margins.top = 15;
      if (es.margins.right === undefined || es.margins.right === null) es.margins.right = 15;
      if (es.margins.bottom === undefined || es.margins.bottom === null) es.margins.bottom = 15;
      if (es.margins.left === undefined || es.margins.left === null) es.margins.left = 15;
      if (!es.margins.unit) es.margins.unit = 'mm';
      if (!es.margins.preset) es.margins.preset = 'normal';
    }
    return es;
  };

  // ── 2b4. Built-in Header Templates ─────────────────────────────────────────
  TestCreatorService.BUILTIN_HEADER_TEMPLATES = [
    {
      id: 'hdr_neobrutalist',
      title: 'Neobrutalist Bold',
      description: 'Thick 3px solid black border, block shadow, uppercase header & 3 columns',
      config: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: true,
        showScope: true,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: '3-columns',
        borderStyle: 'neobrutalist',
        backgroundTint: 'white',
        padding: 'standard',
        titleStyle: { bold: true, italic: false, underline: false, uppercase: true, size: '18pt', align: 'left' }
      },
      materialsAllowed: ['Pen & Pencil only', 'Ruler']
    },
    {
      id: 'hdr_academic_classic',
      title: 'Classic Academic',
      description: 'Traditional double border, serif styling, 3 columns, clean score box',
      config: {
        showTitle: true,
        showSubtitle: true,
        subtitleText: 'Term Examination',
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: true,
        showScope: false,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: '3-columns',
        borderStyle: 'double',
        backgroundTint: 'ivory',
        padding: 'standard',
        titleStyle: { bold: true, italic: false, underline: false, uppercase: true, size: '16pt', align: 'center' },
        subtitleStyle: { bold: false, italic: true, underline: false, size: '11pt', align: 'center' }
      },
      materialsAllowed: ['Blue or Black pen only', 'No correction fluid']
    },
    {
      id: 'hdr_minimalist',
      title: 'Minimalist Modern',
      description: 'Clean top & bottom borders, compact padding, 2 columns',
      config: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: false,
        showScope: false,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: '2-columns',
        borderStyle: 'minimal',
        backgroundTint: 'white',
        padding: 'compact',
        titleStyle: { bold: true, italic: false, underline: false, uppercase: false, size: '16pt', align: 'left' }
      },
      materialsAllowed: ['Pen only']
    },
    {
      id: 'hdr_formal_exam',
      title: 'Formal Exam / Cambridge Style',
      description: 'Candidate boxes, formal instructions box, permitted equipment list',
      config: {
        showTitle: true,
        showSubtitle: true,
        subtitleText: 'General Certificate Examination',
        showStudentName: true,
        studentNameLabel: 'Candidate Name & Number:',
        showClass: true,
        classLabel: 'Centre / Class:',
        showDate: true,
        showTeacher: false,
        showDuration: true,
        durationLabel: 'Time Allowed:',
        showMaterials: true,
        materialsLabel: 'Equipment Permitted:',
        showScope: false,
        showTotalPoints: true,
        pointsLabel: 'Maximum Mark:',
        showVariantBadge: true,
        showInstructions: true,
        instructionsText: 'Read each question carefully before answering. Write all answers in the spaces provided. Check your work before submitting.',
        layout: '2-columns',
        borderStyle: 'solid',
        backgroundTint: 'light_gray',
        padding: 'spacious',
        titleStyle: { bold: true, italic: false, underline: false, uppercase: true, size: '17pt', align: 'center' },
        subtitleStyle: { bold: false, italic: false, underline: false, size: '11pt', align: 'center' },
        studentNameStyle: { bold: true, italic: false, underline: false, lineStyle: 'box' },
        instructionsStyle: { bold: false, italic: true, underline: false, border: 'box' }
      },
      materialsAllowed: ['Black pen', 'HB pencil', 'Eraser', 'Ruler']
    },
    {
      id: 'hdr_compact_quiz',
      title: 'Compact Quiz Header',
      description: 'Space-saving single-row header for pop quizzes & formative tests',
      config: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: false,
        showDuration: false,
        showMaterials: false,
        showScope: false,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: 'compact',
        borderStyle: 'solid',
        backgroundTint: 'white',
        padding: 'compact',
        titleStyle: { bold: true, italic: false, underline: false, uppercase: true, size: '14pt', align: 'left' }
      },
      materialsAllowed: ['Pen & Pencil']
    }
  ];

  // ── 2b5. Built-in Test Models & Templates ──────────────────────────────────
  TestCreatorService.BUILTIN_TEST_TEMPLATES = [
    {
      id: 'tmpl_grammar_vocab',
      title: 'Grammar & Vocabulary Test',
      subject: 'English',
      durationMinutes: 45,
      targetPoints: 20,
      scaleModelId: 'pts_20',
      description: 'Standard language assessment: cloze text with gaps, multiple choice questions, and sentence transformations.',
      materialsAllowed: ['Pen & Pencil only', 'Ruler'],
      headerConfig: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: true,
        showScope: true,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: '3-columns',
        borderStyle: 'neobrutalist',
        backgroundTint: 'white',
        padding: 'standard'
      },
      exportStyle: {
        fontSize: '11pt',
        lineHeight: 1.5,
        padding: '14px',
        numberedLines: false,
        margins: { preset: 'normal', top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' }
      },
      exercises: [
        {
          type: 'cloze',
          title: 'Verb Tenses & Prepositions in Context',
          instructions: 'Fill in the blanks with the correct form of the word in brackets or the missing preposition.',
          points: 6,
          pointsPerItem: 1,
          options: { blankStyle: 'bracketed_box', showWordBank: false },
          content: {
            items: [
              { text: 'Yesterday, while Sarah [was walking] to the library, she [met] her former biology teacher.' },
              { text: 'If you [study] diligently every day, you will succeed [in] passing the final exam without difficulty.' },
              { text: 'They [have lived] in this neighborhood since 2018 and are very fond [of] their local community.' }
            ]
          }
        },
        {
          type: 'mcq',
          title: 'Syntax & Lexical Choice',
          instructions: 'Select the best option (A, B, C, or D) to complete each sentence correctly.',
          points: 6,
          options: { layout: '2-columns', markerStyle: 'letters', shuffleOptions: false },
          content: {
            questions: [
              {
                prompt: 'Despite the heavy rain, the football match was not ________.',
                points: 2,
                options: ['called off', 'put down', 'given in', 'taken away'],
                correctIndices: [0]
              },
              {
                prompt: 'Hardly ________ arrived at the station when the train pulled away.',
                points: 2,
                options: ['had we', 'we had', 'did we have', 'have we'],
                correctIndices: [0]
              },
              {
                prompt: 'The manager suggested that everyone ________ present at the opening session.',
                points: 2,
                options: ['be', 'is', 'was', 'being'],
                correctIndices: [0]
              }
            ]
          }
        },
        {
          type: 'transformation',
          title: 'Sentence Rewriting',
          instructions: 'Complete the second sentence so that it has a similar meaning to the first, using the word given in brackets. Do not change the word given.',
          points: 8,
          options: { wordConstraint: 'Use between 2 and 5 words, including the word given.', keywordStyle: 'bold_blue' },
          content: {
            items: [
              {
                original: 'It was too cold for us to swim in the lake.',
                keyword: 'WARM',
                targetPrefix: 'The lake was',
                targetSuffix: 'for us to swim in.',
                solution: 'not warm enough'
              },
              {
                original: 'I am certain that Paul didn\'t leave the keys on the counter.',
                keyword: 'HAVE',
                targetPrefix: 'Paul',
                targetSuffix: 'the keys on the counter.',
                solution: 'cannot have left'
              },
              {
                original: 'Someone stole my bicycle while I was inside the shop.',
                keyword: 'HAD',
                targetPrefix: 'I',
                targetSuffix: 'while I was inside the shop.',
                solution: 'had my bicycle stolen'
              },
              {
                original: '"I will call you tomorrow," promised Mark.',
                keyword: 'TOLD',
                targetPrefix: 'Mark',
                targetSuffix: 'he would call the next day.',
                solution: 'told me that'
              }
            ]
          }
        }
      ]
    },
    {
      id: 'tmpl_reading_writing',
      title: 'Reading Comprehension & Composition Exam',
      subject: 'English',
      durationMinutes: 60,
      targetPoints: 30,
      scaleModelId: 'pts_30',
      description: 'Formal exam format: numbered reading passage with glossary, analytical questions, and structured composition with checklist and rubric.',
      materialsAllowed: ['Black or Blue pen', 'Highlighter permitted on text'],
      headerConfig: {
        showTitle: true,
        showSubtitle: true,
        subtitleText: 'Paper 1: Reading & Extended Writing',
        showStudentName: true,
        studentNameLabel: 'Candidate Full Name:',
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: true,
        showScope: false,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: true,
        instructionsText: 'Read the passage thoroughly before attempting questions. Write in continuous prose where required. Pay close attention to spelling, punctuation, and grammar.',
        layout: '2-columns',
        borderStyle: 'double',
        backgroundTint: 'ivory',
        padding: 'spacious'
      },
      exportStyle: {
        fontSize: '11pt',
        lineHeight: 1.5,
        padding: '16px',
        numberedLines: true,
        margins: { preset: 'normal', top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' }
      },
      exercises: [
        {
          type: 'reading_comprehension',
          title: 'Reading Text: The Future of Renewable Energy',
          instructions: 'Read the article carefully and answer all questions in full sentences.',
          points: 15,
          options: { passageLayout: 'single_column', vocabularyFootnotes: 'Turbine: machine for producing continuous power | Intermittent: not steady or continuous' },
          content: {
            passageTitle: 'Harnessing the Winds of Change',
            passageText: 'Across the coastal plains of northern Europe, towering wind turbines have become a familiar sight on the horizon.\nEngineers and environmental scientists argue that offshore wind farms represent one of humanity\'s most promising tools in the battle against climate change.\nHowever, transitioning to an electric grid powered entirely by renewables presents unprecedented technical challenges.\nThe wind does not blow consistently, nor does the sun always shine, meaning energy storage technologies must advance rapidly to prevent blackouts during periods of peak demand.\nInnovations in battery chemistry and hydrogen electrolysis are beginning to bridge this gap, offering hope for a carbon-neutral industrial future.',
            subQuestions: [
              {
                prompt: 'According to paragraph 1, where are wind turbines primarily being established in northern Europe?',
                points: 3,
                lineCount: 2,
                answerPrefix: 'Wind turbines are primarily established'
              },
              {
                prompt: 'Why does a renewable energy grid present unprecedented technical challenges?',
                points: 4,
                lineCount: 3,
                lengthGuidance: 'Explain in 2–3 sentences'
              },
              {
                prompt: 'Renewable energy sources deliver consistent and uninterrupted electricity without requiring storage solutions.',
                answerType: 'true_false_justify',
                points: 4,
                solution: 'False — "The wind does not blow consistently, nor does the sun always shine, meaning energy storage technologies must advance rapidly"'
              },
              {
                prompt: 'Explain how innovations in battery chemistry and hydrogen electrolysis address the intermittency of wind energy.',
                points: 4,
                lineCount: 3,
                lengthGuidance: '30–40 words'
              }
            ]
          }
        },
        {
          type: 'composition',
          title: 'Extended Writing: Opinion Essay',
          instructions: 'Write a well-structured argumentative essay addressing the prompt below.',
          points: 15,
          markingRubric: [
            { id: 'r1', title: 'Content & Relevance to Prompt', maxPoints: 5 },
            { id: 'r2', title: 'Organisation, Paragraphing & Cohesion', maxPoints: 4 },
            { id: 'r3', title: 'Vocabulary & Lexical Variety', maxPoints: 3 },
            { id: 'r4', title: 'Grammar Accuracy & Punctuation', maxPoints: 3 }
          ],
          options: {
            textGenre: 'Opinion Essay',
            showGenreBadge: true,
            showDraftBox: true,
            draftTitle: 'Rough Work & Outline (Not Graded)',
            draftLines: 6,
            draftStyle: 'lines',
            showWritingLines: true,
            writingLinesCount: 16,
            showChecklist: true,
            checklistTitle: 'Proofreading Checklist:',
            checklistItems: [
              'Clear introduction with a thesis statement',
              'Logical paragraphs with transition words (However, Furthermore, Consequently)',
              'Accurate verb tenses and subject-verb agreement',
              'Word count checked (150–200 words)'
            ],
            showRubric: true
          },
          content: {
            items: [
              {
                label: 'Essay Topic',
                prompt: '"Individual choices, such as reducing waste and driving less, are far more effective in combating global warming than government regulations." Do you agree or disagree? Give reasons and examples from your own knowledge.',
                targetWordCount: 180
              }
            ]
          }
        }
      ]
    },
    {
      id: 'tmpl_pop_quiz',
      title: '15-Minute Pop Quiz',
      subject: 'General',
      durationMinutes: 15,
      targetPoints: 10,
      scaleModelId: 'pts_10',
      description: 'Quick formative check with multiple choice, odd-one-out categorization, and direct sentence translation.',
      materialsAllowed: ['Pen only'],
      headerConfig: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: false,
        showDuration: true,
        showMaterials: false,
        showScope: false,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: 'compact',
        borderStyle: 'solid',
        backgroundTint: 'white',
        padding: 'compact'
      },
      exportStyle: {
        fontSize: '10pt',
        lineHeight: 1.4,
        padding: '10px',
        numberedLines: false,
        margins: { preset: 'narrow', top: 10, right: 10, bottom: 10, left: 10, unit: 'mm' }
      },
      exercises: [
        {
          type: 'mcq',
          title: 'Knowledge Check',
          instructions: 'Choose the correct answer.',
          points: 4,
          options: { layout: '2-columns', markerStyle: 'circle' },
          content: {
            questions: [
              { prompt: 'What is the synonym of "lucid"?', options: ['Clear', 'Confusing', 'Dark', 'Ancient'], correctIndices: [0], points: 1 },
              { prompt: 'Which word functions as an adverb in this context?', options: ['Swiftly', 'Swift', 'Quick', 'Fasten'], correctIndices: [0], points: 1 },
              { prompt: 'Identify the correct passive sentence:', options: ['The letter was sent yesterday.', 'She sent the letter.', 'They will send the letter.', 'Sending the letter.'], correctIndices: [0], points: 1 },
              { prompt: 'Choose the correct preposition: "Interested ________ art"', options: ['in', 'at', 'on', 'with'], correctIndices: [0], points: 1 }
            ]
          }
        },
        {
          type: 'odd_one_out',
          title: 'Odd One Out (Lexical Categorisation)',
          instructions: 'Cross out the intruder in each row that does not belong to the semantic group.',
          points: 3,
          options: { taskMode: 'cross_out', displayStyle: 'pills' },
          content: {
            items: [
              { words: ['Apple', 'Banana', 'Carrot', 'Strawberry'], intruder: 'Carrot', justificationKey: 'Vegetable, the others are fruits' },
              { words: ['Whisper', 'Shout', 'Mumble', 'Sprint'], intruder: 'Sprint', justificationKey: 'Verb of motion, the others are verbs of speaking' },
              { words: ['Reliable', 'Generous', 'Deceitful', 'Helpful'], intruder: 'Deceitful', justificationKey: 'Negative trait, the others are positive' }
            ]
          }
        },
        {
          type: 'translation',
          title: 'Sentence Translation',
          instructions: 'Translate the following sentences accurately into the target language.',
          points: 3,
          options: { direction: 'Source to Target', showHints: false },
          content: {
            items: [
              { sourceText: 'Nous devons partir immédiatement pour ne pas rater le train.', modelTranslation: 'We must leave immediately so as not to miss the train.', allocatedLines: 1 },
              { sourceText: 'Bien qu\'il fasse froid, ils sont allés se promener dans la forêt.', modelTranslation: 'Although it was cold, they went for a walk in the forest.', allocatedLines: 1 },
              { sourceText: 'Elle a promis qu\'elle terminerait ses devoirs avant le dîner.', modelTranslation: 'She promised she would finish her homework before dinner.', allocatedLines: 1 }
            ]
          }
        }
      ]
    },
    {
      id: 'tmpl_comprehensive_midterm',
      title: 'Comprehensive Midterm Examination (4 Skills)',
      subject: 'Languages',
      durationMinutes: 90,
      targetPoints: 50,
      scaleModelId: 'pts_50',
      description: 'Rigorous multi-part exam assessing reading, cloze with word bank, vocabulary matching, sentence transformation, and composition.',
      materialsAllowed: ['Black or Blue pen', 'Pencil', 'Eraser'],
      headerConfig: {
        showTitle: true,
        showSubtitle: true,
        subtitleText: 'Semester Midterm Examination',
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: true,
        showScope: true,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: true,
        instructionsText: 'Answer all parts thoroughly. Manage your time carefully across all 5 sections. Do not use correction fluid.',
        layout: '3-columns',
        borderStyle: 'neobrutalist',
        backgroundTint: 'white',
        padding: 'standard'
      },
      exportStyle: {
        fontSize: '11pt',
        lineHeight: 1.5,
        padding: '14px',
        numberedLines: true,
        margins: { preset: 'normal', top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' }
      },
      exercises: [
        {
          type: 'cloze',
          title: 'Part 1: Text Cloze with Word Bank',
          instructions: 'Fill each gap with the most suitable word from the pool provided.',
          points: 10,
          options: { showWordBank: true, wordBankOrder: 'alphabetical', wordBankDistractors: 'frequently, nevertheless' },
          content: {
            items: [
              { text: 'The discovery of penicillin revolutionized medicine and [significantly] reduced mortality rates worldwide.' },
              { text: 'Scientists were [initially] skeptical about the findings until repeated trials confirmed the antibacterial [properties] of the mold.' },
              { text: 'Today, medical researchers face the challenge of antibiotic resistance, which has become an [urgent] global priority.' }
            ]
          }
        },
        {
          type: 'matching',
          title: 'Part 2: Idioms & Definitions Matching',
          instructions: 'Match each idiom in Column A with its definition in Column B.',
          points: 5,
          options: { colALabel: 'Idiom (Column A)', colBLabel: 'Definition (Column B)', presentation: 'table' },
          content: {
            pairs: [
              { left: 'Bite the bullet', right: 'Face a difficult situation with courage' },
              { left: 'Break the ice', right: 'Make people feel relaxed in a social setting' },
              { left: 'Burn the midnight oil', right: 'Work late into the night' },
              { left: 'Hit the nail on the head', right: 'State something with exact accuracy' },
              { left: 'See eye to eye', right: 'Agree completely with someone' }
            ]
          }
        },
        {
          type: 'transformation',
          title: 'Part 3: Key Word Transformations',
          instructions: 'Complete the second sentence so that it has a similar meaning to the first, using the word in brackets.',
          points: 10,
          options: { wordConstraint: 'Use 2 to 5 words, including the word given.' },
          content: {
            items: [
              { original: 'I regret not visiting my grandparents last weekend.', keyword: 'WISH', targetPrefix: 'I', targetSuffix: 'my grandparents last weekend.', solution: 'wish I had visited' },
              { original: 'The concert was cancelled because of bad weather.', keyword: 'DUE', targetPrefix: 'The concert was cancelled', targetSuffix: 'the bad weather.', solution: 'due to' },
              { original: 'They believe the thief entered through the bedroom window.', keyword: 'THOUGHT', targetPrefix: 'The thief is', targetSuffix: 'through the bedroom window.', solution: 'thought to have entered' }
            ]
          }
        },
        {
          type: 'composition',
          title: 'Part 4: Extended Writing',
          instructions: 'Write a persuasive article on the topic below.',
          points: 15,
          options: { textGenre: 'Persuasive Article', showDraftBox: true, showWritingLines: true, writingLinesCount: 14, showChecklist: true, showRubric: true },
          content: {
            items: [
              { label: 'Article Topic', prompt: 'Should artificial intelligence tools be integrated into secondary school examinations? Defend your position with relevant arguments.', targetWordCount: 200 }
            ]
          },
          markingRubric: [
            { id: 'r1', title: 'Task Achievement & Coherence', maxPoints: 5 },
            { id: 'r2', title: 'Lexical Range & Precision', maxPoints: 5 },
            { id: 'r3', title: 'Grammatical Accuracy & Range', maxPoints: 5 }
          ]
        }
      ]
    },
    {
      id: 'tmpl_visual_prompt',
      title: 'Visual Prompt & Descriptive Writing',
      subject: 'English',
      durationMinutes: 30,
      targetPoints: 15,
      scaleModelId: 'pts_15',
      description: 'Image-based descriptive assessment combining visual cues with open analysis and starter stems.',
      materialsAllowed: ['Pen & Pencil'],
      headerConfig: {
        showTitle: true,
        showSubtitle: false,
        showStudentName: true,
        showClass: true,
        showDate: true,
        showTeacher: true,
        showDuration: true,
        showMaterials: false,
        showScope: true,
        showTotalPoints: true,
        showVariantBadge: true,
        showInstructions: false,
        layout: '2-columns',
        borderStyle: 'solid',
        backgroundTint: 'white',
        padding: 'standard'
      },
      exportStyle: {
        fontSize: '11pt',
        lineHeight: 1.5,
        padding: '14px',
        numberedLines: false,
        margins: { preset: 'normal', top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' }
      },
      exercises: [
        {
          type: 'picture_description',
          title: 'Visual Observation & Description',
          instructions: 'Observe the scene and write a vivid description incorporating the target vocabulary.',
          points: 8,
          options: { layout: 'stacked', targetVocab: 'crowded, vibrant, silhouette, bustling', figureLabel: 'Figure 1' },
          content: {
            items: [
              {
                prompt: 'Describe the atmosphere and activities in the picture. Focus on sensory details (sight, sound, atmosphere).',
                lineCount: 7,
                imageCaption: 'A bustling twilight street market in a historic old town.'
              }
            ]
          }
        },
        {
          type: 'open_question',
          title: 'Creative Interpretation',
          instructions: 'Answer the question based on the visual prompt using the sentence starter provided.',
          points: 7,
          options: { lengthGuidance: '4–6 sentences', answerPrefix: 'If I were present in this setting, the first thing that would draw my attention would be' },
          content: {
            items: [
              {
                prompt: 'Imagine you are one of the characters in the scene. Describe your thoughts and what brings you to this location.',
                lineCount: 6,
                points: 7
              }
            ]
          }
        }
      ]
    }
  ];

  // ── 2b6. Template Instantiation Helpers ─────────────────────────────────────
  TestCreatorService.createTestFromTemplate = function (template, options) {
    if (!template) return TestCreatorService.createEmptyTest();
    var test = TestCreatorService.createEmptyTest();
    test.title = template.title || 'Exam';
    test.subject = template.subject || 'English';
    test.durationMinutes = template.durationMinutes || 45;
    test.targetPoints = template.targetPoints || 20;
    test.scaleModelId = template.scaleModelId || 'pts_20';
    test.scope = template.scope || '';
    if (Array.isArray(template.materialsAllowed)) {
      test.materialsAllowed = template.materialsAllowed.slice();
    }
    if (template.headerConfig && typeof template.headerConfig === 'object') {
      test.headerConfig = JSON.parse(JSON.stringify(template.headerConfig));
    }
    if (template.exportStyle && typeof template.exportStyle === 'object') {
      test.exportStyle = JSON.parse(JSON.stringify(template.exportStyle));
    }
    test.stylesheetTheme = template.stylesheetTheme || (test.exportStyle && test.exportStyle.theme) || (typeof localStorage !== 'undefined' && localStorage.getItem('cmt_default_test_theme')) || 'academic';
    if (!test.exportStyle) test.exportStyle = {};
    test.exportStyle.theme = test.stylesheetTheme;
    TestCreatorService.ensureHeaderConfig(test);
    TestCreatorService.ensureExportStyle(test);

    // Deep clone exercises and assign new unique IDs
    if (Array.isArray(template.exercises)) {
      test.exercises = template.exercises.map(function (srcEx) {
        var exCopy = JSON.parse(JSON.stringify(srcEx));
        exCopy.id = generateUUID();
        if (exCopy.content && Array.isArray(exCopy.content.items)) {
          exCopy.content.items.forEach(function (it) {
            if (it && typeof it === 'object' && it.id) it.id = generateUUID();
          });
        }
        if (exCopy.content && Array.isArray(exCopy.content.questions)) {
          exCopy.content.questions.forEach(function (q) {
            if (q && typeof q === 'object' && q.id) q.id = generateUUID();
          });
        }
        return exCopy;
      });
    }
    return test;
  };

  TestCreatorService.extractTemplateFromTest = function (test, metadata) {
    if (!test) return null;
    var meta = metadata || {};
    return {
      id: meta.id || ('tmpl_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8)),
      title: meta.title || test.title || 'Untitled Template',
      subject: meta.subject || test.subject || 'General',
      description: meta.description || '',
      durationMinutes: test.durationMinutes || 45,
      targetPoints: test.targetPoints || TestCreatorService.calculateTotalTestPoints(test),
      scaleModelId: test.scaleModelId || 'pts_20',
      scope: test.scope || '',
      materialsAllowed: Array.isArray(test.materialsAllowed) ? test.materialsAllowed.slice() : ['Pen & Pencil only'],
      headerConfig: JSON.parse(JSON.stringify(test.headerConfig || TestCreatorService.DEFAULT_HEADER_CONFIG)),
      stylesheetTheme: test.stylesheetTheme || (test.exportStyle && test.exportStyle.theme) || 'academic',
      exportStyle: JSON.parse(JSON.stringify(test.exportStyle || TestCreatorService.DEFAULT_EXPORT_STYLE)),
      exercises: JSON.parse(JSON.stringify(test.exercises || [])),
      isCustom: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  };

  // ── 2c. Safe Rich Text & Full Markdown/HTML Parser (Reference Builder parity) ──
  TestCreatorService.hasBlockMarkdown = function (str) {
    if (!str || typeof str !== 'string') return false;
    var norm = str.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    return (
      /^\s{0,3}#{1,6}\s+\S/m.test(norm) ||
      /^\s*[-*+]\s+\S/m.test(norm) ||
      /^\s*\d+\.\s+\S/m.test(norm) ||
      /```[\s\S]*?```/.test(norm) ||
      /^\s{0,3}(?:---|\*\*\*|___)\s*$/m.test(norm) ||
      /^\s*\|.+\|\s*\n\s*\|[\s:\-|]+\|/m.test(norm) ||
      /^\s*>\s+/m.test(norm)
    );
  };

  TestCreatorService.formatRichText = function (str, options) {
    if (str === undefined || str === null) return '';
    var s = String(str);
    if (!s) return '';
    var opts = options || {};

    // Tokenize allowed safe inline and block HTML tags & styles before escaping
    var tokenMap = {};
    var tokenCounter = 0;
    function makeToken(htmlChunk) {
      var key = '\uE000TCRTAG' + (tokenCounter++) + '\uE001';
      tokenMap[key] = htmlChunk;
      return key;
    }

    // Preserve <br>, <br/>, <br />
    s = s.replace(/<br\s*\/?>/gi, function () {
      return makeToken('<br>');
    });

    // Match safe HTML tags: <tag attr="..."> and </tag>
    var safeTagPattern = /<\/?(b|strong|i|em|u|ins|s|del|strike|sub|sup|mark|small|code|kbd|var|abbr|span|font|p|div|blockquote|pre|hr|h1|h2|h3|h4|h5|h6|ul|ol|li|table|thead|tbody|tr|th|td|a)(\s+[^>]*)?>/gi;
    s = s.replace(safeTagPattern, function (match, tagName, attrs) {
      var isClosing = match.charAt(1) === '/';
      var tagLower = tagName.toLowerCase();
      if (isClosing) {
        return makeToken('</' + tagLower + '>');
      }
      // Sanitize attributes if opening tag
      var sanitizedAttrs = '';
      if (attrs) {
        var attrList = [];
        // Match style="..."
        var styleMatch = attrs.match(/\bstyle\s*=\s*(["'])(.*?)\1/i);
        if (styleMatch) {
          var cleanStyle = styleMatch[2]
            .replace(/javascript\s*:/gi, '')
            .replace(/expression\s*\(/gi, '')
            .replace(/url\s*\(/gi, '')
            .replace(/"/g, '&quot;');
          attrList.push('style="' + cleanStyle + '"');
        }
        // Match class="..."
        var classMatch = attrs.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
        if (classMatch) {
          var cleanClass = classMatch[2].replace(/[^a-zA-Z0-9_\-\s]/g, '');
          attrList.push('class="' + cleanClass + '"');
        }
        // Match color="..." (font tag)
        var colorMatch = attrs.match(/\bcolor\s*=\s*(["'])(.*?)\1/i);
        if (colorMatch) {
          var cleanCol = colorMatch[2].replace(/[^a-zA-Z0-9#,\(\)\.\s]/g, '');
          attrList.push('color="' + cleanCol + '"');
        }
        // Match face="..."
        var faceMatch = attrs.match(/\bface\s*=\s*(["'])(.*?)\1/i);
        if (faceMatch) {
          var cleanFace = faceMatch[2].replace(/[^a-zA-Z0-9,\-\s]/g, '');
          attrList.push('face="' + cleanFace + '"');
        }
        // Match size="..."
        var sizeMatch = attrs.match(/\bsize\s*=\s*(["'])(.*?)\1/i);
        if (sizeMatch) {
          var cleanSize = sizeMatch[2].replace(/[^a-zA-Z0-9\-\+]/g, '');
          attrList.push('size="' + cleanSize + '"');
        }
        // Match title="..."
        var titleMatch = attrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i);
        if (titleMatch) {
          var cleanTitle = titleMatch[2].replace(/"/g, '&quot;').replace(/</g, '&lt;');
          attrList.push('title="' + cleanTitle + '"');
        }
        // Match href="..." on <a>
        if (tagLower === 'a') {
          var hrefMatch = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i);
          if (hrefMatch) {
            var rawHref = hrefMatch[2].trim();
            if (!/^javascript:/i.test(rawHref)) {
              var cleanHref = rawHref.replace(/"/g, '&quot;').replace(/</g, '&lt;');
              attrList.push('href="' + cleanHref + '" target="_blank" rel="noopener noreferrer"');
            }
          }
        }
        // Match align="..."
        var alignMatch = attrs.match(/\balign\s*=\s*(["'])(.*?)\1/i);
        if (alignMatch) {
          var cleanAlign = alignMatch[2].replace(/[^a-zA-Z]/g, '');
          attrList.push('align="' + cleanAlign + '"');
        }
        // Match colspan / rowspan
        var colMatch = attrs.match(/\bcolspan\s*=\s*(["']?)(\d+)\1/i);
        if (colMatch) attrList.push('colspan="' + colMatch[2] + '"');
        var rowMatch = attrs.match(/\browspan\s*=\s*(["']?)(\d+)\1/i);
        if (rowMatch) attrList.push('rowspan="' + rowMatch[2] + '"');
        if (attrList.length > 0) {
          sanitizedAttrs = ' ' + attrList.join(' ');
        }
      }
      return makeToken('<' + tagLower + sanitizedAttrs + '>');
    });

    // Fix previously corrupted double-escaped &amp;nbsp; back to &nbsp;
    s = s.replace(/&amp;nbsp;/gi, '&nbsp;');

    // Preserve safe HTML entities before escaping: &nbsp;, &#160;, &amp;, &lt;, &gt;, &quot;, &apos;, and numeric entities
    var safeEntityPattern = /&(?:nbsp|amp|lt|gt|quot|apos|#\d+|#[xX][0-9a-fA-F]+);/gi;
    s = s.replace(safeEntityPattern, function (match) {
      return makeToken(match);
    });

    // Use marked.parse for full block Markdown (headings, lists, nested lists, tables, code blocks, quotes, hr)
    var useBlockMd = opts.block === true || TestCreatorService.hasBlockMarkdown(str);
    var markedApi = (typeof window !== 'undefined' && window.marked && typeof window.marked.parse === 'function')
      ? window.marked
      : (typeof marked !== 'undefined' && typeof marked.parse === 'function' ? marked : null);

    if (useBlockMd && markedApi) {
      // Escape any remaining unsafe raw HTML tags
      s = s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      // Restore markdown blockquotes that became &gt; at line starts so marked parses them
      s = s.replace(/(^|\n)([ \t]*)&gt;(?=[ \t]|$)/g, '$1$2>');

      // Protect fenced code blocks & inline code from custom inline extensions
      var codeTokens = {};
      var codeCounter = 0;
      function stashCode(chunk) {
        var cKey = '\uE000TCCODE' + (codeCounter++) + '\uE001';
        codeTokens[cKey] = chunk;
        return cKey;
      }
      s = s.replace(/```[\s\S]*?```/g, stashCode);
      s = s.replace(/`[^`\n]+`/g, stashCode);

      // Test Creator inline extensions (not in standard GFM)
      s = s.replace(/==([\s\S]*?)==/g, function (_, inner) {
        return makeToken('<mark>') + inner + makeToken('</mark>');
      });
      s = s.replace(/\^([^\^\s]+)\^/g, function (_, inner) {
        return makeToken('<sup>') + inner + makeToken('</sup>');
      });
      s = s.replace(/(^|[^~])~([^~\s]+)~(?!~)/g, function (_, pre, inner) {
        return pre + makeToken('<sub>') + inner + makeToken('</sub>');
      });

      // Restore code blocks/spans before marked parses
      for (var ck in codeTokens) {
        if (codeTokens.hasOwnProperty(ck)) {
          s = s.split(ck).join(codeTokens[ck]);
        }
      }

      try {
        s = markedApi.parse(s.replace(/\r\n/g, '\n').replace(/\r/g, '\n'), { breaks: true, gfm: true });
      } catch (_) {}

      // Restore safe HTML tokens
      for (var tk in tokenMap) {
        if (tokenMap.hasOwnProperty(tk)) {
          s = s.split(tk).join(tokenMap[tk]);
        }
      }
      return String(s).trim();
    }

    // Escape any remaining raw <, >, &, " for safety (inline path)
    s = s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    // Markdown Links: [text](url)
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+|#[^\s\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

    // Markdown Bold: **bold** or __bold__
    s = s.replace(/(\*\*|__)([\s\S]*?)\1/g, '<strong>$2</strong>');

    // Markdown Strikethrough: ~~strike~~
    s = s.replace(/~~([\s\S]*?)~~/g, '<del>$1</del>');

    // Markdown Highlight: ==mark==
    s = s.replace(/==([\s\S]*?)==/g, '<mark>$1</mark>');

    // Markdown Superscript: ^sup^
    s = s.replace(/\^([^\^\s]+)\^/g, '<sup>$1</sup>');

    // Markdown Subscript: ~sub~
    s = s.replace(/~([^~\s]+)~/g, '<sub>$1</sub>');

    // Markdown Italic: *italic* or _italic_
    s = s.replace(/(^|[^\*])\*([^\*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^a-zA-Z0-9_])_([^_]+)_(?![a-zA-Z0-9_])/g, '$1<em>$2</em>');

    // Markdown Inline code: `code`
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Markdown Blockquote: > text
    s = s.replace(/(?:^|\n)&gt;\s*(.+)/g, '<blockquote>$1</blockquote>');

    // Restore safe HTML tokens
    for (var k in tokenMap) {
      if (tokenMap.hasOwnProperty(k)) {
        s = s.split(k).join(tokenMap[k]);
      }
    }

    // Preserve newlines as <br> for multiline textareas (unless next to block elements)
    s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    s = s.replace(/(<\/(?:p|div|h[1-6]|ul|ol|li|blockquote|table|tr|thead|tbody)>)\n/gi, '$1');
    s = s.replace(/\n(<(?:p|div|h[1-6]|ul|ol|li|blockquote|table|tr|thead|tbody|hr))/gi, '$1');
    s = s.replace(/\n/g, '<br>');

    return s;
  };

  TestCreatorService.hasRichFormatting = function (str) {
    if (!str || typeof str !== 'string') return false;
    return (
      /(\*\*|__|\*|_|~~|==|\^|~|`|\[.+\]\(.+\)|<[a-z\/][\s\S]*>)/i.test(str) ||
      TestCreatorService.hasBlockMarkdown(str)
    );
  };

  // ── 3. Factory Helpers ───────────────────────────────────────────────────
  function generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 9);
  }

  TestCreatorService.createEmptyTest = function () {
    var defaultTheme = (typeof localStorage !== 'undefined' && localStorage.getItem('cmt_default_test_theme')) || 'academic';
    var defaultStyle = JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_EXPORT_STYLE));
    defaultStyle.theme = defaultTheme;
    var defaultTeacher = (typeof window !== 'undefined' && typeof window.getAppTeacherName === 'function')
      ? window.getAppTeacherName()
      : (typeof ExportStylesService !== 'undefined' && typeof ExportStylesService.getTeacherName === 'function')
        ? ExportStylesService.getTeacherName()
        : '';
    return {
      id: generateUUID(),
      title: '',
      subject: 'English',
      classId: '',
      className: '',
      teacher: defaultTeacher,
      date: new Date().toISOString().split('T')[0],
      durationMinutes: 45,
      scope: '',
      materialsAllowed: ['Pen & Pencil only'],
      headerConfig: JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_HEADER_CONFIG)),
      scaleModelId: 'pts_20',
      targetPoints: 20,
      linkedCompetences: [],
      linkedCompetenceIds: [],
      criteria: [],
      tags: [],
      stylesheetTheme: defaultTheme,
      exportStyle: defaultStyle,
      exercises: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  };

  TestCreatorService.createEmptyExercise = function (type) {
    var ex = {
      id: generateUUID(),
      type: type || 'cloze',
      title: '',
      instructions: '',
      points: 2,
      pointsPerItem: 1,
      forcePageBreak: false,
      autoSaveToDb: false,
      linkedCompetenceIds: [],
      markingRubric: [], // [{ id, title, maxPoints, weight, comment }]
      answerKey: '',
      exportStyle: {
        fontSize: '',
        lineHeight: '',
        padding: '',
        numberedLines: null
      },
      options: {},
      content: {}
    };

    switch (ex.type) {
      case 'cloze':
        ex.title = 'Fill in the blanks';
        ex.instructions = 'Complete the sentences with the missing words.';
        ex.content = {
          items: [
            { id: generateUUID(), text: 'The weather today is [sunny] and the sky is [blue].' }
          ],
          text: 'The weather today is [sunny] and the sky is [blue].',
          showWordBank: true,
          caseSensitive: false
        };
        ex.pointsPerItem = 1;
        ex.points = 2;
        break;

      case 'mcq':
        ex.title = 'Multiple Choice';
        ex.instructions = 'Choose the correct option for each question.';
        ex.content = {
          questions: [
            {
              id: generateUUID(),
              prompt: 'What is the capital of France?',
              options: ['Paris', 'London', 'Berlin', 'Madrid'],
              correctIndices: [0],
              points: 1
            }
          ]
        };
        ex.points = 1;
        break;

      case 'open_question':
        ex.title = 'Short Answer';
        ex.instructions = 'Answer the following question clearly and concisely.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              prompt: 'Explain the main cause of the event described in the lesson.',
              lineStyle: 'lines', // 'lines' | 'dotted' | 'grid' | 'box'
              lineCount: 4,
              sampleAnswer: '',
              points: 3
            }
          ],
          prompt: 'Explain the main cause of the event described in the lesson.',
          lineStyle: 'lines',
          lineCount: 4,
          sampleAnswer: ''
        };
        ex.points = 3;
        break;

      case 'composition':
        ex.title = 'Writing / Essay';
        ex.instructions = 'Write a well-structured essay respecting the guidelines below.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              label: 'Writing Task',
              prompt: 'Write a persuasive article on the importance of learning foreign languages.',
              targetWordCount: 150,
              minWordCount: 120,
              maxWordCount: 180,
              lineCount: 18,
              lineStyle: 'solid',
              lineHeight: 28,
              lineThickness: 1
            }
          ],
          prompt: 'Write a persuasive article on the importance of learning foreign languages.',
          targetWordCount: 150,
          minWordCount: 120,
          maxWordCount: 180,
          lineCount: 18,
          lineStyle: 'solid',
          lineHeight: 28,
          lineThickness: 1
        };
        ex.points = 10;
        ex.markingRubric = [
          { id: generateUUID(), title: 'Grammar & Syntax', maxPoints: 3, weight: 1 },
          { id: generateUUID(), title: 'Vocabulary Variety', maxPoints: 3, weight: 1 },
          { id: generateUUID(), title: 'Coherence & Structure', maxPoints: 2, weight: 1 },
          { id: generateUUID(), title: 'Task Completion', maxPoints: 2, weight: 1 }
        ];
        break;

      case 'matching':
        ex.title = 'Matching';
        ex.instructions = 'Match each item in Column A with its corresponding item in Column B.';
        ex.content = {
          pairs: [
            { id: generateUUID(), left: 'Bonjour', right: 'Hello' },
            { id: generateUUID(), left: 'Merci', right: 'Thank you' },
            { id: generateUUID(), left: 'Au revoir', right: 'Goodbye' }
          ]
        };
        ex.pointsPerItem = 1;
        ex.points = 3;
        break;

      case 'transformation':
      case 'sentence_transformation':
        ex.title = 'Sentence Transformation';
        ex.instructions = 'Complete the second sentence so that it has a similar meaning to the first, using the clue word in capitals.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              original: 'He started working here two years ago.',
              keyword: 'FOR',
              targetPrefix: 'He has worked here',
              targetSuffix: 'two years.',
              solution: 'for'
            }
          ]
        };
        ex.pointsPerItem = 1;
        ex.points = 1;
        break;

      case 'translation':
        ex.title = 'Translation';
        ex.instructions = 'Translate the following sentences into the target language.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              sourceText: 'Where is the nearest train station?',
              modelTranslation: 'Où se trouve la gare la plus proche ?',
              allocatedLines: 2
            }
          ]
        };
        ex.pointsPerItem = 2;
        ex.points = 2;
        break;

      case 'picture_description':
        ex.title = 'Picture Description';
        ex.instructions = 'Observe the image carefully and answer the questions below.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              imagePath: '',
              imageCaption: '',
              prompt: 'Describe the scene depicted in the image. Use at least 4 descriptive adjectives and 3 prepositions of place.',
              lineStyle: 'lines',
              lineCount: 8,
              modelAnswer: '',
              points: 4
            }
          ],
          imagePath: '',
          imageCaption: '',
          prompt: 'Describe the scene depicted in the image. Use at least 4 descriptive adjectives and 3 prepositions of place.',
          lineStyle: 'lines',
          lineCount: 8,
          modelAnswer: ''
        };
        ex.points = 4;
        break;

      case 'table_completion':
        ex.title = 'Table Completion';
        ex.instructions = 'Fill in the blank cells in the table below.';
        ex.content = {
          headers: ['Infinitive', 'Simple Past', 'Past Participle', 'Translation'],
          rows: [
            [
              { text: 'to speak', isBlank: false },
              { text: 'spoke', isBlank: false },
              { text: 'spoken', isBlank: true },
              { text: 'parler', isBlank: false }
            ],
            [
              { text: 'to write', isBlank: false },
              { text: 'wrote', isBlank: true },
              { text: 'written', isBlank: false },
              { text: 'écrire', isBlank: false }
            ]
          ]
        };
        ex.pointsPerItem = 1;
        ex.points = 2;
        break;

      case 'odd_one_out':
        ex.title = 'Odd One Out';
        ex.instructions = 'For each line, circle the intruder (the word that does not belong) and explain your reasoning.';
        ex.content = {
          items: [
            {
              id: generateUUID(),
              words: ['Apple', 'Banana', 'Carrot', 'Orange'],
              intruder: 'Carrot',
              justificationKey: 'Carrot is a vegetable while the others are fruits.',
              pointsIntruder: 1,
              pointsJustification: 1
            }
          ]
        };
        ex.points = 2;
        break;

      case 'reading_comprehension':
        ex.title = 'Reading Comprehension';
        ex.instructions = 'Read the passage carefully and answer the questions that follow.';
        ex.content = {
          passageTitle: 'The Discovery of Penicillin',
          passageText: 'In 1928, Alexander Fleming returned to his laboratory at St. Mary\'s Hospital in London after a holiday...',
          subQuestions: [
            {
              id: generateUUID(),
              prompt: 'In what year was penicillin discovered?',
              answerType: 'short',
              solution: '1928',
              points: 1
            },
            {
              id: generateUUID(),
              prompt: 'Who made this accidental breakthrough?',
              answerType: 'short',
              solution: 'Alexander Fleming',
              points: 1
            }
          ]
        };
        ex.points = 2;
        break;

      case 'section_competences':
        ex.title = 'Competences & Curriculum Objectives';
        ex.instructions = '';
        ex.points = 0;
        ex.linkedCompetences = [];
        ex.linkedCompetenceIds = [];
        ex.options = {
          displayMode: 'table',
          showCodeCol: true,
          showTitleCol: true,
          showDescriptions: true,
          showLevelCol: true,
          showScoreCol: false,
          showCommentsCol: false,
          background: 'default',
          border: 'solid',
          padding: 'standard',
          compTitle: '',
          separatePage: false,
          pageOrientation: 'portrait'
        };
        break;

      case 'section_criteria':
        ex.title = 'Assessment Criteria & Evaluation Rubric';
        ex.instructions = '';
        ex.points = 0;
        ex.criteria = [];
        ex.linkedCriteria = [];
        ex.markingRubric = [];
        ex.options = {
          displayMode: 'matrix',
          rubricDisplayMode: 'matrix',
          showCriterionCol: true,
          showLevelsCol: true,
          showDescriptions: true,
          showRubricDescriptions: true,
          showMaxCol: true,
          showScoreCol: true,
          showCommentsCol: true,
          background: 'default',
          rubricBg: 'default',
          border: 'solid',
          rubricBorder: 'solid',
          padding: 'standard',
          rubricPadding: 'standard',
          showRubric: true,
          rubricTitle: '',
          separatePage: false,
          rubricSeparatePage: false,
          pageOrientation: 'portrait',
          rubricPageOrientation: 'portrait'
        };
        break;

      case 'section_grading_scale':
        ex.title = 'Grading Scale & Score Conversion';
        ex.instructions = '';
        ex.points = 0;
        ex.options = {
          displayMode: 'table',
          background: 'default',
          border: 'solid',
          padding: 'standard',
          showGradeCol: true,
          showThresholdCol: true,
          showPointsCol: true,
          showNotesCol: true,
          separatePage: false,
          pageOrientation: 'portrait'
        };
        break;

      case 'section_custom':
      case 'custom_block':
        ex.title = 'Custom Block';
        ex.instructions = '';
        ex.points = 0;
        ex.content = {
          mode: 'wysiwyg',
          html: '<p>Enter your custom content here. You can format text, insert tables, images, formulas, or custom layouts.</p>'
        };
        ex.options = {
          showTitle: true,
          showInstructions: true,
          background: 'default',
          border: 'solid',
          padding: 'standard'
        };
        break;

      case 'section_lines':
        ex.title = '';
        ex.instructions = '';
        ex.points = 0;
        ex.content = {
          lineCount: 6,
          lineStyle: 'solid',
          lineSpacing: 'standard',
          numberedLines: false
        };
        ex.options = {
          showTitle: true,
          showInstructions: true
        };
        break;

      case 'section_checklist':
        ex.title = 'Student Proofreading Checklist';
        ex.instructions = '';
        ex.points = 0;
        ex.content = {
          items: [
            'Structure & Paragraphs',
            'Spelling & Verb Tenses',
            'Punctuation & Capitalization',
            'Word Count Verified'
          ]
        };
        ex.options = {
          showTitle: true,
          showInstructions: true,
          checklistLayout: 'inline',
          checklistBg: 'amber',
          checklistPadding: 'standard',
          checklistBorder: 'solid'
        };
        break;

      case 'section_pdf':
        ex.title = 'Document: Reading Passage';
        ex.instructions = '';
        ex.points = 0;
        ex.forcePageBreak = true;
        ex.content = {
          pdfPath: '',
          pdfName: '',
          pdfSize: 0,
          totalPdfPages: 0,
          pageSelectionMode: 'all',
          pageRangeString: 'all',
          selectedPageNumbers: [],
          renderedPagesCache: {}
        };
        ex.options = {
          displayMode: 'full_page',
          separatePage: true,
          pageOrientation: 'portrait',
          fitMode: 'fit_page',
          customScalePercent: 100,
          showTitle: true,
          showInstructions: true,
          showPageNumbers: true,
          headerStyle: 'standard',
          includeInStudentTest: true,
          includeInTeacherKey: true
        };
        break;
    }

    TestCreatorService.ensureExerciseOptions(ex);
    return ex;
  };

  TestCreatorService.parsePageRange = function (rangeStr, totalPages) {
    if (!totalPages || totalPages < 1) totalPages = 1;
    if (!rangeStr || typeof rangeStr !== 'string' || rangeStr.trim().toLowerCase() === 'all') {
      var allPages = [];
      for (var i = 1; i <= totalPages; i++) allPages.push(i);
      return allPages;
    }
    var cleaned = rangeStr.trim();
    var parts = cleaned.split(/[,;\s]+/);
    var resultSet = new Set();
    parts.forEach(function (part) {
      if (!part) return;
      var rangeMatch = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
      if (rangeMatch) {
        var start = parseInt(rangeMatch[1], 10);
        var end = parseInt(rangeMatch[2], 10);
        if (!isNaN(start) && !isNaN(end)) {
          var minP = Math.max(1, Math.min(start, end));
          var maxP = Math.min(totalPages, Math.max(start, end));
          for (var p = minP; p <= maxP; p++) resultSet.add(p);
        }
      } else {
        var single = parseInt(part, 10);
        if (!isNaN(single) && single >= 1 && single <= totalPages) {
          resultSet.add(single);
        }
      }
    });
    var arr = Array.from(resultSet).sort(function (a, b) { return a - b; });
    return arr.length > 0 ? arr : [1];
  };

  // ── 3a. Exercise Customisation Options Initializer ───────────────────────
  TestCreatorService.ensureExerciseOptions = function (ex) {
    if (!ex) return {};
    if (!ex.options || typeof ex.options !== 'object') {
      ex.options = {};
    }
    var o = ex.options;
    switch (ex.type) {
      case 'section_competences':
        if (o.displayMode === undefined) o.displayMode = 'table';
        if (o.showCodeCol === undefined) o.showCodeCol = true;
        if (o.showTitleCol === undefined) o.showTitleCol = true;
        if (o.showDescriptions === undefined) o.showDescriptions = true;
        if (o.showLevelCol === undefined) o.showLevelCol = true;
        if (o.showScoreCol === undefined) o.showScoreCol = false;
        if (o.showCommentsCol === undefined) o.showCommentsCol = false;
        if (o.background === undefined) o.background = 'default';
        if (o.border === undefined) o.border = 'solid';
        if (o.padding === undefined) o.padding = 'standard';
        if (o.compTitle === undefined) o.compTitle = '';
        if (o.separatePage === undefined) o.separatePage = !!ex.forcePageBreak;
        if (o.pageOrientation === undefined) o.pageOrientation = 'portrait';
        break;

      case 'section_criteria':
        if (o.displayMode === undefined) o.displayMode = o.rubricDisplayMode || 'matrix';
        if (o.rubricDisplayMode === undefined) o.rubricDisplayMode = o.displayMode || 'matrix';
        if (o.showCriterionCol === undefined) o.showCriterionCol = true;
        if (o.showLevelsCol === undefined) o.showLevelsCol = true;
        if (o.showDescriptions === undefined) o.showDescriptions = (o.showRubricDescriptions !== undefined) ? o.showRubricDescriptions : true;
        if (o.showRubricDescriptions === undefined) o.showRubricDescriptions = (o.showDescriptions !== undefined) ? o.showDescriptions : true;
        if (o.showMaxCol === undefined) o.showMaxCol = true;
        if (o.showScoreCol === undefined) o.showScoreCol = true;
        if (o.showCommentsCol === undefined) o.showCommentsCol = true;
        if (o.levelSubs === undefined) o.levelSubs = o.rubricLevelSubs || {};
        if (o.rubricLevelSubs === undefined) o.rubricLevelSubs = o.levelSubs || {};
        if (o.background === undefined) o.background = o.rubricBg || 'default';
        if (o.rubricBg === undefined) o.rubricBg = o.background || 'default';
        if (o.border === undefined) o.border = o.rubricBorder || 'solid';
        if (o.rubricBorder === undefined) o.rubricBorder = o.border || 'solid';
        if (o.padding === undefined) o.padding = o.rubricPadding || 'standard';
        if (o.rubricPadding === undefined) o.rubricPadding = o.padding || 'standard';
        if (o.separatePage === undefined) o.separatePage = (o.rubricSeparatePage !== undefined) ? o.rubricSeparatePage : !!ex.forcePageBreak;
        if (o.rubricSeparatePage === undefined) o.rubricSeparatePage = o.separatePage;
        if (o.pageOrientation === undefined) o.pageOrientation = o.rubricPageOrientation || 'portrait';
        if (o.rubricPageOrientation === undefined) o.rubricPageOrientation = o.pageOrientation || 'portrait';
        break;

      case 'section_grading_scale':
        if (o.displayMode === undefined) o.displayMode = 'table';
        if (o.background === undefined) o.background = 'default';
        if (o.border === undefined) o.border = 'solid';
        if (o.padding === undefined) o.padding = 'standard';
        if (o.showGradeCol === undefined) o.showGradeCol = true;
        if (o.showThresholdCol === undefined) o.showThresholdCol = true;
        if (o.showPointsCol === undefined) o.showPointsCol = true;
        if (o.showNotesCol === undefined) o.showNotesCol = true;
        if (o.separatePage === undefined) o.separatePage = false;
        if (o.pageOrientation === undefined) o.pageOrientation = 'portrait';
        break;

      case 'section_custom':
      case 'custom_block':
        if (o.showTitle === undefined) o.showTitle = true;
        if (o.showInstructions === undefined) o.showInstructions = true;
        if (o.background === undefined) o.background = 'default';
        if (o.border === undefined) o.border = 'solid';
        if (o.padding === undefined) o.padding = 'standard';
        break;

      case 'section_pdf':
        if (o.displayMode === undefined) o.displayMode = 'full_page';
        if (o.separatePage === undefined) o.separatePage = true;
        if (o.pageOrientation === undefined) o.pageOrientation = 'portrait';
        if (o.fitMode === undefined) o.fitMode = 'fit_page';
        if (o.customScalePercent === undefined) o.customScalePercent = 100;
        if (o.showTitle === undefined) o.showTitle = true;
        if (o.showInstructions === undefined) o.showInstructions = true;
        if (o.showPageNumbers === undefined) o.showPageNumbers = true;
        if (o.includeInStudentTest === undefined) o.includeInStudentTest = true;
        if (o.includeInTeacherKey === undefined) o.includeInTeacherKey = true;
        break;

      case 'cloze':
        if (o.blankStyle === undefined) o.blankStyle = 'underline'; // 'underline' | 'bracketed_box' | 'length_dots'
        if (o.showFirstLetter === undefined) o.showFirstLetter = false;
        if (o.wordBankDistractors === undefined) o.wordBankDistractors = '';
        if (o.wordBankOrder === undefined) o.wordBankOrder = 'shuffled'; // 'shuffled' | 'alphabetical'
        break;

      case 'mcq':
        if (o.layout === undefined) o.layout = '2-columns'; // '2-columns' | '1-column' | 'inline'
        if (o.markerStyle === undefined) o.markerStyle = 'letters'; // 'letters' | 'checkbox' | 'circle' | 'numbers'
        if (o.shuffleOptions === undefined) o.shuffleOptions = false;
        break;

      case 'open_question':
        if (o.answerPrefix === undefined) o.answerPrefix = '';
        if (o.lengthGuidance === undefined) o.lengthGuidance = '';
        if (o.lineStyle === undefined) o.lineStyle = 'lines'; // 'lines' | 'dotted' | 'grid' | 'box'
        break;

      case 'composition':
        if (o.textGenre === undefined) o.textGenre = '';
        if (o.showGenreBadge === undefined) o.showGenreBadge = !!o.textGenre;
        if (o.showPrompts === undefined) o.showPrompts = true;
        if (o.showWritingLines === undefined) o.showWritingLines = true;
        if (o.showRubric === undefined) o.showRubric = true;
        if (o.wordCountMin === undefined) o.wordCountMin = 120;
        if (o.wordCountMax === undefined) o.wordCountMax = 180;
        if (o.lineStyle === undefined) o.lineStyle = 'solid'; // 'solid' | 'dashed' | 'dotted'
        if (o.lineHeight === undefined) o.lineHeight = 28; // in px
        if (o.lineThickness === undefined) o.lineThickness = 1; // in px
        if (o.showDraftBox === undefined) o.showDraftBox = false;
        if (o.draftStyle === undefined) o.draftStyle = 'box'; // 'box' | 'lines' | 'dotted' | 'grid'
        if (o.draftLines === undefined) o.draftLines = 6;
        if (o.draftHeight === undefined) o.draftHeight = 100;
        if (o.draftTitle === undefined) o.draftTitle = '';
        if (o.draftNote === undefined) o.draftNote = '';
        if (o.draftPlacement === undefined) o.draftPlacement = 'before'; // 'before' | 'after'
        if (o.showChecklist === undefined) o.showChecklist = false;
        if (o.checklistTitle === undefined) o.checklistTitle = '';
        if (o.checklistLayout === undefined) o.checklistLayout = 'inline'; // 'inline' | 'columns' | 'stacked'
        if (o.checklistBg === undefined) o.checklistBg = 'amber'; // 'amber' | 'white' | 'ivory' | 'light_gray' | 'tint' | 'none'
        if (o.checklistPadding === undefined) o.checklistPadding = 'standard'; // 'compact' | 'standard' | 'spacious'
        if (o.checklistBorder === undefined) o.checklistBorder = 'solid'; // 'solid' | 'neobrutalist' | 'dashed' | 'quote' | 'none'
        if (o.checklistItems === undefined) {
          o.checklistItems = [
            'Structure & Paragraphs',
            'Spelling & Verb Tenses',
            'Punctuation & Capitalization',
            'Word Count Verified'
          ];
        }
        if (!Array.isArray(o.componentOrder) || o.componentOrder.length === 0) {
          o.componentOrder = ['genreBadge', 'prompts', 'draftBox', 'writingLines', 'checklist', 'rubric'];
        }
        break;

      case 'matching':
        if (o.presentation === undefined) o.presentation = 'letter_boxes'; // 'letter_boxes' | 'connecting_lines' | 'table'
        if (o.colALabel === undefined) o.colALabel = 'Column A';
        if (o.colBLabel === undefined) o.colBLabel = 'Column B';
        if (o.distractors === undefined) o.distractors = '';
        break;

      case 'transformation':
      case 'sentence_transformation':
        if (o.wordConstraint === undefined) o.wordConstraint = 'Use between 2 and 5 words, including the word given.';
        if (o.allowContractionsNote === undefined) o.allowContractionsNote = true;
        if (o.keywordStyle === undefined) o.keywordStyle = 'capital_block'; // 'capital_block' | 'bracketed'
        break;

      case 'translation':
        if (o.direction === undefined) o.direction = 'English → French';
        if (o.showHints === undefined) o.showHints = true;
        if (o.lineStyle === undefined) o.lineStyle = 'lines';
        break;

      case 'picture_description':
        if (o.layout === undefined) o.layout = 'stacked'; // 'stacked' | 'side_by_side'
        if (o.imageSize === undefined) o.imageSize = 'medium'; // 'small' | 'medium' | 'large'
        if (o.targetVocab === undefined) o.targetVocab = '';
        if (o.figureLabel === undefined) o.figureLabel = 'Figure 1';
        break;

      case 'table_completion':
        if (o.tableStyle === undefined) o.tableStyle = 'grid'; // 'grid' | 'zebra' | 'scientific'
        if (o.textAlign === undefined) o.textAlign = 'left'; // 'left' | 'center'
        if (o.showWordBank === undefined) o.showWordBank = false;
        break;

      case 'odd_one_out':
        if (o.taskMode === undefined) o.taskMode = 'circle_and_justify'; // 'circle_and_justify' | 'circle_only' | 'cross_out'
        if (o.displayStyle === undefined) o.displayStyle = 'pill_chips'; // 'pill_chips' | 'plain_separated'
        break;

      case 'reading_comprehension':
        if (o.passageLayout === undefined) o.passageLayout = 'full_width'; // 'full_width' | 'two_columns'
        if (o.defaultLineCount === undefined) o.defaultLineCount = 2;
        if (o.vocabularyFootnotes === undefined) o.vocabularyFootnotes = '';
        break;
    }
    // Universal rubric display & layout options for exercises
    if (o.rubricDisplayMode === undefined) o.rubricDisplayMode = 'matrix';
    if (o.rubricBg === undefined) o.rubricBg = 'default';
    if (o.rubricPadding === undefined) o.rubricPadding = 'standard';
    if (o.rubricBorder === undefined) o.rubricBorder = 'solid';
    if (o.showRubricDescriptions === undefined) o.showRubricDescriptions = true;
    if (o.showCriterionCol === undefined) o.showCriterionCol = true;
    if (o.showLevelsCol === undefined) o.showLevelsCol = true;
    if (o.showMaxCol === undefined) o.showMaxCol = true;
    if (o.showScoreCol === undefined) o.showScoreCol = true;
    if (o.showCommentsCol === undefined) o.showCommentsCol = true;
    if (o.rubricSeparatePage === undefined) o.rubricSeparatePage = (o.separatePage !== undefined) ? o.separatePage : false;
    if (o.rubricPageOrientation === undefined) o.rubricPageOrientation = o.pageOrientation || 'portrait';
    if (o.showRubric === undefined) o.showRubric = true;
    if (o.rubricTitle === undefined) o.rubricTitle = '';
    return o;
  };

  // ── 3b. Backward-Compatible Exercise Normalizer ──────────────────────────
  TestCreatorService.normalizeExerciseItems = function (ex) {
    if (!ex || !ex.content) return;
    if (ex.type === 'cloze') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        var txt = typeof ex.content.text === 'string' ? ex.content.text : 'The weather today is [sunny] and the sky is [blue].';
        ex.content.items = [{ id: generateUUID(), text: txt }];
      }
    } else if (ex.type === 'open_question') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          prompt: ex.content.prompt || ex.prompt || 'Answer the following question clearly and concisely.',
          lineStyle: ex.content.lineStyle || 'lines',
          lineCount: Number(ex.content.lineCount) || 4,
          sampleAnswer: ex.content.sampleAnswer || ex.expectedAnswer || '',
          points: Number(ex.points) || 3
        }];
      }
    } else if (ex.type === 'composition') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          label: 'Writing Task',
          prompt: ex.content.prompt || 'Write a well-structured essay respecting the guidelines below.',
          targetWordCount: Number(ex.content.targetWordCount) || 150,
          minWordCount: Number(ex.content.minWordCount) || 120,
          maxWordCount: Number(ex.content.maxWordCount) || 180,
          lineCount: Number(ex.content.lineCount) || 18,
          lineStyle: ex.content.lineStyle || 'lines'
        }];
      }
    } else if (ex.type === 'picture_description') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          imagePath: ex.content.imagePath || '',
          imageCaption: ex.content.imageCaption || '',
          prompt: ex.content.prompt || 'Describe the scene depicted in the image.',
          lineStyle: ex.content.lineStyle || 'lines',
          lineCount: Number(ex.content.lineCount) || 8,
          modelAnswer: ex.content.modelAnswer || '',
          points: Number(ex.points) || 4
        }];
      }
    } else if (ex.type === 'mcq') {
      if (!Array.isArray(ex.content.questions) || ex.content.questions.length === 0) {
        if (Array.isArray(ex.content.options) && ex.content.options.length > 0) {
          var opts = ex.content.options.map(function (o) { return typeof o === 'string' ? o : (o.text || ''); });
          var corrects = [];
          ex.content.options.forEach(function (o, idx) {
            if (o && (o.isCorrect || o.correct)) corrects.push(idx);
          });
          if (corrects.length === 0 && ex.content.correctIndex !== undefined) corrects.push(ex.content.correctIndex);
          ex.content.questions = [{
            id: generateUUID(),
            prompt: ex.content.prompt || ex.prompt || 'Choose the correct answer:',
            options: opts,
            correctIndices: corrects,
            points: Number(ex.points) || 1
          }];
        } else {
          ex.content.questions = [{
            id: generateUUID(),
            prompt: 'Choose the correct answer:',
            options: ['Option A', 'Option B', 'Option C', 'Option D'],
            correctIndices: [0],
            points: 1
          }];
        }
      }
    } else if (ex.type === 'transformation' || ex.type === 'sentence_transformation') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          original: ex.content.original || ex.content.leadIn || 'He started working here two years ago.',
          keyword: ex.content.keyword || 'FOR',
          targetPrefix: ex.content.targetPrefix || ex.content.startOfSentence || 'He has worked here',
          targetSuffix: ex.content.targetSuffix || 'two years.',
          solution: ex.content.solution || ex.expectedAnswer || 'for'
        }];
      }
    } else if (ex.type === 'translation') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          sourceText: ex.content.sourceText || 'Where is the nearest train station?',
          modelTranslation: ex.content.modelTranslation || 'Où se trouve la gare la plus proche ?',
          allocatedLines: Number(ex.content.allocatedLines) || 2
        }];
      }
    } else if (ex.type === 'odd_one_out') {
      if (!Array.isArray(ex.content.items) || ex.content.items.length === 0) {
        ex.content.items = [{
          id: generateUUID(),
          words: ['Apple', 'Banana', 'Carrot', 'Orange'],
          intruder: 'Carrot',
          justificationKey: 'Carrot is a vegetable while the others are fruits.',
          pointsIntruder: 1,
          pointsJustification: 1
        }];
      }
    } else if (ex.type === 'reading_comprehension') {
      if (!Array.isArray(ex.content.subQuestions) || ex.content.subQuestions.length === 0) {
        ex.content.subQuestions = [{
          id: generateUUID(),
          prompt: 'Comprehension Question',
          answerType: 'short',
          solution: '',
          points: 1
        }];
      }
    }
  };

  // ── 4. Points Calculation Engine ──────────────────────────────────────────
  TestCreatorService.extractClozeBlanks = function (text) {
    if (!text || typeof text !== 'string') return [];
    var regex = /\[([^\]]+)\]/g;
    var blanks = [];
    var match;
    while ((match = regex.exec(text)) !== null) {
      blanks.push(match[1].trim());
    }
    return blanks;
  };

  // Attached rubric criteria of an exercise (own criteria first, then legacy markingRubric).
  TestCreatorService.getExerciseRubric = function (ex) {
    if (!ex) return [];
    if (Array.isArray(ex.criteria) && ex.criteria.length) return ex.criteria;
    if (Array.isArray(ex.markingRubric) && ex.markingRubric.length) return ex.markingRubric;
    return [];
  };

  TestCreatorService.rubricCriterionPoints = function (c) {
    var w = Number(c.weight || c.pointCoefficient) || 1;
    var cp = (c.maxPoints != null && c.maxPoints !== '')
      ? Number(c.maxPoints)
      : ((Array.isArray(c.grades) && c.grades.length && !isNaN(Number(c.grades[0])))
        ? Number(c.grades[0])
        : ((c.points != null && c.points !== '') ? Number(c.points) : 0));
    if (isNaN(cp)) cp = 0;
    return cp * w;
  };

  // True when the exercise takes its points from an attached rubric.
  // section_criteria blocks are display-only by default unless explicitly opted in.
  TestCreatorService.isPointsFromRubric = function (ex) {
    if (!ex) return false;
    if (ex.type === 'section_competences' || ex.type === 'section_grading_scale' || ex.type === 'section_checklist' || ex.type === 'section_lines' || ex.type === 'section_pdf') return false;
    if (ex.type === 'section_criteria' && ex.rubricCountInTotal !== true) return false;
    if (ex.rubricDisplayOnly === true) return false;
    return TestCreatorService.getExerciseRubric(ex).length > 0;
  };

  TestCreatorService.calculateExercisePoints = function (ex, testContext) {
    if (!ex) return 0;
    var pts = 0;
    var ppi = Number(ex.pointsPerItem) || 1;
    var ctx = testContext || (typeof currentTest !== 'undefined' ? currentTest : (typeof window !== 'undefined' ? window.currentTest : null));

    // Linked rubric is the source of truth for the exercise points.
    if (TestCreatorService.isPointsFromRubric(ex)) {
      if (ex._manualPoints === undefined && ex.type !== 'section_criteria' && ex.points != null) ex._manualPoints = ex.points;
      ex._pointsFromRubric = true;
      pts = TestCreatorService.getExerciseRubric(ex).reduce(function (sum, c) {
        return sum + TestCreatorService.rubricCriterionPoints(c);
      }, 0);
      ex.points = Math.round(pts * 10) / 10;
      return ex.points;
    }
    if (ex._pointsFromRubric) {
      // Rubric was unlinked: restore the previous manual value, then recompute normally.
      if (ex._manualPoints !== undefined) ex.points = ex._manualPoints;
      delete ex._manualPoints;
      delete ex._pointsFromRubric;
    }

    switch (ex.type) {
      case 'cloze':
        var ppb = Number(ex.pointsPerBlank || ex.pointsPerItem) || 1;
        if (Array.isArray(ex.content && ex.content.items) && ex.content.items.length > 0) {
          pts = ex.content.items.reduce(function (sum, it) {
            if (it.points != null && !isNaN(Number(it.points)) && Number(it.points) > 0) {
              return sum + Number(it.points);
            }
            var bCount = TestCreatorService.extractClozeBlanks(it.text).length;
            return sum + (bCount > 0 ? bCount * ppb : ppb);
          }, 0);
        } else {
          var blanksCount = TestCreatorService.extractClozeBlanks(ex.content && ex.content.text).length;
          pts = blanksCount > 0 ? blanksCount * ppb : Number(ex.points) || 1;
        }
        break;

      case 'mcq':
        var questions = (ex.content && ex.content.questions) || [];
        if ((!questions || !questions.length) && ex.content && Array.isArray(ex.content.options)) {
          pts = Number(ex.points) || 1;
        } else {
          pts = questions.reduce(function (sum, q) {
            return sum + (Number(q.points) || 1);
          }, 0);
          if (!questions.length) pts = Number(ex.points) || 1;
        }
        break;

      case 'open_question':
        if (Array.isArray(ex.content && ex.content.items) && ex.content.items.length > 0) {
          pts = ex.content.items.reduce(function (sum, it) {
            return sum + (Number(it.points) || 1);
          }, 0);
        } else {
          pts = Number(ex.points) || 3;
        }
        break;

      case 'composition':
        var rubric = (Array.isArray(ex.criteria) && ex.criteria.length)
          ? ex.criteria
          : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
        if (rubric.length > 0) {
          pts = rubric.reduce(function (sum, r) {
            var w = Number(r.weight) || 1;
            return sum + ((Number(r.maxPoints) || 0) * w);
          }, 0);
        } else if (Array.isArray(ex.content && ex.content.items) && ex.content.items.length > 1) {
          pts = (Number(ex.points) || 10) * ex.content.items.length;
        } else {
          pts = Number(ex.points) || 10;
        }
        break;

      case 'matching':
        var pairs = (ex.content && ex.content.pairs) || [];
        pts = pairs.length * ppi;
        break;

      case 'transformation':
      case 'sentence_transformation':
        var tItems = (ex.content && ex.content.items) || [];
        pts = tItems.length * ppi;
        break;

      case 'translation':
        var trItems = (ex.content && ex.content.items) || [];
        pts = trItems.length * ppi;
        break;

      case 'table_completion':
        var rows = (ex.content && ex.content.rows) || [];
        var blankCount = 0;
        rows.forEach(function (r) {
          (r || []).forEach(function (cell) {
            if (cell && cell.isBlank) blankCount++;
          });
        });
        pts = blankCount * ppi;
        break;

      case 'odd_one_out':
        var oItems = (ex.content && ex.content.items) || [];
        pts = oItems.reduce(function (sum, item) {
          return sum + (Number(item.pointsIntruder) || 1) + (Number(item.pointsJustification) || 1);
        }, 0);
        break;

      case 'reading_comprehension':
        var subQs = (ex.content && ex.content.subQuestions) || [];
        pts = subQs.reduce(function (sum, q) {
          return sum + (Number(q.points) || 1);
        }, 0);
        break;

      case 'picture_description':
        if (Array.isArray(ex.content && ex.content.items) && ex.content.items.length > 0) {
          pts = ex.content.items.reduce(function (sum, it) {
            return sum + (Number(it.points) || 1);
          }, 0);
        } else {
          pts = Number(ex.points) || 4;
        }
        break;

      case 'section_competences':
      case 'section_grading_scale':
      case 'section_checklist':
      case 'section_pdf':
        pts = 0;
        break;

      case 'section_criteria':
        var sCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
          ? ex.criteria
          : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length)
            ? ex.markingRubric
            : ((Array.isArray(ex.linkedCriteria) && ex.linkedCriteria.length) ? ex.linkedCriteria : []));
        if (sCrits.length > 0) {
          pts = sCrits.reduce(function (sum, c) {
            var w = Number(c.weight || c.pointCoefficient) || 1;
            var cp = (c.maxPoints != null && c.maxPoints !== '')
              ? Number(c.maxPoints)
              : ((Array.isArray(c.grades) && c.grades.length && !isNaN(Number(c.grades[0])))
                ? Number(c.grades[0])
                : ((c.points != null && c.points !== '') ? Number(c.points) : 0));
            if (isNaN(cp)) cp = 0;
            return sum + (cp * w);
          }, 0);
        } else if (ctx && Array.isArray(ctx.criteria) && ctx.criteria.length > 0) {
          pts = ctx.criteria.reduce(function (sum, c) {
            var w = Number(c.weight || c.pointCoefficient) || 1;
            var cp = (c.maxPoints != null && c.maxPoints !== '')
              ? Number(c.maxPoints)
              : ((Array.isArray(c.grades) && c.grades.length && !isNaN(Number(c.grades[0])))
                ? Number(c.grades[0])
                : ((c.points != null && c.points !== '') ? Number(c.points) : 0));
            if (isNaN(cp)) cp = 0;
            return sum + (cp * w);
          }, 0);
        } else if (ex.points != null && !isNaN(Number(ex.points))) {
          pts = Number(ex.points);
        } else {
          pts = 0;
        }
        break;

      case 'section_custom':
      case 'custom_block':
      case 'section_lines':
        pts = Number(ex.points) || 0;
        break;

      default:
        pts = Number(ex.points) || 1;
        break;
    }

    ex.points = Math.round(pts * 10) / 10;
    return ex.points;
  };

  // Single source of truth for test point totals & breakdown (Option A):
  // - Exercises own the points.
  // - Global test.criteria are display-only unless test.criteriaCountInTotal === true.
  // - section_criteria blocks are display-only unless explicitly opted in.
  TestCreatorService.getPointsBreakdown = function (test) {
    if (!test) {
      return { exercisePts: 0, globalCriteriaPts: 0, criteriaIncludedInTotal: false, totalPts: 0 };
    }
    var exercisePts = 0;
    if (Array.isArray(test.exercises)) {
      test.exercises.forEach(function (ex) {
        if (!ex) return;
        if (ex.type === 'section_criteria' && ex.rubricCountInTotal !== true) return;
        exercisePts += TestCreatorService.calculateExercisePoints(ex, test);
      });
    }
    var examCrits = (Array.isArray(test.criteria) && test.criteria.length)
      ? test.criteria
      : ((Array.isArray(test.linkedCriteria) && test.linkedCriteria.length) ? test.linkedCriteria : []);
    var globalCriteriaPts = examCrits.reduce(function (sum, c) {
      return sum + TestCreatorService.rubricCriterionPoints(c);
    }, 0);
    exercisePts = Math.round(exercisePts * 10) / 10;
    globalCriteriaPts = Math.round(globalCriteriaPts * 10) / 10;
    var criteriaIncludedInTotal = test.criteriaCountInTotal === true;
    var totalPts = Math.round((exercisePts + (criteriaIncludedInTotal ? globalCriteriaPts : 0)) * 10) / 10;
    return {
      exercisePts: exercisePts,
      globalCriteriaPts: globalCriteriaPts,
      criteriaIncludedInTotal: criteriaIncludedInTotal,
      totalPts: totalPts
    };
  };

  TestCreatorService.calculateTotalTestPoints = function (test) {
    return TestCreatorService.getPointsBreakdown(test).totalPts;
  };

  // ── 5. Variant Generator (Group A / Group B) ──────────────────────────────
  function shuffleArray(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  TestCreatorService.generateVariant = function (test, variantLetter) {
    var vLetter = (variantLetter || 'A').toUpperCase();
    var clone = JSON.parse(JSON.stringify(test));
    clone.variant = vLetter;

    if (vLetter === 'A') {
      return clone;
    }

    // For Group B: Scramble options and pairs within exercises
    clone.exercises.forEach(function (ex) {
      if (ex.type === 'mcq' && ex.content && Array.isArray(ex.content.questions)) {
        ex.content.questions.forEach(function (q) {
          if (Array.isArray(q.options) && q.options.length > 1) {
            var correctTexts = (q.correctIndices || []).map(function (idx) {
              return q.options[idx];
            });
            q.options = shuffleArray(q.options);
            // Re-map correct indices
            q.correctIndices = [];
            correctTexts.forEach(function (txt) {
              var newIdx = q.options.indexOf(txt);
              if (newIdx !== -1) q.correctIndices.push(newIdx);
            });
          }
        });
      } else if (ex.type === 'matching' && ex.content && Array.isArray(ex.content.pairs)) {
        ex.content.pairs = shuffleArray(ex.content.pairs);
      } else if (ex.type === 'odd_one_out' && ex.content && Array.isArray(ex.content.items)) {
        ex.content.items.forEach(function (item) {
          if (Array.isArray(item.words)) {
            item.words = shuffleArray(item.words);
          }
        });
      } else if (ex.type === 'translation' && ex.content && Array.isArray(ex.content.items)) {
        ex.content.items = shuffleArray(ex.content.items);
      } else if (ex.type === 'transformation' && ex.content && Array.isArray(ex.content.items)) {
        ex.content.items = shuffleArray(ex.content.items);
      } else if (ex.type === 'cloze' && ex.content && Array.isArray(ex.content.items) && ex.content.items.length > 1) {
        ex.content.items = shuffleArray(ex.content.items);
      } else if (ex.type === 'open_question' && ex.content && Array.isArray(ex.content.items) && ex.content.items.length > 1) {
        ex.content.items = shuffleArray(ex.content.items);
      } else if (ex.type === 'picture_description' && ex.content && Array.isArray(ex.content.items) && ex.content.items.length > 1) {
        ex.content.items = shuffleArray(ex.content.items);
      }
    });

    return clone;
  };

  // ── 6. Student Variant Assignment Algorithms ──────────────────────────────
  TestCreatorService.assignVariantsToStudents = function (students, mode, options) {
    if (!Array.isArray(students)) return {};
    var assignments = {}; // studentId -> 'A' | 'B'
    var opts = options || {};

    if (mode === 'seating' && opts.classPlan && Array.isArray(opts.classPlan.desks)) {
      var deskMap = {};
      opts.classPlan.desks.forEach(function (d) {
        if (d.studentId) deskMap[d.studentId] = d;
      });

      students.forEach(function (st, idx) {
        var desk = deskMap[st.id];
        if (desk && typeof desk.row === 'number' && typeof desk.col === 'number') {
          assignments[st.id] = (desk.row + desk.col) % 2 === 0 ? 'A' : 'B';
        } else {
          assignments[st.id] = idx % 2 === 0 ? 'A' : 'B';
        }
      });
    } else if (mode === 'manual' && opts.manualMap) {
      students.forEach(function (st, idx) {
        assignments[st.id] = opts.manualMap[st.id] || (idx % 2 === 0 ? 'A' : 'B');
      });
    } else {
      // Default: Alternating roster
      students.forEach(function (st, idx) {
        assignments[st.id] = idx % 2 === 0 ? 'A' : 'B';
      });
    }

    return assignments;
  };

  // ── 7. Database Auto-Saver Helper ─────────────────────────────────────────
  TestCreatorService.saveExerciseToDatabase = async function (exercise, subject, customTitle) {
    if (!exercise || !window.Desktop || !window.Desktop.isElectron) return false;
    try {
      var filename = 'custom-test-exercises.js';
      var legacyFilename = 'custom-test-exercises.json';
      var records = [];
      if (typeof window.Desktop.readText === 'function') {
        var rawTxt = await window.Desktop.readText('customExercises', filename);
        if (rawTxt && rawTxt.ok && rawTxt.content) {
          try {
            var s = rawTxt.content.indexOf('['), e = rawTxt.content.lastIndexOf(']');
            if (s !== -1 && e > s) {
              var parsed = JSON.parse(rawTxt.content.slice(s, e + 1));
              if (Array.isArray(parsed)) records = parsed;
            }
          } catch (_) {}
        }
      }
      if (!records.length && typeof window.Desktop.readJson === 'function') {
        var existing = await window.Desktop.readJson('customExercises', legacyFilename);
        if (existing && existing.ok && Array.isArray(existing.data)) records = existing.data;
      }

      var typeMeta = (TestCreatorService.EXERCISE_TYPES || []).find(function (t) { return t.id === exercise.type; });
      var cleanContent = exercise.content ? JSON.parse(JSON.stringify(exercise.content)) : {};
      if (cleanContent && cleanContent.renderedPagesCache) {
        cleanContent.renderedPagesCache = {};
      }

      var resolvedTitle = (customTitle && String(customTitle).trim())
        ? String(customTitle).trim()
        : ((exercise.title && String(exercise.title).trim()) ? exercise.title : (typeMeta ? typeMeta.name : 'Exercise'));

      var entry = {
        id: exercise.id || generateUUID(),
        title: resolvedTitle,
        type: exercise.type || 'cloze',
        subject: subject || 'general',
        instructions: exercise.instructions || '',
        points: (exercise.points !== undefined && exercise.points !== null) ? exercise.points : 0,
        pointsPerItem: exercise.pointsPerItem || 1,
        content: cleanContent,
        options: exercise.options ? JSON.parse(JSON.stringify(exercise.options)) : undefined,
        lineBlocks: Array.isArray(exercise.lineBlocks) ? JSON.parse(JSON.stringify(exercise.lineBlocks)) : undefined,
        markingRubric: exercise.markingRubric || [],
        criteria: Array.isArray(exercise.criteria) ? JSON.parse(JSON.stringify(exercise.criteria)) : undefined,
        linkedCriteria: Array.isArray(exercise.linkedCriteria) ? JSON.parse(JSON.stringify(exercise.linkedCriteria)) : undefined,
        answerKey: exercise.answerKey || '',
        linkedCompetenceIds: exercise.linkedCompetenceIds || [],
        linkedCompetences: Array.isArray(exercise.linkedCompetences) ? JSON.parse(JSON.stringify(exercise.linkedCompetences)) : undefined,
        scaleModelId: exercise.scaleModelId || undefined,
        gradingScale: exercise.gradingScale ? JSON.parse(JSON.stringify(exercise.gradingScale)) : undefined,
        exportStyle: exercise.exportStyle ? JSON.parse(JSON.stringify(exercise.exportStyle)) : undefined,
        tags: Array.isArray(exercise.tags) ? exercise.tags.slice() : undefined,
        forcePageBreak: !!exercise.forcePageBreak,
        customHtmlMode: !!exercise.customHtmlMode,
        customHtml: exercise.customHtml || undefined,
        customCss: exercise.customCss || undefined,
        savedAt: Date.now()
      };

      var existingIdx = records.findIndex(function (r) { return r.id === entry.id; });
      if (existingIdx !== -1) {
        records[existingIdx] = entry;
      } else {
        records.unshift(entry);
      }

      var content = '// customExerciseBank\n// lastModified: ' + new Date().toISOString() + '\nconst customExerciseBank = ' + JSON.stringify(records, null, 2) + ';\n';
      if (typeof window.Desktop.saveText === 'function') {
        await window.Desktop.saveText('customExercises', filename, content);
        if (typeof window.Desktop.deleteFile === 'function') {
          window.Desktop.deleteFile('customExercises', legacyFilename).catch(function () {});
        }
      } else {
        await window.Desktop.saveJson('customExercises', filename, records);
      }
      return true;
    } catch (e) {
      console.warn('TestCreatorService: Failed to save exercise to database:', e);
      return false;
    }
  };

  // ── 8. Grade Sheet & Competence Portfolio Integrations ─────────────────────
  TestCreatorService.prepareGradeSheetEvaluation = function (test) {
    if (!test) return null;
    var totalPts = TestCreatorService.calculateTotalTestPoints(test);
    var subCriteria = (test.exercises || []).map(function (ex, idx) {
      return {
        id: ex.id || generateUUID(),
        title: (ex.title || ('Exercise ' + (idx + 1))) + ' (' + (ex.type || 'task') + ')',
        maxPoints: Number(ex.points) || 1,
        pointCoefficient: 1,
        linkedCompetenceIds: ex.linkedCompetenceIds || []
      };
    });

    return {
      id: generateUUID(),
      name: test.title || 'Test Evaluation',
      type: 'test',
      date: test.date || new Date().toISOString().split('T')[0],
      maxScore: totalPts,
      coefficient: 1,
      scaleModelId: test.scaleModelId || 'pts_20',
      scaleBank: test.scaleBank || null,
      scaleModel: test.scaleModel || null,
      term: 't1',
      criteria: subCriteria,
      linkedTestId: test.id
    };
  };

  TestCreatorService.registerInGradeSheet = async function (test, classId, termId) {
    if (!window.Desktop || !window.Desktop.isElectron || !test || !classId) {
      return { ok: false, error: 'Desktop bridge or parameters missing' };
    }
    try {
      var fileName = classId + '.json';
      var readRes = await window.Desktop.readJson('grades', fileName);
      var gradeData = (readRes && readRes.ok && readRes.data) ? readRes.data : { evaluations: [] };
      if (!Array.isArray(gradeData.evaluations)) gradeData.evaluations = [];

      var evalObj = TestCreatorService.prepareGradeSheetEvaluation(test);
      if (termId) evalObj.term = termId;

      var existingIdx = gradeData.evaluations.findIndex(function (e) {
        return e.linkedTestId === test.id || (e.name === test.title && e.date === test.date);
      });

      if (existingIdx !== -1) {
        gradeData.evaluations[existingIdx] = evalObj;
      } else {
        gradeData.evaluations.push(evalObj);
      }

      await window.Desktop.saveJson('grades', fileName, gradeData);
      return { ok: true, evaluation: evalObj };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  };

  TestCreatorService.registerCompetencesInPortfolio = async function (test) {
    if (!test || !Array.isArray(test.linkedCompetenceIds) || !test.linkedCompetenceIds.length) {
      return false;
    }
    try {
      if (root.CompetenceAggregatorService && typeof root.CompetenceAggregatorService.clearCache === 'function') {
        root.CompetenceAggregatorService.clearCache();
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  // ── 9. HTML & Print Multi-Format Exporter ──────────────────────────────────
  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  TestCreatorService.getThemeCss = function (themeName) {
    var rawTheme = String(themeName || 'academic').trim();
    var theme = 'academic';
    if (rawTheme === 'export-light-neobrutalist.css' || rawTheme === 'neobrutalist' || rawTheme === 'light neobrutalist') {
      theme = 'neobrutalist';
    } else if (rawTheme === 'export-dys.css' || rawTheme === 'dyslexic' || rawTheme === 'dys' || rawTheme === 'dyslexic & adhd friendly') {
      theme = 'dyslexic';
    } else if (rawTheme === 'export-modern.css' || rawTheme === 'modern' || rawTheme === 'modern minimalist') {
      theme = 'modern';
    } else if (rawTheme === 'export-plain.css' || rawTheme === 'plain' || rawTheme === 'eco' || rawTheme === 'plain / eco (black & white)') {
      theme = 'plain';
    } else {
      theme = 'academic';
    }
    var css = '';

    if (theme === 'neobrutalist') {
      css = [
        'body { font-family: var(--exp-font-family, "Lexend", system-ui, sans-serif); color: var(--exp-text-color, #1e293b); background: var(--exp-bg-page, #f5f5f0); margin: 0; padding: 20px; font-size: var(--exp-font-size, 11pt); line-height: var(--exp-line-height, 1.45); letter-spacing: var(--exp-letter-spacing, normal); word-spacing: var(--exp-word-spacing, normal); }',
        '.exam-sheet { max-width: 800px; margin: 0 auto; }',
        '.exam-header { border: var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius, 10px); box-shadow: var(--exp-shadow, 4px 4px 0 #555555); padding: 14px 18px; margin-bottom: 24px; background: var(--exp-bg-surface, #ffffff); break-after: avoid; page-break-after: avoid; }',
        '.exam-title { font-size: 18pt; font-weight: 800; margin: 0 0 10px; text-transform: uppercase; letter-spacing: -0.5px; border-bottom: var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); padding-bottom: 6px; color: var(--exp-text-color, #1e293b); }',
        '.header-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 10pt; font-weight: 700; }',
        '.header-item { padding: 4px 0; }',
        '.header-item span.lbl { text-transform: uppercase; font-size: 8pt; color: var(--exp-text-muted, #64748b); display: block; }',
        '.score-badge-box { grid-column: span 3; display: flex; justify-content: space-between; align-items: center; border-top: var(--exp-border-width, 2px) dashed var(--exp-border-color, #333333); margin-top: 8px; padding-top: 8px; font-weight: 800; font-size: 11pt; }',
        '.exercise-card { border: var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius, 10px); box-shadow: var(--exp-shadow, 3px 3px 0 #555555); padding: 14px 16px; margin-bottom: 20px; background: var(--exp-bg-surface, #ffffff); break-inside: auto; page-break-inside: auto; }',
        '.exercise-card:first-of-type:not(.page-break-before) { break-before: avoid; page-break-before: avoid; }',
        '.exercise-header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); padding-bottom: 6px; margin-bottom: 10px; break-after: avoid; page-break-after: avoid; }',
        '.exercise-title { font-size: 12pt; font-weight: 800; text-transform: uppercase; color: var(--exp-text-color, #1e293b); }',
        '.exercise-points { background: var(--exp-border-color, #333333); color: #ffffff; padding: 3px 8px; border-radius: var(--exp-border-radius-sm, 4px); font-size: 9pt; font-weight: 800; }',
        '.exercise-instructions { font-style: italic; font-size: 10pt; color: var(--exp-text-muted, #4b5563); margin-bottom: 12px; break-after: avoid; page-break-after: avoid; }',
        '.cloze-text { font-size: 11pt; line-height: 2.2; }',
        '.cloze-blank { display: inline-block; min-width: 90px; border-bottom: var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); text-align: center; font-weight: 700; color: var(--exp-text-color, #1e293b); padding: 0 4px; }',
        '.cloze-blank.teacher-key { color: var(--exp-accent-coral, #c96b6b); border-color: var(--exp-accent-coral, #c96b6b); }',
        '.word-bank-pool { display: flex; flex-wrap: wrap; gap: 6px; border: var(--exp-border-width, 1.5px) dashed var(--exp-border-color, #333333); border-radius: var(--exp-border-radius-sm, 6px); padding: 8px; margin-bottom: 12px; background: var(--exp-bg-alt, #fdfdfa); font-size: 9.5pt; font-weight: 700; }',
        '.word-chip { background: var(--exp-bg-surface, #ffffff); border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); padding: 2px 8px; border-radius: var(--exp-border-radius-sm, 4px); box-shadow: var(--exp-shadow-sm, 1px 1px 0 #555555); }',
        '.mcq-item { margin-bottom: 12px; font-size: 10.5pt; }',
        '.mcq-prompt { font-weight: 700; margin-bottom: 6px; }',
        '.mcq-options { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding-left: 10px; }',
        '.mcq-option { display: flex; align-items: center; gap: 8px; font-size: 10pt; }',
        '.mcq-box { width: 14px; height: 14px; border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius-sm, 3px); display: inline-block; }',
        '.mcq-option.correct .mcq-box { background: var(--exp-accent-coral, #c96b6b); border-color: var(--exp-accent-coral, #c96b6b); }',
        '.mcq-option.correct { color: var(--exp-accent-coral, #c96b6b); font-weight: 800; }',
        '.writing-lines { margin-top: 8px; }',
        '.writing-lines.dotted-lines .writing-line, .writing-line.dotted { border-bottom-style: dotted; }',
        '.writing-lines.dashed-lines .writing-line, .writing-line.dashed { border-bottom-style: dashed; }',
        '.writing-lines.solid-lines .writing-line, .writing-line.solid { border-bottom-style: solid; }',
        '.writing-line { border-bottom: 1px solid var(--exp-text-muted, #94a3b8); height: 26px; }',
        '.writing-grid { height: 120px; border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius-sm, 6px); background-size: 20px 20px; background-image: linear-gradient(to right, #e5e5e5 1px, transparent 1px), linear-gradient(to bottom, #e5e5e5 1px, transparent 1px); }',
        '.writing-box { min-height: 90px; border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius-sm, 6px); margin-top: 8px; padding: 8px; }',
        '.table-exercise { width: 100%; border-collapse: var(--exp-table-border-collapse, collapse); border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius, 0px); box-shadow: var(--exp-table-shadow, none); background: var(--exp-bg-surface, #ffffff); margin-top: 10px; font-size: 10pt; }',
        '.table-exercise th, .table-exercise td { border: var(--exp-table-cell-border, var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333)); padding: 6px 10px; text-align: left; color: var(--exp-text-color, #1e293b); }',
        '.table-exercise th { background: var(--exp-table-th-bg, #f0f0eb); font-weight: 800; }',
        '.table-blank-cell { background: var(--exp-bg-surface, #ffffff); color: var(--exp-text-color, #1e293b); min-height: 24px; }',
        '.table-blank-cell.teacher-key { color: var(--exp-accent-coral, #c96b6b); font-weight: 800; }',
        '.matching-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px dashed var(--exp-border-color, #cbd5e1); font-size: 10.5pt; }',
        '.matching-box { width: 34px; height: 22px; border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius-sm, 4px); text-align: center; line-height: 22px; font-weight: 800; }',
        '.rubric-table { width: 100%; border-collapse: var(--exp-table-border-collapse, collapse); border: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); border-radius: var(--exp-border-radius, 0px); box-shadow: var(--exp-table-shadow, none); background: var(--exp-bg-surface, #ffffff); margin-top: 10px; font-size: 9pt; }',
        '.rubric-table th, .rubric-table td { border: var(--exp-table-cell-border, var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333)); padding: 4px 8px; color: var(--exp-text-color, #1e293b); }',
        '.rubric-table th { background: var(--exp-table-th-bg, #f0f0eb); font-weight: 700; }',
        '.page-break-before { page-break-before: always; }',
        '@media print { body { padding: 0; background: var(--exp-bg-page, #ffffff); } .exercise-card, .exam-header { box-shadow: none; border-color: var(--exp-border-color, #333333); } }'
      ].join('\n');
    } else if (theme === 'modern') {
      css = [
        'body { font-family: "Inter", system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 24px; font-size: 11pt; line-height: 1.5; }',
        '.exam-sheet { max-width: 820px; margin: 0 auto; }',
        '.exam-header { border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 14px 18px; margin-bottom: 24px; background: #f8fafc; break-after: avoid; page-break-after: avoid; }',
        '.exam-title { font-size: 18pt; font-weight: 700; margin: 0 0 10px; color: #0f172a; letter-spacing: -0.02em; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 6px; }',
        '.header-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 10pt; font-weight: 600; }',
        '.header-item { padding: 4px 0; }',
        '.header-item span.lbl { text-transform: uppercase; font-size: 8pt; color: #64748b; display: block; }',
        '.score-badge-box { grid-column: span 3; display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #e2e8f0; margin-top: 8px; padding-top: 8px; font-weight: 700; font-size: 11pt; }',
        '.exercise-card { border: 1.5px solid #e2e8f0; border-radius: 8px; box-shadow: 0 1px 3px 0 rgba(0,0,0,0.06); padding: 14px 16px; margin-bottom: 20px; background: #ffffff; break-inside: auto; page-break-inside: auto; }',
        '.exercise-card:first-of-type:not(.page-break-before) { break-before: avoid; page-break-before: avoid; }',
        '.exercise-header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 10px; break-after: avoid; page-break-after: avoid; }',
        '.exercise-title { font-size: 12pt; font-weight: 700; color: #0f172a; }',
        '.exercise-points { background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; padding: 2px 8px; border-radius: 9999px; font-size: 9pt; font-weight: 700; }',
        '.exercise-instructions { font-style: italic; font-size: 10pt; color: #475569; margin-bottom: 12px; break-after: avoid; page-break-after: avoid; }',
        '.cloze-text { font-size: 11pt; line-height: 2.2; }',
        '.cloze-blank { display: inline-block; min-width: 90px; border-bottom: 1.5px solid #475569; text-align: center; font-weight: 600; color: #0f172a; padding: 0 4px; }',
        '.cloze-blank.teacher-key { color: #dc2626; border-color: #dc2626; }',
        '.word-bank-pool { display: flex; flex-wrap: wrap; gap: 6px; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 8px; margin-bottom: 12px; background: #f8fafc; font-size: 9.5pt; font-weight: 600; }',
        '.word-chip { background: #ffffff; border: 1px solid #cbd5e1; padding: 2px 8px; border-radius: 4px; }',
        '.mcq-item { margin-bottom: 12px; font-size: 10.5pt; }',
        '.mcq-prompt { font-weight: 600; margin-bottom: 6px; }',
        '.mcq-options { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding-left: 10px; }',
        '.mcq-option { display: flex; align-items: center; gap: 8px; font-size: 10pt; }',
        '.mcq-box { width: 14px; height: 14px; border: 1.5px solid #64748b; border-radius: 3px; display: inline-block; }',
        '.mcq-option.correct .mcq-box { background: #dc2626; border-color: #dc2626; }',
        '.mcq-option.correct { color: #dc2626; font-weight: 700; }',
        '.writing-lines { margin-top: 8px; }',
        '.writing-line { border-bottom: 1px solid #cbd5e1; height: 26px; }',
        '.writing-grid { height: 120px; border: 1px solid #cbd5e1; border-radius: 6px; background-size: 20px 20px; background-image: linear-gradient(to right, #f1f5f9 1px, transparent 1px), linear-gradient(to bottom, #f1f5f9 1px, transparent 1px); }',
        '.writing-box { min-height: 90px; border: 1px solid #cbd5e1; border-radius: 6px; margin-top: 8px; padding: 8px; }',
        '.table-exercise { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10pt; }',
        '.table-exercise th, .table-exercise td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }',
        '.table-exercise th { background: #f1f5f9; font-weight: 700; }',
        '.table-blank-cell { background: #ffffff; color: #0f172a; min-height: 24px; }',
        '.table-blank-cell.teacher-key { color: #dc2626; font-weight: 700; }',
        '.matching-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; font-size: 10.5pt; }',
        '.matching-box { width: 34px; height: 22px; border: 1.5px solid #64748b; border-radius: 4px; text-align: center; line-height: 22px; font-weight: 700; }',
        '.rubric-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 9pt; }',
        '.rubric-table th, .rubric-table td { border: 1px solid #cbd5e1; padding: 4px 8px; }',
        '.rubric-table th { background: #f1f5f9; font-weight: 700; }',
        '.page-break-before { page-break-before: always; }',
        '@media print { body { padding: 0; background: #ffffff; } .exercise-card, .exam-header { box-shadow: none; } }'
      ].join('\n');
    } else if (theme === 'plain') {
      css = [
        'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #000000; background: #ffffff; margin: 0; padding: 20px; font-size: 11pt; line-height: 1.45; }',
        '.exam-sheet { max-width: 820px; margin: 0 auto; }',
        '.exam-header { border: 1px solid #000000; padding: 12px 16px; margin-bottom: 20px; background: #ffffff; break-after: avoid; page-break-after: avoid; }',
        '.exam-title { font-size: 16pt; font-weight: bold; margin: 0 0 8px; text-transform: uppercase; border-bottom: 1px solid #000000; padding-bottom: 4px; }',
        '.header-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-size: 10pt; }',
        '.header-item span.lbl { font-weight: bold; margin-right: 4px; text-transform: uppercase; font-size: 8pt; display: block; }',
        '.score-badge-box { grid-column: span 3; display: flex; justify-content: space-between; border-top: 1px solid #000000; margin-top: 6px; padding-top: 6px; font-weight: bold; }',
        '.exercise-card { border: 1px solid #000000; padding: 12px 14px; margin-bottom: 18px; background: #ffffff; break-inside: auto; page-break-inside: auto; }',
        '.exercise-card:first-of-type:not(.page-break-before) { break-before: avoid; page-break-before: avoid; }',
        '.exercise-header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #000000; padding-bottom: 4px; margin-bottom: 8px; break-after: avoid; page-break-after: avoid; }',
        '.exercise-title { font-size: 11.5pt; font-weight: bold; }',
        '.exercise-points { border: 1px solid #000000; padding: 1px 6px; font-size: 9pt; font-weight: bold; }',
        '.exercise-instructions { font-style: italic; font-size: 10pt; margin-bottom: 10px; break-after: avoid; page-break-after: avoid; }',
        '.cloze-text { font-size: 11pt; line-height: 2.2; }',
        '.cloze-blank { display: inline-block; min-width: 90px; border-bottom: 1px solid #000000; text-align: center; font-weight: bold; }',
        '.cloze-blank.teacher-key { font-weight: bold; text-decoration: underline; }',
        '.word-bank-pool { border: 1px solid #000000; padding: 6px 10px; margin-bottom: 10px; font-size: 9.5pt; }',
        '.word-chip { display: inline-block; border: 1px solid #000000; padding: 1px 6px; margin: 2px 4px; }',
        '.mcq-item { margin-bottom: 10px; font-size: 10.5pt; }',
        '.mcq-prompt { font-weight: bold; margin-bottom: 4px; }',
        '.mcq-options { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding-left: 10px; }',
        '.mcq-option { display: flex; align-items: center; gap: 6px; font-size: 10pt; }',
        '.mcq-box { width: 12px; height: 12px; border: 1px solid #000000; display: inline-block; }',
        '.mcq-option.correct { font-weight: bold; }',
        '.mcq-option.correct .mcq-box { background: #000000; }',
        '.writing-lines { margin-top: 6px; }',
        '.writing-line { border-bottom: 1px solid #000000; height: 26px; }',
        '.writing-grid { height: 120px; border: 1px solid #000000; }',
        '.writing-box { min-height: 90px; border: 1px solid #000000; margin-top: 6px; padding: 6px; }',
        '.table-exercise { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10pt; }',
        '.table-exercise th, .table-exercise td { border: 1px solid #000000; padding: 5px 8px; text-align: left; }',
        '.table-exercise th { background: transparent; font-weight: bold; }',
        '.matching-row { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px dotted #000000; font-size: 10.5pt; }',
        '.matching-box { width: 28px; height: 20px; border: 1px solid #000000; text-align: center; line-height: 20px; font-weight: bold; }',
        '.rubric-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9pt; }',
        '.rubric-table th, .rubric-table td { border: 1px solid #000000; padding: 4px 6px; }',
        '.page-break-before { page-break-before: always; }',
        '@media print { body { padding: 0; } }'
      ].join('\n');
    } else if (theme === 'dyslexic') {
      css = [
        'body { font-family: "OpenDyslexic", "Lexend", sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; font-size: 12pt; line-height: 1.8; letter-spacing: 0.6px; word-spacing: 2px; }',
        '.exam-sheet { max-width: 820px; margin: 0 auto; }',
        '.exam-header { border: 2px solid #222; border-radius: 8px; padding: 16px; margin-bottom: 24px; background: #fdfdf6; break-after: avoid; page-break-after: avoid; }',
        '.exam-title { font-size: 19pt; font-weight: 900; margin: 0 0 12px; }',
        '.header-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 11pt; }',
        '.exercise-card { border: 2px solid #444; border-radius: 8px; padding: 18px; margin-bottom: 24px; background: #fafafa; break-inside: auto; page-break-inside: auto; }',
        '.exercise-card:first-of-type:not(.page-break-before) { break-before: avoid; page-break-before: avoid; }',
        '.exercise-header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #555; padding-bottom: 8px; margin-bottom: 12px; break-after: avoid; page-break-after: avoid; }',
        '.exercise-title { font-size: 13pt; font-weight: 900; }',
        '.exercise-points { background: #333; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 10pt; font-weight: 700; }',
        '.exercise-instructions { break-after: avoid; page-break-after: avoid; }',
        '.cloze-blank { display: inline-block; min-width: 100px; border-bottom: 2.5px solid #222; text-align: center; font-weight: 700; background: #f0f0e8; padding: 2px 6px; border-radius: 4px; }',
        '.cloze-blank.teacher-key { color: #dc2626; border-color: #dc2626; }',
        '.writing-line { border-bottom: 1.5px solid #888; height: 32px; }',
        '.page-break-before { page-break-before: always; }'
      ].join('\n');
    } else {
      // Academic Classic (default)
      css = [
        'body { font-family: "Times New Roman", Times, Georgia, serif; color: #000; background: #fff; margin: 0; padding: 30px; font-size: 11pt; line-height: 1.5; }',
        '.exam-sheet { max-width: 820px; margin: 0 auto; }',
        '.exam-header { border: 2px double #000; padding: 14px 18px; margin-bottom: 24px; break-after: avoid; page-break-after: avoid; }',
        '.exam-title { font-size: 16pt; font-weight: bold; text-align: center; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 1px; }',
        '.header-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 10pt; }',
        '.header-item span.lbl { font-weight: bold; margin-right: 4px; }',
        '.score-badge-box { grid-column: span 3; display: flex; justify-content: space-between; border-top: 1px solid #000; margin-top: 8px; padding-top: 8px; font-weight: bold; }',
        '.exercise-card { margin-bottom: 24px; break-inside: auto; page-break-inside: auto; }',
        '.exercise-card:first-of-type:not(.page-break-before) { break-before: avoid; page-break-before: avoid; }',
        '.exercise-header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #000; padding-bottom: 4px; margin-bottom: 8px; break-after: avoid; page-break-after: avoid; }',
        '.exercise-title { font-size: 11.5pt; font-weight: bold; }',
        '.exercise-points { font-size: 9.5pt; font-style: italic; }',
        '.exercise-instructions { font-style: italic; font-size: 10pt; margin-bottom: 10px; break-after: avoid; page-break-after: avoid; }',
        '.cloze-text { font-size: 11pt; line-height: 2.2; }',
        '.cloze-blank { display: inline-block; min-width: 90px; border-bottom: 1px solid #000; text-align: center; font-weight: bold; }',
        '.cloze-blank.teacher-key { color: #b91c1c; font-weight: bold; }',
        '.word-bank-pool { border: 1px solid #444; padding: 6px 10px; margin-bottom: 10px; font-size: 9.5pt; text-align: center; }',
        '.word-chip { display: inline-block; margin: 2px 6px; }',
        '.mcq-item { margin-bottom: 12px; }',
        '.mcq-prompt { font-weight: bold; margin-bottom: 4px; }',
        '.mcq-options { padding-left: 15px; }',
        '.mcq-option { margin-bottom: 4px; font-size: 10.5pt; }',
        '.mcq-box { display: inline-block; width: 12px; height: 12px; border: 1px solid #000; margin-right: 6px; vertical-align: middle; }',
        '.mcq-option.correct { color: #b91c1c; font-weight: bold; }',
        '.mcq-option.correct .mcq-box { background: #b91c1c; }',
        '.writing-lines { margin-top: 6px; }',
        '.writing-line { border-bottom: 1px solid #999; height: 26px; }',
        '.writing-box { min-height: 90px; border: 1px solid #000; margin-top: 6px; padding: 6px; }',
        '.table-exercise { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10pt; }',
        '.table-exercise th, .table-exercise td { border: 1px solid #000; padding: 5px 8px; text-align: left; }',
        '.table-exercise th { background: #f5f5f5; }',
        '.table-blank-cell.teacher-key { color: #b91c1c; font-weight: bold; }',
        '.matching-row { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; font-size: 10.5pt; }',
        '.matching-box { width: 26px; height: 20px; border: 1px solid #000; text-align: center; line-height: 20px; font-weight: bold; }',
        '.rubric-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9pt; }',
        '.rubric-table th, .rubric-table td { border: 1px solid #000; padding: 4px 6px; }',
        '.page-break-before { page-break-before: always; }',
        '@media print { body { padding: 0; } }'
      ].join('\n');
    }

    var commonNumberedLineCss = [
      '.numbered-lines { counter-reset: writing-line-counter; }',
      '.writing-lines.dotted-lines .writing-line, .writing-line.dotted { border-bottom-style: dotted !important; }',
      '.writing-lines.dashed-lines .writing-line, .writing-line.dashed { border-bottom-style: dashed !important; }',
      '.writing-lines.solid-lines .writing-line, .writing-line.solid { border-bottom-style: solid !important; }',
      '.writing-line-numbered { display: flex; align-items: flex-end; gap: 8px; }',
      '.writing-line-numbered::before { counter-increment: writing-line-counter; content: counter(writing-line-counter); font-size: 8pt; font-weight: 700; color: #64748b; width: 22px; text-align: right; flex-shrink: 0; user-select: none; line-height: 1; padding-bottom: 2px; }',
      '.writing-line-numbered.has-custom-num::before { display: none !important; content: none !important; }',
      '.writing-line-num { display: inline-block; user-select: none; flex-shrink: 0; line-height: 1; padding-bottom: 2px; }',
      '.writing-line-numbered .writing-line { flex: 1; width: 100%; }',
      '.passage-line-numbered { display: flex; align-items: baseline; gap: 8px; line-height: 1.6; }',
      '.passage-line-num { font-size: 8pt; font-weight: 700; color: #64748b; width: 22px; text-align: right; flex-shrink: 0; user-select: none; }',
      '.passage-line-text { flex: 1; }'
    ].join('\n');

    var commonHeaderAndQuestionCss = [
      '/* Header Customisation Layouts & Borders */',
      '.header-border-double { border: 2px double #000; }',
      '.header-border-neobrutalist { border: var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); box-shadow: var(--exp-shadow, 4px 4px 0 #555555); border-radius: var(--exp-border-radius, 10px); }',
      '.header-border-solid { border: 2px solid #000; border-radius: 4px; }',
      '.header-border-dashed { border: 2px dashed #444; border-radius: 4px; }',
      '.header-border-minimal { border-top: 2px solid #000; border-bottom: 2px solid #000; border-left: none; border-right: none; padding-left: 0; padding-right: 0; }',
      '.header-border-none { border: none; box-shadow: none; padding: 0; }',
      '.header-bg-white { background: #ffffff; }',
      '.header-bg-ivory { background: #fdfdf6; }',
      '.header-bg-light_gray { background: #f8fafc; }',
      '.header-pad-compact { padding: 8px 12px; margin-bottom: 16px; }',
      '.header-pad-standard { padding: 14px 18px; margin-bottom: 24px; }',
      '.header-pad-spacious { padding: 20px 24px; margin-bottom: 30px; }',
      '.header-grid { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 10pt; align-items: baseline; }',
      '.header-grid.header-layout-3-columns { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 10pt; align-items: baseline; }',
      '.header-grid.header-layout-3-columns > .header-item, .header-grid.header-layout-3-columns > .header-grid-item { flex: 1 1 calc(33.333% - 14px); min-width: 140px; }',
      '.header-grid.header-layout-2-columns { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 10.5pt; align-items: baseline; }',
      '.header-grid.header-layout-2-columns > .header-item, .header-grid.header-layout-2-columns > .header-grid-item { flex: 1 1 calc(50% - 18px); min-width: 180px; }',
      '.header-grid.header-layout-compact, .header-grid.header-layout-banner { display: flex; flex-wrap: wrap; gap: 10px 18px; font-size: 9.5pt; align-items: baseline; }',
      '.header-table-layout { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10pt; }',
      '.header-table-layout td { padding: 4px 8px; vertical-align: middle; border: 1px solid #ddd; }',
      '.name-box { display: inline-block; width: 150px; height: 18px; border: 1px solid #000; vertical-align: middle; background: #fff; }',
      '.name-dotted { display: inline-block; min-width: 150px; border-bottom: 1px dotted #000; }',
      '.exam-title-row { margin-bottom: 10px; }',
      '.exam-subtitle-row { margin-top: -6px; margin-bottom: 10px; color: #475569; }',
      '.exam-variant-badge { float: right; background: #000; color: #fff; padding: 2px 8px; border-radius: 4px; font-size: 10pt; letter-spacing: 1px; font-weight: 800; }',
      '.teacher-key-badge { color: #dc2626; font-weight: bold; font-size: 10pt; margin-left: 8px; }',
      '.exam-instructions-box { margin-top: 10px; padding: 8px 12px; font-size: 9pt; }',
      '.exam-instructions-box.instructions-style-box { border: 1.5px solid #000; border-radius: 4px; background: #fafafa; }',
      '.exam-instructions-box.instructions-style-quote { border-left: 4px solid #2563eb; background: #f0f7ff; padding-left: 10px; }',
      '.exam-instructions-box.instructions-style-tint { background: #fef9c3; border: 1px solid #facc15; border-radius: 4px; }',
      '.exam-instructions-title { font-weight: 800; text-transform: uppercase; font-size: 8pt; margin-bottom: 2px; color: #333; }',
      '.materials-badges-wrap { display: inline-flex; flex-wrap: wrap; gap: 4px; vertical-align: middle; }',
      '.mat-badge { display: inline-block; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 1px 6px; border-radius: 3px; font-size: 8.5pt; font-weight: 600; }',
      '.exam-top-badge-row { overflow: hidden; margin-bottom: 8px; }',
      '.score-badge-box { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; border-top: 1.5px dashed #000; margin-top: 8px; padding-top: 6px; font-weight: 800; font-size: 10.5pt; }',
      '.lbl-bold { font-weight: bold; }',
      '.lbl-italic { font-style: italic; }',
      '.lbl-underline { text-decoration: underline; }',
      '.val-bold { font-weight: bold; }',
      '.val-italic { font-style: italic; }',
      '.val-underline { text-decoration: underline; }',
      '/* Exam Grading Scale Component & Container Modifiers */',
      '.exam-grading-scale-wrap { margin-top: 12px; padding: 10px 14px; border: 2px solid #000; border-radius: 4px; background: #fafafa; break-inside: auto; page-break-inside: auto; }',
      '.exam-grading-scale-wrap.exam-grading-scale-inline { padding: 6px 12px; margin-top: 8px; background: #fffbeb; }',
      '.scale-bg-default { background: #fafafa; }',
      '.exam-grading-scale-inline.scale-bg-default { background: #fffbeb; }',
      '.scale-bg-amber { background: #fffbeb !important; }',
      '.scale-bg-white { background: #ffffff !important; }',
      '.scale-bg-ivory { background: #fdfdf6 !important; }',
      '.scale-bg-light_gray { background: #f8fafc !important; }',
      '.scale-bg-none { background: transparent !important; }',
      '.scale-pad-compact { padding: 4px 8px !important; margin-top: 6px !important; }',
      '.scale-pad-standard { padding: 8px 14px !important; margin-top: 10px !important; }',
      '.scale-pad-spacious { padding: 14px 18px !important; margin-top: 14px !important; }',
      '.scale-border-solid { border: 2px solid #000 !important; border-radius: 4px; }',
      '.scale-border-neobrutalist { border: 2px solid #333333 !important; box-shadow: 3px 3px 0 #555555 !important; border-radius: 8px; }',
      '.scale-border-double { border: 3px double #000 !important; border-radius: 4px; }',
      '.scale-border-dashed { border: 2px dashed #444 !important; border-radius: 4px; }',
      '.scale-border-minimal { border-top: 2px solid #000 !important; border-bottom: 2px solid #000 !important; border-left: none !important; border-right: none !important; border-radius: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }',
      '.scale-border-none { border: none !important; box-shadow: none !important; border-radius: 0; }',
      '.exam-grading-scale-title { font-weight: 800; text-transform: uppercase; font-size: 8.5pt; margin-bottom: 6px; color: #111; letter-spacing: 0.5px; }',
      '.exam-grading-scale-title.title-bold { font-weight: 900; }',
      '.exam-grading-scale-title.title-italic { font-style: italic; }',
      '.exam-grading-scale-title.title-underline { text-decoration: underline; }',
      '.scale-title-sub { font-weight: normal; color: #475569; text-transform: none; }',
      '.grading-scale-inline-row { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; font-size: 8.5pt; line-height: 1.4; margin-top: 4px; }',
      '.grading-scale-inline-item { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; font-size: 8.5pt; background: #fff; border: 1px solid #cbd5e1; padding: 1px 5px; border-radius: 3px; }',
      '.grading-scale-inline-item strong.scale-inline-grade { font-weight: 800; color: #0f172a; }',
      '.grading-scale-inline-pct { color: #475569; font-size: 8pt; font-weight: 600; }',
      '.grading-scale-inline-sep { color: #94a3b8; font-weight: 700; user-select: none; }',
      '.grading-scale-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; text-align: center; }',
      '.grading-scale-table th, .grading-scale-table td { border: 1.5px solid #000; padding: 4px 6px; }',
      '.grading-scale-table th { background: #e2e8f0; font-weight: 800; text-transform: uppercase; font-size: 7.5pt; letter-spacing: 0.5px; }',
      '.col-scale-grade { width: 75px; }',
      '.col-scale-threshold { width: 85px; }',
      '.col-scale-points { width: 110px; }',
      '.col-scale-notes { text-align: left; }',
      '.scale-desc-cell { color: #64748b; font-size: 8pt; text-align: left; padding-left: 10px; }',
      '.scale-empty-cell { color: #888; }',
      '.grading-scale-table td.scale-grade-cell { font-weight: 800; font-size: 9pt; }',
      '.grading-scale-inline-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 9pt; }',
      '.grading-scale-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; }',
      '.grading-scale-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border: 1.5px solid #333333; border-radius: 4px; font-weight: 700; font-size: 8pt; background: #ffffff; box-shadow: 1px 1px 0 #555555; }',
      '/* Exam Competences & Curriculum Objectives Component */',
      '.exam-competences-wrap { margin-top: 12px; padding: 10px 14px; border: 2px solid #2563eb; border-radius: 4px; background: #f0f7ff; break-inside: auto; page-break-inside: auto; }',
      '.comp-bg-default { background: #f0f7ff; border-color: #2563eb; }',
      '.comp-bg-white { background: #ffffff !important; }',
      '.comp-bg-ivory { background: #fdfdf6 !important; }',
      '.comp-bg-light_gray { background: #f8fafc !important; }',
      '.comp-bg-tint { background: #eff6ff !important; }',
      '.comp-bg-none { background: transparent !important; }',
      '.comp-pad-compact { padding: 4px 8px !important; margin-top: 6px !important; }',
      '.comp-pad-standard { padding: 8px 14px !important; margin-top: 10px !important; }',
      '.comp-pad-spacious { padding: 14px 18px !important; margin-top: 14px !important; }',
      '.comp-border-solid { border: 2px solid #2563eb !important; border-radius: 4px; }',
      '.comp-border-neobrutalist { border: 2px solid #1e40af !important; box-shadow: 3px 3px 0 #1e40af !important; border-radius: 8px; }',
      '.comp-border-double { border: 3px double #2563eb !important; border-radius: 4px; }',
      '.comp-border-dashed { border: 2px dashed #2563eb !important; border-radius: 4px; }',
      '.comp-border-minimal { border-top: 2px solid #2563eb !important; border-bottom: 2px solid #2563eb !important; border-left: none !important; border-right: none !important; border-radius: 0 !important; }',
      '.comp-border-none { border: none !important; box-shadow: none !important; border-radius: 0; }',
      '.exam-competences-title { font-weight: 800; text-transform: uppercase; font-size: 8.5pt; margin-bottom: 6px; color: #1e40af; letter-spacing: 0.5px; }',
      '.exam-competences-title.title-bold { font-weight: 900; }',
      '.exam-competences-title.title-italic { font-style: italic; }',
      '.exam-competences-title.title-underline { text-decoration: underline; }',
      '.competences-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; text-align: left; table-layout: auto !important; }',
      '.competences-table th, .competences-table td { border: 1.5px solid #2563eb; padding: 4px 8px; vertical-align: top; }',
      '.competences-table th { background: #dbeafe; color: #1e40af; font-weight: 800; text-transform: uppercase; font-size: 7.5pt; letter-spacing: 0.5px; }',
      '.col-comp-code { width: 90px; font-weight: 800; text-align: center; }',
      '.col-comp-level { width: 75px; text-align: center; font-weight: 700; color: #1e40af; }',
      '.col-comp-score { width: 85px; text-align: center; }',
      '.col-comp-comments { min-width: 110px; }',
      '.comp-score-box { width: 42px; height: 22px; border: 1.5px solid #2563eb; border-radius: 3px; background: #ffffff; margin: 0 auto; }',
      '.comp-desc-cell { color: #334155; font-size: 8.2pt; line-height: 1.35; }',
      '.competences-badges-wrap { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; }',
      '.comp-chip { display: inline-flex; flex-direction: column; padding: 3px 8px; background: #ffffff; border: 1.5px solid #2563eb; border-radius: 4px; box-shadow: 1px 1px 0 #2563eb; font-size: 8pt; }',
      '.comp-chip strong { color: #1e40af; font-weight: 800; }',
      '.comp-chip-desc { font-size: 7.2pt; color: #475569; margin-top: 1px; }',
      '/* Exam Assessment Criteria & Evaluation Rubric Component */',
      '.exam-criteria-wrap { margin-top: 12px; padding: 10px 14px; border: 2px solid #059669; border-radius: 4px; background: #f0fdf4; break-inside: auto; page-break-inside: auto; box-sizing: border-box; overflow: visible; }',
      '.crit-bg-default { background: #f0fdf4; border-color: #059669; }',
      '.crit-bg-white { background: #ffffff !important; }',
      '.crit-bg-ivory { background: #fdfdf6 !important; }',
      '.crit-bg-amber { background: #fffbeb !important; border-color: #d97706 !important; }',
      '.crit-bg-light_gray { background: #f8fafc !important; }',
      '.crit-bg-none { background: transparent !important; }',
      '.crit-pad-compact { padding: 4px 8px !important; margin-top: 6px !important; }',
      '.crit-pad-standard { padding: 8px 14px !important; margin-top: 10px !important; }',
      '.crit-pad-spacious { padding: 14px 18px !important; margin-top: 14px !important; }',
      '.crit-border-solid { border: 2px solid #059669 !important; border-radius: 4px; }',
      '.crit-border-neobrutalist { border: 2px solid #065f46 !important; box-shadow: 3px 3px 0 #065f46 !important; border-radius: 8px; }',
      '.crit-border-double { border: 3px double #059669 !important; border-radius: 4px; }',
      '.crit-border-dashed { border: 2px dashed #059669 !important; border-radius: 4px; }',
      '.crit-border-minimal { border-top: 2px solid #059669 !important; border-bottom: 2px solid #059669 !important; border-left: none !important; border-right: none !important; border-radius: 0 !important; }',
      '.crit-border-none { border: none !important; box-shadow: none !important; border-radius: 0; }',
      '.exam-criteria-title { font-weight: 800; text-transform: uppercase; font-size: 8.5pt; margin-bottom: 6px; color: #065f46; letter-spacing: 0.5px; }',
      '.exam-criteria-title.title-bold { font-weight: 900; }',
      '.exam-criteria-title.title-italic { font-style: italic; }',
      '.exam-criteria-title.title-underline { text-decoration: underline; }',
      '.criteria-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; text-align: left; table-layout: auto !important; box-sizing: border-box; overflow: visible; }',
      '.criteria-table th, .criteria-table td { border: 1.5px solid #059669; padding: 4px 8px; word-break: normal !important; overflow-wrap: normal !important; hyphens: none !important; }',
      '.criteria-table th { background: #d1fae5; color: #065f46; font-weight: 800; text-transform: uppercase; font-size: 7.5pt; letter-spacing: 0.5px; }',
      '.criteria-table th.col-crit-name, .criteria-table td.col-crit-name { min-width: 120px; width: 22%; word-break: normal !important; overflow-wrap: normal !important; hyphens: none !important; }',
      '.col-crit-levels-cell { width: 85px; text-align: center; vertical-align: top; }',
      '.col-crit-max { width: 65px; text-align: center; font-weight: 800; }',
      '.col-crit-score { width: 65px; text-align: center; }',
      '.col-crit-comments { min-width: 120px; }',
      '.crit-desc-cell { color: #334155; font-size: 8.2pt; line-height: 1.35; vertical-align: top; }',
      '.crit-table-comments-list { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }',
      '.crit-table-comment-row { display: flex; align-items: baseline; gap: 6px; font-size: 7.8pt; line-height: 1.3; color: #1e293b; }',
      '.crit-table-comment-row .crit-level-pill { flex-shrink: 0; margin-bottom: 0; min-width: 24px; text-align: center; }',
      '.crit-chip { background: #ecfdf5; border: var(--exp-border-width, 1.5px) solid var(--exp-accent-green, #059669); color: #065f46; padding: 3px 8px; border-radius: var(--exp-border-radius-sm, 4px); font-size: 8pt; font-weight: 800; display: inline-flex; align-items: center; gap: 4px; }',
      '.crit-list-item { background: var(--exp-bg-surface, #ffffff); border: var(--exp-border-width, 1.5px) solid var(--exp-accent-green, #059669); padding: 4px 8px; border-radius: var(--exp-border-radius-sm, 4px); font-size: 8pt; box-shadow: var(--exp-shadow-sm, 1px 1px 0 #059669); color: var(--exp-text-color, #1e293b); box-sizing: border-box; max-width: 100%; }',
      '.rubric-desc { font-size: 7.8pt; color: var(--exp-text-muted, #475569); margin-top: 2px; line-height: 1.3; }',
      '/* Full Rubric Matrix Table Styles */',
      '.criteria-matrix-table { width: 100%; border-collapse: collapse; font-size: 8pt; text-align: left; margin-top: 4px; break-inside: avoid; page-break-inside: avoid; table-layout: auto !important; box-sizing: border-box; overflow: visible; }',
      '.criteria-matrix-table th, .criteria-matrix-table td { border: 1.5px solid #059669; padding: 4px 6px; vertical-align: top; word-break: normal !important; overflow-wrap: normal !important; hyphens: none !important; }',
      '.criteria-matrix-table thead th { background: #d1fae5; color: #065f46; font-weight: 800; text-transform: uppercase; font-size: 7.2pt; letter-spacing: 0.5px; }',
      '.criteria-matrix-table th.col-crit-name, .criteria-matrix-table td.col-crit-name { min-width: 120px; width: 22%; word-break: normal !important; overflow-wrap: normal !important; hyphens: none !important; }',
      '.criteria-matrix-table th.col-crit-level { text-align: center; }',
      '.criteria-matrix-table th.col-crit-score { width: 45px; text-align: center; }',
      '.criteria-matrix-table th.col-crit-max { width: 45px; text-align: center; font-weight: 800; }',
      '.criteria-matrix-table th.col-crit-feedback { min-width: 85px; width: 16%; }',
      '.crit-level-hdr-val { font-size: 9pt; font-weight: 900; color: #065f46; }',
      '.crit-level-hdr-sub { font-size: 6.5pt; font-weight: 700; color: #047857; text-transform: none; }',
      '.crit-title-text { font-weight: 800; font-size: 8.2pt; color: #0f172a; word-break: normal !important; overflow-wrap: normal !important; hyphens: none !important; }',
      '.crit-target-badge { display: inline-block; font-size: 6.8pt; font-weight: 800; background: #e0e7ff; color: #3730a3; border: 1px solid #818cf8; border-radius: 3px; padding: 1px 4px; margin-top: 2px; }',
      '.crit-subdesc { font-size: 7.2pt; color: #64748b; margin-top: 2px; line-height: 1.25; }',
      '.crit-desc-body { font-size: 7.4pt; color: #1e293b; line-height: 1.3; }',
      '.crit-level-pill { display: inline-block; font-size: 6.8pt; font-weight: 900; background: #ecfdf5; color: #065f46; border: 1px solid #10b981; border-radius: 3px; padding: 0 4px; margin-bottom: 2px; }',
      '.rubric-score-box { border: 1.5px dashed #059669; border-radius: 3px; background: #fff; min-height: 22px; min-width: 32px; margin: 0 auto; }',
      '/* Composition Component Styles (Genre Tag, Draft Box, Checklist) */',
      '.composition-genre-tag { font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.5px; color: #1e40af; background: #eff6ff; border: 1px solid #93c5fd; border-radius: 4px; padding: 2px 8px; display: inline-block; margin-bottom: 8px; }',
      '.draft-work-box { border: 1.5px dashed #94a3b8; border-radius: 4px; background: #fafafa; min-height: 85px; margin: 8px 0 12px 0; padding: 8px 12px; position: relative; break-inside: avoid; page-break-inside: avoid; }',
      '.draft-work-box.draft-ruled { min-height: auto; padding-bottom: 6px; }',
      '.draft-work-box.draft-grid-box { min-height: auto; }',
      '.draft-title { font-size: 8.5pt; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; }',
      '.draft-note { font-size: 8pt; font-style: italic; color: #64748b; margin-top: 2px; margin-bottom: 4px; }',
      '.composition-checklist { border: 1.5px solid #000; border-radius: 4px; background: #fffbeb; padding: 6px 10px; margin-top: 10px; font-size: 8.5pt; break-inside: avoid; page-break-inside: avoid; }',
      '.checklist-bg-amber { background: #fffbeb !important; }',
      '.checklist-bg-white { background: #ffffff !important; }',
      '.checklist-bg-ivory { background: #fdfdf6 !important; }',
      '.checklist-bg-light_gray { background: #f8fafc !important; }',
      '.checklist-bg-tint { background: #eff6ff !important; border-color: #93c5fd !important; }',
      '.checklist-bg-none { background: transparent !important; }',
      '.checklist-pad-compact { padding: 4px 8px !important; margin-top: 6px !important; }',
      '.checklist-pad-standard { padding: 6px 12px !important; margin-top: 10px !important; }',
      '.checklist-pad-spacious { padding: 12px 16px !important; margin-top: 14px !important; }',
      '.checklist-border-solid { border: 1.5px solid #000 !important; border-radius: 4px; }',
      '.checklist-border-neobrutalist { border: 2px solid #333333 !important; box-shadow: 3px 3px 0 #555555 !important; border-radius: 8px; }',
      '.checklist-border-dashed { border: 1.5px dashed #444 !important; border-radius: 4px; }',
      '.checklist-border-quote { border: none !important; border-left: 4px solid #f59e0b !important; border-radius: 0 !important; }',
      '.checklist-border-none { border: none !important; box-shadow: none !important; }',
      '.checklist-title { font-weight: 800; margin-bottom: 5px; color: #92400e; text-transform: uppercase; font-size: 8pt; letter-spacing: 0.5px; }',
      '.checklist-items { font-weight: 600; font-size: 8.5pt; }',
      '.composition-checklist.checklist-inline .checklist-items { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; }',
      '.composition-checklist.checklist-columns .checklist-items { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; align-items: start; }',
      '.composition-checklist.checklist-stacked .checklist-items { display: flex; flex-direction: column; gap: 5px; }',
      '.checklist-item { display: inline-flex; align-items: baseline; gap: 6px; font-size: 8.5pt; break-inside: avoid; }',
      '/* Custom Block Component Styles */',
      '.exam-custom-block-wrap { width: 100%; box-sizing: border-box; break-inside: auto; page-break-inside: auto; }',
      '.custom-bg-default { background: #ffffff; }',
      '.custom-bg-bordered { background: #fafafa; }',
      '.custom-bg-highlight { background: #fffdf5; border-color: #d97706 !important; }',
      '.custom-bg-callout { background: #eff6ff; border-color: #2563eb !important; }',
      '.custom-bg-soft_purple { background: #faf5ff; border-color: #7c3aed !important; }',
      '.custom-bg-none { background: transparent !important; }',
      '.custom-pad-compact { padding: 4px 8px !important; }',
      '.custom-pad-standard { padding: 10px 14px !important; }',
      '.custom-pad-spacious { padding: 16px 20px !important; }',
      '.custom-border-solid { border: 2px solid #333333 !important; border-radius: 6px; }',
      '.custom-border-dashed { border: 2px dashed #333333 !important; border-radius: 6px; }',
      '.custom-border-double { border: 3px double #333333 !important; border-radius: 6px; }',
      '.custom-border-neobrutalist { border: 2px solid #333333 !important; box-shadow: 3px 3px 0 #555555 !important; border-radius: 8px; }',
      '.custom-border-minimal { border-top: 2px solid #333333 !important; border-bottom: 2px solid #333333 !important; border-left: none !important; border-right: none !important; border-radius: 0 !important; }',
      '.custom-border-none { border: none !important; box-shadow: none !important; border-radius: 0; }',
      '.exam-custom-block-title { font-weight: 800; font-size: 10.5pt; margin-bottom: 6px; color: #111827; }',
      '.exam-custom-block-instr { font-style: italic; color: #4b5563; font-size: 8.5pt; margin-bottom: 8px; }',
      '.exam-custom-block-body { font-size: 9.5pt; line-height: 1.5; color: #111827; }',
      '.exam-custom-block-body p { margin: 0 0 8px 0; }',
      '.exam-custom-block-body p:last-child { margin-bottom: 0; }',
      '.exam-custom-block-body table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 9pt; }',
      '.exam-custom-block-body table th, .exam-custom-block-body table td { border: 1.5px solid #333333; padding: 6px 10px; }',
      '.exam-custom-block-body table th { background: #f3f4f6; font-weight: 800; }',
      '.exam-custom-block-body blockquote { border-left: 3px solid #7c3aed; margin: 8px 0; padding: 4px 12px; background: #faf5ff; font-style: italic; }',
      '.tc-list-checkbox, .tc-list-dash { list-style: none; padding-left: 1.55em; }',
      '.tc-list-checkbox li, .tc-list-dash li { position: relative; margin-bottom: 3px; }',
      '.tc-list-checkbox li::before { content: ""; position: absolute; left: -1.35em; top: 0.25em; width: 0.85em; height: 0.85em; border: 1.5px solid #333333; border-radius: 2px; background: #ffffff; box-sizing: border-box; }',
      '.tc-list-dash li::before { content: "-"; position: absolute; left: -1.05em; top: 0; font-weight: 800; color: #333333; }',
      '/* Shared WYSIWYG lists & indentation for print preview & exports */',
      '.exam-sheet ul, .exam-sheet ol { margin: 6px 0; padding-left: 1.6em; list-style-position: outside; }',
      '.exam-sheet ul { list-style-type: disc; }',
      '.exam-sheet ol { list-style-type: decimal; }',
      '.exam-sheet li { margin-bottom: 2px; }',
      '.exam-sheet ul.wy-list-disc { list-style-type: disc; }',
      '.exam-sheet ul.wy-list-circle { list-style-type: circle; }',
      '.exam-sheet ul.wy-list-square { list-style-type: square; }',
      '.exam-sheet ul.wy-list-none { list-style-type: none; padding-left: 0.25em; }',
      '.exam-sheet ol.wy-list-decimal { list-style-type: decimal; }',
      '.exam-sheet ol.wy-list-lower-alpha { list-style-type: lower-alpha; }',
      '.exam-sheet ol.wy-list-upper-alpha { list-style-type: upper-alpha; }',
      '.exam-sheet ol.wy-list-lower-roman { list-style-type: lower-roman; }',
      '.exam-sheet ol.wy-list-upper-roman { list-style-type: upper-roman; }',
      '.exam-sheet .wy-indent { margin-left: 1.75em; }',
      '.custom-block-points { font-size: 8.5pt; font-weight: 700; color: #6b21a8; margin-left: 6px; }',
      '/* Semantic Classes for Exercises (Export Standards) */',
      '.cloze-text { margin-bottom: 8px; }',
      '.open-question-item { margin-bottom: 14px; }',
      '.teacher-sample-answer { color: #b91c1c; font-size: 10pt; font-weight: bold; margin: 6px 0; }',
      '.composition-task-block { margin-bottom: 12px; }',
      '.comp-wordcount-hint { font-size: 9.5pt; font-style: italic; margin: 4px 0 8px; }',
      '.comp-task-lines-label { font-size: 9pt; font-weight: 700; color: #64748b; margin-top: 8px; }',
      '.col-rubric-max, .col-rubric-score { width: 70px; }',
      '.matching-container { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }',
      '.matching-response-table { margin-top: 12px; max-width: 400px; }',
      '.transformation-item { margin-bottom: 12px; font-size: 10.5pt; }',
      '.trans-keyword-bracketed { padding-left: 20px; margin: 2px 0; }',
      '.trans-keyword-block { font-weight: bold; margin: 2px 0 2px 20px; letter-spacing: 1px; color: #2563eb; }',
      '.trans-solution-line { color: #b91c1c; font-weight: bold; padding-left: 20px; }',
      '.trans-blank-line { padding-left: 20px; }',
      '.translation-item { margin-bottom: 12px; font-size: 10.5pt; }',
      '.translation-solution { color: #b91c1c; font-weight: bold; margin: 4px 0; }',
      '.pic-desc-item { margin-bottom: 18px; }',
      '.pic-side-layout { display: flex; gap: 18px; align-items: flex-start; }',
      '.pic-media-col { flex: 0 0 40%; max-width: 40%; }',
      '.pic-content-col { flex: 1; }',
      '.pic-prompt-img { width: 100%; object-fit: contain; border: 1.5px solid #000; border-radius: 4px; }',
      '.pic-img-small { max-height: 120px; }',
      '.pic-img-medium { max-height: 180px; }',
      '.pic-img-large { max-height: 250px; }',
      '.pic-caption { font-size: 8.5pt; color: #475569; font-style: italic; margin-top: 2px; }',
      '.pic-prompt-row { margin-bottom: 8px; }',
      '.pic-sample-answer { color: #b91c1c; font-size: 10pt; font-weight: bold; margin-bottom: 6px; }',
      '.pic-stacked-media { margin-bottom: 10px; }',
      '.cell-center { text-align: center; }',
      '.cell-left { text-align: left; }',
      '.cell-right { text-align: right; }',
      '.odd-item-block { margin-bottom: 14px; font-size: 10.5pt; }',
      '.odd-justification-key { color: #b91c1c; font-size: 9.5pt; margin-top: 2px; }',
      '.odd-task-mode-hint { font-size: 9pt; font-style: italic; color: #64748b; margin-top: 4px; }',
      '.odd-intruder-response-row { margin-top: 6px; display: flex; gap: 10px; align-items: center; }',
      '.odd-intruder-label, .odd-why-label { font-size: 9pt; font-weight: bold; }',
      '.odd-intruder-line { display: inline-block; width: 140px; border-bottom: 1px solid #000; }',
      '.odd-why-line { flex: 1; border-bottom: 1px solid #000; }',
      '.odd-pill.correct { color: #b91c1c !important; font-weight: bold !important; border-color: #b91c1c !important; background: #fee2e2 !important; }',
      '.odd-plain-key { color: #b91c1c; font-weight: bold; text-decoration: underline; }',
      '.reading-passage-box { border: 1.5px solid #333; padding: 12px; background: #fbfbfb; margin-bottom: 14px; font-size: 10pt; line-height: 1.6; }',
      '.reading-passage-title { font-weight: bold; margin-bottom: 6px; text-align: center; text-decoration: underline; }',
      '.passage-footnotes { margin-top: 10px; padding-top: 6px; border-top: 1px dashed #94a3b8; font-size: 8.5pt; color: #334155; }',
      '.rc-subquestion-block { margin-bottom: 10px; font-size: 10.5pt; }',
      '.rc-tf-choice-row { margin: 4px 0 6px 14px; font-size: 9.5pt; font-weight: bold; }',
      '.rc-quote-prompt { font-size: 9pt; font-style: italic; margin-left: 14px; margin-bottom: 4px; }',
      '.rc-answer-solution { color: #b91c1c; font-weight: bold; margin: 2px 0; }',
      '/* Exercise & Question Styling Overrides */',
      '.card-border-academic { border: 1.5px solid #333 !important; box-shadow: none !important; }',
      '.card-border-neobrutalist { border: 2.5px solid #000 !important; box-shadow: 3px 3px 0 #000 !important; }',
      '.card-border-minimal { border: 1px solid #cbd5e1 !important; box-shadow: none !important; }',
      '.card-border-borderless { border: none !important; box-shadow: none !important; border-bottom: 1.5px solid #000 !important; border-radius: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }',
      '.card-border-none, .line-block-card, .exam-sheet.no-card-borders .exercise-card:not(.card-border-academic):not(.card-border-neobrutalist):not(.card-border-minimal), .exam-sheet.no-card-borders .section-block-card:not(.card-border-academic):not(.card-border-neobrutalist):not(.card-border-minimal), .exam-sheet.no-card-borders .exam-competences-wrap, .exam-sheet.no-card-borders .exam-criteria-wrap, .exam-sheet.no-card-borders .exam-grading-scale-wrap, .exam-sheet.no-card-borders .exam-custom-block-wrap, .card-border-none .exam-competences-wrap, .card-border-none .exam-criteria-wrap, .card-border-none .exam-grading-scale-wrap, .card-border-none .exam-custom-block-wrap { border: none !important; box-shadow: none !important; background: transparent !important; border-radius: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }',
      '@media print { .card-border-none, .line-block-card, .exam-sheet.no-card-borders .exercise-card:not(.card-border-academic):not(.card-border-neobrutalist):not(.card-border-minimal), .exam-sheet.no-card-borders .section-block-card:not(.card-border-academic):not(.card-border-neobrutalist):not(.card-border-minimal) { border: none !important; box-shadow: none !important; background: transparent !important; } }',
      '.line-block-card { padding: 4px 0 !important; }',
      '.q-spacing-compact .mcq-item, .q-spacing-compact .exercise-subitem-card { margin-bottom: 6px !important; }',
      '.q-spacing-relaxed .mcq-item, .q-spacing-relaxed .exercise-subitem-card { margin-bottom: 18px !important; }',
      '/* Header & Exercise Page Break Protection */',
      '.exam-header { break-after: avoid !important; page-break-after: avoid !important; }',
      '.exercise-header { break-after: avoid !important; page-break-after: avoid !important; }',
      '.exercise-instructions { break-after: avoid !important; page-break-after: avoid !important; }',
      '.exercise-card { break-inside: auto !important; page-break-inside: auto !important; }',
      '.exercise-card:first-of-type:not(.page-break-before), .section-block-card:first-of-type:not(.page-break-before) { break-before: avoid !important; page-break-before: avoid !important; }',
      '.page-break-before { break-before: page !important; page-break-before: always !important; }',
      '.mcq-item, .matching-row, .open-question-item, .rc-subquestion-block, .pic-prompt-row, .odd-item-block, .composition-task-block, .draft-work-box, .composition-checklist, .table-exercise tr, .rubric-table tr, .grading-scale-table tr, .cloze-text, .writing-box, .writing-grid { break-inside: avoid; page-break-inside: avoid; }'
    ].join('\n');

    return css + '\n' + commonNumberedLineCss + '\n' + commonHeaderAndQuestionCss;
  };

  TestCreatorService.resolveActiveStyleTokens = function (test, themeName, rawCssOverride) {
    var rawTheme = String(themeName || (test && test.exportStyle && (test.exportStyle.theme || test.exportStyle.stylesheetTheme)) || (test && test.stylesheetTheme) || 'academic').trim();
    var tStyle = (test && test.exportStyle) || {};
    var margins = tStyle.margins || { top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' };

    var tokens = {
      themeName: rawTheme,
      fontFamily: 'Lexend, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      fontSize: tStyle.fontSize || '11pt',
      lineHeight: tStyle.lineHeight || '1.45',
      padding: tStyle.padding || '14px',
      borderColor: '#333333',
      borderWidth: '2px',
      borderWidthPt: 1.5,
      bgSurface: '#ffffff',
      bgPage: '#f5f5f0',
      shadowColor: '#555555',
      textColor: '#1e293b',
      tableThBg: '#f0f0eb',
      tableRowEven: '#fafaf7',
      accentColor: '#333333',
      accentAmber: '#e2c96e',
      accentTeal: '#6abf8e',
      accentRed: '#c96b6b',
      margins: margins,
      numberedLines: !!tStyle.numberedLines,
      lineNumbering: tStyle.lineNumbering || {},
      styles: null
    };

    if (rawTheme.indexOf('modern') !== -1) {
      tokens.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      tokens.borderColor = '#e2e8f0';
      tokens.borderWidthPt = 1.0;
      tokens.bgPage = '#ffffff';
      tokens.tableThBg = '#f8fafc';
    } else if (rawTheme.indexOf('dys') !== -1) {
      tokens.fontFamily = 'OpenDyslexic, Lexend, Arial, sans-serif';
      tokens.lineHeight = '1.8';
      tokens.fontSize = '12pt';
      tokens.bgPage = '#fdfbf7';
      tokens.bgSurface = '#fdfdfb';
      tokens.borderColor = '#555555';
    } else if (rawTheme.indexOf('plain') !== -1 || rawTheme.indexOf('eco') !== -1) {
      tokens.fontFamily = 'Times New Roman, serif';
      tokens.bgPage = '#ffffff';
      tokens.bgSurface = '#ffffff';
      tokens.borderColor = '#000000';
      tokens.borderWidthPt = 1.0;
      tokens.shadowColor = '#000000';
      tokens.tableThBg = '#f5f5f5';
    } else if (rawTheme.indexOf('classic') !== -1 || rawTheme.indexOf('academic') !== -1) {
      tokens.fontFamily = 'Georgia, Times New Roman, serif';
      tokens.borderColor = '#111827';
      tokens.borderWidthPt = 1.0;
      tokens.bgPage = '#ffffff';
      tokens.tableThBg = '#f3f4f6';
    }

    var rawCss = (typeof rawCssOverride === 'string') ? rawCssOverride : '';
    if (!rawCss && typeof window !== 'undefined' && window.ExportStylesService && typeof ExportStylesService.getCachedStyleContent === 'function') {
      try {
        rawCss = ExportStylesService.getCachedStyleContent(rawTheme) || '';
      } catch (_) {}
    }
    if (rawCss) {
      try {
        var matchColor = rawCss.match(/--exp-border-color\s*:\s*([^;]+);/i);
        if (matchColor && matchColor[1]) tokens.borderColor = matchColor[1].trim();
        var matchBg = rawCss.match(/--exp-bg-surface\s*:\s*([^;]+);/i);
        if (matchBg && matchBg[1]) tokens.bgSurface = matchBg[1].trim();
        var matchPage = rawCss.match(/--exp-bg-page\s*:\s*([^;]+);/i);
        if (matchPage && matchPage[1]) tokens.bgPage = matchPage[1].trim();
        var matchFont = rawCss.match(/--exp-font-family\s*:\s*([^;]+);/i);
        if (matchFont && matchFont[1]) tokens.fontFamily = matchFont[1].trim();
        var matchTh = rawCss.match(/--exp-table-th-bg\s*:\s*([^;]+);/i);
        if (matchTh && matchTh[1]) tokens.tableThBg = matchTh[1].trim();
        var matchText = rawCss.match(/--exp-text-color\s*:\s*([^;]+);/i);
        if (matchText && matchText[1]) tokens.textColor = matchText[1].trim();
        var matchFs = rawCss.match(/--exp-font-size\s*:\s*([^;]+);/i);
        if (matchFs && matchFs[1]) tokens.fontSize = matchFs[1].trim();
        var matchLh = rawCss.match(/--exp-line-height\s*:\s*([^;]+);/i);
        if (matchLh && matchLh[1]) tokens.lineHeight = matchLh[1].trim();
      } catch (_) {}
    }

    tokens.styles = {
      fontFamily: tokens.fontFamily,
      fontSize: tokens.fontSize,
      color: tokens.textColor,
      lineHeight: tokens.lineHeight,
      table: {
        thBg: tokens.tableThBg,
        thColor: tokens.textColor,
        borderColor: tokens.borderColor
      },
      blockquote: {
        bg: tokens.bgSurface,
        backgroundColor: tokens.bgSurface,
        color: tokens.textColor,
        borderColor: tokens.borderColor
      },
      code: {
        bg: tokens.tableThBg,
        color: tokens.textColor
      },
      link: {
        color: tokens.accentColor || '#5b8fcc'
      },
      hr: {
        color: tokens.borderColor
      },
      headings: {}
    };

    return tokens;
  };

  TestCreatorService.scopeCustomCss = function (cssText) {
    if (!cssText || !String(cssText).trim()) return '';
    // 1. Scope selectors with body .exam-sheet for higher specificity
    var scoped = String(cssText).replace(/([^{}@]+)\{/g, function (match, selGroup) {
      var trimmed = selGroup.trim();
      if (!trimmed || trimmed.charAt(0) === '@') return match;
      var outSel = trimmed.split(',').map(function (s) {
        var part = s.trim();
        if (!part) return part;
        if (/^(body|html|:root|\.exam-sheet)\b/i.test(part)) return part;
        return 'body .exam-sheet ' + part;
      }).join(', ');
      return outSel + ' {';
    });
    // 2. Ensure declarations in custom block CSS override @media print !important theme rules
    return scoped.replace(/\{([^{}]+)\}/g, function (match, body) {
      var decls = [];
      var cur = '';
      var inQuote = null;
      var parenDepth = 0;
      for (var i = 0; i < body.length; i++) {
        var ch = body.charAt(i);
        if (inQuote) {
          cur += ch;
          if (ch === inQuote && body.charAt(i - 1) !== '\\') inQuote = null;
        } else if (ch === '"' || ch === "'") {
          inQuote = ch;
          cur += ch;
        } else if (ch === '(') {
          parenDepth++;
          cur += ch;
        } else if (ch === ')') {
          if (parenDepth > 0) parenDepth--;
          cur += ch;
        } else if (ch === ';' && parenDepth === 0) {
          decls.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) decls.push(cur);
      var outDecls = decls.map(function (d) {
        var t = d.trim();
        if (!t || t.indexOf(':') === -1) return t;
        if (/!important\s*$/i.test(t)) return t + ';';
        return t + ' !important;';
      }).filter(Boolean);
      return '{ ' + outDecls.join(' ') + ' }';
    });
  };

  TestCreatorService.resolveBlockPlaceholders = function (rawHtml, test, ex, extra) {
    if (!rawHtml) return '';
    var t = test || {};
    var e = extra || {};
    var v = e.variant || t.variant || 'A';
    var mats = Array.isArray(t.materialsAllowed) ? t.materialsAllowed.join(', ') : '';
    var teacher = t.teacher || ((typeof window !== 'undefined' && typeof window.getAppTeacherName === 'function') ? window.getAppTeacherName() : '');
    var tPts = (e.totalPts !== undefined) ? e.totalPts : TestCreatorService.calculateTotalTestPoints(t);
    var map = {
      title: escapeHtml((ex && ex.title) ? ex.title : (t.title || 'Test')),
      testTitle: escapeHtml(t.title || 'Test'),
      studentName: escapeHtml(e.studentName || ''),
      'class': escapeHtml(e.className || t.className || ''),
      date: escapeHtml(t.date || ''),
      teacher: escapeHtml(teacher || ''),
      duration: escapeHtml(t.duration || ''),
      totalPoints: escapeHtml(String(tPts)),
      points: escapeHtml(String((ex && ex.points !== undefined) ? ex.points : tPts)),
      materials: escapeHtml(mats),
      variant: escapeHtml(v),
      instructions: escapeHtml((ex && ex.instructions) ? ex.instructions : (t.instructions || ''))
    };
    return String(rawHtml).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : m;
    });
  };

  // ── 3c. Modular Customizable Header Renderer ─────────────────────────────
  TestCreatorService.renderHeaderHtml = function (test, isTeacherKey, variant, studentName, className, totalPts, options) {
    var opts = options || {};
    var lang = _currentLang(opts);
    var hc = TestCreatorService.ensureHeaderConfig(test);
    var v = variant || test.variant || 'A';
    var tPts = (totalPts !== undefined) ? totalPts : TestCreatorService.calculateTotalTestPoints(test);
    var mats = Array.isArray(test.materialsAllowed) ? test.materialsAllowed : [];

    if (!opts.forceStructured && hc.customHtmlMode && hc.customHtml) {
      var cssTag = (hc.customCss && String(hc.customCss).trim()) ? ('<style>\n' + TestCreatorService.scopeCustomCss(hc.customCss) + '\n</style>\n') : '';
      return cssTag + TestCreatorService.resolveBlockPlaceholders(hc.customHtml, test, null, {
        variant: v,
        studentName: studentName,
        className: className,
        totalPts: tPts
      });
    }

    var borderCls = 'header-border-' + (hc.borderStyle || 'double');
    var layoutCls = 'header-layout-' + (hc.layout || '3-columns');
    var bgCls = 'header-bg-' + (hc.backgroundTint || 'ivory');
    var padCls = 'header-pad-' + (hc.padding || 'standard');

    var out = [];
    out.push('    <div class="exam-header ' + borderCls + ' ' + bgCls + ' ' + padCls + '">');

    // Variant badge & key badge
    var variantBadgeHtml = '';
    if (hc.showVariantBadge) {
      variantBadgeHtml = '<span class="exam-variant-badge">' + escapeHtml(_tFmt('tcGroupBadge', 'GROUP {0}', lang, v)) + '</span>';
    }
    var keyBadgeHtml = isTeacherKey ? (' <span class="teacher-key-badge">' + escapeHtml(_t('tcTeacherSolutionKeyBadge', '[TEACHER SOLUTION KEY]', lang)) + '</span>') : '';

    // Helper for formatting an element item
    function formatItemHtml(lbl, val, styleObj, customCss) {
      var st = styleObj || {};
      var lblClasses = ['lbl'];
      if (st.bold) lblClasses.push('lbl-bold');
      if (st.italic) lblClasses.push('lbl-italic');
      if (st.underline) lblClasses.push('lbl-underline');

      var valClasses = ['val'];
      if (st.valBold) valClasses.push('val-bold');
      if (st.valItalic) valClasses.push('val-italic');
      if (st.valUnderline) valClasses.push('val-underline');

      var extra = customCss ? ' style="' + customCss + '"' : '';
      return '<div class="header-item"' + extra + '><span class="' + lblClasses.join(' ') + '">' + TestCreatorService.formatRichText(lbl) + '</span> <span class="' + valClasses.join(' ') + '">' + val + '</span></div>';
    }

    // Section builders
    function buildTitleHtml() {
      if (!hc.showTitle) {
        if (variantBadgeHtml) return '      <div class="exam-top-badge-row">' + variantBadgeHtml + '</div>';
        return '';
      }
      var tSt = hc.titleStyle || {};
      var tCss = [];
      if (tSt.bold) tCss.push('font-weight: 900;');
      if (tSt.italic) tCss.push('font-style: italic;');
      if (tSt.underline) tCss.push('text-decoration: underline;');
      if (tSt.uppercase) tCss.push('text-transform: uppercase;');
      if (tSt.size) {
        var tSizeObj = TestCreatorService.parseUnitValue(tSt.size, 'pt');
        if (tSizeObj.css) tCss.push('font-size: ' + tSizeObj.css + ';');
      }
      if (tSt.align) tCss.push('text-align: ' + tSt.align + ';');

      var titleText = test.title || _t('tcDefaultExamTitle', 'Class Examination', lang);
      var tOut = [];
      tOut.push('      <div class="exam-title-row" style="' + tCss.join(' ') + '">');
      if (variantBadgeHtml && tSt.align !== 'center') {
        tOut.push('        ' + variantBadgeHtml);
      }
      tOut.push('        <span class="exam-title-text">' + TestCreatorService.formatRichText(titleText) + '</span>' + keyBadgeHtml);
      if (variantBadgeHtml && tSt.align === 'center') {
        tOut.push('        <div style="margin-top:4px;">' + variantBadgeHtml + '</div>');
      }
      tOut.push('      </div>');
      return tOut.join('\n');
    }

    function buildSubtitleHtml() {
      if (!hc.showSubtitle || !hc.subtitleText) return '';
      var subSt = hc.subtitleStyle || {};
      var subCss = [];
      if (subSt.bold) subCss.push('font-weight: bold;');
      if (subSt.italic) subCss.push('font-style: italic;');
      if (subSt.underline) subCss.push('text-decoration: underline;');
      if (subSt.size) {
        var subSizeObj = TestCreatorService.parseUnitValue(subSt.size, 'pt');
        if (subSizeObj.css) subCss.push('font-size: ' + subSizeObj.css + ';');
      }
      if (subSt.align) subCss.push('text-align: ' + subSt.align + ';');
      return '      <div class="exam-subtitle-row" style="' + subCss.join(' ') + '">' + TestCreatorService.formatRichText(hc.subtitleText) + '</div>';
    }

    function buildMetadataHtml() {
      var metaItemsMap = {};
      if (hc.showStudentName) {
        var sVal = studentName ? escapeHtml(studentName) : (hc.studentNameStyle && hc.studentNameStyle.lineStyle === 'box' ? '<span class="name-box"></span>' : (hc.studentNameStyle && hc.studentNameStyle.lineStyle === 'dotted' ? '<span class="name-dotted"></span>' : '___________________________'));
        metaItemsMap['studentName'] = formatItemHtml(resolveHeaderLabel(test, 'studentName', opts), sVal, hc.studentNameStyle);
      }
      if (hc.showClass) {
        metaItemsMap['class'] = formatItemHtml(resolveHeaderLabel(test, 'class', opts), TestCreatorService.formatRichText(className || test.className || '__________'), hc.classStyle);
      }
      if (hc.showDate) {
        metaItemsMap['date'] = formatItemHtml(resolveHeaderLabel(test, 'date', opts), TestCreatorService.formatRichText(test.date || '__________'), hc.dateStyle);
      }
      if (hc.showTeacher) {
        metaItemsMap['teacher'] = formatItemHtml(resolveHeaderLabel(test, 'teacher', opts), TestCreatorService.formatRichText(test.teacher || '__________'), hc.teacherStyle);
      }
      if (hc.showDuration) {
        metaItemsMap['duration'] = formatItemHtml(resolveHeaderLabel(test, 'duration', opts), (test.durationMinutes || 45) + ' ' + _t('tcDurationMinutesShort', 'min', lang), hc.durationStyle);
      }
      if (hc.showMaterials) {
        var mMode = (hc.materialsStyle && hc.materialsStyle.displayMode) || 'inline';
        var matHtml = '';
        var stdLabel = _t('tcMatStandard', 'Standard', lang);
        if (mMode === 'badges') {
          matHtml = '<div class="materials-badges-wrap">' + (mats.length ? mats.map(function (m) { return '<span class="mat-badge">' + TestCreatorService.formatRichText(resolveMaterialText(m, opts)) + '</span>'; }).join(' ') : '<span class="mat-badge">' + escapeHtml(stdLabel) + '</span>') + '</div>';
        } else {
          matHtml = mats.length ? mats.map(function (m) { return TestCreatorService.formatRichText(resolveMaterialText(m, opts)); }).join(', ') : escapeHtml(stdLabel);
        }
        metaItemsMap['materials'] = formatItemHtml(resolveHeaderLabel(test, 'materials', opts), matHtml, hc.materialsStyle);
      }
      if (hc.showScope) {
        metaItemsMap['scope'] = formatItemHtml(resolveHeaderLabel(test, 'scope', opts), TestCreatorService.formatRichText(test.scope || _t('tcScopeDefault', 'Curriculum Evaluation', lang)), hc.scopeStyle);
      }
      if (hc.showTotalPoints) {
        metaItemsMap['points'] = formatItemHtml(resolveHeaderLabel(test, 'points', opts), _tFmt('tcTotalPointsFormat', '____ / {0} pts', lang, tPts), hc.pointsStyle);
      }
      if (hc.showGradingScale) {
        var scMode = (hc.gradingScaleStyle && hc.gradingScaleStyle.displayMode) || 'table';
        if (scMode === 'inline') {
          var scaleName = resolveScaleName(test.scaleModel || test.scaleModelId, opts) || _t('tcScaleStandard', 'Standard Scale', lang);
          metaItemsMap['gradingScale'] = formatItemHtml(resolveHeaderLabel(test, 'gradingScale', opts), TestCreatorService.formatRichText(scaleName), hc.gradingScaleStyle);
        } else if (scMode === 'inline_grades' && sectionOrder.indexOf('gradingScale') === -1) {
          var inlineGradesHtml = TestCreatorService.formatInlineGradesString(test, { totalPoints: tPts, html: true, lang: lang });
          metaItemsMap['gradingScale'] = formatItemHtml(resolveHeaderLabel(test, 'gradingScale', opts), inlineGradesHtml, hc.gradingScaleStyle);
        }
      }
      if (hc.showCompetences && hc.competencesStyle && hc.competencesStyle.displayMode === 'inline') {
        var cCount = (test.linkedCompetences && test.linkedCompetences.length) || (test.linkedCompetenceIds && test.linkedCompetenceIds.length) || 0;
        metaItemsMap['competences'] = formatItemHtml(resolveHeaderLabel(test, 'competences', opts), _tFmt('tcCompetencesAssessedCount', '{0} assessed', lang, cCount), hc.competencesStyle);
      }
      if (hc.showCriteria && hc.criteriaStyle && hc.criteriaStyle.displayMode === 'inline') {
        var crCount = (test.criteria && test.criteria.length) || (test.linkedCriteria && test.linkedCriteria.length) || 0;
        metaItemsMap['criteria'] = formatItemHtml(resolveHeaderLabel(test, 'criteria', opts), _tFmt('tcCriteriaRubricsCount', '{0} rubrics', lang, crCount), hc.criteriaStyle);
      }

      var metaOrder = (Array.isArray(hc.metaOrder) && hc.metaOrder.length)
        ? hc.metaOrder
        : ['studentName', 'class', 'date', 'teacher', 'duration', 'materials', 'scope', 'points', 'gradingScale', 'competences', 'criteria'];

      var orderedItems = [];
      metaOrder.forEach(function (k) {
        if (metaItemsMap[k]) orderedItems.push({ key: k, html: metaItemsMap[k] });
      });

      if (!orderedItems.length) return '';

      var mOut = [];
      if (hc.layout === 'table') {
        mOut.push('      <table class="header-table-layout"><tbody>');
        for (var r = 0; r < orderedItems.length; r += 3) {
          mOut.push('        <tr>');
          for (var c = 0; c < 3; c++) {
            var itm = orderedItems[r + c];
            if (itm) {
              mOut.push('          <td>' + itm.html + '</td>');
            } else {
              mOut.push('          <td></td>');
            }
          }
          mOut.push('        </tr>');
        }
        mOut.push('      </tbody></table>');
      } else {
        mOut.push('      <div class="header-grid ' + layoutCls + '">');
        orderedItems.forEach(function (itm) {
          if (itm.key === 'scope' || itm.key === 'points') {
            mOut.push('        <div class="header-item-score-wrap">' + itm.html + '</div>');
          } else {
            mOut.push('        ' + itm.html);
          }
        });
        mOut.push('      </div>');
      }
      return mOut.join('\n');
    }

    function buildInstructionsHtml() {
      var instrText = resolveInstructionsText(test, opts);
      if (!hc.showInstructions || !instrText) return '';
      var iSt = hc.instructionsStyle || {};
      var iBoxCss = [];
      if (iSt.bold) iBoxCss.push('font-weight: bold;');
      if (iSt.italic) iBoxCss.push('font-style: italic;');
      if (iSt.underline) iBoxCss.push('text-decoration: underline;');
      var iBoxCls = 'exam-instructions-box instructions-style-' + (iSt.border || 'box');
      var iOut = [];
      iOut.push('      <div class="' + iBoxCls + '" style="' + iBoxCss.join(' ') + '">');
      iOut.push('        <div class="exam-instructions-title">' + escapeHtml(_t('tcInstructionsTitle', 'Instructions & Guidelines:', lang)) + '</div>');
      iOut.push('        <div>' + TestCreatorService.formatRichText(instrText) + '</div>');
      iOut.push('      </div>');
      return iOut.join('\n');
    }

    function buildGradingScaleSectionHtml() {
      if ((test.exercises || []).some(function (e) { return e && e.type === 'section_grading_scale'; })) return '';
      if (!hc.showGradingScale || (hc.gradingScaleStyle && hc.gradingScaleStyle.displayMode === 'inline')) return '';
      return TestCreatorService.renderGradingScaleHtml(test, { totalPoints: tPts, lang: lang });
    }

    function buildCompetencesSectionHtml() {
      if ((test.exercises || []).some(function (e) { return e && e.type === 'section_competences'; })) return '';
      if (!hc.showCompetences || (hc.competencesStyle && hc.competencesStyle.displayMode === 'inline')) return '';
      var cs = hc.competencesStyle || {};
      if (cs.separatePage || cs.pageOrientation === 'landscape') return '';
      return TestCreatorService.renderCompetencesHtml(test, { totalPoints: tPts, applyPageLayout: false, lang: lang });
    }

    function buildCriteriaSectionHtml() {
      if ((test.exercises || []).some(function (e) { return e && e.type === 'section_criteria'; })) return '';
      if (!hc.showCriteria || (hc.criteriaStyle && hc.criteriaStyle.displayMode === 'inline')) return '';
      var crs = hc.criteriaStyle || {};
      if (crs.separatePage || crs.pageOrientation === 'landscape') return '';
      return TestCreatorService.renderCriteriaHtml(test, { totalPoints: tPts, applyPageLayout: false, lang: lang });
    }

    // Dynamic Section Ordering
    var sectionOrder = (Array.isArray(hc.sectionOrder) && hc.sectionOrder.length)
      ? hc.sectionOrder.slice()
      : ['title', 'subtitle', 'metadata', 'instructions', 'gradingScale', 'competences', 'criteria'];

    if (hc.showCompetences && sectionOrder.indexOf('competences') === -1) {
      sectionOrder.push('competences');
    }
    if (hc.showCriteria && sectionOrder.indexOf('criteria') === -1) {
      sectionOrder.push('criteria');
    }

    sectionOrder.forEach(function (secKey) {
      var sHtml = '';
      if (secKey === 'title') sHtml = buildTitleHtml();
      else if (secKey === 'subtitle') sHtml = buildSubtitleHtml();
      else if (secKey === 'metadata') sHtml = buildMetadataHtml();
      else if (secKey === 'instructions') sHtml = buildInstructionsHtml();
      else if (secKey === 'gradingScale') sHtml = buildGradingScaleSectionHtml();
      else if (secKey === 'competences') sHtml = buildCompetencesSectionHtml();
      else if (secKey === 'criteria') sHtml = buildCriteriaSectionHtml();
      if (sHtml) out.push(sHtml);
    });

    out.push('    </div>');

    // Render detached separate-page header Competences or Criteria blocks outside .exam-header so they break cleanly onto their own Portrait/Landscape page
    var hasExercises = Array.isArray(test.exercises) && test.exercises.length > 0;
    sectionOrder.forEach(function (secKey) {
      if (secKey === 'competences') {
        if ((test.exercises || []).some(function (e) { return e && e.type === 'section_competences'; })) return;
        if (!hc.showCompetences || (hc.competencesStyle && hc.competencesStyle.displayMode === 'inline')) return;
        var cs = hc.competencesStyle || {};
        if (cs.separatePage || cs.pageOrientation === 'landscape') {
          var cDetached = TestCreatorService.renderCompetencesHtml(test, {
            totalPoints: tPts,
            separatePage: true,
            pageOrientation: cs.pageOrientation || 'portrait',
            pageBreakAfter: hasExercises,
            lang: lang
          });
          if (cDetached) out.push(cDetached);
        }
      } else if (secKey === 'criteria') {
        if ((test.exercises || []).some(function (e) { return e && e.type === 'section_criteria'; })) return;
        if (!hc.showCriteria || (hc.criteriaStyle && hc.criteriaStyle.displayMode === 'inline')) return;
        var crs = hc.criteriaStyle || {};
        if (crs.separatePage || crs.pageOrientation === 'landscape') {
          var crDetached = TestCreatorService.renderCriteriaHtml(test, {
            totalPoints: tPts,
            separatePage: true,
            pageOrientation: crs.pageOrientation || 'portrait',
            pageBreakAfter: hasExercises,
            lang: lang
          });
          if (crDetached) out.push(crDetached);
        }
      }
    });

    return out.join('\n');
  };

  TestCreatorService.renderCompetencesHtml = function (test, options) {
    if (!test) return '';
    var opts = options || {};
    var lang = _currentLang(opts);
    var hc = TestCreatorService.ensureHeaderConfig(test);
    var cSt = hc.competencesStyle || {};
    var label = opts.title || opts.label || resolveHeaderLabel(test, 'competences', opts);
    var displayMode = opts.displayMode || cSt.displayMode || 'table';
    var showCodeCol = (opts.showCodeCol !== undefined) ? !!opts.showCodeCol : (cSt.showCodeCol !== false);
    var showTitleCol = (opts.showTitleCol !== undefined) ? !!opts.showTitleCol : (cSt.showTitleCol !== false);
    var showDesc = (opts.showDescriptions !== undefined) ? !!opts.showDescriptions : (cSt.showDescriptions !== undefined ? !!cSt.showDescriptions : (hc.showCompetenceDescriptions !== false));
    var showLevelCol = (opts.showLevelCol !== undefined) ? !!opts.showLevelCol : (cSt.showLevelCol !== false);
    var showScoreCol = (opts.showScoreCol !== undefined) ? !!opts.showScoreCol : !!cSt.showScoreCol;
    var showCommentsCol = (opts.showCommentsCol !== undefined) ? !!opts.showCommentsCol : !!cSt.showCommentsCol;

    // Ensure at least one column is visible in table mode
    if (!showCodeCol && !showTitleCol && !showDesc && !showLevelCol && !showScoreCol && !showCommentsCol) {
      showTitleCol = true;
    }

    // Aggregate competences from test-level and exercises
    var rawComps = (Array.isArray(test.linkedCompetences) && test.linkedCompetences.length)
      ? test.linkedCompetences
      : (Array.isArray(test.linkedCompetenceIds) ? test.linkedCompetenceIds : []);

    if (!rawComps.length && Array.isArray(test.exercises)) {
      test.exercises.forEach(function (ex) {
        var exComps = ex.linkedCompetences || ex.linkedCompetenceIds || [];
        exComps.forEach(function (c) {
          if (rawComps.indexOf(c) === -1) rawComps.push(c);
        });
      });
    }

    if (!rawComps.length) return '';

    var comps = rawComps.map(function (c) {
      if (c && typeof c === 'object') {
        return {
          code: c.code || c.id || '',
          title: c.title || c.name || c.code || '',
          description: c.description || c.descriptors || c.desc || '',
          level: c.level || c.yearLevel || '',
          domain: c.domain || c.category || ''
        };
      }
      var str = String(c || '').trim();
      var code = str;
      var title = str;
      var desc = '';
      var level = '';
      if (str.startsWith('[')) {
        var endBracket = str.indexOf(']');
        if (endBracket !== -1) {
          level = str.slice(1, endBracket).trim();
          str = str.slice(endBracket + 1).trim();
        }
      }
      if (str.indexOf(' - ') !== -1) {
        var parts = str.split(' - ');
        code = parts[0].trim();
        title = parts.slice(1).join(' - ').trim();
      } else if (str.indexOf(': ') !== -1) {
        var parts2 = str.split(': ');
        code = parts2[0].trim();
        title = parts2.slice(1).join(': ').trim();
      }
      return { code: code, title: title, description: desc, level: level, domain: '' };
    });

    comps.sort(function (a, b) {
      return (a.code || a.title || '').localeCompare(b.code || b.title || '', undefined, { numeric: true, sensitivity: 'base' });
    });

    var titleClasses = ['exam-competences-title'];
    if (cSt.bold) titleClasses.push('title-bold');
    if (cSt.italic) titleClasses.push('title-italic');
    if (cSt.underline) titleClasses.push('title-underline');
    var titleClsAttr = ' class="' + titleClasses.join(' ') + '"';

    var bgCls = ' comp-bg-' + (opts.background || cSt.background || 'default');
    var padCls = ' comp-pad-' + (opts.padding || cSt.padding || 'standard');
    var borderCls = ' comp-border-' + (opts.border || cSt.border || 'solid');

    var pageClasses = '';
    if (opts.applyPageLayout !== false) {
      var sepPage = (opts.separatePage !== undefined) ? !!opts.separatePage : !!cSt.separatePage;
      var pageOrient = opts.pageOrientation || cSt.pageOrientation || 'portrait';
      if (sepPage || pageOrient === 'landscape') {
        pageClasses += ' page-break-before';
        pageClasses += (pageOrient === 'landscape') ? ' page-orientation-landscape' : ' page-orientation-portrait';
        if (opts.pageBreakAfter) pageClasses += ' page-break-after';
      }
    }

    if (displayMode === 'badges' || displayMode === 'compact') {
      var out = [];
      out.push('      <div class="exam-competences-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + ' <span class="scale-title-sub">(' + escapeHtml(_tFmt('tcObjectivesCountBadge', '{0} objectives', lang, comps.length)) + ')</span></div>');
      out.push('        <div class="competences-badges-wrap">');
      comps.forEach(function (c) {
        var codePart = (showCodeCol && c.code) ? '<strong>' + escapeHtml(c.code) + '</strong>' : '';
        var titlePart = (showTitleCol && c.title && (!showCodeCol || c.title !== c.code)) ? ' <span>' + escapeHtml(c.title) + '</span>' : '';
        var lvlPart = (showLevelCol && c.level) ? ' <span style="font-size:7pt;color:#1d4ed8;font-weight:700;">[' + escapeHtml(c.level) + ']</span>' : '';
        var descPart = (showDesc && c.description) ? '<div class="comp-chip-desc">' + escapeHtml(c.description) + '</div>' : '';
        out.push('          <div class="comp-chip"><div>' + codePart + titlePart + lvlPart + '</div>' + descPart + '</div>');
      });
      out.push('        </div>');
      out.push('      </div>');
      return out.join('\n');
    }

    if (displayMode === 'list') {
      var out = [];
      out.push('      <div class="exam-competences-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + '</div>');
      out.push('        <ul style="margin-left: 20px; font-size: 8.5pt; line-height: 1.45; margin-top: 4px;">');
      comps.forEach(function (c) {
        var codePart = (showCodeCol && c.code) ? '<strong>' + escapeHtml(c.code) + (showTitleCol ? ': ' : '') + '</strong>' : '';
        var titlePart = showTitleCol ? escapeHtml(c.title || '') : '';
        var lvlPart = (showLevelCol && c.level) ? ' <em>(' + escapeHtml(c.level) + ')</em>' : '';
        var descPart = (showDesc && c.description) ? ' — <span style="color:#475569;">' + escapeHtml(c.description) + '</span>' : '';
        out.push('          <li>' + codePart + titlePart + lvlPart + descPart + '</li>');
      });
      out.push('        </ul>');
      out.push('      </div>');
      return out.join('\n');
    }

    // Default: 'table'
    var out = [];
    out.push('      <div class="exam-competences-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
    out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + ' <span class="scale-title-sub">(' + escapeHtml(_tFmt('tcEvaluatedCountBadge', '{0} evaluated', lang, comps.length)) + ')</span></div>');
    out.push('        <table class="competences-table">');
    out.push('          <thead><tr>');
    if (showCodeCol) out.push('            <th class="col-comp-code">' + escapeHtml(_t('tcCompCodeHeader', 'Code / Ref', lang)) + '</th>');
    if (showTitleCol) out.push('            <th>' + escapeHtml(_t('tcCompObjectiveHeader', 'Competence & Learning Objective', lang)) + '</th>');
    if (showDesc) out.push('            <th>' + escapeHtml(_t('tcCompDescriptorsHeader', 'Descriptors & Performance Criteria', lang)) + '</th>');
    if (showLevelCol) out.push('            <th class="col-comp-level">' + escapeHtml(_t('tcCompLevelHeader', 'Level', lang)) + '</th>');
    if (showScoreCol) out.push('            <th class="col-comp-score">' + escapeHtml(_t('tcCompMasteryHeader', 'Mastery / Score', lang)) + '</th>');
    if (showCommentsCol) out.push('            <th class="col-comp-comments">' + escapeHtml(_t('tcCompFeedbackHeader', 'Feedback & Comments', lang)) + '</th>');
    out.push('          </tr></thead>');
    out.push('          <tbody>');
    comps.forEach(function (c) {
      out.push('            <tr>');
      if (showCodeCol) {
        out.push('              <td class="col-comp-code"><strong>' + escapeHtml(c.code || 'COMP') + '</strong></td>');
      }
      if (showTitleCol) {
        out.push('              <td><strong>' + escapeHtml(c.title || c.code) + '</strong>' + (c.domain ? '<div style="font-size:7.5pt;color:#64748b;">' + escapeHtml(_t('tcDomainPrefix', 'Domain:', lang)) + ' ' + escapeHtml(c.domain) + '</div>' : '') + '</td>');
      }
      if (showDesc) {
        out.push('              <td class="comp-desc-cell">' + escapeHtml(c.description || c.title || _t('tcCompDefaultMastery', 'Demonstrates curriculum competence mastery.', lang)) + '</td>');
      }
      if (showLevelCol) {
        out.push('              <td class="col-comp-level">' + escapeHtml(c.level || '—') + '</td>');
      }
      if (showScoreCol) {
        out.push('              <td class="col-comp-score"><div class="comp-score-box"></div></td>');
      }
      if (showCommentsCol) {
        out.push('              <td class="col-comp-comments"></td>');
      }
      out.push('            </tr>');
    });
    out.push('          </tbody>');
    out.push('        </table>');
    out.push('      </div>');
    return out.join('\n');
  };

  TestCreatorService.getDescriptorForGrade = function (crit, grade) {
    if (!crit || grade == null) return '';
    var comments = crit.comments;
    if (!comments || typeof comments !== 'object') {
      return (crit.description || '');
    }
    var gStr = String(grade).trim();
    if (comments[gStr] !== undefined && comments[gStr] !== null && String(comments[gStr]).trim() !== '') {
      return String(comments[gStr]).trim();
    }
    var target = Number(grade);
    if (!isNaN(target)) {
      var keys = Object.keys(comments)
        .map(function (k) { return { k: k, v: parseFloat(k) }; })
        .filter(function (x) { return !isNaN(x.v); })
        .sort(function (a, b) { return b.v - a.v; });
      for (var i = 0; i < keys.length; i++) {
        if (target >= keys[i].v - 1e-4) {
          var val = comments[keys[i].k];
          if (val && String(val).trim()) return String(val).trim();
        }
      }
      if (keys.length > 0 && comments[keys[keys.length - 1].k]) {
        return String(comments[keys[keys.length - 1].k]).trim();
      }
    }
    return '';
  };
  TestCreatorService.getCriteriaLevels = function (rawCriteria) {
    if (!Array.isArray(rawCriteria)) rawCriteria = [];
    var levelSet = {};
    rawCriteria.forEach(function (c) {
      if (!c) return;
      if (Array.isArray(c.grades) && c.grades.length) {
        c.grades.forEach(function (g) {
          var gVal = parseFloat(g);
          if (!isNaN(gVal)) {
            if (gVal % 1 === 0 || (c.comments && c.comments[g])) {
              levelSet[String(gVal)] = true;
            }
          }
        });
      }
      if (c.comments && typeof c.comments === 'object') {
        Object.keys(c.comments).forEach(function (k) {
          var kVal = parseFloat(k);
          if (!isNaN(kVal) && c.comments[k] && String(c.comments[k]).trim()) {
            levelSet[String(kVal)] = true;
          }
        });
      }
    });
    var levels = Object.keys(levelSet).map(Number).sort(function (a, b) { return b - a; });
    if (!levels.length) {
      var maxM = 6;
      rawCriteria.forEach(function (c) {
        if (!c) return;
        var m = Number(c.maxPoints);
        if (!isNaN(m) && m > maxM) maxM = m;
      });
      levels = (maxM <= 4) ? [4, 3, 2, 1] : [6, 5, 4, 3, 2, 1];
    }
    if (levels.length > 7) {
      var filteredLevels = levels.filter(function (l) { return l % 1 === 0; });
      if (filteredLevels.length >= 4) levels = filteredLevels;
    }
    return levels;
  };

  TestCreatorService.renderCriteriaHtml = function (test, options) {
    if (!test) return '';
    var opts = options || {};
    var lang = _currentLang(opts);
    var hc = TestCreatorService.ensureHeaderConfig(test);
    var crSt = hc.criteriaStyle || {};
    var label = opts.title || opts.label || resolveHeaderLabel(test, 'criteria', opts);
    var displayMode = opts.displayMode || crSt.displayMode || 'matrix';
    var showCriterionCol = (opts.showCriterionCol !== undefined) ? !!opts.showCriterionCol : (crSt.showCriterionCol !== false);
    var showLevelsCol = (opts.showLevelsCol !== undefined) ? !!opts.showLevelsCol : (crSt.showLevelsCol !== false);
    var showDesc = (opts.showDescriptions !== undefined) ? !!opts.showDescriptions : (crSt.showDescriptions !== undefined ? !!crSt.showDescriptions : (hc.showCriteriaDescriptions !== false));
    var showMaxCol = (opts.showMaxCol !== undefined) ? !!opts.showMaxCol : (crSt.showMaxCol !== false);
    var showScoreCol = (opts.showScoreCol !== undefined) ? !!opts.showScoreCol : (crSt.showScoreCol !== false);
    var showCommentsCol = (opts.showCommentsCol !== undefined) ? !!opts.showCommentsCol : (crSt.showCommentsCol !== false);

    // Ensure at least one column is visible
    if (!showCriterionCol && !showLevelsCol && !showDesc && !showMaxCol && !showScoreCol && !showCommentsCol) {
      showCriterionCol = true;
    }

    // Aggregate criteria from test-level AND all exercises
    var rawCriteria = [];
    var testCrits = (Array.isArray(test.criteria) && test.criteria.length)
      ? test.criteria
      : ((Array.isArray(test.linkedCriteria) && test.linkedCriteria.length) ? test.linkedCriteria : []);

    testCrits.forEach(function (c) {
      if (c) {
        var copy = Object.assign({}, c);
        copy.targetExTitle = copy.targetExTitle || '';
        rawCriteria.push(copy);
      }
    });

    if (opts.includeExerciseCriteria === true && Array.isArray(test.exercises)) {
      var exCounter = 0;
      test.exercises.forEach(function (ex) {
        if (!ex) return;
        if (ex.options && ex.options.showRubric === false) return;
        var isSection = (ex.type && ex.type.startsWith('section_')) || ex.type === 'custom_block';
        if (!isSection) exCounter++;
        var exCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
          ? ex.criteria
          : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
        exCrits.forEach(function (r) {
          if (!r) return;
          var exLabel = ex.title ? ('Ex ' + exCounter + ': ' + ex.title) : ('Exercise ' + exCounter);
          var copy = Object.assign({}, r);
          copy.targetExTitle = copy.targetExTitle || exLabel;
          copy.targetExId = copy.targetExId || ex.id;
          var isDup = rawCriteria.some(function (existing) {
            return (existing.id && r.id && existing.id === r.id && existing.targetExId === copy.targetExId);
          });
          if (!isDup) {
            rawCriteria.push(copy);
          }
        });
      });
    }

    if (!rawCriteria.length) return '';

    var titleClasses = ['exam-criteria-title'];
    if (crSt.bold) titleClasses.push('title-bold');
    if (crSt.italic) titleClasses.push('title-italic');
    if (crSt.underline) titleClasses.push('title-underline');
    var titleClsAttr = ' class="' + titleClasses.join(' ') + '"';

    var bgCls = ' crit-bg-' + (opts.background || crSt.background || 'default');
    var padCls = ' crit-pad-' + (opts.padding || crSt.padding || 'standard');
    var borderCls = ' crit-border-' + (opts.border || crSt.border || 'solid');

    var pageClasses = '';
    if (opts.applyPageLayout !== false) {
      var sepPage = (opts.separatePage !== undefined) ? !!opts.separatePage : !!crSt.separatePage;
      var pageOrient = opts.pageOrientation || crSt.pageOrientation || 'portrait';
      if (sepPage || pageOrient === 'landscape') {
        pageClasses += ' page-break-before';
        pageClasses += (pageOrient === 'landscape') ? ' page-orientation-landscape' : ' page-orientation-portrait';
        if (opts.pageBreakAfter) pageClasses += ' page-break-after';
      }
    }

    function getCriterionCommentsEntries(crit) {
      if (!crit) return [];
      var entries = [];
      var seen = {};
      if (crit.comments && typeof crit.comments === 'object') {
        Object.keys(crit.comments).forEach(function (k) {
          var txt = crit.comments[k];
          if (txt !== undefined && txt !== null && String(txt).trim()) {
            var num = parseFloat(k);
            entries.push({ key: String(k), num: isNaN(num) ? -Infinity : num, text: String(txt).trim() });
            seen[String(k)] = true;
          }
        });
      }
      if (!entries.length && Array.isArray(crit.grades)) {
        crit.grades.forEach(function (g) {
          var key = String(g);
          if (seen[key]) return;
          var txt = TestCreatorService.getDescriptorForGrade(crit, g);
          if (txt && String(txt).trim()) {
            var num = parseFloat(g);
            entries.push({ key: key, num: isNaN(num) ? -Infinity : num, text: String(txt).trim() });
            seen[key] = true;
          }
        });
      }
      entries.sort(function (a, b) {
        if (b.num !== a.num) return b.num - a.num;
        return a.key.localeCompare(b.key);
      });
      return entries;
    }

    if (displayMode === 'badges') {
      var out = [];
      out.push('      <div class="exam-criteria-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + ' <span class="scale-title-sub">(' + escapeHtml(_tFmt('tcCriteriaCountBadge', '{0} criteria', lang, rawCriteria.length)) + ')</span></div>');
      out.push('        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">');
      rawCriteria.forEach(function (crit) {
        var cTitle = crit.title || crit.name || 'Criterion';
        var cMax = crit.maxPoints || (Array.isArray(crit.grades) ? crit.grades[0] : 6) || 4;
        var exBadge = crit.targetExTitle ? ' <span style="font-size:0.68rem;opacity:0.85;">[' + escapeHtml(crit.targetExTitle) + ']</span>' : '';
        var maxPart = showMaxCol ? ' <span>(/' + cMax + ' pts)</span>' : '';
        out.push('          <div class="crit-chip"><strong>' + escapeHtml(cTitle) + '</strong>' + exBadge + maxPart + '</div>');
      });
      out.push('        </div>');
      out.push('      </div>');
      return out.join('\n');
    }

    if (displayMode === 'list') {
      var out = [];
      out.push('      <div class="exam-criteria-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + '</div>');
      out.push('        <ul style="margin-left: 20px; font-size: 8.5pt; line-height: 1.45; margin-top: 4px;">');
      rawCriteria.forEach(function (crit) {
        var cTitle = crit.title || crit.name || 'Criterion';
        var cMax = crit.maxPoints || (Array.isArray(crit.grades) ? crit.grades[0] : 6) || 4;
        var exBadge = crit.targetExTitle ? ' <em>(' + escapeHtml(crit.targetExTitle) + ')</em>' : '';
        var maxPart = showMaxCol ? ' (/' + cMax + ' pts)' : '';
        var cDesc = '';
        if (showDesc) {
          var baseDesc = crit.description || crit.desc || '';
          var commentEntries = getCriterionCommentsEntries(crit);
          var parts = [];
          if (baseDesc) parts.push('<span>' + TestCreatorService.formatRichText(baseDesc) + '</span>');
          if (commentEntries.length) {
            var cmtInline = commentEntries.map(function (entry) {
              return (showLevelsCol ? '<strong>[' + escapeHtml(entry.key) + ']</strong> ' : '') + TestCreatorService.formatRichText(entry.text);
            }).join(' &bull; ');
            parts.push('<span>' + cmtInline + '</span>');
          }
          if (parts.length) {
            cDesc = ' — <span style="color:#475569;">' + parts.join(' | ') + '</span>';
          }
        }
        out.push('          <li>' + (showCriterionCol ? '<strong>' + escapeHtml(cTitle) + '</strong>' + exBadge : '') + maxPart + cDesc + '</li>');
      });
      out.push('        </ul>');
      out.push('      </div>');
      return out.join('\n');
    }

    if (displayMode === 'compact') {
      var out = [];
      out.push('      <div class="exam-criteria-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + '</div>');
      out.push('        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;padding:0 3px 3px 0;box-sizing:border-box;">');
      rawCriteria.forEach(function (crit) {
        var cTitle = crit.title || crit.name || 'Criterion';
        var cMax = crit.maxPoints || (Array.isArray(crit.grades) ? crit.grades[0] : 6) || 4;
        var exBadge = crit.targetExTitle ? '<div style="font-size:7pt;color:#4338ca;font-weight:700;">' + escapeHtml(crit.targetExTitle) + '</div>' : '';
        var maxPart = showMaxCol ? ' <span style="color:#065f46;font-weight:800;">(/' + cMax + ' pts)</span>' : '';
        var cDesc = '';
        if (showDesc) {
          var baseDesc = crit.description || crit.desc || '';
          var commentEntries = getCriterionCommentsEntries(crit);
          var descParts = [];
          if (baseDesc) descParts.push('<div class="rubric-desc">' + TestCreatorService.formatRichText(baseDesc) + '</div>');
          if (commentEntries.length) {
            var rowsHtml = commentEntries.map(function (entry) {
              var pillPart = showLevelsCol ? '<span class="crit-level-pill">' + escapeHtml(entry.key) + '</span>' : '';
              return '<div class="crit-table-comment-row">' + pillPart + '<span class="crit-desc-body">' + TestCreatorService.formatRichText(entry.text) + '</span></div>';
            }).join('');
            descParts.push('<div class="crit-table-comments-list">' + rowsHtml + '</div>');
          } else if (!baseDesc && crit.domain && crit.domain !== cTitle) {
            descParts.push('<div class="rubric-desc">' + escapeHtml(crit.domain) + '</div>');
          }
          cDesc = descParts.join('');
        }
        out.push('          <div class="crit-list-item">' + exBadge + (showCriterionCol ? '<strong>' + escapeHtml(cTitle) + '</strong>' : '') + maxPart + cDesc + '</div>');
      });
      out.push('        </div>');
      out.push('      </div>');
      return out.join('\n');
    }

    if (displayMode === 'table') {
      // Standard summary table (Criterion, Descriptors, Max, Score, Feedback)
      var out = [];
      out.push('      <div class="exam-criteria-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + ' <span class="scale-title-sub">(' + escapeHtml(_tFmt('tcCriteriaCountBadge', '{0} criteria', lang, rawCriteria.length)) + ')</span></div>');
      out.push('        <table class="criteria-table">');
      out.push('          <thead><tr>');
      if (showCriterionCol) out.push('            <th class="col-crit-name">' + escapeHtml(_t('tcCritAssessmentHeader', 'Assessment Criterion', lang)) + '</th>');
      if (showLevelsCol && !showDesc) out.push('            <th class="col-crit-levels-cell">' + escapeHtml(_t('tcCritLevelsHeader', 'Levels', lang)) + '</th>');
      if (showDesc) out.push('            <th>' + escapeHtml(_t('tcCritDescriptorsHeader', 'Performance Descriptors & Evaluation Notes', lang)) + '</th>');
      if (showMaxCol) out.push('            <th class="col-crit-max">' + escapeHtml(_t('tcCritMaxHeader', 'Max', lang)) + '</th>');
      if (showScoreCol) out.push('            <th class="col-crit-score">' + escapeHtml(_t('tcCritScoreHeader', 'Score', lang)) + '</th>');
      if (showCommentsCol) out.push('            <th class="col-crit-comments">' + escapeHtml(_t('tcCritFeedbackHeader', 'Feedback & Comments', lang)) + '</th>');
      out.push('          </tr></thead>');
      out.push('          <tbody>');
      rawCriteria.forEach(function (crit) {
        var cTitle = crit.title || crit.name || 'Criterion';
        var cMax = crit.maxPoints || (Array.isArray(crit.grades) ? crit.grades[0] : 6) || 4;
        var exBadge = crit.targetExTitle ? '<div class="crit-target-badge">' + escapeHtml(crit.targetExTitle) + '</div>' : '';
        var domainBadge = (crit.domain && crit.domain !== cTitle) ? '<div class="crit-subdesc">' + escapeHtml(crit.domain) + '</div>' : '';
        var commentEntries = getCriterionCommentsEntries(crit);
        var descHtml = '';
        if (showDesc) {
          var baseDesc = crit.description || crit.desc || '';
          var descParts = [];
          if (baseDesc) {
            descParts.push('<div class="crit-desc-body" style="margin-bottom:' + (commentEntries.length ? '4px' : '0') + ';">' + TestCreatorService.formatRichText(baseDesc) + '</div>');
          }
          if (commentEntries.length) {
            var rowsHtml = commentEntries.map(function (entry) {
              var pillPart = showLevelsCol ? '<span class="crit-level-pill">' + escapeHtml(entry.key) + '</span>' : '';
              return '<div class="crit-table-comment-row">' + pillPart + '<span class="crit-desc-body">' + TestCreatorService.formatRichText(entry.text) + '</span></div>';
            }).join('');
            descParts.push('<div class="crit-table-comments-list">' + rowsHtml + '</div>');
          }
          if (!descParts.length) {
            var fallbackText = crit.domain || (Array.isArray(crit.grades) ? (_t('tcCritScaleLevelsPrefix', 'Scale levels:', lang) + ' ' + crit.grades.join(', ')) : _t('tcCritDefaultMastery', 'Graded according to mastery rubric.', lang));
            descParts.push(escapeHtml(fallbackText));
          }
          descHtml = descParts.join('');
        }
        out.push('            <tr>');
        if (showCriterionCol) {
          out.push('              <td class="col-crit-name"><div class="crit-title-text">' + TestCreatorService.formatRichText(cTitle) + '</div>' + exBadge + domainBadge + '</td>');
        }
        if (showLevelsCol && !showDesc) {
          var lvlPills = commentEntries.length
            ? commentEntries.map(function (e) { return '<span class="crit-level-pill" style="margin:1px 2px;">' + escapeHtml(e.key) + '</span>'; }).join('')
            : (Array.isArray(crit.grades) ? crit.grades.map(function (g) { return '<span class="crit-level-pill" style="margin:1px 2px;">' + escapeHtml(String(g)) + '</span>'; }).join('') : '—');
          out.push('              <td class="col-crit-levels-cell">' + lvlPills + '</td>');
        }
        if (showDesc) {
          out.push('              <td class="crit-desc-cell">' + descHtml + '</td>');
        }
        if (showMaxCol) {
          out.push('              <td class="col-crit-max">/' + escapeHtml(String(cMax)) + '</td>');
        }
        if (showScoreCol) {
          out.push('              <td class="col-crit-score"><div class="rubric-score-box"></div></td>');
        }
        if (showCommentsCol) {
          out.push('              <td class="col-crit-comments"></td>');
        }
        out.push('            </tr>');
      });
      out.push('          </tbody>');
      out.push('        </table>');
      out.push('      </div>');
      return out.join('\n');
    }

    // Default: 'matrix' (Full Rubric Matrix Grid with level-by-level descriptors e.g. 6, 5, 4, 3, 2, 1)
    var levels = TestCreatorService.getCriteriaLevels(rawCriteria);
    var levelSubs = (opts.levelSubs !== undefined)
      ? opts.levelSubs
      : ((test && test.options && (test.options.levelSubs || test.options.rubricLevelSubs)) || crSt.levelSubs || {});

    var out = [];
    out.push('      <div class="exam-criteria-wrap exam-criteria-matrix-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
    out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + ' <span class="scale-title-sub">(' + escapeHtml(_tFmt('tcCriteriaCountBadge', '{0} criteria', lang, rawCriteria.length)) + ')</span></div>');
    out.push('        <table class="criteria-matrix-table">');
    out.push('          <thead><tr>');
    if (showCriterionCol) out.push('            <th class="col-crit-name">' + escapeHtml(_t('tcCritAssessmentHeader', 'Assessment Criterion', lang)) + '</th>');
    if (showLevelsCol) {
      levels.forEach(function (lvl) {
        var sub = (levelSubs && typeof levelSubs === 'object' && levelSubs[String(lvl)]) ? String(levelSubs[String(lvl)]).trim() : '';
        var subHtml = sub ? ('<div class="crit-level-hdr-sub">' + escapeHtml(sub) + '</div>') : '';
        out.push('            <th class="col-crit-level"><div class="crit-level-hdr-val">' + lvl + '</div>' + subHtml + '</th>');
      });
    } else if (showDesc) {
      out.push('            <th>' + escapeHtml(_t('tcCritDescriptorsHeader', 'Performance Descriptors & Evaluation Notes', lang)) + '</th>');
    }
    if (showMaxCol) out.push('            <th class="col-crit-max">' + escapeHtml(_t('tcCritMaxHeader', 'Max', lang)) + '</th>');
    if (showScoreCol) out.push('            <th class="col-crit-score">' + escapeHtml(_t('tcCritScoreHeader', 'Score', lang)) + '</th>');
    if (showCommentsCol) out.push('            <th class="col-crit-feedback">' + escapeHtml(_t('tcCritFeedbackHeader', 'Feedback & Comments', lang)) + '</th>');
    out.push('          </tr></thead>');
    out.push('          <tbody>');
    rawCriteria.forEach(function (crit) {
      var cTitle = crit.title || crit.name || 'Criterion';
      var cMax = crit.maxPoints || (Array.isArray(crit.grades) ? crit.grades[0] : 6) || 4;
      var exBadge = crit.targetExTitle ? '<div class="crit-target-badge">' + escapeHtml(crit.targetExTitle) + '</div>' : '';
      var subDescText = crit.description || crit.desc || ((crit.domain && crit.domain !== cTitle) ? crit.domain : '');
      var subDesc = (showDesc && subDescText) ? '<div class="crit-subdesc">' + TestCreatorService.formatRichText(subDescText) + '</div>' : '';
      out.push('            <tr>');
      if (showCriterionCol) {
        out.push('              <td class="col-crit-name"><div class="crit-title-text">' + TestCreatorService.formatRichText(cTitle) + '</div>' + exBadge + subDesc + '</td>');
      }
      if (showLevelsCol) {
        levels.forEach(function (lvl) {
          var descText = TestCreatorService.getDescriptorForGrade(crit, lvl);
          var pill = '<div class="crit-level-pill">' + lvl + '</div>';
          var body = '';
          if (showDesc) {
            body = descText ? '<div class="crit-desc-body">' + TestCreatorService.formatRichText(descText) + '</div>' : '<div style="color:#94a3b8;text-align:center;">—</div>';
          }
          out.push('              <td class="col-crit-level crit-desc-cell">' + (descText || !showDesc ? pill : '') + body + '</td>');
        });
      } else if (showDesc) {
        var commentEntries = getCriterionCommentsEntries(crit);
        var descParts = [];
        if (!showCriterionCol && subDescText) {
          descParts.push('<div class="crit-desc-body" style="margin-bottom:' + (commentEntries.length ? '4px' : '0') + ';">' + TestCreatorService.formatRichText(subDescText) + '</div>');
        }
        if (commentEntries.length) {
          var rowsHtml = commentEntries.map(function (entry) {
            return '<div class="crit-table-comment-row"><span class="crit-desc-body">' + TestCreatorService.formatRichText(entry.text) + '</span></div>';
          }).join('');
          descParts.push('<div class="crit-table-comments-list">' + rowsHtml + '</div>');
        }
        out.push('              <td class="crit-desc-cell">' + (descParts.join('') || '—') + '</td>');
      }
      if (showMaxCol) {
        out.push('              <td class="col-crit-max">/' + escapeHtml(String(cMax)) + '</td>');
      }
      if (showScoreCol) {
        out.push('              <td class="col-crit-score"><div class="rubric-score-box"></div></td>');
      }
      if (showCommentsCol) {
        out.push('              <td class="col-crit-feedback"></td>');
      }
      out.push('            </tr>');
    });
    out.push('          </tbody>');
    out.push('        </table>');
    out.push('      </div>');
    return out.join('\n');
  };

  TestCreatorService.renderGradingScaleHtml = function (test, options) {
    if (!test) return '';
    var opts = options || {};
    var lang = _currentLang(opts);
    var totalPts = (opts.totalPoints !== undefined) ? opts.totalPoints : TestCreatorService.calculateTotalTestPoints(test);
    var scaleModel = test.scaleModel || null;
    var scaleModelId = test.scaleModelId || 'pts_20';
    var hc = TestCreatorService.ensureHeaderConfig(test);
    var label = opts.title || opts.label || resolveHeaderLabel(test, 'gradingScale', opts);
    var displayMode = opts.displayMode || (hc.gradingScaleStyle && hc.gradingScaleStyle.displayMode) || 'table';
    var tableData = TestCreatorService.calculateGradeConversionTable(scaleModel || scaleModelId, totalPts);
    var resolvedScaleName = resolveScaleName(scaleModel || tableData.scaleName || scaleModelId, opts) || (tableData.scaleName || scaleModelId);

    var gSt = hc.gradingScaleStyle || {};
    var titleClasses = ['exam-grading-scale-title'];
    if (gSt.bold) titleClasses.push('title-bold');
    if (gSt.italic) titleClasses.push('title-italic');
    if (gSt.underline) titleClasses.push('title-underline');
    var titleClsAttr = ' class="' + titleClasses.join(' ') + '"';

    var isInlineMode = (displayMode === 'inline' || displayMode === 'inline_grades');
    var isCompactMode = (displayMode === 'compact');

    var bgCls = ' scale-bg-' + (opts.background || gSt.background || (isInlineMode ? 'amber' : 'default'));
    var padCls = ' scale-pad-' + (opts.padding || gSt.padding || 'standard');
    var borderCls = ' scale-border-' + (opts.border || gSt.border || 'solid');

    var pageClasses = '';
    if (opts.applyPageLayout !== false) {
      var sepPage = (opts.separatePage !== undefined) ? opts.separatePage : (gSt.separatePage || gSt.pageOrientation === 'landscape');
      var pageOrient = opts.pageOrientation || gSt.pageOrientation || 'portrait';
      if (sepPage) {
        pageClasses += ' page-break-before';
        pageClasses += (pageOrient === 'landscape') ? ' page-orientation-landscape' : ' page-orientation-portrait';
        if (opts.pageBreakAfter) pageClasses += ' page-break-after';
      }
    }

    var showGradeCol = (opts.showGradeCol !== undefined) ? !!opts.showGradeCol : (gSt.showGradeCol !== false);
    var showThresholdCol = (opts.showThresholdCol !== undefined) ? !!opts.showThresholdCol : (gSt.showThresholdCol !== false);
    var showPointsCol = (opts.showPointsCol !== undefined) ? !!opts.showPointsCol : (gSt.showPointsCol !== false);
    var showNotesCol = (opts.showNotesCol !== undefined) ? !!opts.showNotesCol : ((opts.showDescCol !== undefined) ? !!opts.showDescCol : (gSt.showNotesCol !== false));

    if (!showGradeCol && !showThresholdCol && !showPointsCol && !showNotesCol) {
      showGradeCol = true;
      showPointsCol = true;
    }

    var subTitleText = ' <span class="scale-title-sub">(' + escapeHtml(resolvedScaleName) + ' — ' + escapeHtml(_tFmt('tcTotalPointsFormat', 'Total {0} pts', lang, totalPts)) + ')</span>';

    if (isInlineMode) {
      var inlineItems = TestCreatorService.buildInlineGradeItems(tableData, totalPts, true, {
        showGradeCol: showGradeCol,
        showThresholdCol: showThresholdCol,
        showPointsCol: showPointsCol,
        showNotesCol: showNotesCol
      });
      var out = [];
      out.push('      <div class="exam-grading-scale-wrap exam-grading-scale-inline' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + subTitleText + '</div>');
      out.push('        <div class="grading-scale-inline-row">');
      out.push('          ' + (inlineItems.length ? inlineItems.join('<span class="grading-scale-inline-sep"> · </span>') : escapeHtml(resolvedScaleName)));
      out.push('        </div>');
      out.push('      </div>');
      return out.join('\n');
    }

    if (isCompactMode) {
      var out = [];
      out.push('      <div class="exam-grading-scale-wrap exam-grading-scale-compact' + bgCls + padCls + borderCls + pageClasses + '">');
      out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + subTitleText + '</div>');
      out.push('        <div class="grading-scale-chips">');
      if (tableData.rows && tableData.rows.length) {
        tableData.rows.forEach(function (row) {
          var colorBorder = row.color ? ' border-left: 4px solid ' + row.color + ';' : '';
          var parts = [];
          if (showGradeCol) parts.push('<strong class="scale-inline-grade">' + escapeHtml(row.grade) + '</strong>');
          if (showPointsCol) parts.push('<span>' + escapeHtml(row.pointsStr) + '</span>');
          if (showThresholdCol) parts.push('<span class="grading-scale-inline-pct">(' + escapeHtml(row.thresholdStr) + ')</span>');
          if (showNotesCol && row.desc) parts.push('<span class="scale-desc-cell" style="font-size:0.68rem;opacity:0.85;">[' + escapeHtml(row.desc) + ']</span>');
          if (!parts.length) parts.push('<strong>' + escapeHtml(row.grade) + '</strong>: ' + escapeHtml(row.pointsStr));
          out.push('          <div class="grading-scale-chip" style="' + colorBorder + '">' + parts.join(' · ') + '</div>');
        });
      } else {
        out.push('          <div class="grading-scale-chip">' + escapeHtml(resolvedScaleName) + '</div>');
      }
      out.push('        </div>');
      out.push('      </div>');
      return out.join('\n');
    }

    var out = [];
    out.push('      <div class="exam-grading-scale-wrap' + bgCls + padCls + borderCls + pageClasses + '">');
    out.push('        <div' + titleClsAttr + '>' + TestCreatorService.formatRichText(label) + subTitleText + '</div>');
    out.push('        <table class="grading-scale-table">');
    out.push('          <thead><tr>');
    if (showGradeCol) out.push('            <th class="col-scale-grade">' + escapeHtml(_t('tcColScaleGrade', 'Grade / Mark', lang)) + '</th>');
    if (showThresholdCol) out.push('            <th class="col-scale-threshold">' + escapeHtml(_t('tcColScaleThreshold', 'Threshold', lang)) + '</th>');
    if (showPointsCol) out.push('            <th class="col-scale-points">' + escapeHtml(_t('tcColScalePoints', 'Required Score', lang)) + '</th>');
    if (showNotesCol) out.push('            <th class="col-scale-notes">' + escapeHtml(_t('tcColScaleNotes', 'Evaluation / Notes', lang)) + '</th>');
    out.push('          </tr></thead>');
    out.push('          <tbody>');
    if (tableData.rows && tableData.rows.length) {
      tableData.rows.forEach(function (row) {
        var colorBorder = (row.color && showGradeCol) ? ' style="border-left: 4px solid ' + row.color + ';"' : '';
        out.push('            <tr>');
        if (showGradeCol) out.push('              <td class="scale-grade-cell"' + colorBorder + '><strong>' + escapeHtml(row.grade) + '</strong></td>');
        if (showThresholdCol) out.push('              <td>' + escapeHtml(row.thresholdStr) + '</td>');
        if (showPointsCol) out.push('              <td><strong>' + escapeHtml(row.pointsStr) + '</strong></td>');
        if (showNotesCol) out.push('              <td class="scale-desc-cell">' + escapeHtml(row.desc || '') + '</td>');
        out.push('            </tr>');
      });
    } else {
      var colSpan = (showGradeCol ? 1 : 0) + (showThresholdCol ? 1 : 0) + (showPointsCol ? 1 : 0) + (showNotesCol ? 1 : 0);
      out.push('            <tr><td colspan="' + (colSpan || 1) + '" class="scale-empty-cell">' + escapeHtml(_t('tcStandardScalePrefix', 'Standard scale:', lang)) + ' ' + escapeHtml(resolvedScaleName) + '</td></tr>');
    }
    out.push('          </tbody>');
    out.push('        </table>');
    out.push('      </div>');
    return out.join('\n');
  };

  TestCreatorService.renderExerciseHtml = function (ex, index, isTeacherKey, options) {
    if (!ex) return '';
    var opts = options || {};
    if (!opts.forceStructured && ex.customHtmlMode && ex.customHtml) {
      var exCssTag = (ex.customCss && String(ex.customCss).trim()) ? ('<style>\n' + TestCreatorService.scopeCustomCss(ex.customCss) + '\n</style>\n') : '';
      return exCssTag + TestCreatorService.resolveBlockPlaceholders(ex.customHtml, opts.test || {}, ex, {
        totalPts: opts.totalPoints
      });
    }
    var lang = _currentLang(opts);
    var testContext = opts.test || null;
    var isSection = (ex.type === 'section_competences' || ex.type === 'section_criteria' || ex.type === 'section_grading_scale' || ex.type === 'section_custom' || ex.type === 'custom_block' || ex.type === 'section_pdf');
    var num = (opts.exerciseNumber !== undefined && opts.exerciseNumber > 0) ? opts.exerciseNumber : (index + 1);
    var html = [];
    var pageBreakClass = ex.forcePageBreak ? ' page-break-before' : '';
    var secBorderCls = (ex.exportStyle && ex.exportStyle.cardBorderStyle && ex.exportStyle.cardBorderStyle !== 'inherit') ? (' card-border-' + ex.exportStyle.cardBorderStyle) : '';
    var exOpts = TestCreatorService.ensureExerciseOptions(ex);

    if (ex.type === 'section_competences') {
      var cOpts = Object.assign({}, ex.options || {});
      var blockComps = (Array.isArray(ex.linkedCompetences) && ex.linkedCompetences.length)
        ? ex.linkedCompetences
        : (Array.isArray(ex.linkedCompetenceIds) && ex.linkedCompetenceIds.length ? ex.linkedCompetenceIds : []);
      var tObj = {
        linkedCompetences: blockComps.length ? blockComps : ((testContext && testContext.linkedCompetences) || []),
        linkedCompetenceIds: blockComps.length ? (ex.linkedCompetenceIds || []) : ((testContext && testContext.linkedCompetenceIds) || []),
        exercises: []
      };
      var compSepPage = !!(ex.forcePageBreak || cOpts.separatePage || cOpts.pageOrientation === 'landscape');
      var compOrient = cOpts.pageOrientation || 'portrait';
      var compPageCls = compSepPage
        ? (' page-break-before ' + (compOrient === 'landscape' ? 'page-orientation-landscape' : 'page-orientation-portrait') + (opts.hasNextExercise ? ' page-break-after' : ''))
        : pageBreakClass;
      var defaultCompTitle = _t('tcCompetencesHeaderLabel', 'Competences & Curriculum Objectives:', lang).replace(/:$/, '');
      var resolvedCompTitle = cOpts.compTitle || ex.title || defaultCompTitle;
      var compHtml = TestCreatorService.renderCompetencesHtml(tObj, {
        title: resolvedCompTitle,
        displayMode: cOpts.displayMode || 'table',
        showCodeCol: cOpts.showCodeCol !== false,
        showTitleCol: cOpts.showTitleCol !== false,
        showDescriptions: cOpts.showDescriptions !== false,
        showLevelCol: cOpts.showLevelCol !== false,
        showScoreCol: !!cOpts.showScoreCol,
        showCommentsCol: !!cOpts.showCommentsCol,
        background: cOpts.background || 'default',
        border: cOpts.border || 'solid',
        padding: cOpts.padding || 'standard',
        applyPageLayout: false,
        lang: lang
      });
      var compInstrBanner = ex.instructions ? '<div class="ex-instructions" style="margin-bottom:6px;">' + TestCreatorService.formatRichText(ex.instructions) + '</div>' : '';
      return '<div class="exercise-card section-block-card' + compPageCls + secBorderCls + '" id="ex-' + ex.id + '">' +
        compInstrBanner +
        (compHtml || '<div class="exam-competences-wrap"><div class="exam-competences-title">' + TestCreatorService.formatRichText(resolvedCompTitle) + '</div></div>') +
        '</div>';
    }

    if (ex.type === 'section_criteria') {
      var crOpts = Object.assign({}, ex.options || {});
      var linkedSrcEx = (ex.linkedExerciseId && testContext && Array.isArray(testContext.exercises))
        ? testContext.exercises.find(function (e) { return e && e.id === ex.linkedExerciseId; })
        : null;
      var blockCrits = linkedSrcEx
        ? TestCreatorService.getExerciseRubric(linkedSrcEx)
        : ((Array.isArray(ex.criteria) && ex.criteria.length)
          ? ex.criteria
          : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : ((Array.isArray(ex.linkedCriteria) && ex.linkedCriteria.length) ? ex.linkedCriteria : [])));
      var tObj = {
        criteria: blockCrits.length ? blockCrits : (linkedSrcEx ? [] : ((testContext && testContext.criteria) || [])),
        exercises: (testContext && testContext.exercises) ? testContext.exercises : []
      };
      var resolvedMode = crOpts.displayMode || crOpts.rubricDisplayMode || 'matrix';
      var resolvedShowDesc = (crOpts.showDescriptions !== undefined)
        ? crOpts.showDescriptions
        : (crOpts.showRubricDescriptions !== false);
      var resolvedBg = crOpts.background || crOpts.rubricBg || 'default';
      var resolvedBorder = crOpts.border || crOpts.rubricBorder || 'solid';
      var resolvedPadding = crOpts.padding || crOpts.rubricPadding || 'standard';
      var defaultCritTitle = _t('tcCriteriaHeaderLabel', 'Assessment Criteria & Evaluation Rubric:', lang).replace(/:$/, '');
      var resolvedTitle = crOpts.rubricTitle || ex.title || defaultCritTitle;
      var critSepPage = !!(ex.forcePageBreak || crOpts.separatePage || crOpts.rubricSeparatePage || crOpts.pageOrientation === 'landscape' || crOpts.rubricPageOrientation === 'landscape');
      var critOrient = crOpts.pageOrientation || crOpts.rubricPageOrientation || 'portrait';
      var critPageCls = critSepPage
        ? (' page-break-before ' + (critOrient === 'landscape' ? 'page-orientation-landscape' : 'page-orientation-portrait') + (opts.hasNextExercise ? ' page-break-after' : ''))
        : pageBreakClass;
      var critHtml = TestCreatorService.renderCriteriaHtml(tObj, {
        title: resolvedTitle,
        displayMode: resolvedMode,
        showCriterionCol: crOpts.showCriterionCol !== false,
        showLevelsCol: crOpts.showLevelsCol !== false,
        showDescriptions: resolvedShowDesc,
        showMaxCol: crOpts.showMaxCol !== false,
        showScoreCol: crOpts.showScoreCol !== false,
        showCommentsCol: crOpts.showCommentsCol !== false,
        levelSubs: crOpts.levelSubs || crOpts.rubricLevelSubs || (testContext && testContext.headerConfig && testContext.headerConfig.criteriaStyle && testContext.headerConfig.criteriaStyle.levelSubs),
        background: resolvedBg,
        border: resolvedBorder,
        padding: resolvedPadding,
        includeExerciseCriteria: blockCrits.length === 0,
        applyPageLayout: false,
        lang: lang
      });
      var instrBanner = ex.instructions ? '<div class="ex-instructions" style="margin-bottom:6px;">' + TestCreatorService.formatRichText(ex.instructions) + '</div>' : '';
      return '<div class="exercise-card section-block-card' + critPageCls + secBorderCls + '" id="ex-' + ex.id + '">' +
        instrBanner +
        (critHtml || '<div class="exam-criteria-wrap"><div class="exam-criteria-title">' + TestCreatorService.formatRichText(resolvedTitle) + '</div></div>') +
        '</div>';
    }

    if (ex.type === 'section_grading_scale') {
      var scOpts = Object.assign({}, ex.options || {});
      var tPts = (opts.totalPoints !== undefined) ? opts.totalPoints : (testContext ? TestCreatorService.calculateTotalTestPoints(testContext) : (ex.totalPoints || 20));
      var tObj = testContext || { scaleModel: ex.scaleModel || null, scaleModelId: ex.scaleModelId || 'pts_20' };
      var scaleSepPage = !!(ex.forcePageBreak || scOpts.separatePage || scOpts.pageOrientation === 'landscape');
      var scaleOrient = scOpts.pageOrientation || 'portrait';
      var scalePageCls = scaleSepPage
        ? (' page-break-before ' + (scaleOrient === 'landscape' ? 'page-orientation-landscape' : 'page-orientation-portrait') + (opts.hasNextExercise ? ' page-break-after' : ''))
        : pageBreakClass;
      var defaultScaleTitle = _t('tcGradingScaleHeaderLabel', 'Grading Scale & Score Conversion:', lang).replace(/:$/, '');
      var resolvedScaleTitle = scOpts.scaleTitle || ex.title || defaultScaleTitle;
      var scaleHtml = TestCreatorService.renderGradingScaleHtml(tObj, {
        title: resolvedScaleTitle,
        displayMode: scOpts.displayMode || 'table',
        totalPoints: tPts,
        background: scOpts.background || 'default',
        border: scOpts.border || 'solid',
        padding: scOpts.padding || 'standard',
        showGradeCol: scOpts.showGradeCol !== false,
        showThresholdCol: scOpts.showThresholdCol !== false,
        showPointsCol: scOpts.showPointsCol !== false,
        showNotesCol: scOpts.showNotesCol !== false,
        applyPageLayout: false,
        lang: lang
      });
      var scaleInstrBanner = ex.instructions ? '<div class="ex-instructions" style="margin-bottom:6px;">' + TestCreatorService.formatRichText(ex.instructions) + '</div>' : '';
      return '<div class="exercise-card section-block-card' + scalePageCls + secBorderCls + '" id="ex-' + ex.id + '">' +
        scaleInstrBanner +
        (scaleHtml || '<div class="exam-grading-scale-wrap"><div class="exam-grading-scale-title">' + TestCreatorService.formatRichText(resolvedScaleTitle) + '</div></div>') +
        '</div>';
    }

    if (ex.type === 'section_custom' || ex.type === 'custom_block') {
      var csOpts = Object.assign({}, ex.options || {});
      var customMode = (ex.content && ex.content.mode) || 'html';
      var rawCustomBody = (ex.content && (ex.content.body || ex.content.html || ex.content.text)) || '';
      var customBody = (customMode === 'markdown')
        ? TestCreatorService.formatRichText(rawCustomBody, { block: true })
        : rawCustomBody;
      var showTitle = csOpts.showTitle !== false && !!ex.title;
      var showInstr = csOpts.showInstructions !== false && !!ex.instructions;
      var bgStyle = csOpts.background || 'default';
      var borderStyle = csOpts.border || 'solid';
      var paddingStyle = csOpts.padding || 'standard';

      var blockClasses = ['exercise-card', 'section-block-card', 'custom-block-card'];
      if (secBorderCls) blockClasses.push(secBorderCls.trim());
      if (pageBreakClass) blockClasses.push(pageBreakClass.trim());
      if (bgStyle && bgStyle !== 'default') blockClasses.push('custom-bg-' + bgStyle);
      if (borderStyle && borderStyle !== 'solid') blockClasses.push('custom-border-' + borderStyle);
      if (paddingStyle && paddingStyle !== 'standard') blockClasses.push('custom-pad-' + paddingStyle);

      var ptsBadge = (ex.points && Number(ex.points) > 0) ? ' <span class="custom-block-points">(' + ex.points + ' ' + _t('tcPtsUnit', 'pts', lang) + ')</span>' : '';
      var out = [];
      out.push('<div class="' + blockClasses.join(' ') + '" id="ex-' + ex.id + '">');
      out.push('  <div class="exam-custom-block-wrap">');
      if (showTitle) {
        out.push('    <div class="exam-custom-block-title">' + TestCreatorService.formatRichText(ex.title) + ptsBadge + '</div>');
      }
      if (showInstr) {
        out.push('    <div class="exam-custom-block-instr">' + TestCreatorService.formatRichText(ex.instructions) + '</div>');
      }
      out.push('    <div class="exam-custom-block-body">');
      out.push('      ' + customBody);
      out.push('    </div>');
      out.push('  </div>');
      out.push('</div>');
      return out.join('\n');
    }

    function computeLinesPerPage(lineHeightCss) {
      var uObj = TestCreatorService.parseUnitValue(lineHeightCss || '28px', 'px');
      var val = parseFloat(uObj.value) || 28;
      var unit = uObj.unit || 'px';
      var rowPx = val;
      if (unit === 'pt') rowPx = val * (96 / 72);
      else if (unit === 'cm') rowPx = val * (96 / 2.54);
      else if (unit === 'mm') rowPx = val * (96 / 25.4);
      else if (unit === 'em' || unit === 'rem') rowPx = val * 15;
      rowPx = Math.max(8, rowPx);

      var gSt = opts.exportStyle || {};
      var mg = gSt.margins || {};
      var mTopMm = (mg.top !== undefined && mg.top !== null) ? Number(mg.top) : 15;
      var mBotMm = (mg.bottom !== undefined && mg.bottom !== null) ? Number(mg.bottom) : 15;
      var pageMm = (gSt.pageSize === 'Letter') ? 279.4 : 297;
      var usableMm = Math.max(80, pageMm - mTopMm - mBotMm - 18);
      var usablePx = usableMm * (96 / 25.4);
      return Math.max(1, Math.floor(usablePx / rowPx));
    }

    function renderLineBlockPagesOrLines(cfg) {
      var mode = cfg.lineMode || 'lines';
      var style = cfg.lineStyle || 'solid';
      var hCss = cfg.lineHeightCss || '28px';
      var tCss = cfg.lineThickness || '';
      var cCss = cfg.lineColor || '';
      var num = !!cfg.numberedLines;
      var headerHtml = cfg.headerHtml || '';

      if (mode === 'pages') {
        var pCount = Math.max(1, Math.min(20, parseInt(cfg.pageCount, 10) || 1));
        var perPage = computeLinesPerPage(hCss);
        var pagesOut = [];
        var runningStart = 1;
        for (var p = 0; p < pCount; p++) {
          var isFirst = (p === 0);
          var hasHdr = isFirst && !!headerHtml;
          var pageLines = hasHdr ? Math.max(1, perPage - 2) : perPage;
          var pageCls = 'line-block-page' + ((!isFirst || cfg.breakBeforeFirst) ? ' page-break-before' : '');
          pagesOut.push('  <div class="' + pageCls + '">');
          if (hasHdr) pagesOut.push(headerHtml);
          pagesOut.push(buildWritingLinesHtml(pageLines, style, {
            lineHeight: hCss,
            lineThickness: tCss,
            lineColor: cCss,
            numberedLines: num,
            lineNumbering: num ? { startAt: runningStart } : undefined
          }));
          pagesOut.push('  </div>');
          runningStart += pageLines;
        }
        return pagesOut.join('\n');
      }

      var cnt = Math.max(1, Math.min(500, parseInt(cfg.lineCount, 10) || 6));
      var out = [];
      if (headerHtml) out.push(headerHtml);
      out.push(buildWritingLinesHtml(cnt, style, { lineHeight: hCss, lineThickness: tCss, lineColor: cCss, numberedLines: num }));
      return out.join('\n');
    }

    if (ex.type === 'section_lines') {
      var lc = ex.content || {};
      var lStyle = lc.lineStyle || 'solid';
      var lSpacing = lc.lineSpacing || 'standard';
      var lHeightCss = lc.lineHeight || (lSpacing === 'compact' ? '20px' : (lSpacing === 'wide' ? '38px' : '28px'));
      var lNum = lc.numberedLines === true;
      var lShowTitle = (!ex.options || ex.options.showTitle !== false) && !!(ex.title && String(ex.title).trim());
      var lShowInstr = (!ex.options || ex.options.showInstructions !== false) && !!(ex.instructions && String(ex.instructions).trim());
      var lClasses = ['exercise-card', 'section-block-card', 'line-block-card'];
      var lMode = lc.lineMode || 'lines';
      if (pageBreakClass && lMode !== 'pages') lClasses.push(pageBreakClass.trim());

      var hdrParts = [];
      if (lShowTitle) {
        hdrParts.push('  <div class="exam-custom-block-title">' + TestCreatorService.formatRichText(ex.title) + '</div>');
      }
      if (lShowInstr) {
        hdrParts.push('  <div class="exam-custom-block-instr">' + TestCreatorService.formatRichText(ex.instructions) + '</div>');
      }

      var lOut = [];
      lOut.push('<div class="' + lClasses.join(' ') + '" id="ex-' + ex.id + '">');
      lOut.push(renderLineBlockPagesOrLines({
        lineMode: lMode,
        lineCount: lc.lineCount || 6,
        pageCount: lc.pageCount || 1,
        lineStyle: lStyle,
        lineHeightCss: lHeightCss,
        lineThickness: lc.lineThickness || '',
        lineColor: lc.lineColor || '',
        numberedLines: lNum,
        headerHtml: hdrParts.join('\n'),
        breakBeforeFirst: (lMode === 'pages')
      }));
      lOut.push('</div>');
      return lOut.join('\n');
    }

    if (ex.type === 'section_checklist') {
      var clOpts = ex.options || {};
      var clContent = ex.content || {};
      var clShowTitle = clOpts.showTitle !== false && !!(ex.title && String(ex.title).trim());
      var clShowInstr = clOpts.showInstructions !== false && !!(ex.instructions && String(ex.instructions).trim());
      var clLayout = clOpts.checklistLayout || 'inline';
      var clLayoutCls = clLayout === 'columns' ? ' checklist-columns' : (clLayout === 'stacked' ? ' checklist-stacked' : ' checklist-inline');
      var clBgCls = ' checklist-bg-' + (clOpts.checklistBg || 'amber');
      var clPadCls = ' checklist-pad-' + (clOpts.checklistPadding || 'standard');
      var clBorderCls = ' checklist-border-' + (clOpts.checklistBorder || 'solid');
      var clItemsArr = (Array.isArray(clContent.items) && clContent.items.length)
        ? clContent.items
        : [
            _t('tcChecklistStructure', 'Structure & Paragraphs', lang),
            _t('tcChecklistSpelling', 'Spelling & Verb Tenses', lang),
            _t('tcChecklistPunctuation', 'Punctuation & Capitalization', lang),
            _t('tcChecklistWordCount', 'Word Count Verified', lang)
          ];
      var clWrapClasses = ['exercise-card', 'section-block-card', 'checklist-block-card'];
      if (pageBreakClass) clWrapClasses.push(pageBreakClass.trim());
      var clOut = [];
      clOut.push('<div class="' + clWrapClasses.join(' ') + '" id="ex-' + ex.id + '">');
      clOut.push('  <div class="composition-checklist' + clLayoutCls + clBgCls + clPadCls + clBorderCls + '">');
      if (clShowTitle) {
        clOut.push('    <div class="checklist-title">' + TestCreatorService.formatRichText(ex.title) + '</div>');
      }
      if (clShowInstr) {
        clOut.push('    <div class="exam-custom-block-instr">' + TestCreatorService.formatRichText(ex.instructions) + '</div>');
      }
      clOut.push('    <div class="checklist-items">');
      clItemsArr.forEach(function (cItem) {
        clOut.push('      <span class="checklist-item"><span class="checklist-box">&#9744;</span> ' + TestCreatorService.formatRichText(cItem) + '</span>');
      });
      clOut.push('    </div>');
      clOut.push('  </div>');
      clOut.push('</div>');
      return clOut.join('\n');
    }

    if (ex.type === 'section_pdf') {
      var pdfOpts = Object.assign({}, ex.options || {});
      var pdfContent = ex.content || {};
      if (isTeacherKey && pdfOpts.includeInTeacherKey === false) return '';
      if (!isTeacherKey && pdfOpts.includeInStudentTest === false) return '';

      var showTitle = pdfOpts.showTitle !== false && !!ex.title;
      var showInstr = pdfOpts.showInstructions !== false && !!ex.instructions;
      var sepPage = !!(ex.forcePageBreak || pdfOpts.separatePage);
      var orient = pdfOpts.pageOrientation || 'portrait';
      var fitMode = pdfOpts.fitMode || 'fit_page';
      var customScale = Number(pdfOpts.customScalePercent) || 100;
      var showPageNums = pdfOpts.showPageNumbers !== false;

      var blockClasses = ['exercise-card', 'section-block-card', 'section-pdf-card'];
      if (sepPage) {
        blockClasses.push('page-break-before');
        if (opts.hasNextExercise) blockClasses.push('page-break-after');
      } else if (pageBreakClass) {
        blockClasses.push(pageBreakClass.trim());
      }
      if (orient === 'landscape') blockClasses.push('page-orientation-landscape');

      var totalPagesCount = pdfContent.totalPdfPages || 1;
      var selectedPages = Array.isArray(pdfContent.selectedPageNumbers) && pdfContent.selectedPageNumbers.length > 0
        ? pdfContent.selectedPageNumbers
        : TestCreatorService.parsePageRange(pdfContent.pageRangeString, totalPagesCount);

      var cache = pdfContent.renderedPagesCache || {};

      var out = [];
      out.push('<div class="' + blockClasses.join(' ') + '" id="ex-' + ex.id + '">');
      out.push('  <div class="exam-pdf-section-wrap">');
      if (showTitle) {
        out.push('    <div class="exam-pdf-section-title" style="font-size:13pt;font-weight:800;margin-bottom:6px;color:#1e293b;">' + TestCreatorService.formatRichText(ex.title) + '</div>');
      }
      if (showInstr) {
        out.push('    <div class="exam-pdf-section-instr" style="font-size:10pt;color:#475569;margin-bottom:10px;font-style:italic;">' + TestCreatorService.formatRichText(ex.instructions) + '</div>');
      }
      out.push('    <div class="exam-pdf-pages-container">');
      if (!selectedPages.length || (!pdfContent.pdfPath && !pdfContent.pdfName && !Object.keys(cache).length)) {
        out.push('      <div class="exam-pdf-placeholder" style="padding:24px;text-align:center;color:#64748b;border:1.5px dashed #cbd5e1;border-radius:6px;font-style:italic;">');
        out.push('        [' + escapeHtml(_t('tcPdfDocumentLabel', 'PDF Document', lang)) + ': ' + escapeHtml(pdfContent.pdfName || ex.title || 'No file selected') + ']');
        out.push('      </div>');
      } else {
        selectedPages.forEach(function (pNum, pIdx) {
          var pData = cache[String(pNum)] || cache[pNum] || '';
          var pageCls = (pIdx < selectedPages.length - 1 && sepPage) ? ' page-break-after' : '';
          var scaleStyle = '';
          if (fitMode === 'fit_width') {
            scaleStyle = 'width:100%;max-width:100%;height:auto;';
          } else if (fitMode === 'custom_scale') {
            scaleStyle = 'width:' + customScale + '%;max-width:100%;height:auto;';
          } else {
            scaleStyle = 'max-width:100%;max-height:calc(100vh - 40mm);height:auto;object-fit:contain;';
          }
          out.push('      <div class="exam-pdf-page-item' + pageCls + '" data-page="' + pNum + '" style="text-align:center;margin-bottom:14px;break-inside:avoid;page-break-inside:avoid;">');
          if (pData) {
            out.push('        <img src="' + pData + '" class="exam-pdf-page-image" style="' + scaleStyle + 'display:inline-block;box-shadow:0 1px 4px rgba(0,0,0,0.12);" alt="' + escapeHtml(_t('tcPictureWord', 'Picture', lang) + ' ' + pNum) + '" />');
          } else {
            out.push('        <div class="exam-pdf-page-pending" style="padding:30px;border:1px solid #e2e8f0;background:#f8fafc;color:#64748b;border-radius:4px;">');
            out.push('          ' + escapeHtml(_t('tcPdfDocumentLabel', 'PDF Document', lang) + ' ' + pNum + ' (' + (pdfContent.pdfName || 'Document') + ')'));
            out.push('        </div>');
          }
          if (showPageNums && selectedPages.length > 1) {
            out.push('        <div class="exam-pdf-page-num" style="font-size:8pt;color:#64748b;margin-top:4px;">' + escapeHtml(_t('tcPagesLabel', 'Pages', lang) + ' ' + (pIdx + 1) + ' / ' + selectedPages.length) + '</div>');
          }
          out.push('      </div>');
        });
      }
      out.push('    </div>');
      out.push('  </div>');
      out.push('</div>');
      return out.join('\n');
    }

    function resolveLineNumberConfig(lineOpts) {
      var isNumbered = false;
      if (lineOpts && lineOpts.numberedLines !== undefined && lineOpts.numberedLines !== null && lineOpts.numberedLines !== 'inherit') {
        isNumbered = lineOpts.numberedLines === true || lineOpts.numberedLines === 'true';
      } else if (ex.exportStyle && ex.exportStyle.numberedLines !== null && ex.exportStyle.numberedLines !== undefined && ex.exportStyle.numberedLines !== 'inherit') {
        isNumbered = ex.exportStyle.numberedLines === true || ex.exportStyle.numberedLines === 'true';
      } else if (exOpts && exOpts.numberedLines !== undefined && exOpts.numberedLines !== null && exOpts.numberedLines !== 'inherit') {
        isNumbered = exOpts.numberedLines === true || exOpts.numberedLines === 'true';
      } else if (opts.exportStyle && opts.exportStyle.numberedLines) {
        isNumbered = !!opts.exportStyle.numberedLines;
      }
      if (!isNumbered) return null;

      var gNum = (opts.exportStyle && opts.exportStyle.lineNumbering) || (TestCreatorService.DEFAULT_EXPORT_STYLE && TestCreatorService.DEFAULT_EXPORT_STYLE.lineNumbering) || {};
      var exNum = (ex.exportStyle && ex.exportStyle.lineNumbering) || (exOpts && exOpts.lineNumbering) || {};
      var itNum = (lineOpts && lineOpts.lineNumbering) || {};
      var dNum = TestCreatorService.DEFAULT_LINE_NUMBERING || {};

      var format = itNum.format || exNum.format || gNum.format || dNum.format || 'decimal';
      var size = itNum.size || exNum.size || gNum.size || dNum.size || '8pt';
      var color = itNum.color || exNum.color || gNum.color || dNum.color || '#64748b';
      var distance = itNum.distance || exNum.distance || gNum.distance || dNum.distance || '8px';
      var weight = itNum.weight || exNum.weight || gNum.weight || dNum.weight || '700';
      var italic = (itNum.italic !== undefined) ? !!itNum.italic : ((exNum.italic !== undefined) ? !!exNum.italic : ((gNum.italic !== undefined) ? !!gNum.italic : !!dNum.italic));
      var align = itNum.align || exNum.align || gNum.align || dNum.align || 'right';
      var startAt = Number(itNum.startAt || exNum.startAt || gNum.startAt || dNum.startAt) || 1;
      var interval = Number(itNum.interval || exNum.interval || gNum.interval || dNum.interval) || 1;

      return {
        format: format,
        size: size,
        color: color,
        distance: distance,
        weight: weight,
        italic: italic,
        align: align,
        startAt: startAt,
        interval: interval
      };
    }

    var effectiveNumberedLines = !!resolveLineNumberConfig();

    var borderClass = '';
    if (ex.exportStyle && ex.exportStyle.cardBorderStyle && ex.exportStyle.cardBorderStyle !== 'inherit') {
      borderClass = ' card-border-' + ex.exportStyle.cardBorderStyle;
    }
    var spacingClass = '';
    if (ex.exportStyle && ex.exportStyle.itemSpacing && ex.exportStyle.itemSpacing !== 'standard') {
      spacingClass = ' q-spacing-' + ex.exportStyle.itemSpacing;
    }

    function buildWritingLinesHtml(count, style, lineOpts) {
      var lineSt = style || (lineOpts && (lineOpts.lineStyle || lineOpts.lineType)) || 'solid';
      var lCol = (lineOpts && lineOpts.lineColor && String(lineOpts.lineColor).trim()) ? String(lineOpts.lineColor).trim() : '';
      if (lineSt === 'box') {
        var boxStyle = lCol ? ' style="border-color:' + lCol + ';"' : '';
        return '    <div class="writing-box"' + boxStyle + '></div>';
      }
      if (lineSt === 'grid') {
        var gCnt = Math.max(1, parseInt(count, 10) || 4);
        var gHeightObj = (lineOpts && lineOpts.lineHeight) ? TestCreatorService.parseUnitValue(lineOpts.lineHeight, 'px') : null;
        var gRowCss = (gHeightObj && gHeightObj.css) ? gHeightObj.css : '28px';
        var gStyle = 'height:calc(' + gCnt + ' * ' + gRowCss + ');';
        if (lCol) {
          gStyle += 'border-color:' + lCol + ';background-image:linear-gradient(to right,' + lCol + '33 1px,transparent 1px),linear-gradient(to bottom,' + lCol + '33 1px,transparent 1px);';
        }
        return '    <div class="writing-grid" style="' + gStyle + '"></div>';
      }
      var lineType = (lineSt === 'dotted') ? 'dotted' : ((lineSt === 'dashed') ? 'dashed' : 'solid');
      var isDotted = (lineType === 'dotted');
      var isDashed = (lineType === 'dashed');

      var numCfg = resolveLineNumberConfig(lineOpts);
      var wrapClass = numCfg ? 'writing-lines numbered-lines' : 'writing-lines';
      if (isDotted) wrapClass += ' dotted-lines';
      else if (isDashed) wrapClass += ' dashed-lines';
      else wrapClass += ' solid-lines';

      var lHeightObj = lineOpts && lineOpts.lineHeight ? TestCreatorService.parseUnitValue(lineOpts.lineHeight, 'px') : null;
      var lThicknessObj = lineOpts && lineOpts.lineThickness ? TestCreatorService.parseUnitValue(lineOpts.lineThickness, 'px') : null;

      var styleRules = [];
      if (lHeightObj && lHeightObj.css) {
        styleRules.push('height:' + lHeightObj.css);
      }
      if (lThicknessObj && lThicknessObj.css) {
        styleRules.push('border-bottom-width:' + lThicknessObj.css);
      }
      if (lCol) {
        styleRules.push('border-bottom-color:' + lCol);
      }

      var inlineStyleAttr = styleRules.length ? ' style="' + styleRules.join(';') + ';"' : '';
      var lineClass = 'writing-line' + (isDotted ? ' dotted' : (isDashed ? ' dashed' : ' solid'));

      var out = [];
      out.push('    <div class="' + wrapClass + '">');
      for (var i = 0; i < count; i++) {
        if (numCfg) {
          var lineNum = numCfg.startAt + i;
          var isVisible = (numCfg.interval <= 1) || (lineNum % numCfg.interval === 0);
          var formattedNum = isVisible ? TestCreatorService.formatLineNumber(lineNum, numCfg.format) : '';
          var numStyle = [
            'font-size:' + numCfg.size,
            'color:' + numCfg.color,
            'font-weight:' + numCfg.weight,
            'font-style:' + (numCfg.italic ? 'italic' : 'normal'),
            'text-align:' + numCfg.align,
            'min-width:18px',
            'user-select:none',
            'flex-shrink:0',
            'line-height:1',
            'padding-bottom:2px'
          ];
          if (!isVisible) numStyle.push('visibility:hidden');

          out.push('      <div class="writing-line-numbered has-custom-num" style="display:flex;align-items:flex-end;gap:' + numCfg.distance + ';">');
          out.push('        <span class="writing-line-num" style="' + numStyle.join(';') + ';">' + (formattedNum || '&nbsp;') + '</span>');
          out.push('        <div class="' + lineClass + '"' + inlineStyleAttr + ' style="flex:1;width:100%;"></div>');
          out.push('      </div>');
        } else {
          out.push('      <div class="' + lineClass + '"' + inlineStyleAttr + '></div>');
        }
      }
      out.push('    </div>');
      return out.join('\n');
    }

    var rawTitle = (ex.title && String(ex.title).trim()) ? TestCreatorService.formatRichText(ex.title) : _t('tcExerciseFallbackTitle', 'Question', lang);
    var hideExPrefix = (ex.hideExercisePrefix === true) || (ex.hideExercisePrefix !== false && opts.exportStyle && opts.exportStyle.showExercisePrefix === false);
    var exTitleFormatted = hideExPrefix ? rawTitle : _tFmt('tcExerciseHeader', { num: num, title: rawTitle }, lang);
    var exPtsFormatted = _tFmt('tcExercisePointsOutOf', { pts: (ex.points !== undefined && ex.points !== null ? ex.points : 0) }, lang);

    html.push('<div class="exercise-card' + pageBreakClass + borderClass + spacingClass + '" id="ex-' + ex.id + '">');
    html.push('  <div class="exercise-header">');
    html.push('    <span class="exercise-title">' + exTitleFormatted + '</span>');
    html.push('    <span class="exercise-points">' + exPtsFormatted + '</span>');
    html.push('  </div>');

    function renderExLineBlocks(pos) {
      if (!Array.isArray(ex.lineBlocks) || !ex.lineBlocks.length) return '';
      var matching = ex.lineBlocks.filter(function (lb) {
        return (lb.position || 'after') === pos;
      });
      if (!matching.length) return '';
      return matching.map(function (lb) {
        var st = lb.lineStyle || 'solid';
        var sp = lb.lineSpacing || 'standard';
        var hCss = lb.lineHeight || (sp === 'compact' ? '20px' : (sp === 'wide' ? '38px' : '28px'));
        var num = lb.numberedLines === true;
        var mode = lb.lineMode || 'lines';
        var lblHtml = (lb.label && String(lb.label).trim())
          ? '    <div class="ex-inline-line-block-label">' + TestCreatorService.formatRichText(lb.label) + '</div>'
          : '';
        var outLb = ['  <div class="ex-inline-line-block">'];
        outLb.push(renderLineBlockPagesOrLines({
          lineMode: mode,
          lineCount: lb.lineCount || 4,
          pageCount: lb.pageCount || 1,
          lineStyle: st,
          lineHeightCss: hCss,
          lineThickness: lb.lineThickness || '',
          lineColor: lb.lineColor || '',
          numberedLines: num,
          headerHtml: lblHtml,
          breakBeforeFirst: (mode === 'pages')
        }));
        outLb.push('  </div>');
        return outLb.join('\n');
      }).join('\n');
    }

    if (ex.instructions) {
      html.push('  <div class="exercise-instructions">' + TestCreatorService.formatRichText(ex.instructions) + '</div>');
    }

    var beforeLinesHtml = renderExLineBlocks('before');
    if (beforeLinesHtml) html.push(beforeLinesHtml);

    switch (ex.type) {
      case 'cloze':
        TestCreatorService.normalizeExerciseItems(ex);
        var cItems = (ex.content && ex.content.items) || [];
        if (ex.content && ex.content.showWordBank) {
          var allBlanks = [];
          cItems.forEach(function (it) {
            allBlanks = allBlanks.concat(TestCreatorService.extractClozeBlanks(it.text));
          });
          if (exOpts.wordBankDistractors) {
            var dists = String(exOpts.wordBankDistractors).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
            allBlanks = allBlanks.concat(dists);
          }
          var chips = (exOpts.wordBankOrder === 'alphabetical')
            ? allBlanks.slice().sort(function (a, b) { return a.localeCompare(b); })
            : shuffleArray(allBlanks);
          html.push('  <div class="word-bank-pool"><strong>' + _t('tcWordBankLabel', 'Word Bank:', lang) + '</strong> ');
          chips.forEach(function (w) {
            html.push('    <span class="word-chip">' + TestCreatorService.formatRichText(w) + '</span>');
          });
          html.push('  </div>');
        }

        cItems.forEach(function (it, itIdx) {
          var raw = it.text || '';
          var blanks = [];
          var placeholderText = raw.replace(/\[([^\]]+)\]/g, function (match, word) {
            var bId = '\uE000TC_CLOZE_BLANK_' + blanks.length + '\uE001';
            blanks.push(word);
            return bId;
          });
          var formattedSegment = TestCreatorService.formatRichText(placeholderText);
          var renderedText = formattedSegment.replace(/(?:\uE000TC_CLOZE_BLANK_|(?:___|<strong>_?)CLOZE_BLANK_)(\d+)(?:\uE001|___|<\/strong>_?)/gi, function (_, bIdxStr) {
            var word = blanks[Number(bIdxStr)] || '';
            if (isTeacherKey) {
              return '<span class="cloze-blank teacher-key">' + escapeHtml(word) + '</span>';
            }
            var bClass = 'cloze-blank';
            var inner = '&nbsp;';
            if (exOpts.blankStyle === 'bracketed_box') {
              bClass += ' boxed';
              inner = '[ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]';
            } else if (exOpts.blankStyle === 'length_dots') {
              bClass += ' dotted';
              inner = word.split('').map(function () { return '·'; }).join('&nbsp;');
            }
            if (exOpts.showFirstLetter && word.length > 1) {
              var hintLetter = escapeHtml(word.charAt(0));
              if (exOpts.blankStyle === 'length_dots') {
                inner = '<strong>' + hintLetter + '</strong>&nbsp;' + word.slice(1).split('').map(function () { return '·'; }).join('&nbsp;');
              } else {
                inner = '<strong>' + hintLetter + '</strong>_______';
              }
            }
            return '<span class="' + bClass + '">' + inner + '</span>';
          });
          var prefix = cItems.length > 1 ? '<strong>' + (itIdx + 1) + '.</strong> ' : '';
          html.push('  <div class="cloze-text">' + prefix + renderedText + '</div>');
        });
        break;

      case 'mcq':
        var questions = (ex.content && ex.content.questions) || [];
        if ((!questions || !questions.length) && ex.content && Array.isArray(ex.content.options) && ex.content.options.length > 0) {
          var optsList = ex.content.options.map(function (o) { return typeof o === 'string' ? o : (o.text || ''); });
          var corrects = [];
          ex.content.options.forEach(function (o, idx) {
            if (o && (o.isCorrect || o.correct)) corrects.push(idx);
          });
          if (corrects.length === 0 && ex.content.correctIndex !== undefined) corrects.push(ex.content.correctIndex);
          questions = [{
            prompt: ex.content.prompt || ex.prompt || _t('tcMcqChoosePrompt', 'Choose the correct answer:', lang),
            options: optsList,
            correctIndices: corrects,
            points: ex.points || 1
          }];
        }
        var mcqLayoutClass = 'mcq-layout-' + (exOpts.layout || '2-columns');
        questions.forEach(function (q, qIdx) {
          var qPtUnit = ((q.points || 1) === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
          html.push('  <div class="mcq-item">');
          html.push('    <div class="mcq-prompt">' + (qIdx + 1) + '. ' + TestCreatorService.formatRichText(q.prompt) + ' (' + (q.points || 1) + ' ' + qPtUnit + ')</div>');
          html.push('    <div class="mcq-options ' + mcqLayoutClass + '">');
          var rawOpts = (q.options || []).map(function (optText, oIdx) {
            return {
              text: optText,
              origIdx: oIdx,
              isCorrect: (q.correctIndices || []).indexOf(oIdx) !== -1
            };
          });
          var displayOpts = rawOpts;
          if (exOpts.shuffleOptions && !isTeacherKey) {
            displayOpts = shuffleArray(rawOpts);
          }
          displayOpts.forEach(function (optItem, dIdx) {
            var cls = (isTeacherKey && optItem.isCorrect) ? 'mcq-option correct' : 'mcq-option';
            var markerHtml = '<span class="mcq-box"></span>';
            if (exOpts.markerStyle === 'letters') {
              markerHtml = '<strong class="mcq-marker-letter">' + String.fromCharCode(65 + dIdx) + '.</strong>';
            } else if (exOpts.markerStyle === 'numbers') {
              markerHtml = '<strong class="mcq-marker-letter">' + (dIdx + 1) + '.</strong>';
            } else if (exOpts.markerStyle === 'circle') {
              markerHtml = '<span class="mcq-circle"></span>';
            }
            html.push('      <div class="' + cls + '">' + markerHtml + ' ' + TestCreatorService.formatRichText(optItem.text) + '</div>');
          });
          html.push('    </div>');
          html.push('  </div>');
        });
        break;

      case 'open_question':
        TestCreatorService.normalizeExerciseItems(ex);
        var oItems = (ex.content && ex.content.items) || [];
        oItems.forEach(function (it, itIdx) {
          var prefix = oItems.length > 1 ? (itIdx + 1) + '. ' : '';
          var ptUnit = (it.points === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
          var ptsLabel = it.points ? ' (' + it.points + ' ' + ptUnit + ')' : '';
          var guidance = it.lengthGuidance || exOpts.lengthGuidance;
          var guidanceLabel = guidance ? ' <span class="open-length-hint">(' + TestCreatorService.formatRichText(guidance) + ')</span>' : '';
          html.push('  <div class="open-question-item">');
          html.push('    <div class="open-prompt"><strong>' + prefix + '</strong>' + TestCreatorService.formatRichText(it.prompt || '') + guidanceLabel + ptsLabel + '</div>');
          var starter = it.answerPrefix || exOpts.answerPrefix;
          if (starter) {
            html.push('    <div class="open-starter-prefix"><em>' + _t('tcStarterLabel', 'Starter:', lang) + ' ' + TestCreatorService.formatRichText(starter) + '</em></div>');
          }
          if (isTeacherKey && it.sampleAnswer) {
            html.push('    <div class="teacher-sample-answer">' + _t('tcSampleAnswerLabel', 'Sample Answer:', lang) + ' ' + TestCreatorService.formatRichText(it.sampleAnswer) + '</div>');
          }
          var lCount = Number(it.lineCount) || 4;
          var lSt = it.lineStyle || exOpts.lineStyle || 'lines';
          html.push(buildWritingLinesHtml(lCount, lSt, {
            lineHeight: it.lineHeight || exOpts.lineHeight,
            lineThickness: it.lineThickness || exOpts.lineThickness,
            lineColor: it.lineColor || exOpts.lineColor,
            numberedLines: it.numberedLines !== undefined ? it.numberedLines : exOpts.numberedLines,
            lineNumbering: it.lineNumbering || exOpts.lineNumbering
          }));
          html.push('  </div>');
        });
        break;

      case 'composition':
        TestCreatorService.normalizeExerciseItems(ex);
        var compItems = (ex.content && ex.content.items) || [];

        var defaultDraftTitle = _t('tcDraftWorkTitle', 'Draft & Rough Work (Not graded)', lang);
        var draftTitle = TestCreatorService.formatRichText(exOpts.draftTitle || defaultDraftTitle);
        var draftNoteHtml = exOpts.draftNote ? '<div class="draft-note">' + TestCreatorService.formatRichText(exOpts.draftNote) + '</div>' : '';
        var draftStyle = exOpts.draftStyle || 'box';
        var draftLines = Number(exOpts.draftLines) || 6;
        var draftHeightObj = TestCreatorService.parseUnitValue(exOpts.draftHeight || 100, 'px');
        var draftHeightCss = draftHeightObj.css || '100px';

        function buildDraftBlockHtml() {
          if (!exOpts.showDraftBox) return '';
          var dOut = [];
          if (draftStyle === 'box') {
            dOut.push('    <div class="draft-work-box" style="min-height:' + draftHeightCss + ';"><div class="draft-title">' + draftTitle + '</div>' + draftNoteHtml + '</div>');
          } else if (draftStyle === 'lines' || draftStyle === 'dotted') {
            dOut.push('    <div class="draft-work-box draft-ruled"><div class="draft-title">' + draftTitle + '</div>' + draftNoteHtml);
            dOut.push(buildWritingLinesHtml(draftLines, draftStyle));
            dOut.push('    </div>');
          } else if (draftStyle === 'grid') {
            dOut.push('    <div class="draft-work-box draft-grid-box"><div class="draft-title">' + draftTitle + '</div>' + draftNoteHtml);
            dOut.push('      <div class="writing-grid" style="height:' + draftHeightCss + ';"></div>');
            dOut.push('    </div>');
          }
          return dOut.join('\n');
        }

        // Sub-component builders for dynamic reordering
        function renderCompGenre() {
          if (exOpts.showGenreBadge === false || !exOpts.textGenre) return '';
          return '  <div class="composition-genre-tag">' + _t('tcFormatGenreLabel', 'Format / Genre:', lang) + ' <strong>' + TestCreatorService.formatRichText(exOpts.textGenre) + '</strong></div>';
        }

        function renderCompPrompts() {
          if (exOpts.showPrompts === false) return '';
          var pOut = [];
          var optionPrefix = _t('tcOptionPrefix', 'Option', lang);
          compItems.forEach(function (it, itIdx) {
            var taskHeader = compItems.length > 1 ? (it.label || (optionPrefix + ' ' + String.fromCharCode(65 + itIdx))) + ': ' : '';
            pOut.push('  <div class="composition-task-block">');
            pOut.push('    <div class="composition-prompt"><strong>' + TestCreatorService.formatRichText(taskHeader) + '</strong>' + TestCreatorService.formatRichText(it.prompt || '') + '</div>');
            pOut.push('  </div>');
          });
          return pOut.join('\n');
        }

        function renderCompDraft() {
          return buildDraftBlockHtml();
        }

        function renderCompLines() {
          if (exOpts.showWritingLines === false) return '';
          var lOut = [];
          var taskPrefix = _t('tcTaskPrefix', 'Task', lang);
          var respLinesLabel = _t('tcResponseLinesLabel', 'Response Lines:', lang).replace(/:$/, '');
          compItems.forEach(function (it, itIdx) {
            var cLines = (it.lineCount !== undefined && it.lineCount !== null && it.lineCount !== '') ? Number(it.lineCount) : 14;
            if (isNaN(cLines) || cLines <= 0) return;
            if (compItems.length > 1) {
              var tLbl = it.label || (taskPrefix + ' ' + (itIdx + 1));
              lOut.push('  <div class="comp-task-lines-label">' + TestCreatorService.formatRichText(tLbl) + ' — ' + respLinesLabel + ':</div>');
            }
            var cStyle = it.lineStyle || exOpts.lineStyle || 'solid';
            var cHeight = it.lineHeight || exOpts.lineHeight || 28;
            var cThickness = it.lineThickness || exOpts.lineThickness || 1;
            var cColor = it.lineColor || exOpts.lineColor || '';
            lOut.push(buildWritingLinesHtml(cLines, cStyle, {
              lineHeight: cHeight,
              lineThickness: cThickness,
              lineColor: cColor,
              lineType: cStyle,
              numberedLines: it.numberedLines !== undefined ? it.numberedLines : exOpts.numberedLines,
              lineNumbering: it.lineNumbering || exOpts.lineNumbering
            }));
          });
          return lOut.join('\n');
        }

        function renderCompChecklist() {
          if (!exOpts.showChecklist) return '';
          var defaultChecklistTitle = _t('tcProofreadingChecklistTitle', 'Student Proofreading Checklist:', lang);
          var clTitle = TestCreatorService.formatRichText(exOpts.checklistTitle || defaultChecklistTitle);
          var clItems = (Array.isArray(exOpts.checklistItems) && exOpts.checklistItems.length)
            ? exOpts.checklistItems
            : [
                _t('tcChecklistStructure', 'Structure & Paragraphs', lang),
                _t('tcChecklistSpelling', 'Spelling & Verb Tenses', lang),
                _t('tcChecklistPunctuation', 'Punctuation & Capitalization', lang),
                _t('tcChecklistWordCount', 'Word Count Verified', lang)
              ];
          var clLayout = exOpts.checklistLayout || 'inline';
          var layoutCls = clLayout === 'columns' ? ' checklist-columns' : (clLayout === 'stacked' ? ' checklist-stacked' : ' checklist-inline');
          var bgCls = ' checklist-bg-' + (exOpts.checklistBg || 'amber');
          var padCls = ' checklist-pad-' + (exOpts.checklistPadding || 'standard');
          var borderCls = ' checklist-border-' + (exOpts.checklistBorder || 'solid');
          var cOut = [];
          cOut.push('  <div class="composition-checklist' + layoutCls + bgCls + padCls + borderCls + '"><div class="checklist-title">' + clTitle + '</div><div class="checklist-items">');
          clItems.forEach(function (cItem) {
            cOut.push('<span class="checklist-item"><span class="checklist-box">☐</span> ' + TestCreatorService.formatRichText(cItem) + '</span>');
          });
          cOut.push('</div></div>');
          return cOut.join('\n');
        }

        function renderCompRubric() {
          if (exOpts.showRubric === false) return '';
          var exCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
            ? ex.criteria
            : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
          if (!exCrits.length) return '';
          var rSep = !!(exOpts.rubricSeparatePage || exOpts.separatePage);
          var rOrient = exOpts.rubricPageOrientation || exOpts.pageOrientation || 'portrait';
          var defaultRubricTitle = _t('tcRubricDefault', 'Evaluation Rubric', lang);
          var rubricTitle = exOpts.rubricTitle || (ex.title ? (ex.title + ' — ' + defaultRubricTitle) : defaultRubricTitle);
          return TestCreatorService.renderCriteriaHtml({ criteria: exCrits, exercises: [] }, {
            title: rubricTitle,
            displayMode: exOpts.rubricDisplayMode || 'matrix',
            showCriterionCol: exOpts.showCriterionCol !== false,
            showLevelsCol: exOpts.showLevelsCol !== false,
            showDescriptions: exOpts.showRubricDescriptions !== false,
            showMaxCol: exOpts.showMaxCol !== false,
            showScoreCol: exOpts.showScoreCol !== false,
            showCommentsCol: exOpts.showCommentsCol !== false,
            levelSubs: exOpts.levelSubs || exOpts.rubricLevelSubs,
            background: exOpts.rubricBg || 'default',
            padding: exOpts.rubricPadding || 'standard',
            border: exOpts.rubricBorder || 'solid',
            separatePage: rSep,
            pageOrientation: rOrient,
            pageBreakAfter: !!opts.hasNextExercise && (rSep || rOrient === 'landscape'),
            includeExerciseCriteria: false,
            lang: lang
          });
        }

        var compOrder = (Array.isArray(exOpts.componentOrder) && exOpts.componentOrder.length)
          ? exOpts.componentOrder
          : ['genreBadge', 'prompts', 'draftBox', 'writingLines', 'checklist', 'rubric'];

        compOrder.forEach(function (cmpKey) {
          var res = '';
          if (cmpKey === 'genreBadge') res = renderCompGenre();
          else if (cmpKey === 'prompts') res = renderCompPrompts();
          else if (cmpKey === 'draftBox') res = renderCompDraft();
          else if (cmpKey === 'writingLines') res = renderCompLines();
          else if (cmpKey === 'checklist') res = renderCompChecklist();
          else if (cmpKey === 'rubric') res = renderCompRubric();
          if (res) html.push(res);
        });
        break;

      case 'matching':
        var pairs = (ex.content && ex.content.pairs) || [];
        var lefts = pairs.map(function (pr) { return pr.left; });
        var rights = pairs.map(function (pr) { return pr.right; });
        if (exOpts.distractors) {
          var distArr = String(exOpts.distractors).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
          rights = rights.concat(distArr);
        }
        var shuffledRights = shuffleArray(rights);
        var colA = TestCreatorService.formatRichText(exOpts.colALabel || _t('tcColumnALabel', 'Column A', lang));
        var colB = TestCreatorService.formatRichText(exOpts.colBLabel || _t('tcColumnBLabel', 'Column B', lang));

        html.push('  <div class="matching-container">');
        html.push('    <div><strong>' + colA + '</strong>');
        lefts.forEach(function (l, idx) {
          var matchingLetter = '';
          if (isTeacherKey) {
            var correctRight = pairs[idx].right;
            var letterIdx = shuffledRights.indexOf(correctRight);
            matchingLetter = (letterIdx !== -1) ? String.fromCharCode(65 + letterIdx) : '';
          }
          var rightIndicator = (exOpts.presentation === 'connecting_lines')
            ? '<span class="matching-dot-right">●</span>'
            : '<span class="matching-box">' + matchingLetter + '</span>';
          html.push('      <div class="matching-row"><span>' + (idx + 1) + '. ' + TestCreatorService.formatRichText(l) + '</span>' + rightIndicator + '</div>');
        });
        html.push('    </div>');

        html.push('    <div><strong>' + colB + '</strong>');
        shuffledRights.forEach(function (r, idx) {
          var letter = String.fromCharCode(65 + idx);
          var leftIndicator = (exOpts.presentation === 'connecting_lines') ? '<span class="matching-dot-left">●</span> ' : '';
          html.push('      <div class="matching-row"><span>' + leftIndicator + '<strong>' + letter + '.</strong> ' + TestCreatorService.formatRichText(r) + '</span></div>');
        });
        html.push('    </div>');
        html.push('  </div>');

        if (exOpts.presentation === 'table') {
          html.push('  <table class="table-exercise matching-response-table">');
          html.push('    <thead><tr>' + lefts.map(function (_, i) { return '<th>' + (i + 1) + '</th>'; }).join('') + '</tr></thead>');
          html.push('    <tbody><tr>' + lefts.map(function (_, i) {
            var solLetter = '';
            if (isTeacherKey) {
              var cR = pairs[i].right;
              var lI = shuffledRights.indexOf(cR);
              solLetter = (lI !== -1) ? String.fromCharCode(65 + lI) : '';
            }
            return '<td>' + (isTeacherKey ? '<span class="teacher-key">' + solLetter + '</span>' : '&nbsp;') + '</td>';
          }).join('') + '</tr></tbody>');
          html.push('  </table>');
        }
        break;

      case 'transformation':
      case 'sentence_transformation':
        var transItems = (ex.content && ex.content.items) || [];
        if ((!transItems || !transItems.length) && ex.content && (ex.content.leadIn || ex.content.original)) {
          transItems = [{
            original: ex.content.leadIn || ex.content.original || '',
            keyword: ex.content.keyword || 'REWRITE',
            targetPrefix: ex.content.startOfSentence || ex.content.targetPrefix || '',
            targetSuffix: ex.content.targetSuffix || '',
            solution: ex.expectedAnswer || ex.content.solution || ''
          }];
        }
        if (exOpts.wordConstraint) {
          html.push('  <div class="trans-constraint"><em>' + TestCreatorService.formatRichText(exOpts.wordConstraint) + '</em></div>');
        }
        if (exOpts.allowContractionsNote) {
          var contractionsText = _t('tcContractionsNote', '*(Contractions count as two words)*', lang);
          html.push('  <div class="trans-note">' + contractionsText + '</div>');
        }
        transItems.forEach(function (item, idx) {
          html.push('  <div class="transformation-item">');
          html.push('    <div>' + (idx + 1) + '. ' + TestCreatorService.formatRichText(item.original) + '</div>');
          if (exOpts.keywordStyle === 'bracketed') {
            html.push('    <div class="trans-keyword-bracketed"><strong>[' + TestCreatorService.formatRichText(item.keyword || '') + ']</strong></div>');
          } else {
            html.push('    <div class="trans-keyword-block">' + TestCreatorService.formatRichText(item.keyword || '') + '</div>');
          }
          if (isTeacherKey && item.solution) {
            html.push('    <div class="trans-solution-line">' + TestCreatorService.formatRichText(item.targetPrefix || '') + ' <u>' + TestCreatorService.formatRichText(item.solution) + '</u> ' + TestCreatorService.formatRichText(item.targetSuffix || '') + '</div>');
          } else {
            html.push('    <div class="trans-blank-line">' + TestCreatorService.formatRichText(item.targetPrefix || '') + ' ___________________________________ ' + TestCreatorService.formatRichText(item.targetSuffix || '') + '</div>');
          }
          html.push('  </div>');
        });
        break;

      case 'translation':
        var trItems = (ex.content && ex.content.items) || [];
        if (exOpts.direction) {
          html.push('  <div class="translation-direction-badge">' + TestCreatorService.formatRichText(exOpts.direction) + '</div>');
        }
        trItems.forEach(function (item, idx) {
          html.push('  <div class="translation-item">');
          html.push('    <div>' + (idx + 1) + '. ' + TestCreatorService.formatRichText(item.sourceText) + '</div>');
          if (exOpts.showHints && item.hint) {
            html.push('    <div class="translation-hint"><em>' + _t('tcHintPrefix', 'Hint:', lang) + ' ' + TestCreatorService.formatRichText(item.hint) + '</em></div>');
          }
          if (isTeacherKey && item.modelTranslation) {
            html.push('    <div class="translation-solution">&rarr; ' + TestCreatorService.formatRichText(item.modelTranslation) + '</div>');
          }
          var lines = Number(item.allocatedLines) || 2;
          html.push(buildWritingLinesHtml(lines, item.lineStyle || exOpts.lineStyle || 'lines', {
            lineHeight: item.lineHeight || exOpts.lineHeight,
            lineThickness: item.lineThickness || exOpts.lineThickness,
            lineColor: item.lineColor || exOpts.lineColor,
            numberedLines: item.numberedLines !== undefined ? item.numberedLines : exOpts.numberedLines,
            lineNumbering: item.lineNumbering || exOpts.lineNumbering
          }));
          html.push('  </div>');
        });
        break;

      case 'picture_description':
        TestCreatorService.normalizeExerciseItems(ex);
        var pItems = (ex.content && ex.content.items) || [];
        if (exOpts.targetVocab) {
          var vChips = String(exOpts.targetVocab).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
          if (vChips.length) {
            html.push('  <div class="pic-vocab-pool"><strong>' + _t('tcTargetVocabLabel', 'Target Vocabulary:', lang) + '</strong> ' + vChips.map(function (c) { return '<span class="word-chip">' + TestCreatorService.formatRichText(c) + '</span>'; }).join(' ') + '</div>');
          }
        }
        var imgMaxH = (exOpts.imageSize === 'small') ? '120px' : (exOpts.imageSize === 'large' ? '250px' : '180px');
        var isSideBySide = (exOpts.layout === 'side_by_side');
        var promptImgAlt = escapeHtml(_t('tcPromptImageAlt', 'Prompt Image', lang));
        var defaultFigWord = _t('tcPictureWord', 'Picture', lang);
        pItems.forEach(function (it, itIdx) {
          var figLabel = exOpts.figureLabel ? (TestCreatorService.formatRichText(exOpts.figureLabel) + (pItems.length > 1 ? ' (' + (itIdx + 1) + ')' : '') + ': ') : (pItems.length > 1 ? (defaultFigWord + ' ' + (itIdx + 1) + ': ') : '');
          var ptUnit = (it.points === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
          var ptsLabel = it.points ? ' (' + it.points + ' ' + ptUnit + ')' : '';
          var itemWrapClass = isSideBySide ? 'pic-desc-item side-by-side' : 'pic-desc-item stacked';
          var imgSizeCls = ' pic-img-' + (exOpts.imageSize || 'medium');
          html.push('  <div class="' + itemWrapClass + '">');
          if (isSideBySide) {
            html.push('    <div class="pic-side-layout">');
            if (it.imagePath) {
              html.push('      <div class="pic-media-col">');
              html.push('        <img src="' + escapeHtml(it.imagePath) + '" class="pic-prompt-img' + imgSizeCls + '" alt="' + promptImgAlt + '" />');
              if (it.imageCaption) {
                html.push('        <div class="pic-caption">' + figLabel + TestCreatorService.formatRichText(it.imageCaption) + '</div>');
              }
              html.push('      </div>');
            }
            html.push('      <div class="pic-content-col">');
            html.push('        <div class="pic-prompt-row"><strong>' + figLabel + '</strong>' + TestCreatorService.formatRichText(it.prompt || '') + ptsLabel + '</div>');
            if (isTeacherKey && it.modelAnswer) {
              html.push('        <div class="pic-sample-answer">' + _t('tcSampleAnswerLabel', 'Sample Answer:', lang) + ' ' + TestCreatorService.formatRichText(it.modelAnswer) + '</div>');
            }
            var pLines = Number(it.lineCount) || 6;
            html.push(buildWritingLinesHtml(pLines, it.lineStyle || 'lines', {
              lineHeight: it.lineHeight || exOpts.lineHeight,
              lineThickness: it.lineThickness || exOpts.lineThickness,
              lineColor: it.lineColor || exOpts.lineColor,
              numberedLines: it.numberedLines !== undefined ? it.numberedLines : exOpts.numberedLines,
              lineNumbering: it.lineNumbering || exOpts.lineNumbering
            }));
            html.push('      </div>');
            html.push('    </div>');
          } else {
            // Stacked
            if (it.imagePath) {
              html.push('    <div class="pic-stacked-media">');
              html.push('      <img src="' + escapeHtml(it.imagePath) + '" class="pic-prompt-img' + imgSizeCls + '" alt="' + promptImgAlt + '" />');
              if (it.imageCaption) {
                html.push('      <div class="pic-caption">' + figLabel + TestCreatorService.formatRichText(it.imageCaption) + '</div>');
              }
              html.push('    </div>');
            }
            html.push('    <div class="pic-prompt-row"><strong>' + figLabel + '</strong>' + TestCreatorService.formatRichText(it.prompt || '') + ptsLabel + '</div>');
            if (isTeacherKey && it.modelAnswer) {
              html.push('    <div class="pic-sample-answer">' + _t('tcSampleAnswerLabel', 'Sample Answer:', lang) + ' ' + TestCreatorService.formatRichText(it.modelAnswer) + '</div>');
            }
            var pLines = Number(it.lineCount) || 6;
            html.push(buildWritingLinesHtml(pLines, it.lineStyle || 'lines', {
              lineHeight: it.lineHeight || exOpts.lineHeight,
              lineThickness: it.lineThickness || exOpts.lineThickness,
              lineColor: it.lineColor || exOpts.lineColor,
              numberedLines: it.numberedLines !== undefined ? it.numberedLines : exOpts.numberedLines,
              lineNumbering: it.lineNumbering || exOpts.lineNumbering
            }));
          }
          html.push('  </div>');
        });
        break;

      case 'table_completion':
        var headers = (ex.content && ex.content.headers) || [];
        var rows = (ex.content && ex.content.rows) || [];
        if (exOpts.showWordBank) {
          var blankCells = [];
          rows.forEach(function (r) {
            (r || []).forEach(function (cell) {
              if (cell && cell.isBlank && cell.text) blankCells.push(cell.text);
            });
          });
          if (blankCells.length) {
            html.push('  <div class="word-bank-pool"><strong>' + _t('tcWordBankLabel', 'Word Bank:', lang) + '</strong> ' + shuffleArray(blankCells).map(function (w) { return '<span class="word-chip">' + TestCreatorService.formatRichText(w) + '</span>'; }).join(' ') + '</div>');
          }
        }
        var tblClass = 'table-exercise';
        if (exOpts.tableStyle === 'zebra') tblClass += ' table-zebra';
        else if (exOpts.tableStyle === 'scientific') tblClass += ' table-scientific';
        var cellAlignClass = (exOpts.textAlign === 'center') ? 'cell-center' : ((exOpts.textAlign === 'right') ? 'cell-right' : 'cell-left');

        html.push('  <table class="' + tblClass + '">');
        if (headers.length) {
          html.push('    <thead><tr>');
          headers.forEach(function (h) {
            html.push('      <th class="' + cellAlignClass + '">' + TestCreatorService.formatRichText(h) + '</th>');
          });
          html.push('    </tr></thead>');
        }
        html.push('    <tbody>');
        rows.forEach(function (r) {
          html.push('      <tr>');
          (r || []).forEach(function (cell) {
            if (cell && cell.isBlank) {
              var cellVal = isTeacherKey ? '<span class="table-blank-cell teacher-key">' + TestCreatorService.formatRichText(cell.text) + '</span>' : '&nbsp;';
              html.push('        <td class="' + cellAlignClass + '">' + cellVal + '</td>');
            } else {
              html.push('        <td class="' + cellAlignClass + '">' + TestCreatorService.formatRichText(cell ? cell.text : '') + '</td>');
            }
          });
          html.push('      </tr>');
        });
        html.push('    </tbody>');
        html.push('  </table>');
        break;

      case 'odd_one_out':
        var oddItems = (ex.content && ex.content.items) || [];
        var isCircleOnly = (exOpts.taskMode === 'circle_only');
        var isCrossOut = (exOpts.taskMode === 'cross_out');
        var isPill = (exOpts.displayStyle !== 'plain_separated');

        oddItems.forEach(function (item, idx) {
          html.push('  <div class="odd-item-block">');
          var renderedWords = (item.words || []).map(function (w) {
            var isIntruder = (item.intruder || '').trim().toLowerCase() === w.trim().toLowerCase();
            if (isTeacherKey && isIntruder) {
              return isPill
                ? '<span class="odd-pill correct">' + TestCreatorService.formatRichText(w) + '</span>'
                : '<span class="odd-plain-key">' + TestCreatorService.formatRichText(w) + '</span>';
            }
            return isPill ? '<span class="odd-pill">' + TestCreatorService.formatRichText(w) + '</span>' : TestCreatorService.formatRichText(w);
          });
          var sep = isPill ? ' ' : ' &nbsp;|&nbsp; ';
          html.push('    <div><strong>' + (idx + 1) + '.</strong> ' + renderedWords.join(sep) + '</div>');
          if (isTeacherKey && item.justificationKey && !isCircleOnly) {
            html.push('    <div class="odd-justification-key">&rarr; <strong>' + _t('tcJustificationLabel', 'Justification:', lang) + '</strong> ' + TestCreatorService.formatRichText(item.justificationKey) + '</div>');
          }
          if (isCrossOut) {
            html.push('    <div class="odd-task-mode-hint">' + _t('tcCrossOutIntruderHint', '(Cross out the intruder with an X)', lang) + '</div>');
          } else if (isCircleOnly) {
            html.push('    <div class="odd-task-mode-hint">' + _t('tcCircleIntruderHint', '(Circle the word that does not belong)', lang) + '</div>');
          } else {
            html.push('    <div class="odd-intruder-response-row">');
            html.push('      <span class="odd-intruder-label">' + _t('tcIntruderLabel', 'Intruder:', lang) + '</span> <span class="odd-intruder-line"></span>');
            html.push('      <span class="odd-why-label">' + _t('tcWhyLabel', 'Why?', lang) + '</span> <span class="odd-why-line"></span>');
            html.push('    </div>');
          }
          html.push('  </div>');
        });
        break;

      case 'reading_comprehension':
        var rcTitle = (ex.content && ex.content.passageTitle) || '';
        var rcPassage = (ex.content && ex.content.passageText) || '';
        var subQuestions = (ex.content && ex.content.subQuestions) || [];
        var passageWrapClass = (exOpts.passageLayout === 'two_columns') ? 'passage-box passage-2col' : 'passage-box';

        html.push('  <div class="' + passageWrapClass + ' reading-passage-box">');
        if (rcTitle) {
          html.push('    <div class="reading-passage-title">' + TestCreatorService.formatRichText(rcTitle) + '</div>');
        }
        var passageNumCfg = resolveLineNumberConfig();
        if (passageNumCfg && rcPassage) {
          var pLines = rcPassage.split('\n');
          var numberedPassage = pLines.map(function (ln, lIdx) {
            var rawNum = passageNumCfg.startAt + lIdx;
            var isVis = (passageNumCfg.interval <= 1) || (rawNum % passageNumCfg.interval === 0);
            var pNumText = isVis ? TestCreatorService.formatLineNumber(rawNum, passageNumCfg.format) : '';
            var pStyle = [
              'font-size:' + passageNumCfg.size,
              'color:' + passageNumCfg.color,
              'font-weight:' + passageNumCfg.weight,
              'font-style:' + (passageNumCfg.italic ? 'italic' : 'normal'),
              'text-align:' + passageNumCfg.align,
              'min-width:20px',
              'flex-shrink:0',
              'user-select:none'
            ];
            if (!isVis) pStyle.push('visibility:hidden');
            return '<div class="passage-line-numbered" style="display:flex;align-items:baseline;gap:' + passageNumCfg.distance + ';line-height:1.6;"><span class="passage-line-num" style="' + pStyle.join(';') + ';">' + (pNumText || '&nbsp;') + '</span><span class="passage-line-text" style="flex:1;">' + (TestCreatorService.formatRichText(ln) || '&nbsp;') + '</span></div>';
          }).join('');
          html.push('    <div>' + numberedPassage + '</div>');
        } else {
          html.push('    <div>' + TestCreatorService.formatRichText(rcPassage).replace(/\n/g, '<br>') + '</div>');
        }
        if (exOpts.vocabularyFootnotes) {
          html.push('    <div class="passage-footnotes"><strong>' + _t('tcGlossaryLabel', 'Glossary:', lang) + '</strong> ' + TestCreatorService.formatRichText(exOpts.vocabularyFootnotes).replace(/\n/g, '<br>') + '</div>');
        }
        html.push('  </div>');

        subQuestions.forEach(function (sq, sIdx) {
          var sqPts = (sq.points || 1);
          var sqPtUnit = (sqPts === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
          var sqLines = Number(sq.lineCount) || Number(exOpts.defaultLineCount) || 1;
          var sqGuidance = sq.lengthGuidance ? ' <span class="open-length-hint">(' + TestCreatorService.formatRichText(sq.lengthGuidance) + ')</span>' : '';
          html.push('  <div class="rc-subquestion-block">');
          html.push('    <div><strong>' + (sIdx + 1) + '.</strong> ' + TestCreatorService.formatRichText(sq.prompt) + sqGuidance + ' (' + sqPts + ' ' + sqPtUnit + ')</div>');
          if (sq.answerPrefix) {
            html.push('    <div class="open-starter-prefix"><em>' + _t('tcStarterLabel', 'Starter:', lang) + ' ' + TestCreatorService.formatRichText(sq.answerPrefix) + '</em></div>');
          }
          if (sq.answerType === 'true_false_justify') {
            var tfKey = (isTeacherKey && sq.solution) ? (' &nbsp; (' + _t('tcMatchingKey', 'Key', lang) + ': ' + TestCreatorService.formatRichText(sq.solution) + ')') : '';
            var trueLabel = _t('tcTrueLabel', 'True', lang);
            var falseLabel = _t('tcFalseLabel', 'False', lang);
            html.push('    <div class="rc-tf-choice-row">[ &nbsp; ] ' + trueLabel + ' &nbsp;&nbsp;&nbsp; [ &nbsp; ] ' + falseLabel + tfKey + '</div>');
            html.push('    <div class="rc-quote-prompt">' + _t('tcQuoteLinePrompt', 'Quote line from text to justify:', lang) + '</div>');
            html.push(buildWritingLinesHtml(sqLines, sq.lineStyle || 'lines', {
              lineHeight: sq.lineHeight || exOpts.lineHeight,
              lineThickness: sq.lineThickness || exOpts.lineThickness,
              lineColor: sq.lineColor || exOpts.lineColor,
              numberedLines: sq.numberedLines !== undefined ? sq.numberedLines : exOpts.numberedLines,
              lineNumbering: sq.lineNumbering || exOpts.lineNumbering
            }));
          } else {
            if (isTeacherKey && sq.solution) {
              html.push('    <div class="rc-answer-solution">&rarr; ' + _t('tcAnswerLabel', 'Answer:', lang) + ' ' + TestCreatorService.formatRichText(sq.solution) + '</div>');
            }
            html.push(buildWritingLinesHtml(sqLines, sq.lineStyle || 'lines', {
              lineHeight: sq.lineHeight || exOpts.lineHeight,
              lineThickness: sq.lineThickness || exOpts.lineThickness,
              lineColor: sq.lineColor || exOpts.lineColor,
              numberedLines: sq.numberedLines !== undefined ? sq.numberedLines : exOpts.numberedLines,
              lineNumbering: sq.lineNumbering || exOpts.lineNumbering
            }));
          }
          html.push('  </div>');
        });
        break;
    }
 
    // Render attached criteria rubric for any other exercise type if present
    if (ex.type !== 'composition' && !isSection) {
      var genCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
        ? ex.criteria
        : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
      if (genCrits.length > 0 && exOpts.showRubric !== false) {
        var gSep = !!(exOpts.rubricSeparatePage || exOpts.separatePage);
        var gOrient = exOpts.rubricPageOrientation || exOpts.pageOrientation || 'portrait';
        var defaultRubricTitle = _t('tcRubricDefault', 'Evaluation Rubric', lang);
        var rubricTitle = exOpts.rubricTitle || (ex.title ? (ex.title + ' — ' + defaultRubricTitle) : defaultRubricTitle);
        var genRubricHtml = TestCreatorService.renderCriteriaHtml({ criteria: genCrits, exercises: [] }, {
          title: rubricTitle,
          displayMode: exOpts.rubricDisplayMode || 'matrix',
          showCriterionCol: exOpts.showCriterionCol !== false,
          showLevelsCol: exOpts.showLevelsCol !== false,
          showDescriptions: exOpts.showRubricDescriptions !== false,
          showMaxCol: exOpts.showMaxCol !== false,
          showScoreCol: exOpts.showScoreCol !== false,
          showCommentsCol: exOpts.showCommentsCol !== false,
          levelSubs: exOpts.levelSubs || exOpts.rubricLevelSubs,
          background: exOpts.rubricBg || 'default',
          padding: exOpts.rubricPadding || 'standard',
          border: exOpts.rubricBorder || 'solid',
          separatePage: gSep,
          pageOrientation: gOrient,
          pageBreakAfter: !!opts.hasNextExercise && (gSep || gOrient === 'landscape'),
          includeExerciseCriteria: false,
          lang: lang
        });
        if (genRubricHtml) {
          html.push(genRubricHtml);
        }
      }
    }

    var afterLinesHtml = renderExLineBlocks('after');
    if (afterLinesHtml) html.push(afterLinesHtml);

    html.push('</div>');
    return html.join('\n');
  };

  TestCreatorService.exportToHtml = function (test, options) {
    var opts = options || {};
    var lang = _currentLang(opts);
    var isTeacherKey = !!opts.isTeacherKey;
    var variant = opts.variant || test.variant || 'A';
    var themeName = opts.stylesheetTheme || (test && test.exportStyle && (test.exportStyle.theme || test.exportStyle.stylesheetTheme)) || (test && test.stylesheetTheme) || 'academic';
    var studentName = opts.studentName || '';
    var className = opts.className || test.className || '';
    var totalPts = TestCreatorService.calculateTotalTestPoints(test);

    var globalStyle = Object.assign(
      JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_EXPORT_STYLE)),
      (test && test.exportStyle) || {},
      opts.exportStyle || {}
    );

    var customCssRules = [];

    // Page margins for PDF & Print
    var margins = (globalStyle && globalStyle.margins) || { top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' };
    var mUnit = margins.unit || 'mm';
    var mTop = ((margins.top !== undefined && margins.top !== null) ? margins.top : 15) + mUnit;
    var mRight = ((margins.right !== undefined && margins.right !== null) ? margins.right : 15) + mUnit;
    var mBottom = ((margins.bottom !== undefined && margins.bottom !== null) ? margins.bottom : 15) + mUnit;
    var mLeft = ((margins.left !== undefined && margins.left !== null) ? margins.left : 15) + mUnit;

    var pageBreakLabel = _t('tcPageBreakLabel', 'Page Break', lang);

    var pdfExportSettings = (typeof getPdfExportSettings === 'function')
      ? getPdfExportSettings()
      : ((typeof window !== 'undefined' && window.Desktop && typeof window.Desktop.getPdfExportSettings === 'function') ? window.Desktop.getPdfExportSettings() : null);
    var resolvedPageSize = (globalStyle && globalStyle.pageSize) || (pdfExportSettings && pdfExportSettings.pageSize) || 'A4';

    customCssRules.push('@page { size: ' + resolvedPageSize + ' portrait; margin: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; }');
    customCssRules.push('@page portrait-page { size: ' + resolvedPageSize + ' portrait; margin: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; }');
    customCssRules.push('@page landscape-page { size: ' + resolvedPageSize + ' landscape; margin: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; }');
    customCssRules.push('@media print { body { margin: 0 !important; padding: 0 !important; background: transparent !important; } .exam-sheet { padding: 0 4px 4px 0 !important; max-width: 100% !important; margin: 0 !important; width: 100% !important; box-sizing: border-box !important; box-shadow: none !important; border-radius: 0 !important; } }');
    customCssRules.push('@media screen { body { background: var(--exp-bg-page, #e2e8f0); padding: 24px 0; margin: 0; } .exam-sheet { width: 210mm; min-height: 297mm; margin: 0 auto 30px auto; background: var(--exp-bg-surface, #ffffff); box-shadow: var(--exp-shadow, 0 4px 14px rgba(0,0,0,0.18), 3px 3px 0 #555555); border-radius: var(--exp-border-radius-sm, 4px); box-sizing: border-box; } .page-break-before, .class-page-break { display: block; height: 24px; border-top: 2px dashed var(--exp-border-color, #94a3b8); margin: 32px 0 20px 0; position: relative; } .page-break-before::after, .class-page-break::after { content: "— ' + pageBreakLabel + ' —"; position: absolute; top: -11px; left: 50%; transform: translateX(-50%); background: var(--exp-bg-page, #e2e8f0); padding: 0 10px; font-size: 11px; font-weight: 700; color: var(--exp-text-muted, #64748b); text-transform: uppercase; letter-spacing: 0.05em; } }');
    customCssRules.push('.exam-sheet { padding: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; box-sizing: border-box; }');
    customCssRules.push('.exam-header { break-after: avoid !important; page-break-after: avoid !important; }');
    customCssRules.push('.exercise-header { break-after: avoid !important; page-break-after: avoid !important; }');
    customCssRules.push('.exercise-instructions { break-after: avoid !important; page-break-after: avoid !important; }');
    customCssRules.push('.exercise-card, .section-block-card { break-inside: auto !important; page-break-inside: auto !important; }');
    customCssRules.push('.exercise-card:first-of-type:not(.page-break-before), .section-block-card:first-of-type:not(.page-break-before) { break-before: avoid !important; page-break-before: avoid !important; }');
    customCssRules.push('.page-break-before { break-before: page !important; page-break-before: always !important; }');
    customCssRules.push('.page-break-after { break-after: page !important; page-break-after: always !important; }');
    customCssRules.push('.page-orientation-portrait { page: portrait-page; }');
    customCssRules.push('.page-orientation-landscape { page: landscape-page; width: 100% !important; max-width: 100% !important; }');
    customCssRules.push('.criteria-table, .criteria-matrix-table, .competences-table { table-layout: auto !important; }');
    customCssRules.push('.mcq-item, .matching-row, .open-question-item, .rc-subquestion-block, .pic-prompt-row, .odd-item-block, .composition-task-block, .draft-work-box, .composition-checklist, .table-exercise tr, .rubric-table tr, .grading-scale-table tr, .cloze-text, .writing-box, .writing-grid { break-inside: avoid; page-break-inside: avoid; }');
    customCssRules.push('.exp-footer { margin-top: 24px; padding-top: 8px; border-top: var(--exp-border-width, 1.5px) solid var(--exp-border-color, #333333); display: flex; align-items: center; justify-content: space-between; font-size: 10px; font-weight: 600; color: var(--exp-text-muted, #475569); text-transform: uppercase; letter-spacing: 0.04em; break-inside: avoid; page-break-inside: avoid; }');
    customCssRules.push('.exp-footer-center { font-weight: 700; color: var(--exp-text-color, #222222); }');

    if (globalStyle.fontSize) {
      customCssRules.push('.exam-sheet { font-size: ' + globalStyle.fontSize + '; }');
    }
    if (globalStyle.lineHeight) {
      customCssRules.push('.exam-sheet, .cloze-text, .composition-prompt { line-height: ' + globalStyle.lineHeight + '; }');
    }
    if (globalStyle.padding) {
      customCssRules.push('.exercise-card { padding: ' + globalStyle.padding + '; }');
    }

    // Per-exercise style overrides
    (test.exercises || []).forEach(function (ex) {
      if (!ex || !ex.id) return;
      var es = ex.exportStyle;
      if (!es) return;
      var exRules = [];
      if (es.fontSize) exRules.push('font-size: ' + es.fontSize + ' !important;');
      if (es.lineHeight) exRules.push('line-height: ' + es.lineHeight + ' !important;');
      if (es.padding) exRules.push('padding: ' + es.padding + ' !important;');
      if (es.marginTop !== undefined && es.marginTop !== null && es.marginTop !== '') {
        var mtObj = TestCreatorService.parseUnitValue(es.marginTop, 'px');
        if (mtObj && mtObj.css) exRules.push('margin-top: ' + mtObj.css + ' !important;');
      }
      if (es.marginRight !== undefined && es.marginRight !== null && es.marginRight !== '') {
        var mrObj = TestCreatorService.parseUnitValue(es.marginRight, 'px');
        if (mrObj && mrObj.css) exRules.push('margin-right: ' + mrObj.css + ' !important;');
      }
      if (es.marginBottom !== undefined && es.marginBottom !== null && es.marginBottom !== '') {
        var mbObj = TestCreatorService.parseUnitValue(es.marginBottom, 'px');
        if (mbObj && mbObj.css) exRules.push('margin-bottom: ' + mbObj.css + ' !important;');
      }
      if (es.marginLeft !== undefined && es.marginLeft !== null && es.marginLeft !== '') {
        var mlObj = TestCreatorService.parseUnitValue(es.marginLeft, 'px');
        if (mlObj && mlObj.css) exRules.push('margin-left: ' + mlObj.css + ' !important;');
      }
      if (exRules.length > 0) {
        customCssRules.push('#ex-' + ex.id + ' { ' + exRules.join(' ') + ' }');
      }

      if (es.titleStyle) {
        var tRules = [];
        if (es.titleStyle.bold !== undefined) tRules.push('font-weight: ' + (es.titleStyle.bold ? '900' : 'normal') + ' !important;');
        if (es.titleStyle.italic !== undefined) tRules.push('font-style: ' + (es.titleStyle.italic ? 'italic' : 'normal') + ' !important;');
        if (es.titleStyle.underline !== undefined) tRules.push('text-decoration: ' + (es.titleStyle.underline ? 'underline' : 'none') + ' !important;');
        if (es.titleStyle.uppercase !== undefined) tRules.push('text-transform: ' + (es.titleStyle.uppercase ? 'uppercase' : 'none') + ' !important;');
        if (es.titleStyle.size) tRules.push('font-size: ' + es.titleStyle.size + ' !important;');
        if (es.titleStyle.align) tRules.push('text-align: ' + es.titleStyle.align + ' !important;');
        if (tRules.length) customCssRules.push('#ex-' + ex.id + ' .exercise-title { ' + tRules.join(' ') + ' }');
      }
      if (es.instructionsStyle) {
        var iRules = [];
        if (es.instructionsStyle.bold !== undefined) iRules.push('font-weight: ' + (es.instructionsStyle.bold ? 'bold' : 'normal') + ' !important;');
        if (es.instructionsStyle.italic !== undefined) iRules.push('font-style: ' + (es.instructionsStyle.italic ? 'italic' : 'normal') + ' !important;');
        if (es.instructionsStyle.underline !== undefined) iRules.push('text-decoration: ' + (es.instructionsStyle.underline ? 'underline' : 'none') + ' !important;');
        if (es.instructionsStyle.size) iRules.push('font-size: ' + es.instructionsStyle.size + ' !important;');
        if (es.instructionsStyle.align) iRules.push('text-align: ' + es.instructionsStyle.align + ' !important;');
        if (iRules.length) customCssRules.push('#ex-' + ex.id + ' .exercise-instructions { ' + iRules.join(' ') + ' }');
      }
      if (es.promptStyle) {
        var pRules = [];
        if (es.promptStyle.bold !== undefined) pRules.push('font-weight: ' + (es.promptStyle.bold ? 'bold' : 'normal') + ' !important;');
        if (es.promptStyle.size) pRules.push('font-size: ' + es.promptStyle.size + ' !important;');
        if (pRules.length) customCssRules.push('#ex-' + ex.id + ' .mcq-prompt, #ex-' + ex.id + ' .open-prompt, #ex-' + ex.id + ' .composition-prompt { ' + pRules.join(' ') + ' }');
      }
    });

    var html = [];
    html.push('<!DOCTYPE html>');
    html.push('<html lang="' + lang + '">');
    html.push('<head>');
    html.push('  <meta charset="UTF-8">');
    var docTitle = (test.title || _t('tcDefaultExamTitleShort', 'Examination', lang)) + (isTeacherKey ? ' ' + _t('tcTeacherSolutionKeyShort', '(Teacher Solution Key)', lang) : '');
    html.push('  <title>' + escapeHtml(docTitle) + '</title>');
    html.push('  <style id="cmt-test-base-styles">');
    html.push(TestCreatorService.getThemeCss(themeName));
    html.push('  </style>');
    html.push('  <style id="cmt-export-theme"></style>');
    if (customCssRules.length > 0) {
      html.push('  <style id="cmt-custom-export-rules">');
      html.push('/* Custom Export Styling */');
      html.push(customCssRules.join('\n'));
      html.push('  </style>');
    }
    html.push('</head>');
    html.push('<body>');
    var sheetCls = (globalStyle && globalStyle.showBorders === false) ? 'exam-sheet no-card-borders' : 'exam-sheet';
    html.push('  <div class="' + sheetCls + '">');

    // Header section
    html.push(TestCreatorService.renderHeaderHtml(test, isTeacherKey, variant, studentName, className, totalPts, { lang: lang }));

    // Exercises
    var exNum = 1;
    var exList = test.exercises || [];
    var lastIsLandscape = false;
    exList.forEach(function (ex, idx) {
      var isSec = (ex.type === 'section_competences' || ex.type === 'section_criteria' || ex.type === 'section_grading_scale' || ex.type === 'section_custom' || ex.type === 'custom_block' || ex.type === 'section_lines' || ex.type === 'section_checklist' || ex.type === 'section_pdf');
      var currentExNum = isSec ? 0 : exNum++;
      var hasNext = idx < (exList.length - 1);
      var exHtml = TestCreatorService.renderExerciseHtml(ex, idx, isTeacherKey, {
        exportStyle: globalStyle,
        test: test,
        totalPoints: totalPts,
        exerciseNumber: currentExNum,
        hasNextExercise: hasNext,
        lang: lang
      });
      html.push(exHtml);
      if (!hasNext) {
        var eo = (ex && ex.options) || {};
        lastIsLandscape = (eo.pageOrientation === 'landscape' || eo.rubricPageOrientation === 'landscape');
      }
    });
    if (!exList.length && test.headerConfig) {
      var hcCheck = test.headerConfig;
      if ((hcCheck.showCriteria && hcCheck.criteriaStyle && hcCheck.criteriaStyle.pageOrientation === 'landscape') ||
          (hcCheck.showCompetences && hcCheck.competencesStyle && hcCheck.competencesStyle.pageOrientation === 'landscape')) {
        lastIsLandscape = true;
      }
    }

    var footerOrientCls = lastIsLandscape ? ' page-orientation-landscape' : '';
    var teacherName = (test && test.teacher) || ((typeof window !== 'undefined' && typeof window.getAppTeacherName === 'function') ? window.getAppTeacherName() : '');
    var examTitle = test.title || _t('tcDefaultExamTitleShort', 'Examination', lang);
    var footerGroup = variant ? ' (' + _t('tcGroupBadge', 'GROUP {variant}', lang).replace('{variant}', variant) + ')' : '';
    html.push('    <footer class="exp-footer exam-footer' + footerOrientCls + '">');
    html.push('      <span class="exp-footer-left">' + escapeHtml(examTitle) + footerGroup + '</span>');
    if (teacherName) {
      html.push('      <span class="exp-footer-center">' + escapeHtml(teacherName) + '</span>');
    }
    html.push('      <span class="exp-footer-right">' + (test.date || new Date().toLocaleDateString()) + '</span>');
    html.push('    </footer>');
    html.push('  </div>');
    html.push('</body>');
    html.push('</html>');

    return html.join('\n');
  };

  TestCreatorService.exportToMarkdown = function (test, options) {
    var opts = options || {};
    var lang = _currentLang(opts);
    var isTeacherKey = !!opts.isTeacherKey;
    var variant = opts.variant || test.variant || 'A';
    var totalPts = TestCreatorService.calculateTotalTestPoints(test);
    var hc = TestCreatorService.ensureHeaderConfig(test);

    var md = [];

    // Helper builders for header sections in Markdown
    function buildTitleMd() {
      var defaultTitle = _t('tcDefaultExamTitle', 'Classroom Examination', lang);
      var keyBadge = _t('tcTeacherSolutionKeyBadge', '[TEACHER SOLUTION KEY]', lang);
      var groupBadge = _t('tcGroupBadge', 'GROUP {variant}', lang).replace('{variant}', variant);
      if (!hc.showTitle) {
        if (hc.showVariantBadge) {
          return '### ' + groupBadge + (isTeacherKey ? ' — ' + keyBadge : '');
        }
        return '';
      }
      var tLine = '# ' + (test.title || defaultTitle) + (isTeacherKey ? ' — ' + keyBadge : '');
      if (hc.showVariantBadge) {
        tLine += ' (' + groupBadge + ')';
      }
      return tLine;
    }

    function buildSubtitleMd() {
      if (!hc.showSubtitle || !hc.subtitleText) return '';
      return '### ' + hc.subtitleText;
    }

    function buildMetadataMd() {
      var metaItemsMap = {};
      if (hc.showStudentName) {
        var sVal = opts.studentName || '___________________________';
        metaItemsMap['studentName'] = '**' + resolveHeaderLabel(test, 'studentName', { lang: lang }) + '** ' + sVal;
      }
      if (hc.showClass) {
        metaItemsMap['class'] = '**' + resolveHeaderLabel(test, 'class', { lang: lang }) + '** ' + (opts.className || test.className || '__________');
      }
      if (hc.showDate) {
        metaItemsMap['date'] = '**' + resolveHeaderLabel(test, 'date', { lang: lang }) + '** ' + (test.date || '__________');
      }
      if (hc.showTeacher) {
        metaItemsMap['teacher'] = '**' + resolveHeaderLabel(test, 'teacher', { lang: lang }) + '** ' + (test.teacher || '__________');
      }
      if (hc.showDuration) {
        var durStr = _tFmt('tcDurationMinutes', { min: (test.durationMinutes || 45) }, lang);
        metaItemsMap['duration'] = '**' + resolveHeaderLabel(test, 'duration', { lang: lang }) + '** ' + durStr;
      }
      if (hc.showTotalPoints) {
        var ptsStr = _tFmt('tcPointsOutOf', { total: totalPts }, lang);
        metaItemsMap['points'] = '**' + resolveHeaderLabel(test, 'points', { lang: lang }) + '** ' + ptsStr;
      }
      if (hc.showMaterials && test.materialsAllowed && test.materialsAllowed.length) {
        var matList = test.materialsAllowed.map(function (m) { return resolveMaterialText(m, lang); }).join(', ');
        metaItemsMap['materials'] = '**' + resolveHeaderLabel(test, 'materials', { lang: lang }) + '** ' + matList;
      }
      if (hc.showScope && test.scope) {
        metaItemsMap['scope'] = '**' + resolveHeaderLabel(test, 'scope', { lang: lang }) + '** ' + test.scope;
      }
      if (hc.showGradingScale && hc.gradingScaleStyle && (hc.gradingScaleStyle.displayMode === 'inline' || hc.gradingScaleStyle.displayMode === 'inline_meta')) {
        var scaleName = resolveScaleName(test, lang);
        metaItemsMap['gradingScale'] = '**' + resolveHeaderLabel(test, 'gradingScale', { lang: lang }) + '** ' + scaleName;
      }
      if (hc.showCompetences && hc.competencesStyle && hc.competencesStyle.displayMode === 'inline') {
        var cCount = (test.linkedCompetences && test.linkedCompetences.length) || (test.linkedCompetenceIds && test.linkedCompetenceIds.length) || 0;
        metaItemsMap['competences'] = '**' + resolveHeaderLabel(test, 'competences', { lang: lang }) + '** ' + _tFmt('tcAssessedCount', { count: cCount }, lang);
      }
      if (hc.showCriteria && hc.criteriaStyle && hc.criteriaStyle.displayMode === 'inline') {
        var crCount = (test.criteria && test.criteria.length) || (test.linkedCriteria && test.linkedCriteria.length) || 0;
        metaItemsMap['criteria'] = '**' + resolveHeaderLabel(test, 'criteria', { lang: lang }) + '** ' + _tFmt('tcRubricsCount', { count: crCount }, lang);
      }

      var metaOrder = (Array.isArray(hc.metaOrder) && hc.metaOrder.length)
        ? hc.metaOrder
        : ['studentName', 'class', 'date', 'teacher', 'duration', 'materials', 'scope', 'points', 'gradingScale', 'competences', 'criteria'];

      var orderedItems = [];
      metaOrder.forEach(function (k) {
        if (metaItemsMap[k]) orderedItems.push(metaItemsMap[k]);
      });

      if (!orderedItems.length) return '';

      var cols = (hc.layout === '3-columns') ? 3 : 2;
      var outLines = [];
      var headerRow = [];
      var sepRow = [];
      for (var c = 0; c < cols; c++) {
        headerRow.push(' ');
        sepRow.push('---');
      }
      outLines.push('| ' + headerRow.join(' | ') + ' |');
      outLines.push('| ' + sepRow.join(' | ') + ' |');

      for (var i = 0; i < orderedItems.length; i += cols) {
        var rowCells = [];
        for (var j = 0; j < cols; j++) {
          rowCells.push(orderedItems[i + j] || '');
        }
        outLines.push('| ' + rowCells.join(' | ') + ' |');
      }
      return outLines.join('\n');
    }

    function buildInstructionsMd() {
      if (!hc.showInstructions) return '';
      var instrText = resolveInstructionsText(test, { lang: lang });
      if (!instrText) return '';
      var instrTitle = resolveHeaderLabel(test, 'instructions', { lang: lang }) || _t('tcInstructionsGuidelinesTitle', 'Instructions & Guidelines:', lang);
      return '> **' + instrTitle + '**  \n> ' + instrText.replace(/\n/g, '\n> ');
    }

    var hasScaleSection = (test.exercises || []).some(function (e) { return e && e.type === 'section_grading_scale'; });
    var hasCompSection = (test.exercises || []).some(function (e) { return e && e.type === 'section_competences'; });
    var hasCritSection = (test.exercises || []).some(function (e) { return e && e.type === 'section_criteria'; });

    function buildGradingScaleMd() {
      if (!hc.showGradingScale || hasScaleSection) return '';
      var scSt = hc.gradingScaleStyle || {};
      var scMode = scSt.displayMode || 'table';
      if (scMode === 'inline' || scMode === 'inline_meta') return '';

      var showG = scSt.showGradeCol !== false;
      var showT = scSt.showThresholdCol !== false;
      var showP = scSt.showPointsCol !== false;
      var showN = scSt.showNotesCol !== false;
      if (!showG && !showT && !showP && !showN) { showG = true; showP = true; }

      var gLines = [];
      var scaleHeaderLabel = resolveHeaderLabel(test, 'gradingScale', { lang: lang });
      if (scMode === 'inline_grades') {
        var inlineStr = TestCreatorService.formatInlineGradesString(test, {
          totalPoints: totalPts,
          html: false,
          showGradeCol: showG,
          showThresholdCol: showT,
          showPointsCol: showP,
          showNotesCol: showN,
          lang: lang
        });
        gLines.push('**' + scaleHeaderLabel + '** ' + inlineStr);
      } else if (scMode === 'compact') {
        var tableData = TestCreatorService.calculateGradeConversionTable(test.scaleModel || test.scaleModelId, totalPts);
        gLines.push('### ' + scaleHeaderLabel.replace(/:$/, ''));
        var compItems = tableData.rows.map(function (r) {
          var p = [];
          if (showG) p.push('**' + r.grade + '**');
          if (showP) p.push(r.pointsStr);
          if (showT) p.push('(' + r.thresholdStr + ')');
          if (showN && r.desc) p.push('[' + r.desc + ']');
          return p.join(' · ');
        });
        gLines.push(compItems.join('  \n'));
      } else {
        var tableData = TestCreatorService.calculateGradeConversionTable(test.scaleModel || test.scaleModelId, totalPts);
        gLines.push('### ' + scaleHeaderLabel.replace(/:$/, ''));
        var ths = [];
        if (showG) ths.push(_t('tcColGradeMark', 'Grade / Mark', lang));
        if (showT) ths.push(_t('tcColThreshold', 'Threshold', lang));
        if (showP) ths.push(_t('tcColRequiredPoints', 'Required Points', lang));
        if (showN) ths.push(_t('tcColAssessmentNotes', 'Assessment', lang));
        gLines.push('| ' + ths.join(' | ') + ' |');
        gLines.push('|' + ths.map(function () { return '---'; }).join('|') + '|');
        tableData.rows.forEach(function (r) {
          var tds = [];
          if (showG) tds.push('**' + r.grade + '**');
          if (showT) tds.push(r.thresholdStr);
          if (showP) tds.push('**' + r.pointsStr + '**');
          if (showN) tds.push(r.desc || '');
          gLines.push('| ' + tds.join(' | ') + ' |');
        });
      }
      return gLines.join('\n');
    }

    function buildCompetencesMd() {
      if (!hc.showCompetences || hasCompSection) return '';
      if (hc.competencesStyle && hc.competencesStyle.displayMode === 'inline') return '';
      var rawComps = (Array.isArray(test.linkedCompetences) && test.linkedCompetences.length)
        ? test.linkedCompetences
        : (Array.isArray(test.linkedCompetenceIds) ? test.linkedCompetenceIds : []);
      if (!rawComps.length) return '';

      var compHeaderLabel = resolveHeaderLabel(test, 'competences', { lang: lang }).replace(/:$/, '');
      var cLines = [];
      cLines.push('### ' + compHeaderLabel);
      cLines.push('| ' + _t('tcColCompRef', 'Code / Ref', lang) + ' | ' + _t('tcColCompObjectiveFull', 'Competence & Curriculum Objective', lang) + ' | ' + _t('tcColCompDescCriteria', 'Descriptors & Performance Criteria', lang) + ' |');
      cLines.push('|---|---|---|');
      var sortedComps = rawComps.map(function (c) {
        var cCode = (c && (c.code || c.id)) || String(c || '');
        var cTitle = (c && (c.title || c.name)) || cCode;
        var cDesc = (c && (c.description || c.descriptors || c.desc)) || '';
        return { code: cCode, title: cTitle, description: cDesc };
      }).sort(function (a, b) {
        return (a.code || a.title).localeCompare(b.code || b.title, undefined, { numeric: true, sensitivity: 'base' });
      });
      sortedComps.forEach(function (c) {
        cLines.push('| **' + c.code + '** | ' + c.title + ' | ' + c.description + ' |');
      });
      return cLines.join('\n');
    }

    function formatCritMarkdownDesc(crit) {
      if (!crit) return '';
      var parts = [];
      if (crit.description || crit.desc) parts.push(String(crit.description || crit.desc).trim());
      if (crit.comments && typeof crit.comments === 'object') {
        var cKeys = Object.keys(crit.comments).sort(function (a, b) { return parseFloat(b) - parseFloat(a); });
        var cStrs = [];
        cKeys.forEach(function (k) {
          if (crit.comments[k] && String(crit.comments[k]).trim()) {
            cStrs.push('**[' + k + ']** ' + String(crit.comments[k]).trim().replace(/\|/g, '/'));
          }
        });
        if (cStrs.length) parts.push(cStrs.join(' ; '));
      }
      if (!parts.length && crit.domain) parts.push(String(crit.domain).trim());
      return parts.join(' — ');
    }

    function buildCriteriaMd() {
      if (!hc.showCriteria || hasCritSection) return '';
      if (hc.criteriaStyle && hc.criteriaStyle.displayMode === 'inline') return '';
      var rawCrits = (Array.isArray(test.criteria) && test.criteria.length)
        ? test.criteria
        : ((Array.isArray(test.linkedCriteria) && test.linkedCriteria.length) ? test.linkedCriteria : []);
      if (!rawCrits.length) return '';

      var critHeaderLabel = resolveHeaderLabel(test, 'criteria', { lang: lang }).replace(/:$/, '');
      var crLines = [];
      crLines.push('### ' + critHeaderLabel);
      crLines.push('| ' + _t('tcColCritNameFull', 'Evaluation Criterion', lang) + ' | ' + _t('tcColCritDescFull', 'Performance Descriptors & Marking Notes', lang) + ' | ' + _t('tcColMax', 'Max Points', lang) + ' | ' + _t('tcColScore', 'Score', lang) + ' | ' + _t('tcColComments', 'Comments', lang) + ' |');
      crLines.push('|---|---|---|---|---|');
      rawCrits.forEach(function (crit) {
        var crTitle = crit.title || crit.name || _t('tcCriterionFallback', 'Criterion', lang);
        var crDesc = formatCritMarkdownDesc(crit);
        var crMax = crit.maxPoints || 6;
        crLines.push('| **' + crTitle + '** | ' + crDesc + ' | /' + crMax + ' | | |');
      });
      return crLines.join('\n');
    }

    // Dynamic Section Ordering matching renderHeaderHtml
    var sectionOrder = (Array.isArray(hc.sectionOrder) && hc.sectionOrder.length)
      ? hc.sectionOrder.slice()
      : ['title', 'subtitle', 'metadata', 'instructions', 'gradingScale', 'competences', 'criteria'];

    if (hc.showCompetences && sectionOrder.indexOf('competences') === -1) {
      sectionOrder.push('competences');
    }
    if (hc.showCriteria && sectionOrder.indexOf('criteria') === -1) {
      sectionOrder.push('criteria');
    }

    sectionOrder.forEach(function (secKey) {
      var sMd = '';
      if (secKey === 'title') sMd = buildTitleMd();
      else if (secKey === 'subtitle') sMd = buildSubtitleMd();
      else if (secKey === 'metadata') sMd = buildMetadataMd();
      else if (secKey === 'instructions') sMd = buildInstructionsMd();
      else if (secKey === 'gradingScale') sMd = buildGradingScaleMd();
      else if (secKey === 'competences') sMd = buildCompetencesMd();
      else if (secKey === 'criteria') sMd = buildCriteriaMd();
      if (sMd) {
        md.push(sMd);
        md.push('');
      }
    });

    md.push('---');
    md.push('');

    function buildWritingLinesHtml(cfg) {
      var lc = cfg || {};
      var count = parseInt(lc.lineCount, 10);
      if (isNaN(count) || count < 1) count = 6;
      var style = (lc.lineStyle === 'dashed' || lc.lineStyle === 'dotted') ? lc.lineStyle : 'solid';
      var spacing = lc.lineSpacing || 'standard';
      var marginTopPt = lc.lineHeight
        ? (parseFloat(lc.lineHeight) * (String(lc.lineHeight).indexOf('pt') !== -1 ? 1 : 0.75))
        : (spacing === 'compact' ? 14 : (spacing === 'wide' ? 28 : 20));
      if (isNaN(marginTopPt) || marginTopPt < 8) marginTopPt = 20;
      var numbered = lc.numberedLines === true;
      var color = lc.lineColor || '#94a3b8';
      var linesHtml = [];
      for (var li = 0; li < count; li++) {
        var lbl = numbered ? '<span style="color:#64748b;font-size:8.5pt;">' + (li + 1) + '.</span> ' : '&nbsp;';
        linesHtml.push('<p style="border-bottom: 0.75pt ' + style + ' ' + color + '; margin-top: ' + marginTopPt.toFixed(1) + 'pt; margin-bottom: 2pt;">' + lbl + '</p>');
      }
      return linesHtml.join('\n');
    }

    function pushExLineBlocksMd(ex, pos) {
      if (!ex || !Array.isArray(ex.lineBlocks) || !ex.lineBlocks.length) return;
      ex.lineBlocks.forEach(function (lb) {
        if (!lb || (lb.position || 'after') !== pos) return;
        md.push(buildWritingLinesHtml(lb));
        md.push('');
      });
    }

    var exCounter = 1;
    (test.exercises || []).forEach(function (ex, idx) {
      var isSection = (ex.type === 'section_competences' || ex.type === 'section_criteria' || ex.type === 'section_grading_scale' || ex.type === 'section_header' || ex.type === 'section_custom' || ex.type === 'custom_block' || ex.type === 'section_lines' || ex.type === 'section_checklist' || ex.type === 'section_pdf');
      var exOpts = TestCreatorService.ensureExerciseOptions(ex);

      if (!isSection) {
        var num = exCounter++;
        var exTitle = ex.title || _t('tcExerciseFallbackTitle', 'Question', lang);
        md.push('## ' + _t('tcExercisePrefix', 'Exercise', lang) + ' ' + num + ': ' + exTitle + ' (' + (ex.points || 0) + ' ' + _t('tcPtsUnit', 'pts', lang) + ')');
        if (ex.instructions) md.push('*' + ex.instructions + '*\n');
      }

      pushExLineBlocksMd(ex, 'before');

      switch (ex.type) {
        case 'section_header':
          break;
        case 'section_competences':
          var secComps = (Array.isArray(test.linkedCompetences) && test.linkedCompetences.length)
            ? test.linkedCompetences
            : (Array.isArray(test.linkedCompetenceIds) ? test.linkedCompetenceIds : []);
          var compSectionTitle = ex.title || resolveHeaderLabel(test, 'competences', { lang: lang }).replace(/:$/, '');
          md.push('### ' + compSectionTitle);
          if (secComps.length) {
            md.push('| ' + _t('tcColCompRef', 'Code / Ref', lang) + ' | ' + _t('tcColCompObjectiveFull', 'Competence & Curriculum Objective', lang) + ' | ' + _t('tcColCompDescCriteria', 'Descriptors & Performance Criteria', lang) + ' |');
            md.push('|---|---|---|');
            var sortedSecComps = secComps.map(function (c) {
              var cCode = (c && (c.code || c.id)) || String(c || '');
              var cTitle = (c && (c.title || c.name)) || cCode;
              var cDesc = (c && (c.description || c.descriptors || c.desc)) || '';
              return { code: cCode, title: cTitle, description: cDesc };
            }).sort(function (a, b) {
              return (a.code || a.title).localeCompare(b.code || b.title, undefined, { numeric: true, sensitivity: 'base' });
            });
            sortedSecComps.forEach(function (c) {
              md.push('| **' + c.code + '** | ' + c.title + ' | ' + c.description + ' |');
            });
          } else {
            md.push(_t('tcNoCompetencesLinked', '*No competences linked to test.*', lang));
          }
          md.push('');
          break;

        case 'section_criteria':
          var blockSecCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
            ? ex.criteria
            : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : ((Array.isArray(ex.linkedCriteria) && ex.linkedCriteria.length) ? ex.linkedCriteria : []));
          var secCrits = blockSecCrits.length
            ? blockSecCrits
            : ((Array.isArray(test.criteria) && test.criteria.length) ? test.criteria : ((Array.isArray(test.linkedCriteria) && test.linkedCriteria.length) ? test.linkedCriteria : []));
          var critSectionTitle = (ex.options && ex.options.rubricTitle) || ex.title || resolveHeaderLabel(test, 'criteria', { lang: lang }).replace(/:$/, '');
          md.push('### ' + critSectionTitle);
          if (ex.instructions) md.push('*' + ex.instructions + '*\n');
          if (secCrits.length) {
            md.push('| ' + _t('tcColCritNameFull', 'Evaluation Criterion', lang) + ' | ' + _t('tcColCritDescFull', 'Performance Descriptors & Marking Notes', lang) + ' | ' + _t('tcColMax', 'Max Points', lang) + ' | ' + _t('tcColScore', 'Score', lang) + ' | ' + _t('tcColComments', 'Comments', lang) + ' |');
            md.push('|---|---|---|---|---|');
            secCrits.forEach(function (crit) {
              var crTitle = crit.title || crit.name || _t('tcCriterionFallback', 'Criterion', lang);
              var crDesc = formatCritMarkdownDesc(crit);
              var crMax = crit.maxPoints || 6;
              md.push('| **' + crTitle + '** | ' + crDesc + ' | /' + crMax + ' | | |');
            });
          } else {
            md.push(_t('tcNoCriteriaLinked', '*No criteria linked to test.*', lang));
          }
          md.push('');
          break;

        case 'section_grading_scale':
          var tableData = TestCreatorService.calculateGradeConversionTable(test.scaleModel || test.scaleModelId, totalPts);
          var sOpts = ex.options || {};
          var sMode = sOpts.displayMode || 'table';
          var showG = sOpts.showGradeCol !== false;
          var showT = sOpts.showThresholdCol !== false;
          var showP = sOpts.showPointsCol !== false;
          var showN = sOpts.showNotesCol !== false;
          if (!showG && !showT && !showP && !showN) { showG = true; showP = true; }

          var scaleSectionTitle = sOpts.scaleTitle || ex.title || resolveHeaderLabel(test, 'gradingScale', { lang: lang }).replace(/:$/, '');
          md.push('### ' + scaleSectionTitle);
          if (sMode === 'inline' || sMode === 'inline_grades') {
            var items = TestCreatorService.buildInlineGradeItems(tableData, totalPts, false, {
              showGradeCol: showG,
              showThresholdCol: showT,
              showPointsCol: showP,
              showNotesCol: showN,
              lang: lang
            });
            md.push(items.join(' · '));
          } else if (sMode === 'compact') {
            var compItems = tableData.rows.map(function (r) {
              var p = [];
              if (showG) p.push('**' + r.grade + '**');
              if (showP) p.push(r.pointsStr);
              if (showT) p.push('(' + r.thresholdStr + ')');
              if (showN && r.desc) p.push('[' + r.desc + ']');
              return p.join(' · ');
            });
            md.push(compItems.join('  \n'));
          } else {
            var ths = [];
            if (showG) ths.push(_t('tcColGradeMark', 'Grade / Mark', lang));
            if (showT) ths.push(_t('tcColThreshold', 'Threshold', lang));
            if (showP) ths.push(_t('tcColRequiredPoints', 'Required Points', lang));
            if (showN) ths.push(_t('tcColAssessmentNotes', 'Assessment', lang));
            md.push('| ' + ths.join(' | ') + ' |');
            md.push('|' + ths.map(function () { return '---'; }).join('|') + '|');
            tableData.rows.forEach(function (r) {
              var tds = [];
              if (showG) tds.push('**' + r.grade + '**');
              if (showT) tds.push(r.thresholdStr);
              if (showP) tds.push('**' + r.pointsStr + '**');
              if (showN) tds.push(r.desc || '');
              md.push('| ' + tds.join(' | ') + ' |');
            });
          }
          md.push('');
          break;

        case 'section_custom':
        case 'custom_block':
          if (ex.options && ex.options.showTitle !== false && ex.title) {
            var ptsStr = (ex.points && Number(ex.points) > 0) ? ' (' + ex.points + ' ' + _t('tcPtsUnit', 'pts', lang) + ')' : '';
            md.push('### ' + ex.title + ptsStr);
          }
          if (ex.instructions) {
            md.push('*' + ex.instructions + '*\n');
          }
          var rawContent = (ex.content && (ex.content.html || ex.content.text)) || '';
          md.push(rawContent);
          md.push('');
          break;

        case 'section_lines':
          var slc = ex.content || {};
          var slShowTitle = (!ex.options || ex.options.showTitle !== false) && !!(ex.title && String(ex.title).trim());
          var slShowInstr = (!ex.options || ex.options.showInstructions !== false) && !!(ex.instructions && String(ex.instructions).trim());
          if (slShowTitle) md.push('### ' + ex.title);
          if (slShowInstr) md.push('*' + ex.instructions + '*\n');
          md.push(buildWritingLinesHtml(slc));
          md.push('');
          break;

        case 'section_checklist':
          if (ex.title) md.push('### ' + ex.title);
          if (ex.instructions) md.push('*' + ex.instructions + '*\n');
          var mdClItems = (ex.content && Array.isArray(ex.content.items)) ? ex.content.items : [];
          mdClItems.forEach(function (ci) {
            md.push('- [ ] ' + ci);
          });
          md.push('');
          break;

        case 'section_pdf':
          if (ex.options && ex.options.showTitle !== false && ex.title) {
            md.push('### ' + ex.title);
          }
          if (ex.instructions) {
            md.push('*' + ex.instructions + '*\n');
          }
          var pdfDocName = (ex.content && ex.content.pdfName) || (_t('tcPdfDocumentLabel', 'PDF Document', lang) + '.pdf');
          var docPages = (ex.content && ex.content.selectedPageNumbers) || [];
          md.push('> **[' + _t('tcPdfDocumentLabel', 'PDF Document', lang) + ': ' + pdfDocName + ' (' + _t('tcPagesLabel', 'Pages', lang) + ': ' + (docPages.join(', ') || _t('tcAllLabel', 'All', lang)) + ')]**\n');
          md.push('');
          break;

        case 'cloze':
          TestCreatorService.normalizeExerciseItems(ex);
          var cItems = (ex.content && ex.content.items) || [];
          if (ex.content && ex.content.showWordBank) {
            var allBlanks = [];
            cItems.forEach(function (it) {
              allBlanks = allBlanks.concat(TestCreatorService.extractClozeBlanks(it.text));
            });
            if (exOpts.wordBankDistractors) {
              var dists = String(exOpts.wordBankDistractors).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
              allBlanks = allBlanks.concat(dists);
            }
            var chips = (exOpts.wordBankOrder === 'alphabetical')
              ? allBlanks.slice().sort(function (a, b) { return a.localeCompare(b); })
              : shuffleArray(allBlanks);
            if (chips.length) {
              md.push('> **' + _t('tcWordBankLabel', 'Word Bank:', lang) + '** ' + chips.join(' | '));
              md.push('');
            }
          }
          cItems.forEach(function (it, itIdx) {
            var prefix = cItems.length > 1 ? (itIdx + 1) + '. ' : '';
            var txt = it.text || '';
            if (isTeacherKey) {
              md.push(prefix + txt.replace(/\[([^\]]+)\]/g, '**[$1]**'));
            } else {
              md.push(prefix + txt.replace(/\[([^\]]+)\]/g, '_______'));
            }
            md.push('');
          });
          break;

        case 'mcq':
          var qs = (ex.content && ex.content.questions) || [];
          qs.forEach(function (q, qIdx) {
            var promptText = q.prompt || _t('tcMcqChoosePrompt', 'Choose the correct answer:', lang);
            var qPtUnit = ((q.points || 1) === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
            md.push('**' + (qIdx + 1) + '. ' + promptText + '** (' + (q.points || 1) + ' ' + qPtUnit + ')');
            (q.options || []).forEach(function (opt, oIdx) {
              var isCorrect = (q.correctIndices || []).indexOf(oIdx) !== -1;
              if (isTeacherKey && isCorrect) {
                md.push('- [x] **' + opt + '** *' + _t('tcMcqCorrectLabel', '(Correct)', lang) + '*');
              } else {
                md.push('- [ ] ' + opt);
              }
            });
            md.push('');
          });
          break;

        case 'open_question':
          TestCreatorService.normalizeExerciseItems(ex);
          var oItems = (ex.content && ex.content.items) || [];
          oItems.forEach(function (it, itIdx) {
            var guidance = it.lengthGuidance || exOpts.lengthGuidance;
            var gStr = guidance ? ' *(' + guidance + ')*' : '';
            var ptUnit = ((it.points || 1) === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
            md.push('**' + (itIdx + 1) + '. ' + (it.prompt || _t('tcExerciseFallbackTitle', 'Question', lang)) + '**' + gStr + ' (' + (it.points || 1) + ' ' + ptUnit + ')');
            var starter = it.answerPrefix || exOpts.answerPrefix;
            if (starter) {
              md.push('> *' + _t('tcStarterLabel', 'Starter:', lang) + ' ' + starter + '*');
            }
            if (isTeacherKey && it.sampleAnswer) {
              md.push('> *' + _t('tcSampleAnswerLabel', 'Sample Answer:', lang) + '* ' + it.sampleAnswer);
            } else if (!isTeacherKey) {
              var qLines = it.lines || exOpts.lines || 3;
              md.push(buildWritingLinesHtml({ lineCount: qLines, lineStyle: 'solid', lineSpacing: 'standard' }));
            }
            md.push('');
          });
          break;

        case 'composition':
          TestCreatorService.normalizeExerciseItems(ex);
          var compItems = (ex.content && ex.content.items) || [];
          if (exOpts.showGenreBadge !== false && exOpts.textGenre) {
            md.push('*' + _t('tcFormatGenreLabel', 'Format / Genre:', lang) + ' ' + exOpts.textGenre + '*\n');
          }
          if (exOpts.showPrompts !== false) {
            var taskPrefix = _t('tcTaskPrefix', 'Task', lang);
            compItems.forEach(function (it, itIdx) {
              var label = compItems.length > 1 ? (it.label || (taskPrefix + ' ' + (itIdx + 1))) + ': ' : '';
              md.push((label ? ('**' + label + '** ') : '') + (it.prompt || ''));
              md.push('');
            });
          }
          if (!isTeacherKey) {
            var compLines = exOpts.lines || 12;
            md.push(buildWritingLinesHtml({ lineCount: compLines, lineStyle: 'solid', lineSpacing: 'standard' }));
            md.push('');
          }
          if (exOpts.showDraftBox) {
            var draftWorkTitle = exOpts.draftTitle || _t('tcDraftWorkTitle', 'Draft & Rough Work (Not graded)', lang);
            md.push('> **' + draftWorkTitle + '**');
            if (exOpts.draftNote) md.push('> *' + exOpts.draftNote + '*');
            md.push('');
          }
          if (exOpts.showChecklist) {
            var checklistTitle = exOpts.checklistTitle || _t('tcProofreadingChecklistTitle', 'Student Proofreading Checklist:', lang);
            md.push('**' + checklistTitle + '**');
            var cItems = (Array.isArray(exOpts.checklistItems) && exOpts.checklistItems.length)
              ? exOpts.checklistItems
              : [
                  _t('tcChecklistStructure', 'Structure & Paragraphs', lang),
                  _t('tcChecklistSpelling', 'Spelling & Verb Tenses', lang),
                  _t('tcChecklistPunctuation', 'Punctuation & Capitalization', lang),
                  _t('tcChecklistWordCount', 'Word Count Verified', lang)
                ];
            cItems.forEach(function (ci) {
              md.push('- [ ] ' + ci);
            });
            md.push('');
          }
          var compCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
            ? ex.criteria
            : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
          if (exOpts.showRubric !== false && compCrits.length) {
            var rubricTitle = exOpts.rubricTitle || _t('tcCriterionFallback', 'Criteria', lang);
            md.push('| ' + rubricTitle + ' | ' + _t('tcColMax', 'Max Points', lang) + ' | ' + _t('tcColScore', 'Score', lang) + ' |');
            md.push('|---|---|---|');
            compCrits.forEach(function (r) {
              md.push('| ' + (r.title || r.name || _t('tcCriterionFallback', 'Criterion', lang)) + ' | /' + (r.maxPoints || 0) + ' | |');
            });
            md.push('');
          }
          break;

        case 'picture_description':
          TestCreatorService.normalizeExerciseItems(ex);
          var pItems = (ex.content && ex.content.items) || [];
          if (exOpts.targetVocab) {
            var vChips = String(exOpts.targetVocab).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
            if (vChips.length) {
              md.push('> **' + _t('tcTargetVocabLabel', 'Target Vocabulary:', lang) + '** ' + vChips.join(', '));
              md.push('');
            }
          }
          var picWord = _t('tcPictureWord', 'Picture', lang);
          pItems.forEach(function (it, itIdx) {
            md.push('**' + picWord + ' ' + (itIdx + 1) + ':** ' + (it.prompt || ''));
            if (it.imagePath) {
              md.push('![' + (it.imageCaption || it.prompt || (picWord + ' ' + (itIdx + 1))) + '](' + it.imagePath + ')\n');
            }
            if (it.imageCaption) md.push('*' + it.imageCaption + '*');
            if (isTeacherKey && it.modelAnswer) {
              md.push('> *' + _t('tcSampleAnswerLabel', 'Sample Answer:', lang) + '* ' + it.modelAnswer);
            } else if (!isTeacherKey) {
              var pLines = it.lines || exOpts.lines || 4;
              md.push(buildWritingLinesHtml({ lineCount: pLines, lineStyle: 'solid', lineSpacing: 'standard' }));
            }
            md.push('');
          });
          break;

        case 'matching':
          var pairs = (ex.content && ex.content.pairs) || [];
          var lefts = pairs.map(function (pr) { return pr.left; });
          var rights = pairs.map(function (pr) { return pr.right; });
          if (exOpts.distractors) {
            var distArr = String(exOpts.distractors).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
            rights = rights.concat(distArr);
          }
          var shuffledRights = shuffleArray(rights);
          var colA = exOpts.colALabel || _t('tcColumnALabel', 'Column A', lang);
          var colB = exOpts.colBLabel || _t('tcColumnBLabel', 'Column B', lang);
          var keyCol = isTeacherKey ? (' | ' + _t('tcMatchingKey', 'Key', lang)) : '';
          md.push('| ' + colA + ' | ' + colB + keyCol + ' |');
          md.push('|---|---|' + (isTeacherKey ? '---|' : ''));
          var maxLen = Math.max(lefts.length, shuffledRights.length);
          for (var mIdx = 0; mIdx < maxLen; mIdx++) {
            var lText = mIdx < lefts.length ? ((mIdx + 1) + '. ' + lefts[mIdx]) : '';
            var rText = mIdx < shuffledRights.length ? (String.fromCharCode(65 + mIdx) + '. ' + shuffledRights[mIdx]) : '';
            var keyText = '';
            if (isTeacherKey && mIdx < lefts.length) {
              var cR = pairs[mIdx].right;
              var lI = shuffledRights.indexOf(cR);
              keyText = lI !== -1 ? String.fromCharCode(65 + lI) : '';
            }
            md.push('| ' + lText + ' | ' + rText + (isTeacherKey ? ' | ' + keyText : '') + ' |');
          }
          md.push('');
          break;

        case 'transformation':
        case 'sentence_transformation':
          var transItems = (ex.content && ex.content.items) || [];
          if ((!transItems || !transItems.length) && ex.content && (ex.content.leadIn || ex.content.original)) {
            transItems = [{
              original: ex.content.leadIn || ex.content.original || '',
              keyword: ex.content.keyword || 'REWRITE',
              targetPrefix: ex.content.startOfSentence || ex.content.targetPrefix || '',
              targetSuffix: ex.content.targetSuffix || '',
              solution: ex.expectedAnswer || ex.content.solution || ''
            }];
          }
          if (exOpts.wordConstraint) {
            md.push('*' + exOpts.wordConstraint + '*\n');
          }
          if (exOpts.allowContractionsNote) {
            md.push('*' + _t('tcContractionsNote', '*(Contractions count as two words)*', lang) + '*\n');
          }
          transItems.forEach(function (item, itIdx) {
            md.push('**' + (itIdx + 1) + '. ' + (item.original || '') + '**');
            if (item.keyword) {
              md.push('> **[' + item.keyword + ']**');
            }
            if (isTeacherKey && item.solution) {
              md.push('> ' + (item.targetPrefix || '') + ' **' + item.solution + '** ' + (item.targetSuffix || ''));
            } else {
              md.push('> ' + (item.targetPrefix || '') + ' ________________________ ' + (item.targetSuffix || ''));
            }
            md.push('');
          });
          break;

        case 'translation':
          var trItems = (ex.content && ex.content.items) || [];
          if (exOpts.direction) {
            md.push('*' + _t('tcDirectionLabel', 'Direction:', lang) + ' ' + exOpts.direction + '*\n');
          }
          trItems.forEach(function (item, itIdx) {
            md.push('**' + (itIdx + 1) + '. ' + (item.sourceText || '') + '**');
            if (exOpts.showHints && item.hint) {
              md.push('> *' + _t('tcHintPrefix', 'Hint:', lang) + ' ' + item.hint + '*');
            }
            if (isTeacherKey && item.modelTranslation) {
              md.push('> *' + _t('tcTranslationLabel', 'Translation:', lang) + '* ' + item.modelTranslation);
            } else if (!isTeacherKey) {
              var trLines = item.lines || exOpts.lines || 2;
              md.push(buildWritingLinesHtml({ lineCount: trLines, lineStyle: 'solid', lineSpacing: 'standard' }));
            }
            md.push('');
          });
          break;

        case 'table_completion':
          var headers = (ex.content && ex.content.headers) || [];
          var rows = (ex.content && ex.content.rows) || [];
          if (headers.length) {
            md.push('| ' + headers.join(' | ') + ' |');
            md.push('|' + headers.map(function () { return '---'; }).join('|') + '|');
          }
          rows.forEach(function (r) {
            var rowVals = (r || []).map(function (cell) {
              if (cell && cell.isBlank) {
                return isTeacherKey ? ('**' + (cell.text || '') + '**') : '_______';
              }
              return (cell && cell.text) ? cell.text : '';
            });
            md.push('| ' + rowVals.join(' | ') + ' |');
          });
          md.push('');
          break;

        case 'odd_one_out':
          var oddItems = (ex.content && ex.content.items) || [];
          var intruderParenthesis = _t('tcIntruderParenthesis', '(Intruder)', lang);
          oddItems.forEach(function (item, itIdx) {
            var renderedWords = (item.words || []).map(function (w) {
              var isIntruder = (item.intruder || '').trim().toLowerCase() === w.trim().toLowerCase();
              if (isTeacherKey && isIntruder) {
                return '**[' + w + ']** *' + intruderParenthesis + '*';
              }
              return w;
            });
            md.push('**' + (itIdx + 1) + '.** ' + renderedWords.join('  |  '));
            if (isTeacherKey && item.justificationKey) {
              md.push('> *' + _t('tcJustificationLabel', 'Justification:', lang) + '* ' + item.justificationKey);
            }
            md.push('');
          });
          break;

        case 'reading_comprehension':
          var rcTitle = (ex.content && ex.content.passageTitle) || '';
          var rcPassage = (ex.content && ex.content.passageText) || '';
          var subQuestions = (ex.content && ex.content.subQuestions) || [];
          if (rcTitle) {
            md.push('### ' + rcTitle);
            md.push('');
          }
          if (rcPassage) {
            var pLines = rcPassage.split('\n');
            pLines.forEach(function (ln) {
              md.push('> ' + ln);
            });
            md.push('');
          }
          if (exOpts.vocabularyFootnotes) {
            md.push('*' + _t('tcGlossaryLabel', 'Glossary:', lang) + ' ' + exOpts.vocabularyFootnotes + '*\n');
          }
          subQuestions.forEach(function (sq, sIdx) {
            var sqPts = sq.points || 1;
            var sqPtUnit = (sqPts === 1 ? _t('tcPtUnit', 'pt', lang) : _t('tcPtsUnit', 'pts', lang));
            var sqGuidance = sq.lengthGuidance ? ' *(' + sq.lengthGuidance + ')*' : '';
            md.push('**' + (sIdx + 1) + '. ' + (sq.prompt || '') + '**' + sqGuidance + ' (' + sqPts + ' ' + sqPtUnit + ')');
            if (sq.answerPrefix) {
              md.push('> *' + _t('tcStarterLabel', 'Starter:', lang) + ' ' + sq.answerPrefix + '*');
            }
            if (sq.answerType === 'true_false_justify') {
              var trueLabel = _t('tcTrueLabel', 'True', lang);
              var falseLabel = _t('tcFalseLabel', 'False', lang);
              var keyLabel = _t('tcMatchingKey', 'Key', lang);
              if (isTeacherKey && sq.solution) {
                md.push('- [ ] ' + trueLabel + ' / [ ] ' + falseLabel + ' — *' + keyLabel + ': ' + sq.solution + '*');
              } else {
                md.push('- [ ] ' + trueLabel + '    - [ ] ' + falseLabel);
                md.push('> *' + _t('tcQuoteLinePrompt', 'Quote line from text to justify:', lang) + '* ________________________');
              }
            } else {
              if (isTeacherKey && sq.solution) {
                md.push('> *' + _t('tcAnswerLabel', 'Answer:', lang) + '* ' + sq.solution);
              } else if (!isTeacherKey) {
                var rcLines = sq.lines || 2;
                md.push(buildWritingLinesHtml({ lineCount: rcLines, lineStyle: 'solid', lineSpacing: 'standard' }));
              }
            }
            md.push('');
          });
          break;

        default:
          if (ex.content && ex.content.prompt) md.push(ex.content.prompt);
          break;
      }

      if (ex.type !== 'composition' && !isSection) {
        var exCrits = (Array.isArray(ex.criteria) && ex.criteria.length)
          ? ex.criteria
          : ((Array.isArray(ex.markingRubric) && ex.markingRubric.length) ? ex.markingRubric : []);
        if (exOpts.showRubric !== false && exCrits.length) {
          var rubricTitle = exOpts.rubricTitle || _t('tcCriterionFallback', 'Criteria', lang);
          md.push('| ' + rubricTitle + ' | ' + _t('tcColMax', 'Max Points', lang) + ' | ' + _t('tcColScore', 'Score', lang) + ' |');
          md.push('|---|---|---|');
          exCrits.forEach(function (r) {
            md.push('| ' + (r.title || r.name || _t('tcCriterionFallback', 'Criterion', lang)) + ' | /' + (r.maxPoints || 0) + ' | |');
          });
          md.push('');
        }
      }

      pushExLineBlocksMd(ex, 'after');

      md.push('');
      md.push('---');
      md.push('');
    });

    return md.join('\n');
  };

  TestCreatorService.exportToDocxHtml = function (test, options) {
    var opts = options || {};
    var inner = opts.rawHtml || TestCreatorService.exportToHtml(test, opts);
    var tokens = TestCreatorService.resolveActiveStyleTokens(test, opts.stylesheetTheme);
    var margins = tokens.margins || { top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' };
    var factor = margins.unit === 'cm' ? 28.3465 : (margins.unit === 'in' ? 72 : 2.83465);
    var mTopPt = Math.round((Number(margins.top) || 15) * factor);
    var mRightPt = Math.round((Number(margins.right) || 15) * factor);
    var mBottomPt = Math.round((Number(margins.bottom) || 15) * factor);
    var mLeftPt = Math.round((Number(margins.left) || 15) * factor);

    var wordHeader = [
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:v="urn:schemas-microsoft-com:vml" xmlns="http://www.w3.org/TR/REC-html40">',
      '<head><meta charset="utf-8"><title>' + escapeHtml(test.title || 'Exam') + '</title>',
      '<!--[if gte mso 9]>',
      '<xml>',
      ' <w:WordDocument>',
      '  <w:View>Print</w:View>',
      '  <w:Zoom>100</w:Zoom>',
      '  <w:DoNotOptimizeForBrowser/>',
      ' </w:WordDocument>',
      '</xml>',
      '<![endif]-->',
      '<style>',
      '@page Section1 {',
      '  size: 595.3pt 841.9pt;',
      '  margin: ' + mTopPt + 'pt ' + mRightPt + 'pt ' + mBottomPt + 'pt ' + mLeftPt + 'pt;',
      '  mso-header-margin: 35.4pt;',
      '  mso-footer-margin: 35.4pt;',
      '  mso-paper-source: 0;',
      '}',
      'div.Section1 { page: Section1; }',
      '@page SectionLandscape {',
      '  size: 841.9pt 595.3pt;',
      '  mso-page-orientation: landscape;',
      '  margin: ' + mTopPt + 'pt ' + mRightPt + 'pt ' + mBottomPt + 'pt ' + mLeftPt + 'pt;',
      '  mso-header-margin: 35.4pt;',
      '  mso-footer-margin: 35.4pt;',
      '}',
      'div.SectionLandscape { page: SectionLandscape; }',
      'body { font-family: ' + tokens.fontFamily + '; font-size: ' + tokens.fontSize + '; line-height: ' + tokens.lineHeight + '; color: ' + tokens.textColor + '; background-color: #ffffff; }',
      'table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }',
      '.exercise-card { border: ' + tokens.borderWidth + ' solid ' + tokens.borderColor + ' !important; background-color: ' + tokens.bgSurface + ' !important; margin-bottom: 14pt !important; padding: ' + tokens.padding + ' !important; page-break-inside: auto; }',
      '.exercise-subitem-card { border: 1pt solid #cbd5e1 !important; background-color: #f8fafc !important; margin-bottom: 8pt !important; padding: 6pt 10pt !important; }',
      '.exercise-header-table { width: 100%; border-collapse: collapse; margin-bottom: 8pt; }',
      '.points-badge-cell { text-align: right; vertical-align: top; width: 90pt; }',
      '.points-badge-mso { display: inline-block; background-color: ' + tokens.accentAmber + '; border: 1.5pt solid #333333; color: #111111; font-weight: bold; font-size: 9pt; padding: 2pt 6pt; }',
      'table.writing-lines-table { width: 100%; border-collapse: collapse; margin-top: 3pt; margin-bottom: 3pt; }',
      'td.writing-line-cell { border-bottom: 1pt solid #94a3b8; height: 24pt; font-size: 1pt; line-height: 1pt; }',
      'td.writing-line-cell.dotted { border-bottom: 1pt dotted #94a3b8; }',
      'td.writing-line-cell.dashed { border-bottom: 1pt dashed #94a3b8; }',
      'td.writing-num-cell { width: 24pt; vertical-align: bottom; padding-bottom: 2pt; font-size: 8.5pt; color: #64748b; text-align: right; padding-right: 6pt; border: none; }',
      'th { background-color: ' + tokens.tableThBg + ' !important; border: 1pt solid ' + tokens.borderColor + ' !important; font-weight: bold; padding: 4pt 6pt; }',
      'td { border: 1pt solid #cbd5e1; padding: 4pt 6pt; }',
      '</style>'
    ].join('\n');

    // Replace :root CSS variables with concrete resolved tokens
    inner = inner.replace(/var\(--exp-([a-zA-Z0-9_-]+)(?:,\s*([^)]+))?\)/g, function (match, prop, fallback) {
      if (prop === 'border-color') return tokens.borderColor;
      if (prop === 'bg-surface') return tokens.bgSurface;
      if (prop === 'bg-page') return tokens.bgPage;
      if (prop === 'font-family') return tokens.fontFamily;
      if (prop === 'table-th-bg') return tokens.tableThBg;
      if (prop === 'text-color' || prop === 'text-primary') return tokens.textColor;
      if (prop === 'accent-amber') return tokens.accentAmber;
      if (prop === 'accent-teal') return tokens.accentTeal;
      if (prop === 'accent-red') return tokens.accentRed;
      return fallback || match;
    });

    // Replace flex exercise header with Word-safe table layout
    inner = inner.replace(/<div class="exercise-header">([\s\S]*?)(?:<div class="exercise-title-group">|<span class="exercise-title">)([\s\S]*?)(?:<\/div>|<\/span>)\s*(?:<div class="exercise-points-badge">|<span class="exercise-points">)([\s\S]*?)(?:<\/div>|<\/span>)\s*<\/div>/g, function (m, pre, titleGroup, badge) {
      return '<table class="exercise-header-table" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin-bottom:8pt;"><tr><td style="vertical-align:top;border:none;"><span class="exercise-title">' + titleGroup + '</span></td><td class="points-badge-cell" style="vertical-align:top;text-align:right;width:90pt;border:none;"><span class="points-badge-mso">' + badge + '</span></td></tr></table>';
    });

    // Replace empty writing line divs with Word-safe table rows
    inner = inner.replace(/<div class="writing-lines([^"]*)">([\s\S]*?)<\/div>/g, function (match, cls, innerLines) {
      var isDotted = cls.indexOf('dotted') !== -1;
      var isDashed = cls.indexOf('dashed') !== -1;
      var borderStyle = isDotted ? '1pt dotted #94a3b8' : (isDashed ? '1pt dashed #94a3b8' : '1pt solid #94a3b8');
      var rows = [];
      var lineRegex = /<div class="writing-line-numbered[^"]*"[^>]*>\s*<span class="writing-line-num"[^>]*>([\s\S]*?)<\/span>\s*<div class="writing-line[^"]*"[^>]*><\/div>\s*<\/div>|<div class="writing-line[^"]*"[^>]*><\/div>/g;
      var lineMatch;
      while ((lineMatch = lineRegex.exec(innerLines)) !== null) {
        var numText = lineMatch[1];
        if (numText !== undefined && numText !== null) {
          rows.push('<tr><td class="writing-num-cell">' + numText + '</td><td class="writing-line-cell" style="border:none;border-bottom:' + borderStyle + ';height:24pt;font-size:1pt;line-height:1pt;">&nbsp;</td></tr>');
        } else {
          rows.push('<tr><td class="writing-line-cell" style="border:none;border-bottom:' + borderStyle + ';height:24pt;font-size:1pt;line-height:1pt;">&nbsp;</td></tr>');
        }
      }
      if (!rows.length) return match;
      return '<table class="writing-lines-table" width="100%" cellpadding="0" cellspacing="0" border="0">' + rows.join('') + '</table>';
    });

    // Replace footer with Word-safe table layout
    inner = inner.replace(/<footer class="exp-footer exam-footer[^"]*">([\s\S]*?)<span class="exp-footer-left">([\s\S]*?)<\/span>([\s\S]*?)(?:<span class="exp-footer-center">([\s\S]*?)<\/span>)?([\s\S]*?)<span class="exp-footer-right">([\s\S]*?)<\/span>([\s\S]*?)<\/footer>/g, function (m, p1, left, p2, center, p3, right) {
      return '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin-top:20pt;border-top:1.5pt solid #333333;font-size:9pt;color:#475569;"><tr><td style="border:none;text-align:left;padding-top:6pt;">' + left + '</td><td style="border:none;text-align:center;font-weight:bold;padding-top:6pt;">' + (center || '') + '</td><td style="border:none;text-align:right;padding-top:6pt;">' + right + '</td></tr></table>';
    });

    // Wrap exam sheet with Section1
    inner = inner.replace('<div class="exam-sheet">', '<div class="Section1 exam-sheet">');

    return inner.replace(/<!DOCTYPE html>\s*<html[^>]*>/i, wordHeader);
  };

  TestCreatorService.exportClassBatch = function (test, students, variantAssignments, options) {
    var opts = options || {};
    var lang = _currentLang(opts);
    var themeName = opts.stylesheetTheme || (test && test.exportStyle && (test.exportStyle.theme || test.exportStyle.stylesheetTheme)) || (test && test.stylesheetTheme) || 'academic';
    var isTeacherKey = !!opts.isTeacherKey;
    var globalStyle = Object.assign(
      JSON.parse(JSON.stringify(TestCreatorService.DEFAULT_EXPORT_STYLE)),
      (test && test.exportStyle) || {},
      opts.exportStyle || {}
    );
    var margins = (globalStyle && globalStyle.margins) || { top: 15, right: 15, bottom: 15, left: 15, unit: 'mm' };
    var mUnit = margins.unit || 'mm';
    var mTop = ((margins.top !== undefined && margins.top !== null) ? margins.top : 15) + mUnit;
    var mRight = ((margins.right !== undefined && margins.right !== null) ? margins.right : 15) + mUnit;
    var mBottom = ((margins.bottom !== undefined && margins.bottom !== null) ? margins.bottom : 15) + mUnit;
    var mLeft = ((margins.left !== undefined && margins.left !== null) ? margins.left : 15) + mUnit;

    var compiledSheets = [];
    (students || []).forEach(function (st, idx) {
      var assignedVariant = (variantAssignments && variantAssignments[st.id]) || (idx % 2 === 0 ? 'A' : 'B');
      var variantTest = TestCreatorService.generateVariant(test, assignedVariant);

      var sheetOpts = Object.assign({}, opts, {
        studentName: (st.name || st.firstName + ' ' + st.lastName || 'Student ' + (idx + 1)),
        className: test.className || '',
        variant: assignedVariant,
        isTeacherKey: isTeacherKey,
        stylesheetTheme: themeName,
        exportStyle: globalStyle,
        lang: lang
      });

      var sheetHtml = TestCreatorService.exportToHtml(variantTest, sheetOpts);
      var bodyContent = sheetHtml.match(/<div class="exam-sheet">[\s\S]*<\/div>\s*<\/body>/);
      if (bodyContent) {
        var cleanBody = bodyContent[0].replace('</body>', '');
        var pageBreak = idx > 0 ? '<div class="class-page-break" style="page-break-before: always; break-before: page;"></div>' : '';
        compiledSheets.push(pageBreak + cleanBody);
      }
    });

    var batchTitle = test.title || _t('tcDefaultExamTitle', 'Classroom Examination', lang);
    var pdfExportSettings = (typeof getPdfExportSettings === 'function')
      ? getPdfExportSettings()
      : ((typeof window !== 'undefined' && window.Desktop && typeof window.Desktop.getPdfExportSettings === 'function') ? window.Desktop.getPdfExportSettings() : null);
    var resolvedPageSize = (pdfExportSettings && pdfExportSettings.pageSize) || 'A4';

    return [
      '<!DOCTYPE html>',
      '<html lang="' + lang + '">',
      '<head><meta charset="UTF-8"><title>' + escapeHtml(batchTitle) + '</title>',
      '<style>',
      TestCreatorService.getThemeCss(themeName),
      '@page { size: ' + resolvedPageSize + ' portrait; margin: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; }',
      '@media print { body { margin: 0 !important; padding: 0 !important; } .exam-sheet { padding: 0 4px 4px 0 !important; max-width: 100% !important; margin: 0 !important; width: 100% !important; box-sizing: border-box !important; } }',
      '.exam-sheet { padding: ' + mTop + ' ' + mRight + ' ' + mBottom + ' ' + mLeft + '; box-sizing: border-box; }',
      '</style>',
      '</head>',
      '<body>',
      compiledSheets.join('\n'),
      '</body></html>'
    ].join('\n');
  };

  TestCreatorService.exportClassBatchMarkdown = function (test, students, variantAssignments, options) {
    var opts = options || {};
    var isTeacherKey = !!opts.isTeacherKey;
    var compiled = [];
    (students || []).forEach(function (st, idx) {
      var assignedVariant = (variantAssignments && variantAssignments[st.id]) || (idx % 2 === 0 ? 'A' : 'B');
      var variantTest = TestCreatorService.generateVariant(test, assignedVariant);
      var sName = (st.name || ((st.firstName || '') + ' ' + (st.lastName || '')).trim() || ('Student ' + (idx + 1)));
      var sheetOpts = Object.assign({}, opts, {
        studentName: sName,
        className: test.className || '',
        variant: assignedVariant,
        isTeacherKey: isTeacherKey
      });
      var sheetMd = TestCreatorService.exportToMarkdown(variantTest, sheetOpts);
      compiled.push(sheetMd);
    });
    return compiled.join('\n\n<div class="class-page-break" style="page-break-before: always; break-before: page;"></div>\n\n<!-- pagebreak -->\n\n---\n\n');
  };

  return TestCreatorService;
});
