/**
 * js/mdb-ai-service.js
 * Universal Schema-Driven AI Generation & Autofill Studio for Manage Database
 * Powered by local offline Small Language Models via window.SlmService (transformers.js).
 * Strictly follows Light Neobrutalist styling, electron-best-practices, and i18n-key-manager.
 */

(function (global) {
  'use strict';

  var _batchCancelRequested = false;
  var _batchPauseRequested = false;
  var _isBatchRunning = false;
  var _batchAbortController = null;
  var _isStudioGenerating = false;
  var _isFieldGenerating = false;
  var _isRecordAutofillRunning = false;
  var _studioMode = 'topic'; // 'topic' | 'text'
  var _generatedRecords = [];

  // Studio Generation Timer & Speed State
  var _timerInterval = null;
  var _genStartTime = 0;
  var _firstTokenTime = 0;
  var _tokenCount = 0;
  var _targetTokenEstimate = 120;
  var _lastMeasuredSpeed = 18.0; // tokens/sec
  var _currentSpeed = 18.0;
  var _estRemainingSec = 0;
  var _elapsedSec = 0;
  var _warmupEstimateSec = 0.8;

  // ═════════════════════════════════════════════════════════════════════════
  // PERSISTENT AI AUTOFILL PROGRESS POPOVER CONTROLLER
  // ═════════════════════════════════════════════════════════════════════════
  var _aiPopState = {
    timerId: null,
    autoHideId: null,
    rafId: 0,
    pendingStreamText: null,
    startTime: 0,
    onCancel: null,
    onPause: null,
    onResume: null,
    onDiscard: null,
    tokCount: 0,
    minimized: false
  };

  function _aiPopEls() {
    var root = document.getElementById('mdb-ai-progress-popover');
    if (!root) return null;
    return {
      root: root,
      title: document.getElementById('mdb-ai-pop-title'),
      timer: document.getElementById('mdb-ai-pop-timer'),
      status: document.getElementById('mdb-ai-pop-status'),
      meta: document.getElementById('mdb-ai-pop-meta'),
      bar: document.getElementById('mdb-ai-pop-bar'),
      stream: document.getElementById('mdb-ai-pop-stream'),
      tok: document.getElementById('mdb-ai-pop-tok'),
      pauseBtn: document.getElementById('mdb-ai-pop-pause-btn'),
      resumeBtn: document.getElementById('mdb-ai-pop-resume-btn'),
      cancelBtn: document.getElementById('mdb-ai-pop-cancel-btn'),
      closeBtn: document.getElementById('mdb-ai-pop-close-btn'),
      minBtn: document.getElementById('mdb-ai-pop-min-btn'),
      minIcon: document.getElementById('mdb-ai-pop-min-icon')
    };
  }

  function mdbSetAiProgressPopoverMinimized(minimized) {
    var els = _aiPopEls();
    _aiPopState.minimized = Boolean(minimized);
    if (!els) return;
    els.root.classList.toggle('is-minimized', _aiPopState.minimized);
    var label = _aiPopState.minimized
      ? _t('mdbAiPopRestore', 'Restore')
      : _t('mdbAiPopMinimize', 'Minimize');
    if (els.minBtn) {
      els.minBtn.setAttribute('title', label);
      els.minBtn.setAttribute('aria-label', label);
      els.minBtn.setAttribute('aria-expanded', _aiPopState.minimized ? 'false' : 'true');
    }
    if (els.minIcon) {
      els.minIcon.setAttribute('src', _aiPopState.minimized ? '../assets/icons/maximize.svg' : '../assets/icons/minimize.svg');
    }
  }

  function mdbToggleAiProgressPopoverMinimized() {
    mdbSetAiProgressPopoverMinimized(!_aiPopState.minimized);
  }

  function _aiPopStopTimers() {
    if (_aiPopState.timerId) {
      clearInterval(_aiPopState.timerId);
      _aiPopState.timerId = null;
    }
    if (_aiPopState.autoHideId) {
      clearTimeout(_aiPopState.autoHideId);
      _aiPopState.autoHideId = null;
    }
    if (_aiPopState.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_aiPopState.rafId);
      _aiPopState.rafId = 0;
    }
  }

  function mdbOpenAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    _aiPopStopTimers();
    _aiPopState.startTime = Date.now() - Math.max(0, Number(opts.initialElapsedMs) || 0);
    _aiPopState.onCancel = typeof opts.onCancel === 'function' ? opts.onCancel : null;
    _aiPopState.onPause = typeof opts.onPause === 'function' ? opts.onPause : null;
    _aiPopState.onResume = typeof opts.onResume === 'function' ? opts.onResume : null;
    _aiPopState.onDiscard = typeof opts.onDiscard === 'function' ? opts.onDiscard : null;
    _aiPopState.tokCount = 0;
    _aiPopState.pendingStreamText = null;

    els.root.classList.remove('hidden', 'is-done', 'is-error', 'is-paused');
    els.root.classList.toggle('is-indeterminate', opts.indeterminate !== false);
    mdbSetAiProgressPopoverMinimized(false);
    if (els.title) els.title.textContent = opts.title || _t('mdbAiPopTitle', 'AI Autofill');
    if (els.status) els.status.textContent = opts.status || _t('mdbAiGenerating', 'Generating...');
    if (els.meta) els.meta.textContent = opts.meta || '';
    if (els.bar) els.bar.style.width = opts.indeterminate === false ? (Number(opts.percent || 0) + '%') : '';
    if (els.stream) els.stream.textContent = '';
    if (els.tok) els.tok.textContent = '';
    if (els.timer) els.timer.textContent = (((Date.now() - _aiPopState.startTime) / 1000)).toFixed(1) + 's';
    if (els.pauseBtn) {
      els.pauseBtn.classList.toggle('hidden', !_aiPopState.onPause);
      els.pauseBtn.disabled = false;
    }
    if (els.resumeBtn) {
      els.resumeBtn.classList.add('hidden');
      els.resumeBtn.disabled = false;
    }
    if (els.cancelBtn) {
      els.cancelBtn.style.display = _aiPopState.onCancel ? '' : 'none';
      els.cancelBtn.disabled = false;
      els.cancelBtn.textContent = opts.cancelLabel || _t('mdbBtnCancel', 'Cancel');
    }

    _aiPopState.timerId = setInterval(function () {
      var timerEl = document.getElementById('mdb-ai-pop-timer');
      if (!timerEl) return;
      var sec = (Date.now() - _aiPopState.startTime) / 1000;
      timerEl.textContent = sec.toFixed(1) + 's';
    }, 100);
  }

  function mdbUpdateAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    if (opts.status !== undefined && els.status) els.status.textContent = opts.status;
    if (opts.meta !== undefined && els.meta) els.meta.textContent = opts.meta;
    if (opts.indeterminate !== undefined) {
      els.root.classList.toggle('is-indeterminate', Boolean(opts.indeterminate));
    }
    if (opts.percent !== undefined && els.bar) {
      els.root.classList.remove('is-indeterminate');
      els.bar.style.width = Math.max(0, Math.min(100, Number(opts.percent) || 0)) + '%';
    }
    if (opts.incrementToken) {
      _aiPopState.tokCount++;
      if (els.tok) {
        var sec = Math.max(0.1, (Date.now() - _aiPopState.startTime) / 1000);
        var rate = (_aiPopState.tokCount / sec).toFixed(1);
        els.tok.textContent = _aiPopState.tokCount + ' tok (' + rate + ' tok/s)';
      }
    }
    if (opts.partialText !== undefined && els.stream) {
      _aiPopState.pendingStreamText = String(opts.partialText || '');
      if (!_aiPopState.rafId && typeof requestAnimationFrame === 'function') {
        _aiPopState.rafId = requestAnimationFrame(function () {
          _aiPopState.rafId = 0;
          var streamEl = document.getElementById('mdb-ai-pop-stream');
          if (streamEl && _aiPopState.pendingStreamText !== null) {
            streamEl.textContent = _aiPopState.pendingStreamText.slice(-400);
            streamEl.scrollTop = streamEl.scrollHeight;
          }
        });
      }
    }
  }

  function mdbFinishAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    if (_aiPopState.timerId) {
      clearInterval(_aiPopState.timerId);
      _aiPopState.timerId = null;
    }
    if (_aiPopState.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_aiPopState.rafId);
      _aiPopState.rafId = 0;
    }
    _aiPopState.onCancel = null;
    _aiPopState.onPause = null;
    _aiPopState.onResume = null;
    _aiPopState.onDiscard = null;
    var elapsed = ((Date.now() - _aiPopState.startTime) / 1000).toFixed(1);
    if (els.timer) els.timer.textContent = elapsed + 's';
    els.root.classList.remove('is-indeterminate', 'is-paused');
    els.root.classList.toggle('is-error', Boolean(opts.isError));
    els.root.classList.toggle('is-done', !opts.isError);
    if (els.bar) els.bar.style.width = '100%';
    if (opts.status !== undefined && els.status) els.status.textContent = opts.status;
    if (opts.meta !== undefined && els.meta) els.meta.textContent = opts.meta;
    if (els.pauseBtn) els.pauseBtn.classList.add('hidden');
    if (els.resumeBtn) els.resumeBtn.classList.add('hidden');
    if (els.cancelBtn) {
      els.cancelBtn.style.display = 'none';
    }
    var hideMs = opts.autoHideMs !== undefined ? opts.autoHideMs : (opts.isError ? 0 : 2400);
    if (hideMs > 0) {
      _aiPopState.autoHideId = setTimeout(function () {
        mdbCloseAiProgressPopover();
      }, hideMs);
    }
  }

  function mdbCloseAiProgressPopover() {
    _aiPopStopTimers();
    _aiPopState.onCancel = null;
    _aiPopState.onPause = null;
    _aiPopState.onResume = null;
    _aiPopState.onDiscard = null;
    var root = document.getElementById('mdb-ai-progress-popover');
    if (root) {
      root.classList.remove('is-paused', 'is-done', 'is-error', 'is-indeterminate');
      root.classList.add('hidden');
    }
  }

  function mdbPauseAiProgressPopover() {
    var cb = _aiPopState.onPause;
    var els = _aiPopEls();
    if (els && els.status) els.status.textContent = _t('mdbAiPopPausing', 'Pausing…');
    if (els && els.pauseBtn) els.pauseBtn.disabled = true;
    if (typeof cb === 'function') {
      try { cb(); } catch (_) {}
    } else {
      mdbPauseBatchAutofill();
    }
  }

  function mdbShowPausedBatchPopover(jobState) {
    var els = _aiPopEls();
    if (!els || !jobState) return;
    _aiPopStopTimers();
    _aiPopState.onPause = null;
    _aiPopState.onCancel = null;
    _aiPopState.onResume = typeof window.resumeSavedBatchAutofill === 'function' ? window.resumeSavedBatchAutofill : null;
    _aiPopState.onDiscard = typeof window.discardSavedBatchAutofill === 'function' ? window.discardSavedBatchAutofill : null;

    var total = Array.isArray(jobState.items) ? jobState.items.length : 0;
    var done = Math.max(0, Math.min(total, Number(jobState.nextIndex) || 0));
    var pct = total > 0 ? Math.round((done / total) * 100) : 0;
    var elapsedSec = ((Number(jobState.elapsedMs) || 0) / 1000).toFixed(1);

    els.root.classList.remove('hidden', 'is-done', 'is-error', 'is-indeterminate');
    els.root.classList.add('is-paused');
    mdbSetAiProgressPopoverMinimized(false);
    if (els.title) els.title.textContent = _t('mdbAiPopBatchTitle', 'Batch AI Autofill');
    if (els.timer) els.timer.textContent = elapsedSec + 's';
    if (els.status) {
      els.status.textContent = _t('mdbAiPopPaused', 'Paused at {done} / {total} ({n} saved)')
        .replace('{done}', done)
        .replace('{total}', total)
        .replace('{n}', Number(jobState.updatedCount) || 0);
    }
    if (els.meta) {
      els.meta.textContent = (jobState.typeKey || '') + (Array.isArray(jobState.requestedFields) && jobState.requestedFields.length ? ' — ' + jobState.requestedFields.join(', ') : '');
    }
    if (els.bar) els.bar.style.width = pct + '%';
    if (els.stream) els.stream.textContent = '';
    if (els.tok) els.tok.textContent = pct + '%';
    if (els.pauseBtn) els.pauseBtn.classList.add('hidden');
    if (els.resumeBtn) {
      els.resumeBtn.classList.remove('hidden');
      els.resumeBtn.disabled = false;
    }
    if (els.cancelBtn) {
      els.cancelBtn.style.display = '';
      els.cancelBtn.disabled = false;
      els.cancelBtn.textContent = _t('mdbBtnDiscard', 'Discard');
    }
  }

  function mdbCancelAiProgressPopover() {
    var els = _aiPopEls();
    if (els && els.root && els.root.classList.contains('is-paused')) {
      var discardCb = _aiPopState.onDiscard;
      if (typeof discardCb === 'function') {
        try { discardCb(); } catch (_) {}
      } else if (typeof window.discardSavedBatchAutofill === 'function') {
        try { window.discardSavedBatchAutofill(); } catch (_) {}
      } else {
        mdbCloseAiProgressPopover();
      }
      return;
    }
    var cb = _aiPopState.onCancel;
    if (els && els.status) els.status.textContent = _t('mdbAiPopCancelling', 'Cancelling...');
    if (els && els.cancelBtn) els.cancelBtn.disabled = true;
    if (els && els.pauseBtn) els.pauseBtn.disabled = true;
    if (typeof cb === 'function') {
      try { cb(); } catch (_) {}
    } else if (window.SlmService && typeof window.SlmService.abort === 'function') {
      try { window.SlmService.abort(); } catch (_) {}
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // TYPE-SPECIFIC TAILORED AI CONFIGURATIONS & PRESETS (17 DATABASE TYPES)
  // ═════════════════════════════════════════════════════════════════════════
  var MDB_AI_TYPE_CONFIGS = {
    wordbanks: {
      title: 'Vocabulary Word Banks',
      badge: 'Lexicon & Definitions',
      badgeColor: '#5b8fcc',
      guide: 'Generates rich vocabulary entries with IPA phonetic transcription, CEFR level (A1-C2), pedagogical definitions, illustrative in-context sentences, etymology, translations (FR/DE/IT), synonyms, antonyms, and hypernyms.',
      topicLabel: 'Vocabulary Topic, Theme, or Seed Words',
      topicPlaceholder: 'e.g., Airport Travel & Security, Climate Change, Renewable Energy...',
      textLabel: 'Source Reading Passage or Transcript',
      textPlaceholder: 'Paste text or dialogue to extract and generate rich vocabulary entries from...',
      focusPlaceholder: 'e.g., Focus on phrasal verbs, British spelling, idioms, B2 exam vocabulary...',
      defaultCount: 5,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'Airport & Travel', val: 'Airport Travel, Security & Boarding' },
        { label: 'Climate & Ecology', val: 'Climate Change & Renewable Energy' },
        { label: 'Medicine & Health', val: 'Healthcare, Illness & Medical Treatments' },
        { label: 'Debate & Opinion', val: 'Persuasion, Rhetoric & Debate Vocab' }
      ],
      schemaInstructions: [
        'Each record uses compact keys: "w", "sns", "ipa", "pos", "lvl", "thm", "reg", "rgn", "dom", "en", "fr", "de", "it", "def", "ex", "ety", "syn", "ant", "frm", "hyper", "hypo", "col", "ff", "err", "tn", "kw".',
        '"ex" must be a natural sentence illustrating and using the word itself.'
      ]
    },
    quotebanks: {
      title: 'Literary & Historical Quote Banks',
      badge: 'Quotes & Analysis',
      badgeColor: '#8b7cc2',
      guide: 'Generates curated quotations with speaker/author, source work, historical context, thematic tags, and analytical prompts for classroom discussion or literary analysis.',
      topicLabel: 'Author, Play, Novel, Historical Figure, or Theme',
      topicPlaceholder: "e.g., Shakespeare's Macbeth, George Orwell's 1984, Martin Luther King Jr...",
      textLabel: 'Literary Excerpt or Speech Transcript',
      textPlaceholder: 'Paste a chapter, speech, or poem to extract memorable quotations and discussion prompts...',
      focusPlaceholder: 'e.g., Focus on rhetorical questions, tragic flaws, moral dilemmas, poetic devices...',
      defaultCount: 3,
      showCefr: true,
      defaultCefr: 'B2',
      presets: [
        { label: 'Macbeth: Ambition', val: "Shakespeare's Macbeth: Ambition & Fate" },
        { label: '1984: Surveillance', val: "George Orwell's 1984: Surveillance & Truth" },
        { label: 'Civil Rights', val: 'Civil Rights Movement: Justice & Freedom' },
        { label: 'Romantic Poetry', val: 'Wordsworth & Keats: Nature & Emotion' }
      ],
      schemaInstructions: [
        'Each record MUST include: "quote", "author", "theme", "explanation", "keywords".',
        '"keywords" must be an array of short lowercase tag strings.'
      ]
    },
    dictations: {
      title: 'Audio & Reading Dictation Passages',
      badge: 'Dictation & Phonetics',
      badgeColor: '#6abf8e',
      guide: 'Generates graded listening/spelling dictations divided into incremental pause segments with phonetic challenges, punctuation rules, and vocabulary previews.',
      topicLabel: 'Dictation Story Concept, Scene, or Grammatical Focus',
      topicPlaceholder: 'e.g., A Rainy Evening in Edinburgh, Preparing for an Arctic Expedition, The Clockmaker...',
      textLabel: 'Original Story or Prose to Convert into Dictation',
      textPlaceholder: 'Paste a prose story to calibrate and divide into pedagogical dictation segments...',
      focusPlaceholder: 'e.g., Emphasize past simple vs continuous, homophones, silent letters, contractions...',
      defaultCount: 2,
      showCefr: true,
      defaultCefr: 'A2',
      presets: [
        { label: 'Market Day', val: 'A Busy Morning at the City Market' },
        { label: 'Night Train', val: 'The Midnight Train to the Highlands' },
        { label: 'Space Mission', val: 'Preparing for an Astronaut Space Mission' },
        { label: 'Secret Garden', val: 'Discovering an Old Forgotten Garden' }
      ],
      schemaInstructions: [
        'Each record MUST include: "id", "title", "level", "theme", "text".',
        '"level" should be a CEFR level (A1-C2).'
      ]
    },
    gapfillbanks: {
      title: 'Cloze & Gap-Fill Sentence Banks',
      badge: 'Cloze & Practice',
      badgeColor: '#5b8fcc',
      guide: 'Generates cloze exercise sentences with targeted blanks [___], distractors, answer keys, grammatical hints, and context cues.',
      topicLabel: 'Target Grammar, Collocation, or Vocabulary Set for Gap-Fill',
      topicPlaceholder: 'e.g., Phrasal Verbs with "Take", Dependent Prepositions, Present Perfect vs Past Simple...',
      textLabel: 'Passage to Convert into Cloze Exercises',
      textPlaceholder: 'Paste sentences or paragraphs to generate gap-fill challenges with answer keys...',
      focusPlaceholder: 'e.g., 4 multiple-choice options per blank, focus on academic vocabulary, tricky prepositions...',
      defaultCount: 5,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'Prepositions', val: 'Dependent Prepositions after Adjectives (fond of, interested in)' },
        { label: 'Phrasal Verbs', val: 'Phrasal Verbs with Look, Give, and Turn' },
        { label: 'Linking Words', val: 'Conjunctions & Linking Words (However, Despite, Although)' },
        { label: 'Past Tenses', val: 'Past Simple vs Past Continuous vs Past Perfect' }
      ],
      schemaInstructions: [
        'Each record MUST include: "sentence", "removedWord", "acceptedAnswers", "infinitive", "grammarType", "level".',
        'Write "sentence" COMPLETE (do NOT insert blanks); "removedWord" must appear verbatim in "sentence".'
      ]
    },
    errorbanks: {
      title: 'Error Correction & Proofreading Banks',
      badge: 'Error Analysis',
      badgeColor: '#c96b6b',
      guide: 'Generates authentic student sentences containing common grammatical, spelling, or syntactic mistakes with corrected forms and explanatory feedback.',
      topicLabel: 'Target Error Category or Student Writing Level',
      topicPlaceholder: 'e.g., Subject-Verb Agreement, False Friends with French, Misplaced Apostrophes...',
      textLabel: 'Sample Student Drafts or Essays with Errors',
      textPlaceholder: 'Paste draft writing to analyze, detect errors, and structure into proofreading exercises...',
      focusPlaceholder: 'e.g., Subtle B2/C1 register errors, L1 language interference, comma splices...',
      defaultCount: 5,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'False Friends', val: 'French-English False Friends (sensible/sensitive, attend/wait)' },
        { label: 'Subject-Verb', val: 'Subject-Verb Agreement with Collective Nouns and Quantifiers' },
        { label: 'Tense Inconsistency', val: 'Incorrect Tense Switching in Narrative Writing' },
        { label: 'Preposition Errors', val: 'Common Misused Prepositions (discuss about, explain me)' }
      ],
      schemaInstructions: [
        'Each record MUST include: "correct", "erroneous", "explanation", "category".',
        '"erroneous" must contain the realistic error; "correct" must be the fully corrected sentence.'
      ]
    },
    sentencebanks: {
      title: 'Exemplar Sentence & Pattern Banks',
      badge: 'Syntax & Patterns',
      badgeColor: '#6abf8e',
      guide: 'Generates exemplary model sentences demonstrating idiomatic collocations, sentence transformations, and stylistic variations.',
      topicLabel: 'Sentence Theme, Structure, or Rhetorical Device',
      topicPlaceholder: 'e.g., Inversion for Emphasis (Seldom have I...), Expressing Nuanced Opinions, Causal Connections...',
      textLabel: 'Passage to Model Sentences After',
      textPlaceholder: 'Paste source material to extract and rephrase into syntactic model sentences...',
      focusPlaceholder: 'e.g., Academic IELTS/Cambridge essay style, conversational debate phrases, formal email openers...',
      defaultCount: 5,
      showCefr: true,
      defaultCefr: 'B2',
      presets: [
        { label: 'Dramatic Inversion', val: 'Negative Inversions (Hardly had, Not only, Seldom)' },
        { label: 'Opinion & Nuance', val: 'Nuanced Academic Viewpoints and Counter-Arguments' },
        { label: 'Formal Email', val: 'Formal Business & Academic Correspondence Openers/Closers' },
        { label: 'Cause & Effect', val: 'Complex Cause, Effect & Consequence Constructions' }
      ],
      schemaInstructions: [
        'Each record MUST include: "title", "part1", "part2", and optionally "part3".."part8".',
        'Each "partN" is a sequential chunk of the sentence to reassemble in order.'
      ]
    },
    storybanks: {
      title: 'Graded Reader Stories & Short Passages',
      badge: 'Stories & Narrative',
      badgeColor: '#8b7cc2',
      guide: 'Generates engaging, graded short stories or dialogue narratives tailored with vocabulary targets, reading comprehension questions, and cultural contexts.',
      topicLabel: 'Story Theme, Genre, Setting, or Character Scenario',
      topicPlaceholder: 'e.g., Mystery on the Orient Express, A Lost Robot in Paris, An Unforgettable Summer Job...',
      textLabel: 'Story Outline or Source Concept',
      textPlaceholder: 'Paste a story outline or summary to expand into a complete graded pedagogical narrative...',
      focusPlaceholder: 'e.g., High dialogue ratio, target 250-350 words, rich sensory adjectives, cliffhanger ending...',
      defaultCount: 1,
      showCefr: true,
      defaultCefr: 'A2',
      presets: [
        { label: 'Clock Tower Mystery', val: 'The Mystery of the Abandoned Clock Tower' },
        { label: 'First Day Abroad', val: 'An Exchange Students First Day in London' },
        { label: 'Science Fair Mishap', val: 'The Great Chemistry Experiment Disaster' },
        { label: 'Island Adventure', val: 'Stranded on a Deserted Scottish Island' }
      ],
      schemaInstructions: [
        'Each record MUST include: "id", "title", "theme", "level", "coverEmoji", "synopsis", "stages".',
        '"stages" must be an object mapping stage IDs (starting with "start") to stage nodes with text and choices.'
      ]
    },
    quizzes: {
      title: 'Interactive Classroom Quizzes',
      badge: 'Quizzes & Multiple Choice',
      badgeColor: '#e2c96e',
      guide: 'Generates interactive quiz questions with 4 plausible options, designated correct index, explanations, point weights, and topic tags.',
      topicLabel: 'Quiz Subject, Curriculum Chapter, or Trivia Focus',
      topicPlaceholder: 'e.g., World Geography & Capitals, British Royal History, Environmental Science & Recycling...',
      textLabel: 'Lesson Material to Turn into Quiz Questions',
      textPlaceholder: 'Paste chapter text or fact sheet to automatically synthesize multiple-choice questions...',
      focusPlaceholder: 'e.g., Include tricky plausible distractors, fun trivia, avoid ambiguous phrasing...',
      defaultCount: 5,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'World Capitals', val: 'World Geography: Capitals, Flags & Landmarks' },
        { label: 'Solar System', val: 'Science: Planets, Stars & Space Missions' },
        { label: 'English Idioms', val: 'Idiomatic Expressions and Cultural Sayings' },
        { label: 'History Milestones', val: 'Major Inventions & Historical Revolutions' }
      ],
      schemaInstructions: [
        'Each record MUST include: "question", "answer 1", "answer 2", "answer 3", "answer 4", "correctAnswer", "theme", "keyword".',
        '"correctAnswer" must exactly match the text of one of "answer 1".."answer 4".'
      ]
    },
    testbanks: {
      title: 'Curriculum Test & Assessment Banks',
      badge: 'Evaluations & Tests',
      badgeColor: '#5b8fcc',
      guide: 'Generates structured test modules (reading comprehension, listening prompts, language tasks) with point values, marking criteria, and grading rubrics.',
      topicLabel: 'Assessment Topic, Term Exam Unit, or Subject Area',
      topicPlaceholder: 'e.g., End-of-Term Reading Comprehension, Oral Exam Speaking Prompts on Technology...',
      textLabel: 'Test Source Material or Curriculum Specifications',
      textPlaceholder: 'Paste syllabus objectives or reading texts to formulate formal assessment items...',
      focusPlaceholder: 'e.g., Align with CEFR B1 certification standards, include scoring rubric points...',
      defaultCount: 3,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'Reading Comprehension', val: 'Reading Comprehension Test: Renewable Energy Future' },
        { label: 'Oral Speaking Prompts', val: 'Oral Exam Speaking Cue Cards: Society and Technology' },
        { label: 'Listening Cloze Task', val: 'Audio Listening Comprehension: Science Podcast Interview' },
        { label: 'Writing Essay Prompt', val: 'Formal Argumentative Essay: Artificial Intelligence in Schools' }
      ],
      schemaInstructions: [
        'Each record MUST include: "title", "instructions", "level", "maxPoints", "questions", "rubric".'
      ]
    },
    competences: {
      title: 'Curriculum Standards & Competences',
      badge: 'Curriculum Standards',
      badgeColor: '#6abf8e',
      guide: 'Generates curriculum competence standards (code, title, pedagogical description, subject domain, tags) linked directly to lesson planning and evaluation rubrics.',
      topicLabel: 'Curriculum Area, Educational Cycle, or Subject Standard',
      topicPlaceholder: 'e.g., Oral Communication & Spoken Interaction, Reading for In-Depth Understanding, Digital Literacy...',
      textLabel: 'Official Curriculum Framework or Syllabus Document',
      textPlaceholder: 'Paste official educational curriculum standards or guidelines to extract structured competence codes...',
      focusPlaceholder: 'e.g., Follow CEFR Companion Volume descriptors, align with French Socle Commun or European Key Competences...',
      defaultCount: 4,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'Spoken Interaction', val: 'Oral Spoken Interaction, Conversation & Debate' },
        { label: 'Critical Reading', val: 'Reading Comprehension, Inference & Critical Analysis' },
        { label: 'Written Expression', val: 'Written Production, Structuring & Creative Writing' },
        { label: 'Media & Digital', val: 'Digital Literacy, Media Analysis & Online Communication' }
      ],
      schemaInstructions: [
        'Each record MUST include: "code", "title", "description", "domain", "level", "tags".',
        '"code" should be a short reference like "OC.1", "RD.2", or "WR.3".'
      ]
    },
    descriptors: {
      title: 'CEFR Descriptors & Skill Rubrics',
      badge: 'CEFR Descriptors',
      badgeColor: '#6abf8e',
      guide: 'Generates granular "Can-Do" descriptors across listening, reading, spoken production, spoken interaction, and writing for benchmark assessment.',
      topicLabel: 'Target Skill Area or CEFR Activity Category',
      topicPlaceholder: 'e.g., Spoken Fluency in Unfamiliar Situations, Processing Written Information, Online Collaboration...',
      textLabel: 'Source Competence Standard or Performance Scale',
      textPlaceholder: 'Paste broader curriculum goals to decompose into graded "Can-Do" descriptor milestones...',
      focusPlaceholder: 'e.g., Use standard "Can understand...", "Can express...", action-oriented language...',
      defaultCount: 4,
      showCefr: true,
      defaultCefr: 'B2',
      presets: [
        { label: 'Can-Do: Speaking', val: 'Can-Do: Sustained Monologue Describing Experiences' },
        { label: 'Can-Do: Listening', val: 'Can-Do: Understanding Complex Broadcasts & News' },
        { label: 'Can-Do: Debate', val: 'Can-Do: Collaborative Argumentation & Nuanced Opinion' },
        { label: 'Can-Do: Writing', val: 'Can-Do: Synthesizing Information from Multiple Sources' }
      ],
      schemaInstructions: [
        'Each record MUST include: "code", "title", "level", "skill", "canDo", "indicators".',
        '"canDo" must be a concise action statement starting with "Can...".'
      ]
    },
    phases: {
      title: 'Lesson Phases & Activity Bank',
      badge: 'Lesson Creator Bank',
      badgeColor: '#e2c96e',
      guide: 'Generates reusable pedagogical lesson phases (Warm-up, Direct Instruction, Guided Practice, Group Task, Wrap-up) for Lesson Creator with duration, interaction pattern, and materials.',
      topicLabel: 'Lesson Stage, Teaching Methodology, or Activity Theme',
      topicPlaceholder: 'e.g., Interactive Warm-ups & Icebreakers, Think-Pair-Share Collaborative Routines, Exit Ticket Wrap-ups...',
      textLabel: 'Lesson Plan Draft or Methodological Guide',
      textPlaceholder: 'Paste a lesson plan draft or pedagogy notes to break down into reusable phase components...',
      focusPlaceholder: 'e.g., 5-15 minute durations, active student engagement, low prep requirement...',
      defaultCount: 4,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: '5-Min Warm-Ups', val: 'Dynamic 5-Minute Brainstorming & Icebreaker Warm-Ups' },
        { label: 'Think-Pair-Share', val: 'Think-Pair-Share Collaborative Discovery Routines' },
        { label: 'Vocab Games', val: 'Active Vocabulary Consolidation & Rapid Recall Games' },
        { label: 'Exit Tickets', val: 'Formative Exit Ticket Assessment & Reflection Routines' }
      ],
      schemaInstructions: [
        'Each record MUST include: "id", "title", "duration", "activityTypeId", "interactionTypeId", "category", "objective", "teacherAction", "studentAction", "resources", "tags".',
        '"duration" must be an integer number of minutes (e.g. 5, 10, 15).'
      ]
    },
    criteria: {
      title: 'Evaluation Criteria & Rubrics',
      badge: 'Grade Sheet Rubrics',
      badgeColor: '#5b8fcc',
      guide: 'Generates multi-tiered evaluation criteria for Grade Sheet with min/max points, score intervals, performance level descriptions, and competence links.',
      topicLabel: 'Evaluation Skill, Project Type, or Oral Exam Rubric',
      topicPlaceholder: 'e.g., Oral Presentation Rubric (Pronunciation, Fluency, Content), Group Project Collaboration, Essay Writing...',
      textLabel: 'Assessment Guidelines or Rubric Description',
      textPlaceholder: 'Paste existing rubric descriptions or evaluation guidelines to convert into structured criteria models...',
      focusPlaceholder: 'e.g., 0-20 point scales, 4 clear performance tiers (Novice, Developing, Proficient, Exemplary)...',
      defaultCount: 4,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Oral Presentation', val: 'Oral Presentation: Delivery, Pronunciation & Eye Contact' },
        { label: 'Essay Coherence', val: 'Written Essay: Structure, Argumentation & Coherence' },
        { label: 'Group Collaboration', val: 'Group Work: Team Contribution, Listening & Reliability' },
        { label: 'Grammar & Accuracy', val: 'Language Control: Grammatical Precision & Rich Vocabulary' }
      ],
      schemaInstructions: [
        'Each record MUST include: "name", "minPoints", "maxPoints", "interval", "grades", "comments".',
        '"minPoints" must be strictly less than "maxPoints", and "interval" must be > 0.',
        '"grades" must be an array of score levels (e.g. ["0", "1", "2", "3", "4"]).',
        '"comments" must be an object mapping each grade level string to its descriptor text.'
      ]
    },
    scales: {
      title: 'Grading Scale Models',
      badge: 'Grading & Percentages',
      badgeColor: '#8b7cc2',
      guide: 'Generates grading scale definitions with point bounds, step intervals, and percentage-to-grade calculation thresholds for Grade Sheet.',
      topicLabel: 'Grading Scale Type or National System',
      topicPlaceholder: 'e.g., Standard 0-20 French Notation, European ECTS A-F Scale, Percentage Letter Grade (A, B, C, D, F)...',
      textLabel: 'Grading Policy or Institutional Guidelines',
      textPlaceholder: 'Paste institutional grading guidelines to extract threshold percentages and grade steps...',
      focusPlaceholder: 'e.g., Strict pass mark at 50% or 60%, linear vs bell-curve thresholds...',
      defaultCount: 1,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'French 0-20 Scale', val: 'French Standard 0-20 Grading Scale (Pass mark 10/20, step 0.5)' },
        { label: 'US Letter Grades', val: 'US Letter Grades A to F with + and - Percentage Thresholds' },
        { label: 'European ECTS', val: 'ECTS 5-Tier Conversion Scale (A: 90%+, B: 80%+, C: 65%+, D: 50%+, F: Fail)' },
        { label: 'UK 3-Tier System', val: 'UK University Honours: First, Upper Second, Lower Second, Third' }
      ],
      schemaInstructions: [
        'Each record MUST include: "key", "label", "minGrade", "maxGrade", "interval", "thresholds".',
        '"thresholds" must be a JSON object mapping grade levels to required percentage integers.'
      ]
    },
    chips: {
      title: 'Personalised Observation Chips',
      badge: 'Teacher Observations',
      badgeColor: '#6abf8e',
      guide: 'Generates quick-click observation phrases and checklist chips for Grade Sheet (e.g., "Volunteers readily", "Needs encouragement", "Excellent grammar") organized by category.',
      topicLabel: 'Observation Category, Behavioral Focus, or Skill Area',
      topicPlaceholder: 'e.g., Positive Classroom Engagement, Oral Participation & Confidence, Homework & Study Habits...',
      textLabel: 'Teacher Notes or Report Card Comments',
      textPlaceholder: 'Paste teacher report card comments or feedback notes to synthesize into reusable observation chips...',
      focusPlaceholder: 'e.g., Constructive formative tone, actionable student advice, concise 2-5 word phrases...',
      defaultCount: 4,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Oral Confidence', val: 'Oral Participation, Eagerness & Speaking Confidence' },
        { label: 'Homework & Study', val: 'Homework Completion, Thoroughness & Autonomous Work' },
        { label: 'Peer Collaboration', val: 'Kindness, Teamwork, Active Listening & Helping Others' },
        { label: 'Attention & Focus', val: 'Concentration, Listening Skills & Minimizing Distraction' }
      ],
      schemaInstructions: [
        'Each record MUST include: "section", "type", "items".',
        '"section" should be "General Observations".',
        '"type" is the category name (e.g. "Oral Skills", "Effort & Behavior").',
        '"items" must be an array of 4-8 concise observation phrase strings (2-6 words each).'
      ]
    },
    badgebanks: {
      title: 'Custom Classroom Badges',
      badge: 'Class Management Badges',
      badgeColor: '#e2c96e',
      guide: 'Generates gamified student reward badges for Class Management with icon/emoji, positive/negative tone, point coefficient, scope (individual/team), and pedagogical meaning.',
      topicLabel: 'Badge Theme, Character Strengths, or Class Culture',
      topicPlaceholder: 'e.g., Positive Learning Habits, Team Spirit & Kindness, Critical Thinking & Curiosity...',
      textLabel: 'Classroom Expectations or Reward System Rules',
      textPlaceholder: 'Paste class reward guidelines or values to convert into gamified award badges...',
      focusPlaceholder: 'e.g., Clear icon tokens (STAR, BOLT, HEART, SHIELD), balanced coefficients (+1, +2, +3), motivating labels...',
      defaultCount: 5,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Kindness & Teamwork', val: 'Kindness, Empathy, Sharing & Helping Classmates' },
        { label: 'Curiosity & Discovery', val: 'Curiosity, Asking Great Questions & Independent Research' },
        { label: 'Focus & Resilience', val: 'Perseverance, Grit, Overcoming Challenges & Staying Focused' },
        { label: 'Leadership & Spirit', val: 'Classroom Leadership, Good Sportsmanship & Positive Attitude' }
      ],
      schemaInstructions: [
        'Each record MUST include: "icon", "label", "tone", "meaning", "coefficient", "scope".',
        '"icon" must be a short uppercase ASCII icon key or max 8 chars (e.g. "STAR", "IDEA", "TEAM").',
        '"tone" must be "positive" or "negative".',
        '"coefficient" must be an integer (e.g. 1, 2, 3, -1).',
        '"scope" must be "individual", "team", or "both".'
      ]
    },
    modebanks: {
      title: 'Class Management Working Modes',
      badge: 'Class Modes',
      badgeColor: '#8b7cc2',
      guide: 'Generates customized classroom working modes for Class Management with icons, visual animations, background audio, presentation display titles, and volume settings.',
      topicLabel: 'Classroom Dynamic, Activity Type, or Pedagogical Focus',
      topicPlaceholder: 'e.g., Silent Reading, Socratic Debate, Team Hackathon, Lab Safety, Mindfulness...',
      textLabel: 'Classroom Guidelines or Mode Behavioral Expectations',
      textPlaceholder: 'Paste classroom guidelines, volume expectations, or activity rules to convert into working modes...',
      focusPlaceholder: 'e.g., Focus on calm visual animations (pulse, bubbles), clear titles, appropriate audio (whitenoise, binaural)...',
      defaultCount: 3,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Independent Deep Work', val: 'Silent individual study, focused writing, exam condition' },
        { label: 'Collaborative Workshop', val: 'Small team breakout, interactive workshop, science experiment' },
        { label: 'Socratic Discussion', val: 'Active seminar debate, structured speaking turns, fishbowl conversation' },
        { label: 'Quick Sprint & Review', val: 'Gamified speed challenge, team quiz race, energetic brain break' }
      ],
      schemaInstructions: [
        'Each record MUST include: "name", "icon", "shortcutKey", "title", "subtitle", "pictureType", "pictureAnim", "soundType", "soundVol".',
        '"icon" must be a valid SVG icon key name (e.g. "volume-off", "message", "users", "flask", "target"). Do NOT output emojis.',
        '"pictureType" must be one of: "emoji", "speech_bubbles", "group_icons", "custom_url", "custom_file".',
        '"pictureAnim" must be one of: "none", "pulse", "bounce", "rotate", "shush", "bubbles".',
        '"soundType" must be one of: "none", "whitenoise", "binaural", "custom_audio".',
        '"soundVol" must be an integer between 0 and 100.'
      ]
    },
    references: {
      title: 'Reference Manuals & Study Guides',
      badge: 'Reference Manuals',
      badgeColor: '#5b8fcc',
      guide: 'Generates structured reference manual entries with manual title, topic, module title, CEFR level, sub-discipline, and clear explanatory content.',
      topicLabel: 'Subject, Grammar Topic, or Reference Concept',
      topicPlaceholder: 'e.g., Passive Voice, Essay Structure, Literary Devices, Verb Tenses...',
      textLabel: 'Source Notes or Lesson Handout',
      textPlaceholder: 'Paste notes, syllabus outlines, or handouts to convert into structured reference entries...',
      focusPlaceholder: 'e.g., Focus on concise rules, clear examples, B1-B2 learner-friendly explanations...',
      defaultCount: 3,
      showCefr: true,
      defaultCefr: 'B1',
      presets: [
        { label: 'Grammar Reference', val: 'Passive Voice & Reported Speech Reference' },
        { label: 'Academic Writing', val: 'Essay Structure, Thesis Statements & Linking Words' },
        { label: 'Literary Analysis', val: 'Rhetorical & Literary Devices Reference Guide' },
        { label: 'Speaking Strategies', val: 'Oral Presentation & Debate Phrases Guide' }
      ],
      schemaInstructions: [
        'Each record MUST include: "id", "manualTitle", "topic", "moduleTitle", "typeId", "level", "year", "subDiscipline", "content".',
        '"topic", "moduleTitle", and "content" must be non-empty strings.',
        '"level" should be a CEFR level (A1-C2) or "".'
      ]
    },
    rolebanks: {
      title: 'Classroom Student & Team Roles',
      badge: 'Class Roles',
      badgeColor: '#6abf8e',
      guide: 'Generates classroom and group-work student roles with clear role titles and concise explanations of responsibilities.',
      topicLabel: 'Classroom Activity, Group Dynamic, or Role Theme',
      topicPlaceholder: 'e.g., Group Project Roles, Debate Team Roles, Lab Safety Roles, Peer Review...',
      textLabel: 'Activity Instructions or Group Guidelines',
      textPlaceholder: 'Paste group-work guidelines or lesson instructions to extract student roles from...',
      focusPlaceholder: 'e.g., Focus on inclusive roles, clear student-friendly responsibilities, 1-2 sentence explanations...',
      defaultCount: 4,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Group Discussion', val: 'Collaborative Group Discussion & Seminar Roles' },
        { label: 'Project & Research', val: 'Team Research Project & Presentation Roles' },
        { label: 'Peer Editing', val: 'Writing Workshop & Peer Feedback Roles' },
        { label: 'Classroom Helpers', val: 'Daily Classroom Management & Helper Roles' }
      ],
      schemaInstructions: [
        'Each record MUST include: "role" and "explanation".',
        '"role" must be a concise role title (string).',
        '"explanation" must clearly describe the student responsibilities (string).'
      ]
    },
    reporttemplates: {
      title: 'Grade Sheet Report Templates',
      badge: 'Report Templates',
      badgeColor: '#8b7cc2',
      guide: 'Generates customizable HTML/CSS report card and assessment feedback templates for tests, semesters, or full-year summaries.',
      topicLabel: 'Report Purpose, Assessment Type, or Layout Style',
      topicPlaceholder: 'e.g., Semester Progress Report, Oral Exam Feedback Sheet, Compact Test Summary...',
      textLabel: 'Grading Criteria or Report Requirements',
      textPlaceholder: 'Paste report requirements or sections you want included in the HTML template...',
      focusPlaceholder: 'e.g., Focus on clean print-friendly HTML, clear headings, Light Neobrutalist borders...',
      defaultCount: 2,
      showCefr: false,
      defaultCefr: 'Any',
      presets: [
        { label: 'Semester Report', val: 'Clean Semester Progress & Competence Report Card' },
        { label: 'Test Feedback', val: 'Individual Test Breakdown & Teacher Comment Sheet' },
        { label: 'Oral Exam Sheet', val: 'Oral Examination Criteria & Rubric Feedback Report' },
        { label: 'Annual Summary', val: 'End-of-Year Student Achievement Summary' }
      ],
      schemaInstructions: [
        'Each record MUST include: "id", "name", "appliesTo", "htmlBody", "customCss".',
        '"appliesTo" must be one of: "all", "test", "semester", "year".',
        '"htmlBody" must contain clean semantic HTML using classes (no inline styles).'
      ]
    }
  };

  function mdbGetTypeConfig(typeKey) {
    if (typeKey && MDB_AI_TYPE_CONFIGS[typeKey]) {
      return MDB_AI_TYPE_CONFIGS[typeKey];
    }
    return MDB_AI_TYPE_CONFIGS.wordbanks;
  }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _formatTimerDuration(totalSeconds) {
    var s = Math.max(0, Math.floor(totalSeconds));
    var mins = Math.floor(s / 60);
    var secs = s % 60;
    var mStr = mins < 10 ? ('0' + mins) : String(mins);
    var sStr = secs < 10 ? ('0' + secs) : String(secs);
    return mStr + ':' + sStr;
  }

  function _startTimer(targetTokens, barId, elapsedId, remainId, speedId, fillId) {
    if (_timerInterval) {
      clearInterval(_timerInterval);
      _timerInterval = null;
    }
    _genStartTime = performance.now();
    _firstTokenTime = 0;
    _tokenCount = 0;
    _targetTokenEstimate = Math.max(30, targetTokens || 120);

    var baseline = 18.0;
    try {
      var stModel = window.SlmService ? window.SlmService.getActiveModel() : '';
      if (stModel === 'slm-ultra') baseline = 30.0;
      else if (stModel === 'slm-fast') baseline = 22.0;
      else if (stModel === 'slm-deep') baseline = 5.0;
      else if (stModel === 'slm-balanced') baseline = 9.5;
    } catch (_) {}

    _currentSpeed = _lastMeasuredSpeed > 0 ? (0.6 * _lastMeasuredSpeed + 0.4 * baseline) : baseline;
    var estTotalSec = _warmupEstimateSec + (_targetTokenEstimate / _currentSpeed);
    _estRemainingSec = Math.max(1, Math.round(estTotalSec));
    _elapsedSec = 0;

    var bar = document.getElementById(barId || 'ai-studio-timer-bar');
    var elapsedEl = document.getElementById(elapsedId || 'ai-studio-timer-elapsed');
    var remainEl = document.getElementById(remainId || 'ai-studio-timer-remaining');
    var speedEl = document.getElementById(speedId || 'ai-studio-timer-speed');
    var fillEl = document.getElementById(fillId || 'ai-studio-progress-fill');

    if (bar) bar.style.display = 'flex';
    if (elapsedEl) elapsedEl.textContent = '00:00';
    if (remainEl) remainEl.textContent = '~' + _estRemainingSec + 's';
    if (speedEl) speedEl.textContent = '';
    if (fillEl) fillEl.style.width = '3%';

    _timerInterval = setInterval(function () {
      _tickTimer(elapsedId, remainId, speedId, fillId);
    }, 100);
  }

  function _tickTimer(elapsedId, remainId, speedId, fillId) {
    if (!_genStartTime) return;
    var now = performance.now();
    _elapsedSec = (now - _genStartTime) / 1000;

    var elapsedEl = document.getElementById(elapsedId || 'ai-studio-timer-elapsed');
    var remainEl = document.getElementById(remainId || 'ai-studio-timer-remaining');
    var speedEl = document.getElementById(speedId || 'ai-studio-timer-speed');
    var fillEl = document.getElementById(fillId || 'ai-studio-progress-fill');

    if (elapsedEl) elapsedEl.textContent = _formatTimerDuration(_elapsedSec);

    var pct = 0;
    if (_firstTokenTime > 0) {
      var streamSec = (now - _firstTokenTime) / 1000;
      if (streamSec > 0.25 && _tokenCount >= 2) {
        _currentSpeed = _tokenCount / streamSec;
        if (speedEl) speedEl.textContent = _currentSpeed.toFixed(1) + ' tok/s';
      }
      var remainingTokens = Math.max(0, _targetTokenEstimate - _tokenCount);
      _estRemainingSec = Math.max(0, Math.round(remainingTokens / Math.max(1, _currentSpeed)));
      if (remainEl) remainEl.textContent = '~' + _estRemainingSec + 's';

      pct = Math.min(95, Math.round((_tokenCount / _targetTokenEstimate) * 100));
      if (fillEl) fillEl.style.width = Math.max(4, pct) + '%';
    } else {
      var warmupRemain = Math.max(0, Math.round(_warmupEstimateSec - _elapsedSec));
      if (remainEl) remainEl.textContent = '~' + (warmupRemain + Math.round(_targetTokenEstimate / _currentSpeed)) + 's';
      pct = Math.min(15, Math.round((_elapsedSec / (_warmupEstimateSec || 1)) * 15));
      if (fillEl) fillEl.style.width = Math.max(2, pct) + '%';
    }
  }

  function _stopTimer(success, barId, fillId) {
    if (_timerInterval) {
      clearInterval(_timerInterval);
      _timerInterval = null;
    }
    if (_tokenCount >= 4 && _firstTokenTime > 0) {
      var streamSec = (performance.now() - _firstTokenTime) / 1000;
      if (streamSec > 0.2) _lastMeasuredSpeed = _tokenCount / streamSec;
    }
    var fillEl = document.getElementById(fillId || 'ai-studio-progress-fill');
    if (fillEl) fillEl.style.width = success ? '100%' : '0%';
    setTimeout(function () {
      var bar = document.getElementById(barId || 'ai-studio-timer-bar');
      if (bar) bar.style.display = 'none';
    }, success ? 400 : 0);
  }

  /**
   * Identify primary identifier field for any database type
   */
  function mdbGetPrimaryFieldKey(typeKey) {
    if (typeKey === 'wordbanks') return 'word';
    if (typeKey === 'quotebanks') return 'quote';
    if (typeKey === 'dictations') return 'title';
    if (typeKey === 'gapfillbanks') return 'sentence';
    if (typeKey === 'errorbanks') return 'correct';
    if (typeKey === 'sentencebanks') return 'title';
    if (typeKey === 'storybanks') return 'title';
    if (typeKey === 'quizzes') return 'question';
    if (typeKey === 'references') return 'topic';
    if (typeKey === 'testbanks') return 'title';
    if (typeKey === 'competences' || typeKey === 'descriptors') return 'title';
    if (typeKey === 'phases') return 'title';
    if (typeKey === 'criteria') return 'name';
    if (typeKey === 'scales') return 'label';
    if (typeKey === 'chips') return 'type';
    if (typeKey === 'badgebanks') return 'label';
    if (typeKey === 'modebanks') return 'name';
    if (typeKey === 'rolebanks') return 'role';
    if (typeKey === 'reporttemplates') return 'name';
    return 'title';
  }

  var PLACEHOLDER_ECHOES = new Set([
    'value', 'traduction', 'item1', 'item2', 'first', 'second', '/.../', '...', 'n/a', 'na',
    'none', 'unknown', 'tbd', 'example', 'clear definition.', 'an example sentence.',
    'a brief pedagogical definition.', 'she used the term in a clear sentence.',
    '/ˈsæm.pəl/', 'ˈsæm.pəl',
    'natural french translation', 'natural german translation', 'natural italian translation',
    'standard ipa phonetic transcription', 'concise 1-sentence pedagogical definition',
    'natural illustrative sentence'
  ]);

  function _isPlaceholderEcho(val) {
    if (val === undefined || val === null) return true;
    var s = String(val).trim().toLowerCase();
    var unslashed = s.replace(/^\/+|\/+$/g, '').trim();
    return !s
      || !unslashed
      || PLACEHOLDER_ECHOES.has(s)
      || PLACEHOLDER_ECHOES.has(unslashed)
      || unslashed === 'ipa'
      || /^<[^>]+>$/.test(s)
      || /^natural\s+(?:french|german|italian)\s+translation\b/.test(s)
      || /^standard\s+ipa\b/.test(s)
      || /^(?:the\s+)?(?:definition|etymology|meaning|origin|example(?:\s+sentence)?)\s+(?:of|for)\s+['"]?[^'"]+['"]?\s+is(?:\s+as\s+follows)?[:.,]?$/.test(s)
      || /^this\s+is\s+an?\s+example(?:\s+of\s+(?:how\s+to\s+use|using)\b.*)?[:.,]?$/.test(s)
      || /^(?:here\s+(?:is|are)|below\s+(?:is|are)|as\s+follows)\b[^.!?]*[:.,]?$/.test(s);
  }

  function _parseBooleanField(val) {
    if (typeof val === 'boolean') return val;
    var s = String(val).trim().toLowerCase();
    if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
    if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
    return Boolean(val);
  }

  function _coerceFieldValue(val, fieldKey, fieldDef) {
    if (val === undefined || val === null || val === '') return undefined;
    var type = (fieldDef && fieldDef.type) || 'string';

    if (fieldKey === 'level' || fieldKey === 'cefr') {
      var cefrMatch = String(val).toUpperCase().match(/\b(A1|A2|B1|B2|C1|C2)\b/);
      return cefrMatch ? cefrMatch[1] : undefined;
    }

    if (type === 'array') {
      var isLongArr = Boolean(fieldDef && fieldDef.longArray);
      var arr = Array.isArray(val)
        ? val.map(function (x) { return String(x == null ? '' : x).trim(); })
        : String(val).split(isLongArr ? /\r?\n/ : /,\s*|\r?\n/).map(function (s) { return s.trim(); });
      arr = arr.filter(function (item) { return item && !_isPlaceholderEcho(item); });
      return arr.length > 0 ? arr : undefined;
    }

    if (type === 'boolean') {
      return _parseBooleanField(val);
    }

    if (type === 'number') {
      var num = typeof val === 'number' ? val : parseFloat(String(val).replace(/[^\d.-]/g, ''));
      return Number.isFinite(num) ? num : undefined;
    }

    if (type === 'object') {
      if (typeof val === 'object' && !Array.isArray(val)) return val;
      if (typeof val === 'string') {
        try {
          var parsedObj = JSON.parse(val);
          if (parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)) return parsedObj;
        } catch (_) {}
      }
      return undefined;
    }

    var forceSingle = Boolean(fieldDef && fieldDef._forceSingleString);
    var strVal;
    if (Array.isArray(val)) {
      var nonEmpty = val.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(function (item) { return item && !_isPlaceholderEcho(item); });
      strVal = forceSingle ? (nonEmpty[0] || '') : nonEmpty.join(', ');
    } else if (typeof val === 'object') {
      strVal = JSON.stringify(val);
    } else {
      strVal = String(val);
    }
    strVal = strVal.trim();
    if (forceSingle && (fieldKey === 'synonyms' || fieldKey === 'antonyms' || fieldKey === 'otherForms')) {
      strVal = strVal.split(/,\s*|\r?\n/)[0].trim();
    }
    if (_isPlaceholderEcho(strVal)) return undefined;
    if (fieldKey === 'partOfSpeech' || fieldKey === 'pos') strVal = strVal.toLowerCase();
    return strVal;
  }

  function _shouldAppendArrayField(typeKey, fieldKey) {
    return typeKey === 'chips' && fieldKey === 'items';
  }

  function _parseChipPhraseList(raw) {
    var sourceLines = Array.isArray(raw)
      ? raw.map(function (x) { return String(x == null ? '' : x); })
      : String(raw == null ? '' : raw).split(/\r?\n/);

    // If a single line contains multiple comma-separated phrases, split it carefully
    if (!Array.isArray(raw) && sourceLines.length === 1 && sourceLines[0].indexOf(',') !== -1) {
      var commaParts = sourceLines[0].split(/\s*,\s*/).map(function (p) { return p.trim(); }).filter(Boolean);
      if (commaParts.length >= 2) {
        sourceLines = commaParts;
      }
    }

    var preambleRe = /^(?:here (?:are|is)|sure\b|certainly\b|below (?:are|is)|suggested\b|observation (?:chips?|phrases?)|items|note:|example[s]?:)/i;
    var out = [];
    var seen = new Set();
    sourceLines.forEach(function (line) {
      var s = String(line || '').trim();
      if (!s) return;
      // Strip bullet / numbering prefixes
      s = s.replace(/^(?:[-*\u2022]+|\d+[.)]\s*)\s*/, '').trim();
      // Strip surrounding quotes / trailing punctuation like ; or ,
      s = s.replace(/^["'`]+|["'`,;:]+$/g, '').trim();
      if (!s) return;
      if (preambleRe.test(s) && s.endsWith(':')) return;
      if (preambleRe.test(s) && s.length > 35) return;
      if (/^items\s*:?$/i.test(s)) return;
      if (_isPlaceholderEcho(s)) return;
      // Ignore single-character garbage or overly long paragraph echoes
      if (s.length < 3 || s.length > 100) return;
      var lo = s.toLowerCase();
      if (!seen.has(lo)) {
        seen.add(lo);
        out.push(s);
      }
    });
    return out;
  }

  function _filterNewChipItems(existing, candidates) {
    var existingSet = new Set();
    var existingList = Array.isArray(existing) ? existing : _parseChipPhraseList(existing);
    existingList.forEach(function (item) {
      var k = String(item == null ? '' : item).trim().toLowerCase();
      if (k) existingSet.add(k);
    });
    var out = [];
    var seen = new Set();
    (Array.isArray(candidates) ? candidates : []).forEach(function (item) {
      var s = String(item == null ? '' : item).trim();
      var k = s.toLowerCase();
      if (s && !existingSet.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push(s);
      }
    });
    return out;
  }

  /**
   * Universal Schema-Driven Prompt Builder for missing fields
   */
  function mdbBuildPrompt(rec, typeKey, requestedFieldKeys, schema) {
    schema = schema || [];
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var primaryVal = rec[primaryKey] || rec.word || rec.title || rec.english || rec.name || rec.sentence || rec.quote || rec.rule || rec.question || rec.code || rec.label || '';

    // Collect already filled non-empty fields
    var filledEntries = [];
    Object.keys(rec || {}).forEach(function (k) {
      if (k.startsWith('_')) return;
      var v = rec[k];
      if (v === undefined || v === null || v === '') return;
      if (Array.isArray(v) && v.length === 0) return;
      filledEntries.push(k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : String(v)));
    });

    var fieldInstructions = [];
    var keySpecs = [];

    requestedFieldKeys.forEach(function (key) {
      var fieldDef = schema.find(function (f) { return f && f.key === key; }) || { key: key, type: 'string' };
      var typeDesc = fieldDef.type || 'string';
      var extra = '';
      if (Array.isArray(fieldDef.uniqueVals) && fieldDef.uniqueVals.length > 0) {
        extra = ' (Allowed choices: ' + fieldDef.uniqueVals.slice(0, 8).join(', ') + ')';
      }

      if (key === 'level' || key === 'cefr') {
        fieldInstructions.push('"' + key + '": Give the CEFR level (A1, A2, B1, B2, C1, or C2)' + (primaryVal ? (' of "' + primaryVal + '"') : ''));
        keySpecs.push('"' + key + '" (A1|A2|B1|B2|C1|C2)');
      } else if (key === 'partOfSpeech' || key === 'pos') {
        fieldInstructions.push('"' + key + '": Give the lowercase part of speech (noun, verb, adjective, adverb, preposition, conjunction, or phrase)' + (primaryVal ? (' of "' + primaryVal + '"') : ''));
        keySpecs.push('"' + key + '" (string)');
      } else if (key === 'ipa') {
        fieldInstructions.push('"' + key + '": Transcribe ' + (primaryVal ? ('"' + primaryVal + '"') : 'the term') + ' into standard IPA enclosed in slashes');
        keySpecs.push('"' + key + '" (string)');
      } else if (key === 'french' || key === 'german' || key === 'italian') {
        var langTitle = key.charAt(0).toUpperCase() + key.slice(1);
        fieldInstructions.push('"' + key + '": Translate ' + (primaryVal ? ('"' + primaryVal + '"') : 'the term') + ' into ' + langTitle);
        keySpecs.push('"' + key + '" (string)');
      } else if (key === 'definition') {
        fieldInstructions.push('"' + key + '": Write a concise 1-sentence pedagogical definition' + (primaryVal ? (' of "' + primaryVal + '"') : '') + '. Do NOT include the actual word itself in the definition; replace it with "it" or "they" instead');
        keySpecs.push('"' + key + '" (' + (typeDesc === 'array' ? 'array of strings' : 'string') + ')');
      } else if (key === 'exampleSentence') {
        fieldInstructions.push('"' + key + '": Write one natural illustrative sentence using "' + (primaryVal || 'the term') + '"');
        keySpecs.push('"' + key + '" (' + (typeDesc === 'array' ? 'array of strings' : 'string') + ')');
      } else if (key === 'etymology') {
        fieldInstructions.push('"' + key + '": Write a concise 1-sentence etymology (word origin)' + (primaryVal ? (' of "' + primaryVal + '"') : ''));
        keySpecs.push('"' + key + '" (string)');
      } else if (typeKey === 'chips' && key === 'items') {
        fieldInstructions.push('"' + key + '": 5 to 6 NEW, concrete, ready-to-click teacher observation phrases (2-7 words each) for this Grade Sheet category. Match the language and tone of any existing items. Do NOT repeat existing items.');
        keySpecs.push('"' + key + '" (array of concise observation phrase strings)');
      } else if (typeDesc === 'array') {
        fieldInstructions.push('"' + key + '": List of strings' + extra);
        keySpecs.push('"' + key + '" (array of strings)');
      } else if (typeDesc === 'boolean') {
        fieldInstructions.push('"' + key + '": true or false');
        keySpecs.push('"' + key + '" (boolean)');
      } else if (typeDesc === 'number') {
        fieldInstructions.push('"' + key + '": numeric value');
        keySpecs.push('"' + key + '" (number)');
      } else if (typeDesc === 'object') {
        fieldInstructions.push('"' + key + '": JSON object' + extra);
        keySpecs.push('"' + key + '" (object)');
      } else {
        fieldInstructions.push('"' + key + '": Provide value for ' + key + extra);
        keySpecs.push('"' + key + '" (string)');
      }
    });

    var systemPrompt = [
      'You are an expert curriculum and language education AI assistant autofilling educational database records.',
      'Respond ONLY with a single valid JSON object containing these exact keys: ' + keySpecs.join(', ') + '.',
      'Every value must be real, accurate content for the Primary Item. Do NOT copy instructions, field descriptions, or placeholders.',
      'Do not include markdown prose, code fences, or explanations.'
    ].join('\n');

    var userPrompt = [
      'Database Type: ' + typeKey,
      'Primary Item: ' + primaryVal,
      filledEntries.length > 0 ? ('Known Record Data:\n- ' + filledEntries.join('\n- ')) : '',
      'Tasks:\n- ' + fieldInstructions.join('\n- '),
      '\nReturn ONLY the JSON object:'
    ].filter(Boolean).join('\n\n');

    return {
      systemPrompt: systemPrompt,
      userPrompt: userPrompt
    };
  }

  var CATEGORICAL_CHOICE_KEYS = new Set([
    'level', 'cefr', 'partofspeech', 'pos', 'theme', 'category', 'type', 'difficulty', 'section', 'sourcelanguage'
  ]);

  var CONTEXT_PRIORITY_KEYS = [
    'word', 'sense', 'partOfSpeech', 'pos', 'definition',
    'french', 'english', 'german', 'italian', 'exampleSentence',
    'level', 'cefr', 'theme', 'domain', 'register', 'region', 'root'
  ];

  function _buildSingleFieldPlainPrompt(rec, typeKey, fieldKey, fieldDef, fileName) {
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var primaryVal = rec[primaryKey] || rec.word || rec.title || rec.english || rec.name || rec.sentence || rec.quote || rec.rule || rec.question || rec.code || rec.label || '';
    var itemLabel = primaryVal ? ('"' + primaryVal + '"') : 'the item';

    var rawKeys = Object.keys(rec || {}).filter(function (k) {
      if (k.startsWith('_') || k === fieldKey || k === 'id') return false;
      var v = rec[k];
      if (v === undefined || v === null || v === '') return false;
      if (Array.isArray(v) && v.length === 0) return false;
      return true;
    });
    rawKeys.sort(function (a, b) {
      var ia = CONTEXT_PRIORITY_KEYS.indexOf(a);
      var ib = CONTEXT_PRIORITY_KEYS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
    var filledEntries = rawKeys.slice(0, 8).map(function (k) {
      var v = rec[k];
      return k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : String(v));
    });
    var contextBlock = filledEntries.length > 0 ? ('Context:\n' + filledEntries.join('\n') + '\n\n') : '';

    var systemPrompt = 'You are a concise educational linguistics assistant. Reply with ONLY the requested value on a single line. Do not include quotes, JSON, labels, preambles, or explanations.';
    var userPrompt = '';
    var assistantPrefix = '';

    var _srcLangMap = { en: 'English', fr: 'French', de: 'German', it: 'Italian', es: 'Spanish', pt: 'Portuguese' };
    var _srcFileName = fileName || (rec && rec._src) || '';
    var _resolvedSrcLang = (typeof window !== 'undefined' && window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function')
      ? window.MdbCatalogMeta.resolveRecordLanguage(typeKey, _srcFileName, rec, '')
      : String((rec && (rec.sourceLanguage || rec.language || rec.lang)) || '').trim().toLowerCase();
    var _srcLangCode = _resolvedSrcLang.slice(0, 2);
    var _srcLangName = _srcLangMap[_srcLangCode] || 'the same language as the word';

    var wantsArray = Boolean(fieldDef && fieldDef.type === 'array');
    if (fieldKey === 'ipa') {
      systemPrompt = 'You are a precise linguistics assistant. Output ONLY the standard IPA phonetic transcription between slashes for ' + _srcLangName + ', or an empty string if unsure.';
      userPrompt = contextBlock + 'Give the standard IPA phonetic transcription (' + _srcLangName + ') of ' + itemLabel + '. Do not invent phonetics if unsure.';
      assistantPrefix = '/';
    } else if (fieldKey === 'french' || fieldKey === 'german' || fieldKey === 'italian') {
      var langTitle = fieldKey.charAt(0).toUpperCase() + fieldKey.slice(1);
      if (wantsArray) {
        systemPrompt = 'You are a precise bilingual dictionary assistant. Reply with ONLY 1 to 3 ' + langTitle + ' translations separated by commas, nothing else.';
        userPrompt = contextBlock + 'Translate ' + itemLabel + ' into ' + langTitle + '. Give 1 to 3 accurate equivalents separated by commas.';
      } else {
        systemPrompt = 'You are a precise bilingual dictionary assistant. Reply with ONLY the single best ' + langTitle + ' translation, nothing else.';
        userPrompt = contextBlock + 'Translate ' + itemLabel + ' into ' + langTitle + '.';
      }
    } else if (fieldKey === 'synonyms') {
      if (wantsArray) {
        systemPrompt = 'You are a precise thesaurus assistant. Reply with ONLY 2 to 4 synonyms in ' + _srcLangName + ' separated by commas. Do NOT output themes, categories, or explanations.';
        userPrompt = contextBlock + 'Give 2 to 4 synonyms in ' + _srcLangName + ' of ' + itemLabel + '.';
      } else {
        systemPrompt = 'You are a precise thesaurus assistant. Reply with ONLY 1 single best synonym in ' + _srcLangName + '. Do NOT output themes, categories, commas, or explanations.';
        userPrompt = contextBlock + 'Give 1 single best synonym in ' + _srcLangName + ' of ' + itemLabel + '.';
      }
    } else if (fieldKey === 'antonyms') {
      if (wantsArray) {
        systemPrompt = 'You are a precise thesaurus assistant. Reply with ONLY 2 to 4 antonyms in ' + _srcLangName + ' separated by commas. Do NOT output themes, categories, or explanations.';
        userPrompt = contextBlock + 'Give 2 to 4 antonyms in ' + _srcLangName + ' of ' + itemLabel + '.';
      } else {
        systemPrompt = 'You are a precise thesaurus assistant. Reply with ONLY 1 single best antonym in ' + _srcLangName + '. Do NOT output themes, categories, commas, or explanations.';
        userPrompt = contextBlock + 'Give 1 single best antonym in ' + _srcLangName + ' of ' + itemLabel + '.';
      }
    } else if (fieldKey === 'otherForms') {
      if (wantsArray) {
        systemPrompt = 'You are a precise linguistics assistant. Reply with ONLY related morphological word forms (noun, verb, adjective, adverb) separated by commas. Do NOT output CEFR levels.';
        userPrompt = contextBlock + 'Give related morphological word forms of ' + itemLabel + '.';
      } else {
        systemPrompt = 'You are a precise linguistics assistant. Reply with ONLY 1 single related morphological word form (noun, verb, adjective, or adverb). Do NOT output CEFR levels or commas.';
        userPrompt = contextBlock + 'Give 1 related morphological word form of ' + itemLabel + '.';
      }
    } else if (fieldKey === 'sourceLanguage') {
      systemPrompt = 'Reply with ONLY the 2-letter ISO 639-1 language code (e.g. en, fr, de, it).';
      userPrompt = 'What is the language code of ' + itemLabel + '?';
    } else if (fieldKey === 'definition') {
      userPrompt = contextBlock + 'Write 1 concise sentence defining ' + itemLabel + '. Start directly with the definition; do NOT write "The definition of...". Do NOT include the actual word ' + itemLabel + ' in the definition — replace it with "it" or "they" instead.';
    } else if (fieldKey === 'exampleSentence') {
      userPrompt = contextBlock + 'Write 1 natural sentence using ' + itemLabel + '. Output ONLY the sentence itself; do NOT write "This is an example...".';
    } else if (fieldKey === 'etymology') {
      userPrompt = contextBlock + 'Explain the linguistic origin (Latin, Old French, Greek, etc.) of ' + itemLabel + ' in 1 concise sentence. If you are not sure of the origin, reply "Unknown". Start directly with the origin; do NOT write "The etymology of...".';
    } else if (fieldKey === 'level' || fieldKey === 'cefr') {
      systemPrompt = 'Reply with ONLY one CEFR level code: A1, A2, B1, B2, C1, or C2.';
      userPrompt = contextBlock + 'What is the CEFR level of ' + itemLabel + '?';
    } else if (typeKey === 'chips' && fieldKey === 'items') {
      var existingChips = _parseChipPhraseList(rec && rec.items);
      var chipCategory = String((rec && (rec.type || rec.category || rec.label)) || primaryVal || '').trim();
      var chipSection = String((rec && rec.section) || '').trim();
      systemPrompt = [
        'You are an experienced school teacher writing reusable quick-click observation checklist phrases for student report cards and Grade Sheet.',
        'Output ONLY 5 to 6 concise, concrete observation phrases, one per line.',
        'Each phrase must be 2 to 7 words, directly describing observable student behavior, skill, or effort (e.g., "Volunteers readily", "Checks work carefully", "Needs prompting to stay focused").',
        'Match the exact language (English/French/German/Italian) of the category and existing items.',
        'Do NOT include bullets, numbers, quotes, labels, headings, or explanations.',
        existingChips.length > 0 ? 'Do NOT repeat or paraphrase any of the existing phrases listed below.' : ''
      ].filter(Boolean).join('\n');
      userPrompt = [
        chipSection ? ('Section: ' + chipSection) : '',
        chipCategory ? ('Category: ' + chipCategory) : ('Item: ' + itemLabel),
        existingChips.length > 0 ? ('Existing phrases (do NOT repeat these, write NEW complementary ones):\n- ' + existingChips.slice(0, 20).join('\n- ')) : '',
        'Write 5 to 6 new observation phrases, one per line:'
      ].filter(Boolean).join('\n\n');
    } else if (typeKey === 'chips' && fieldKey === 'section') {
      systemPrompt = 'Reply with ONLY a short section heading (2 to 4 words) grouping teacher observation chips, nothing else.';
      userPrompt = contextBlock + 'Suggest a concise section name for the observation chip category ' + itemLabel + ' (e.g. "General Observations", "Oral Skills", "Work Habits").';
    } else if (typeKey === 'chips' && fieldKey === 'color') {
      systemPrompt = 'Reply with ONLY a single 7-character hex color code like #6abf8e, nothing else.';
      userPrompt = contextBlock + 'Suggest a muted, readable hex color for the observation chip category ' + itemLabel + '.';
    } else if (fieldKey === 'partOfSpeech' || fieldKey === 'pos') {
      systemPrompt = 'Reply with ONLY one lowercase part of speech: noun, verb, adjective, adverb, preposition, conjunction, or phrase.';
      userPrompt = contextBlock + 'What is the part of speech of ' + itemLabel + '?';
    } else {
      var allowChoices = CATEGORICAL_CHOICE_KEYS.has(fieldKey.toLowerCase()) && fieldDef && Array.isArray(fieldDef.uniqueVals) && fieldDef.uniqueVals.length > 0;
      var extra = allowChoices
        ? (' (Allowed choices: ' + fieldDef.uniqueVals.slice(0, 8).join(', ') + ')')
        : '';
      var arrHint = wantsArray ? ' If multiple values apply, list them separated by commas.' : '';
      userPrompt = contextBlock + 'Provide the "' + fieldKey + '" for ' + itemLabel + extra + '.' + arrHint;
    }

    return {
      systemPrompt: systemPrompt,
      userPrompt: userPrompt,
      assistantPrefix: assistantPrefix
    };
  }

  function _cleanPlainFieldOutput(rawText, fieldKey, typeKey) {
    if (!rawText) return '';
    if (_shouldAppendArrayField(typeKey, fieldKey)) {
      return _parseChipPhraseList(rawText).join('\n');
    }
    var escapedKey = fieldKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var labelOnlyRe = new RegExp('^(?:' + escapedKey + '|ipa|french|german|italian|definition|sentence|etymology|level|cefr|synonyms?|antonyms?|other\\s*forms?|part\\s*of\\s*speech)\\s*:?$', 'i');
    var labelPrefixRe = new RegExp('^(?:' + escapedKey + '|ipa|french|german|italian|definition|sentence|etymology|level|cefr|synonyms?|antonyms?|other\\s*forms?|part\\s*of\\s*speech)\\s*:\\s*', 'i');
    var preamblePrefixRe = /^(?:(?:the\s+)?(?:definition|etymology|meaning|origin|example(?:\s+sentence)?)\s+(?:of|for)\s+['"]?[^'":]+['"]?\s+is(?:\s+as\s+follows)?\s*[:.,-]?\s*|this\s+is\s+an?\s+example(?:\s+of\s+(?:how\s+to\s+use|using)\b[^:]*)?\s*:\s*)/i;

    var lines = String(rawText).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) {
      return l && !labelOnlyRe.test(l) && !_isPlaceholderEcho(l);
    });
    var val = lines[0] || '';
    val = val.replace(labelPrefixRe, '').replace(preamblePrefixRe, '');
    val = val.replace(/^["'`]+|["'`,:]+$/g, '').trim();
    if (_isPlaceholderEcho(val)) return '';
    if (fieldKey === 'sourceLanguage' && val) {
      var langM = val.toLowerCase().match(/\b(en|fr|de|it|es|pt)\b/);
      if (langM) val = langM[1];
    }
    if (fieldKey === 'ipa' && val) {
      var ipaMatch = val.match(/\/([^\/\r\n]+)\//);
      if (ipaMatch && ipaMatch[1]) {
        val = '/' + ipaMatch[1].trim() + '/';
      } else {
        var innerIpa = val.replace(/^\[|\]$/g, '').replace(/^\/+|\/+$/g, '').trim();
        val = innerIpa ? ('/' + innerIpa + '/') : '';
      }
    }
    return val;
  }

  function _recoverRecordFieldsFromRaw(rawText, requestedFieldKeys) {
    if (!rawText || typeof rawText !== 'string') return null;
    // Fix unquoted IPA slashes like "ipa": /.../ -> "ipa": "/.../"
    var fixed = rawText.replace(/:\s*(\/[^\/\r\n]+\/)(\s*[,}\r\n])/g, ': "$1"$2');
    var firstBrace = fixed.indexOf('{');
    var lastBrace = fixed.lastIndexOf('}');
    if (firstBrace !== -1) {
      var slice = lastBrace > firstBrace ? fixed.slice(firstBrace, lastBrace + 1) : (fixed.slice(firstBrace) + '}');
      slice = slice.replace(/,\s*}/g, '}');
      try {
        var parsed = JSON.parse(slice);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch (_) {}
    }

    var recovered = {};
    var foundAny = false;
    requestedFieldKeys.forEach(function (k) {
      var ek = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var m = fixed.match(new RegExp('["\']?' + ek + '["\']?\\s*:\\s*(?:"([^"\\r\\n]+)"|\'([^\'\\r\\n]+)\'|([^,}\\r\\n]+))', 'i'));
      if (m) {
        var candidate = (m[1] || m[2] || m[3] || '').trim();
        if (candidate) {
          recovered[k] = candidate;
          foundAny = true;
        }
      }
    });
    return foundAny ? recovered : null;
  }

  /**
   * Generate AI predictions for missing fields in a single record
   */
  function _resolveAutofillModelId(explicitId) {
    if (explicitId) return String(explicitId).trim();
    try {
      if (global.MdbAiPrefs && typeof global.MdbAiPrefs.getModel === 'function') {
        var saved = global.MdbAiPrefs.getModel('autofill');
        if (saved) return saved;
      }
    } catch (_) {}
    return undefined;
  }

  async function mdbGenerateAiFields(rec, typeKey, requestedFieldKeys, schema, options) {
    if (!window.SlmService) {
      throw new Error('AI Service is unavailable.');
    }
    options = options || {};
    schema = schema || [];

    // Single-field plain-text path: run per-field for all scalar & array fields to prevent cross-field bleed and JSON truncation
    if (requestedFieldKeys && requestedFieldKeys.length >= 1 && typeof window.SlmService.generateText === 'function') {
      var scalarAndArrayKeys = [];
      var objectKeys = [];
      requestedFieldKeys.forEach(function (k) {
        var fDef = schema.find(function (f) { return f && f.key === k; }) || { key: k, type: 'string' };
        if (fDef.type === 'object') objectKeys.push(k);
        else scalarAndArrayKeys.push(k);
      });

      if (objectKeys.length === 0) {
        var perFieldOut = {};
        var lastRaw = '';
        var lastErr = null;
        for (var fi = 0; fi < scalarAndArrayKeys.length; fi++) {
          if (options.signal && options.signal.aborted) {
            return { ok: false, aborted: true };
          }
          var fKey = scalarAndArrayKeys[fi];
          var rawDef = schema.find(function (f) { return f && f.key === fKey; }) || { key: fKey, type: 'string' };
          var fmtOverride = (options.fieldFormatModes && options.fieldFormatModes[fKey]) || null;
          var fDef = fmtOverride
            ? Object.assign({}, rawDef, { type: fmtOverride === 'array' ? 'array' : 'string', _forceSingleString: fmtOverride === 'string' })
            : rawDef;
          if (typeof options.onFieldProgress === 'function') {
            try {
              options.onFieldProgress({
                index: fi + 1,
                total: scalarAndArrayKeys.length,
                fieldKey: fKey
              });
            } catch (_) {}
          }
          var plainPrompt = _buildSingleFieldPlainPrompt(rec, typeKey, fKey, fDef, options && options.fileName);
          var isChipItems = _shouldAppendArrayField(typeKey, fKey);
          var maxTok = (fKey === 'level' || fKey === 'cefr' || fKey === 'partOfSpeech' || fKey === 'pos' || fKey === 'sourceLanguage')
            ? 16
            : (isChipItems ? 140 : ((fKey === 'definition' || fKey === 'exampleSentence' || fKey === 'etymology') ? 80 : 56));
          var plainRes = await window.SlmService.generateText({
            modelId: _resolveAutofillModelId(options.modelId),
            systemPrompt: plainPrompt.systemPrompt,
            userPrompt: plainPrompt.userPrompt,
            assistantPrefix: plainPrompt.assistantPrefix || '',
            temperature: isChipItems ? 0.45 : 0.2,
            doSample: isChipItems,
            maxNewTokens: options.maxNewTokens || maxTok,
            stopOnJsonComplete: false,
            onToken: options.onToken || null,
            signal: options.signal || null,
            promptDownloadIfMissing: options.promptDownloadIfMissing !== false && fi === 0
          });
          if (plainRes && plainRes.aborted) {
            return { ok: false, aborted: true };
          }
          if (plainRes && plainRes.ok) {
            lastRaw = plainRes.text;
            var cleanedPlain = _cleanPlainFieldOutput(plainRes.text, fKey, typeKey);
            var coercedPlain = isChipItems
              ? _filterNewChipItems(rec && rec[fKey], _parseChipPhraseList(cleanedPlain))
              : _coerceFieldValue(cleanedPlain, fKey, fDef);
            if (isChipItems) {
              if (coercedPlain.length > 0) perFieldOut[fKey] = coercedPlain;
            } else if (coercedPlain !== undefined) {
              perFieldOut[fKey] = coercedPlain;
            }
          } else {
            lastErr = (plainRes && plainRes.error) || 'Could not generate AI response';
            if (lastErr === 'no-model-installed') {
              return { ok: false, aborted: false, error: lastErr };
            }
          }
        }
        if (Object.keys(perFieldOut).length > 0 || !lastErr) {
          return {
            ok: true,
            data: perFieldOut,
            rawText: lastRaw
          };
        }
        return {
          ok: false,
          aborted: false,
          error: lastErr || 'Could not generate AI response'
        };
      }
    }

    var promptData = mdbBuildPrompt(rec, typeKey, requestedFieldKeys, schema);
    var scaledTokens = Math.min(1024, Math.max(128, (requestedFieldKeys ? requestedFieldKeys.length : 1) * 72));

    var res = await window.SlmService.generateJson({
      modelId: _resolveAutofillModelId(options.modelId),
      systemPrompt: promptData.systemPrompt,
      userPrompt: promptData.userPrompt,
      assistantPrefix: '{',
      expectObject: true,
      temperature: 0.2,
      maxNewTokens: options.maxNewTokens || scaledTokens,
      onToken: options.onToken || null,
      signal: options.signal || null,
      promptDownloadIfMissing: options.promptDownloadIfMissing !== false
    });

    if (res && res.aborted) {
      return { ok: false, aborted: true };
    }

    var data = (res && res.ok && res.data) ? res.data : null;
    if (!data && res && res.rawText) {
      data = _recoverRecordFieldsFromRaw(res.rawText, requestedFieldKeys);
    }
    if (!data) {
      return {
        ok: false,
        aborted: false,
        error: (res && res.error) || 'Could not parse AI response'
      };
    }

    if (Array.isArray(data)) {
      data = data[0] || {};
    }

    var cleanedResult = {};
    requestedFieldKeys.forEach(function (k) {
      if (data[k] !== undefined && data[k] !== null && data[k] !== '') {
        var rawFieldDef = schema.find(function (f) { return f && f.key === k; }) || { key: k, type: 'string' };
        var fmtOverride = (options.fieldFormatModes && options.fieldFormatModes[k]) || null;
        var fieldDef = fmtOverride
          ? Object.assign({}, rawFieldDef, { type: fmtOverride === 'array' ? 'array' : 'string', _forceSingleString: fmtOverride === 'string' })
          : rawFieldDef;
        var coerced = _coerceFieldValue(data[k], k, fieldDef);
        if (coerced !== undefined) {
          cleanedResult[k] = coerced;
        }
      }
    });

    return {
      ok: true,
      data: cleanedResult,
      rawText: res.rawText
    };
  }

  /**
   * Single-field targeted generation
   */
  async function mdbGenerateSingleField(rec, fieldKey, schema, typeKey) {
    var res = await mdbGenerateAiFields(rec, typeKey || (window.S && window.S.typeKey) || 'wordbanks', [fieldKey], schema || (window.S && window.S.schema) || []);
    if (res && res.ok && res.data && res.data[fieldKey] !== undefined) {
      return res.data[fieldKey];
    }
    return null;
  }

  /**
   * Quick Field Autofill Trigger from form AI button
   */
  async function mdbTriggerFieldAiAutofill(fieldKey) {
    if (_isFieldGenerating) return;
    var el = document.getElementById('ff-' + fieldKey);
    if (!el) return;

    var typeKey = window.S ? window.S.typeKey : 'wordbanks';
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var primaryEl = document.getElementById('ff-' + primaryKey)
      || document.getElementById('ff-word')
      || document.getElementById('ff-title')
      || document.getElementById('ff-name')
      || document.getElementById('ff-sentence')
      || document.getElementById('ff-quote')
      || document.getElementById('ff-rule')
      || document.getElementById('ff-question')
      || document.querySelector('#edit-body input[type="text"]');

    var primaryVal = String((primaryEl && primaryEl.value != null) ? primaryEl.value : '').trim();
    if (!primaryVal && fieldKey !== primaryKey) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiSeedRequired', 'Please enter a word or title first.'), true);
      }
      if (primaryEl) primaryEl.focus();
      return;
    }

    // Collect current values
    var formRec = {};
    var activeSchema = window._activeFormSchema || (window.S && window.S.schema) || [];
    activeSchema.forEach(function (f) {
      if (!f || !f.key) return;
      var inputEl = document.getElementById('ff-' + f.key);
      if (inputEl) {
        if (inputEl.type === 'checkbox') {
          formRec[f.key] = !!inputEl.checked;
        } else if (inputEl.value !== undefined && inputEl.value !== null) {
          formRec[f.key] = String(inputEl.value).trim();
        }
      }
    });

    _isFieldGenerating = true;
    var origPlaceholder = el.placeholder;
    el.placeholder = _t('mdbAiGenerating', 'Generating...');
    el.disabled = true;
    var fieldAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    mdbOpenAiProgressPopover({
      title: _t('mdbAiPopTitle', 'AI Autofill'),
      status: _t('mdbAiPopFieldStatus', 'Generating "{field}"…').replace('{field}', fieldKey),
      meta: primaryVal ? (_t('mdbAiPopRecordMeta', 'Record: {term}').replace('{term}', primaryVal)) : '',
      indeterminate: true,
      onCancel: function () {
        if (fieldAbortCtrl) try { fieldAbortCtrl.abort(); } catch (_) {}
        if (window.SlmService && typeof window.SlmService.abort === 'function') window.SlmService.abort();
      }
    });

    try {
      var res = await mdbGenerateAiFields(formRec, typeKey, [fieldKey], activeSchema, {
        signal: fieldAbortCtrl ? fieldAbortCtrl.signal : null,
        onToken: function (_tok, partial) {
          mdbUpdateAiProgressPopover({ incrementToken: true, partialText: partial });
        }
      });
      if (res && res.aborted) {
        mdbFinishAiProgressPopover({ status: _t('mdbAiPopCancelled', 'Autofill cancelled.'), isError: false, autoHideMs: 1800 });
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Could not parse AI response');
      }
      var genVal = (res.data && res.data[fieldKey] !== undefined) ? res.data[fieldKey] : null;
      if (genVal !== null && genVal !== undefined) {
        var fieldDef = activeSchema.find(function (f) { return f && f.key === fieldKey; });
        if (el.type === 'checkbox') {
          el.checked = Boolean(genVal);
        } else if (el.tagName === 'SELECT') {
          var selStr = Array.isArray(genVal) ? genVal.join(', ') : String(genVal);
          var matchedOpt = Array.from(el.options).find(function (o) { return o.value.toLowerCase() === selStr.toLowerCase(); });
          if (matchedOpt) {
            el.value = matchedOpt.value;
          } else if (selStr) {
            var newOpt = document.createElement('option');
            newOpt.value = selStr;
            newOpt.textContent = selStr;
            el.appendChild(newOpt);
            el.value = selStr;
          }
        } else if (Array.isArray(genVal)) {
          var sep = (fieldDef && fieldDef.longArray) ? '\n' : ', ';
          if (_shouldAppendArrayField(typeKey, fieldKey)) {
            var existingChipsInInput = _parseChipPhraseList(el.value);
            var addedChips = _filterNewChipItems(existingChipsInInput, genVal);
            if (addedChips.length === 0) {
              mdbFinishAiProgressPopover({ status: 'All suggested chips were already in the list.', isError: false });
              if (typeof window.showToast === 'function') {
                window.showToast('All suggested chips were already in the list.');
              }
              return;
            }
            el.value = existingChipsInInput.concat(addedChips).join(sep);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.classList.add('ai-pulsing-input');
            setTimeout(function () { el.classList.remove('ai-pulsing-input'); }, 1400);
            var addedMsg = 'Added ' + addedChips.length + ' new observation chip(s) (existing items preserved).';
            mdbFinishAiProgressPopover({ status: addedMsg, isError: false });
            if (typeof window.showToast === 'function') {
              window.showToast(addedMsg);
            }
            return;
          }
          el.value = genVal.join(sep);
        } else if (typeof genVal === 'object') {
          el.value = JSON.stringify(genVal, null, 2);
        } else {
          el.value = String(genVal);
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.classList.add('ai-pulsing-input');
        setTimeout(function () { el.classList.remove('ai-pulsing-input'); }, 1400);

        mdbFinishAiProgressPopover({ status: _t('mdbAutofillApplied', 'Field completed by AI.'), isError: false });
        if (typeof window.showToast === 'function') {
          window.showToast(_t('mdbAutofillApplied', 'Field completed by AI.'));
        }
      } else {
        mdbFinishAiProgressPopover({ status: 'AI could not determine a value for ' + fieldKey, isError: true });
        if (typeof window.showToast === 'function') {
          window.showToast('AI could not determine a value for ' + fieldKey, true);
        }
      }
    } catch (err) {
      console.warn('[MdbAiService] Single field autofill error:', err);
      var errMsg = (err && err.message ? err.message : String(err));
      mdbFinishAiProgressPopover({ status: 'AI Autofill: ' + errMsg, isError: true });
      if (typeof window.showToast === 'function') {
        window.showToast('AI Autofill: ' + errMsg, true);
      }
    } finally {
      _isFieldGenerating = false;
      el.disabled = false;
      el.placeholder = origPlaceholder;
      if (document.body.contains(el)) el.focus();
    }
  }

  /**
   * Direct single-cell AI autofill from table right-click context menu (no modal).
   * Streams progress into the persistent AI popover and updates the cell in-place.
   */
  async function mdbTriggerCellAiAutofill(fi, ri, fieldKey, td) {
    if (_isFieldGenerating) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiGenerating', 'Generating...'), true);
      }
      return;
    }
    var fileObj = window.S && window.S.files && window.S.files[Number(fi)];
    var rec = fileObj && fileObj.records && fileObj.records[Number(ri)];
    if (!rec || !fieldKey) return;

    var typeKey = (window.S && window.S.typeKey) || 'wordbanks';
    if (typeKey === 'wordbanks' && fieldKey === 'picture') return;

    var schema = (window.S && window.S.schema) || [];
    var fieldDef = schema.find(function (f) { return f && f.key === fieldKey; }) || { key: fieldKey };
    var fieldLabel = _formatFieldLabel(fieldDef) || fieldKey;

    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var rawPrimary = rec[primaryKey] != null ? rec[primaryKey]
      : (rec.word != null ? rec.word
      : (rec.title != null ? rec.title
      : (rec.name != null ? rec.name
      : (rec.sentence != null ? rec.sentence
      : (rec.quote != null ? rec.quote
      : (rec.rule != null ? rec.rule
      : (rec.question != null ? rec.question : '')))))));
    var primaryVal = Array.isArray(rawPrimary) ? rawPrimary.join(', ').trim() : String(rawPrimary || '').trim();

    if (!primaryVal && fieldKey !== primaryKey) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiSeedRequired', 'Please enter a word or title first.'), true);
      }
      return;
    }

    var cellEl = td && document.body.contains(td)
      ? td
      : document.querySelector('td.cell-editable[data-fi="' + Number(fi) + '"][data-ri="' + Number(ri) + '"][data-key="' + fieldKey + '"]');

    _isFieldGenerating = true;
    if (cellEl) cellEl.classList.add('cell-ai-generating');

    var cellAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    mdbOpenAiProgressPopover({
      title: _t('mdbAiPopTitle', 'AI Autofill'),
      status: _t('mdbAiPopFieldStatus', 'Generating "{field}"…').replace('{field}', fieldLabel),
      meta: primaryVal ? (_t('mdbAiPopRecordMeta', 'Record: {term}').replace('{term}', primaryVal)) : '',
      indeterminate: true,
      onCancel: function () {
        if (cellAbortCtrl) try { cellAbortCtrl.abort(); } catch (_) {}
        if (window.SlmService && typeof window.SlmService.abort === 'function') window.SlmService.abort();
      }
    });

    try {
      var res = await mdbGenerateAiFields(rec, typeKey, [fieldKey], schema, {
        signal: cellAbortCtrl ? cellAbortCtrl.signal : null,
        onToken: function (_tok, partial) {
          mdbUpdateAiProgressPopover({ incrementToken: true, partialText: partial });
        }
      });
      if (res && res.aborted) {
        mdbFinishAiProgressPopover({ status: _t('mdbAiPopCancelled', 'Autofill cancelled.'), isError: false, autoHideMs: 1800 });
        return;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Could not parse AI response');
      }
      var genVal = (res.data && res.data[fieldKey] !== undefined) ? res.data[fieldKey] : null;
      if (genVal !== null && genVal !== undefined) {
        if (typeof window.mdbApplyCellAiValue === 'function') {
          await window.mdbApplyCellAiValue(Number(fi), Number(ri), fieldKey, genVal, cellEl);
        } else {
          rec[fieldKey] = genVal;
        }
        mdbFinishAiProgressPopover({ status: _t('mdbAutofillApplied', 'Field completed by AI.'), isError: false });
        if (typeof window.showToast === 'function') {
          window.showToast(_t('mdbAutofillApplied', 'Field completed by AI.'));
        }
      } else {
        mdbFinishAiProgressPopover({ status: 'AI could not determine a value for ' + fieldLabel, isError: true });
        if (typeof window.showToast === 'function') {
          window.showToast('AI could not determine a value for ' + fieldLabel, true);
        }
      }
    } catch (err) {
      console.warn('[MdbAiService] Cell autofill error:', err);
      var errMsg = (err && err.message ? err.message : String(err));
      mdbFinishAiProgressPopover({ status: 'AI Autofill: ' + errMsg, isError: true });
      if (typeof window.showToast === 'function') {
        window.showToast('AI Autofill: ' + errMsg, true);
      }
    } finally {
      _isFieldGenerating = false;
      if (cellEl) cellEl.classList.remove('cell-ai-generating');
    }
  }

  /**
   * Ask the user which fields they want to autocomplete before running AI / local lookup.
   * Resolves with an array of selected field keys, or null if cancelled.
   */
  var _activeFieldPickerResolve = null;

  function mdbCloseAiFieldPicker(resultKeys) {
    var modalBg = document.getElementById('ai-field-picker-bg');
    if (modalBg) modalBg.classList.add('hidden');
    if (typeof _activeFieldPickerResolve === 'function') {
      var resolve = _activeFieldPickerResolve;
      _activeFieldPickerResolve = null;
      resolve(resultKeys || null);
    }
  }

  function _formatFieldLabel(f) {
    if (!f) return '';
    if (f.customLabel) return String(f.customLabel);
    if (f.label) return String(f.label);
    if (typeof window.cap === 'function') return window.cap(f.key);
    return String(f.key || '').replace(/([A-Z])/g, ' $1').replace(/^./, function (c) { return c.toUpperCase(); }).trim();
  }

  function mdbPromptFieldsForAutofill(opts) {
    opts = opts || {};
    var schema = Array.isArray(opts.schema) ? opts.schema : [];
    var emptySet = opts.emptySet instanceof Set ? opts.emptySet : new Set();
    var seedTerm = String(opts.seedTerm || '').trim();

    var modalBg = document.getElementById('ai-field-picker-bg');
    var listEl = document.getElementById('ai-fp-fields-list');
    var seedEl = document.getElementById('ai-fp-seed');
    var runBtn = document.getElementById('ai-fp-run-btn');
    var cancelBtn = document.getElementById('ai-fp-cancel-btn');
    var closeBtn = document.getElementById('ai-fp-close-btn');
    var allBtn = document.getElementById('ai-fp-all-btn');
    var noneBtn = document.getElementById('ai-fp-none-btn');
    var emptyBtn = document.getElementById('ai-fp-empty-btn');

    if (!modalBg || !listEl || schema.length === 0) {
      return Promise.resolve(Array.from(emptySet));
    }

    // Cancel any stale open picker
    if (typeof _activeFieldPickerResolve === 'function') {
      mdbCloseAiFieldPicker(null);
    }

    if (seedEl) seedEl.textContent = seedTerm;

    var typeKey = (window.S && window.S.typeKey) || 'wordbanks';
    var modelSel = document.getElementById('ai-fp-model-select');
    if (modelSel && global.MdbAiPrefs && typeof global.MdbAiPrefs.populateModelSelect === 'function') {
      global.MdbAiPrefs.populateModelSelect(modelSel, 'autofill');
    }
    var savedFields = (global.MdbAiPrefs && typeof global.MdbAiPrefs.getFieldPickerFields === 'function')
      ? global.MdbAiPrefs.getFieldPickerFields(typeKey)
      : null;
    var savedFieldSet = Array.isArray(savedFields) && savedFields.length > 0 ? new Set(savedFields) : null;

    var emptyBadgeText = _t('mdbAiFieldEmptyBadge', 'empty');
    var filledBadgeText = _t('mdbAiFieldFilledBadge', 'filled');

    listEl.innerHTML = schema.map(function (f) {
      var isEmpty = emptySet.has(f.key);
      var isChecked = savedFieldSet ? savedFieldSet.has(f.key) : isEmpty;
      var label = _formatFieldLabel(f);
      var badgeStyle = isEmpty
        ? 'background:#dcfce7;color:#166534;border:1px solid #166534;'
        : 'background:#fef3c7;color:#854d0e;border:1px solid #854d0e;';
      var badgeLabel = isEmpty ? emptyBadgeText : filledBadgeText;
      return [
        '<label style="display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;font-size:0.8rem;padding:6px 8px;border-radius:6px;border:1.5px solid #333333;background:#ffffff;box-shadow:2px 2px 0 #555555;font-weight:600;">',
        '  <span style="display:flex;align-items:center;gap:6px;min-width:0;">',
        '    <input type="checkbox" class="ai-fp-cb" data-field="' + _escapeHtml(f.key) + '" data-empty="' + (isEmpty ? '1' : '0') + '" ' + (isChecked ? 'checked' : '') + ' style="accent-color:#222222;flex-shrink:0;" />',
        '    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + _escapeHtml(label) + '">' + _escapeHtml(label) + '</span>',
        '  </span>',
        '  <span style="font-size:0.65rem;font-weight:800;padding:1px 5px;border-radius:4px;flex-shrink:0;' + badgeStyle + '">' + _escapeHtml(badgeLabel) + '</span>',
        '</label>'
      ].join('');
    }).join('');

    function syncRunBtn() {
      var checkedCount = listEl.querySelectorAll('.ai-fp-cb:checked').length;
      if (runBtn) runBtn.disabled = (checkedCount === 0);
    }
    syncRunBtn();

    return new Promise(function (resolve) {
      _activeFieldPickerResolve = resolve;

      listEl.onchange = syncRunBtn;
      if (allBtn) {
        allBtn.onclick = function () {
          listEl.querySelectorAll('.ai-fp-cb').forEach(function (cb) { cb.checked = true; });
          syncRunBtn();
        };
      }
      if (noneBtn) {
        noneBtn.onclick = function () {
          listEl.querySelectorAll('.ai-fp-cb').forEach(function (cb) { cb.checked = false; });
          syncRunBtn();
        };
      }
      if (emptyBtn) {
        emptyBtn.onclick = function () {
          listEl.querySelectorAll('.ai-fp-cb').forEach(function (cb) {
            cb.checked = (cb.getAttribute('data-empty') === '1');
          });
          syncRunBtn();
        };
      }
      if (cancelBtn) cancelBtn.onclick = function () { mdbCloseAiFieldPicker(null); };
      if (closeBtn) closeBtn.onclick = function () { mdbCloseAiFieldPicker(null); };
      modalBg.onclick = function (e) {
        if (e.target === modalBg) mdbCloseAiFieldPicker(null);
      };
      if (runBtn) {
        runBtn.onclick = function () {
          var chosen = [];
          listEl.querySelectorAll('.ai-fp-cb:checked').forEach(function (cb) {
            var k = cb.getAttribute('data-field');
            if (k) chosen.push(k);
          });
          if (chosen.length && global.MdbAiPrefs && typeof global.MdbAiPrefs.saveFieldPickerFields === 'function') {
            global.MdbAiPrefs.saveFieldPickerFields(typeKey, chosen);
          }
          mdbCloseAiFieldPicker(chosen.length ? chosen : null);
        };
      }

      modalBg.classList.remove('hidden');
    });
  }

  /**
   * Single-Record Autofill Trigger from Form (#edit-bg)
   */
  async function mdbTriggerFormAiAutofill() {
    if (_isRecordAutofillRunning) return;
    var typeKey = window.S ? window.S.typeKey : 'wordbanks';
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var primaryEl = document.getElementById('ff-' + primaryKey)
      || document.getElementById('ff-word')
      || document.getElementById('ff-title')
      || document.getElementById('ff-name')
      || document.getElementById('ff-sentence')
      || document.getElementById('ff-quote')
      || document.getElementById('ff-rule')
      || document.getElementById('ff-question')
      || document.querySelector('#edit-body input[type="text"]');

    var primaryVal = String((primaryEl && primaryEl.value != null) ? primaryEl.value : '').trim();
    if (!primaryVal) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiSeedRequired', 'Please enter a word, title, or seed term first.'), true);
      }
      if (primaryEl) primaryEl.focus();
      return;
    }

    var formRec = {};
    var activeSchema = window._activeFormSchema || (window.S && window.S.schema) || [];
    var eligibleFields = [];
    var missingKeys = [];

    activeSchema.forEach(function (f) {
      if (!f || !f.key || f.key.startsWith('_')) return;
      var el = document.getElementById('ff-' + f.key);
      if (el) {
        if (el.type === 'checkbox') {
          formRec[f.key] = !!el.checked;
        } else if (el.value !== undefined && el.value !== null) {
          var val = String(el.value).trim();
          formRec[f.key] = val;
          if (!val) missingKeys.push(f.key);
        } else {
          missingKeys.push(f.key);
        }
      } else {
        missingKeys.push(f.key);
      }
      if (f.key !== primaryKey) eligibleFields.push(f);
    });

    if (eligibleFields.length === 0) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiAllFieldsFilled', 'All form fields are already filled!'));
      }
      return;
    }

    var selectedKeys = await mdbPromptFieldsForAutofill({
      seedTerm: primaryVal,
      schema: eligibleFields,
      emptySet: new Set(missingKeys)
    });
    if (!selectedKeys || selectedKeys.length === 0) return;

    _isRecordAutofillRunning = true;
    var btn = document.getElementById('mdb-ai-autofill-btn');
    var originalBtnHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" style="animation:spin 1s linear infinite;" alt="" /> ' + _t('mdbAiGenerating', 'Generating...');
    }

    try {
      if (typeof window.ensureAutofillCacheLoaded === 'function') {
        await window.ensureAutofillCacheLoaded(typeKey);
      }
      var localHits = (typeof window.findAutofillHits === 'function') ? window.findAutofillHits(primaryVal, typeKey) : [];
      if (window.S && window.S.editMode === 'edit' && window.S.editFI !== null && window.S.editRI !== null) {
        var curFile = window.S.files && window.S.files[window.S.editFI];
        var curRec = curFile && curFile.records && curFile.records[window.S.editRI];
        if (curFile && curRec) {
          var normCurName = String(curFile.name || '').replace(/\\/g, '/');
          localHits = localHits.filter(function (h) { return !(String(h.filename || '').replace(/\\/g, '/') === normCurName && h.rec === curRec); });
        }
      }
      var targetSet = new Set(selectedKeys);
      var fieldSuggestions = {};
      var sources = new Set();

      localHits.forEach(function (hit) {
        sources.add(hit.filename);
        var r = hit.rec;
        Object.keys(r || {}).forEach(function (k) {
          if (k.startsWith('_') || k === primaryKey || !targetSet.has(k)) return;
          var v = r[k];
          if (v === undefined || v === null || v === '') return;
          if (Array.isArray(v) && v.length === 0) return;
          if (!fieldSuggestions[k]) fieldSuggestions[k] = [];
          var vStr = JSON.stringify(v);
          if (!fieldSuggestions[k].some(function (ex) { return JSON.stringify(ex.val) === vStr; })) {
            fieldSuggestions[k].push({ val: v, filename: hit.filename, isAi: false });
          }
        });
      });

      var stillNeeded = selectedKeys.filter(function (k) { return !fieldSuggestions[k] || fieldSuggestions[k].length === 0; });
      var aiAborted = false;

      if (stillNeeded.length > 0) {
        var formAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        mdbOpenAiProgressPopover({
          title: _t('mdbAiPopTitle', 'AI Autofill'),
          status: _t('mdbAiPopFieldsStatus', 'Generating {count} field(s) with AI…').replace('{count}', stillNeeded.length),
          meta: stillNeeded.join(', '),
          indeterminate: true,
          onCancel: function () {
            if (formAbortCtrl) try { formAbortCtrl.abort(); } catch (_) {}
            if (window.SlmService && typeof window.SlmService.abort === 'function') window.SlmService.abort();
          }
        });
        var aiRes = await mdbGenerateAiFields(formRec, typeKey, stillNeeded, activeSchema, {
          signal: formAbortCtrl ? formAbortCtrl.signal : null,
          onFieldProgress: function (fp) {
            var pct = Math.round(((fp.index - 1) / Math.max(1, fp.total)) * 100);
            mdbUpdateAiProgressPopover({
              status: '[' + fp.index + ' / ' + fp.total + '] ' + _t('mdbAiPopFieldStatus', 'Generating "{field}"…').replace('{field}', fp.fieldKey),
              percent: pct
            });
          },
          onToken: function (_tok, partial) {
            mdbUpdateAiProgressPopover({ incrementToken: true, partialText: partial });
          }
        });
        if (aiRes && aiRes.aborted) {
          aiAborted = true;
          mdbFinishAiProgressPopover({ status: _t('mdbAiPopCancelled', 'Autofill cancelled.'), isError: false, autoHideMs: 1800 });
        } else if (aiRes && aiRes.ok && aiRes.data) {
          sources.add('Offline AI (SLM)');
          Object.keys(aiRes.data).forEach(function (k) {
            var v = aiRes.data[k];
            if (v !== undefined && v !== null && v !== '') {
              if (!fieldSuggestions[k]) fieldSuggestions[k] = [];
              fieldSuggestions[k].push({ val: v, filename: 'AI Model', isAi: true });
            }
          });
          mdbFinishAiProgressPopover({ status: _t('mdbAiPopDone', 'AI suggestions ready.'), isError: false });
        } else if (aiRes && !aiRes.ok && Object.keys(fieldSuggestions).length === 0) {
          throw new Error(aiRes.error || 'Could not parse AI response');
        } else {
          mdbCloseAiProgressPopover();
        }
      }

      if (Object.keys(fieldSuggestions).length === 0) {
        if (!aiAborted && typeof window.showToast === 'function') {
          window.showToast(_t('mdbAutofillNoMatches', 'No matches found.'), true);
        }
        return;
      }

      window._autofillPendingSuggestions = fieldSuggestions;
      window._autofillContext = { mode: 'form' };
      mdbRenderAutofillModalUi(localHits, sources, fieldSuggestions, null);
    } catch (err) {
      console.warn('[MdbAiService] Autofill error:', err);
      var formErrMsg = (err && err.message ? err.message : String(err));
      mdbFinishAiProgressPopover({ status: 'AI Autofill: ' + formErrMsg, isError: true });
      if (typeof window.showToast === 'function') {
        window.showToast('AI Autofill: ' + formErrMsg, true);
      }
    } finally {
      _isRecordAutofillRunning = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalBtnHtml;
      }
    }
  }

  /**
   * Render the Suggestions Modal (#autofill-bg)
   */
  function mdbRenderAutofillModalUi(hits, sources, fieldSuggestions, rec) {
    var body = document.getElementById('autofill-body');
    if (!body) return;

    var sourcesArr = Array.from(sources);
    var html = [
      '<div style="font-size:0.83rem;color:#555;margin-bottom:12px;">',
      '  <div style="font-weight:700;color:#222;">' + (sourcesArr.length > 0 ? ('Sources: ' + _escapeHtml(sourcesArr.join(', '))) : '') + '</div>',
      '</div>',
      '<div style="font-size:0.82rem;font-weight:700;margin-bottom:8px;">' + _t('mdbAutofillSelectFields', 'Select fields to apply:') + '</div>',
      '<div style="display:flex;flex-direction:column;gap:10px;max-height:360px;overflow-y:auto;padding-right:4px;">'
    ];

    Object.keys(fieldSuggestions).forEach(function (fieldKey) {
      var candidateList = fieldSuggestions[fieldKey];
      var primaryCand = candidateList[0];
      var isAi = Boolean(primaryCand && primaryCand.isAi);

      var isChipItemsAppend = _shouldAppendArrayField((window.S && window.S.typeKey) || '', fieldKey);
      var displayVal = '';
      if (Array.isArray(primaryCand.val)) {
        displayVal = isChipItemsAppend ? primaryCand.val.join('\n') : primaryCand.val.join(', ');
      } else if (typeof primaryCand.val === 'object' && primaryCand.val !== null) {
        displayVal = JSON.stringify(primaryCand.val);
      } else {
        displayVal = String(primaryCand.val);
      }

      var appendBadgeHtml = isChipItemsAppend
        ? '<span style="display:inline-flex;align-items:center;gap:3px;background:#e2c96e;color:#1e1e1e;font-size:0.65rem;font-weight:800;padding:2px 6px;border-radius:4px;border:1px solid #333333;margin-left:6px;">+ APPEND</span>'
        : '';
      var badgeHtml = isAi
        ? '<span style="display:inline-flex;align-items:center;gap:3px;background:#8b7cc2;color:#ffffff;font-size:0.65rem;font-weight:800;padding:2px 6px;border-radius:4px;border:1px solid #333333;margin-left:6px;"><img src="../assets/icons/sparkles.svg" style="width:10px;height:10px;" alt="" /> AI</span>'
        : '<span style="display:inline-flex;align-items:center;gap:3px;background:#6abf8e;color:#ffffff;font-size:0.65rem;font-weight:800;padding:2px 6px;border-radius:4px;border:1px solid #333333;margin-left:6px;">DB (' + _escapeHtml(primaryCand.filename || 'local') + ')</span>';

      html.push([
        '<div style="border:1.5px solid #333333;border-radius:6px;padding:8px 10px;background:#ffffff;box-shadow:2px 2px 0 #555555;">',
        '  <label style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;margin-bottom:4px;">',
        '    <span style="font-weight:800;font-size:0.82rem;color:#1e1e1e;display:flex;align-items:center;">',
        '      <input type="checkbox" class="af-field-cb" data-field="' + _escapeHtml(fieldKey) + '" checked style="margin-right:8px;accent-color:#1e1e1e;" />',
        '      ' + _escapeHtml(fieldKey),
        '      ' + badgeHtml + appendBadgeHtml,
        '    </span>',
        '  </label>',
        '  <div style="font-size:0.78rem;color:#444444;background:#f5f5f0;padding:6px 8px;border-radius:4px;border:1px solid #ddd;word-break:break-word;white-space:' + (isChipItemsAppend ? 'pre-line' : 'normal') + ';font-family:inherit;">',
        '    ' + _escapeHtml(displayVal),
        '  </div>',
        '</div>'
      ].join('\n'));
    });

    html.push('</div>');
    body.innerHTML = html.join('\n');

    var modalBg = document.getElementById('autofill-bg');
    if (modalBg) modalBg.classList.remove('hidden');
  }

  /**
   * Row Context Menu Autofill Trigger (Hybrid Local DB + AI Fallback)
   */
  async function mdbTriggerRecordAutofill(fi, ri) {
    if (_isRecordAutofillRunning) return;
    var file = window.S && window.S.files && window.S.files[fi];
    if (!file || !file.records[ri]) return;
    var rec = file.records[ri];
    var typeKey = window.S.typeKey;
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var targetWord = rec[primaryKey] || rec.word || rec.title || rec.english || rec.name || rec.sentence || rec.quote || rec.rule || rec.question || rec.code || rec.label || '';

    if (!targetWord) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAutofillNoWord', 'Please enter a word or title first.'), true);
      }
      return;
    }

    var activeSchema = (window.S && window.S.schema) || [];
    var eligibleFields = [];
    var missingKeys = [];
    activeSchema.forEach(function (f) {
      if (!f || !f.key || f.key.startsWith('_')) return;
      var v = rec[f.key];
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) {
        missingKeys.push(f.key);
      }
      if (f.key !== primaryKey) eligibleFields.push(f);
    });

    if (eligibleFields.length === 0) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiAllFieldsFilled', 'All fields are already filled!'));
      }
      return;
    }

    var selectedKeys = await mdbPromptFieldsForAutofill({
      seedTerm: targetWord,
      schema: eligibleFields,
      emptySet: new Set(missingKeys)
    });
    if (!selectedKeys || selectedKeys.length === 0) return;

    _isRecordAutofillRunning = true;
    try {
      if (typeof window.ensureAutofillCacheLoaded === 'function') {
        await window.ensureAutofillCacheLoaded(typeKey);
      }
      var normFileName = String(file.name || '').replace(/\\/g, '/');
      var localHits = (typeof window.findAutofillHits === 'function')
        ? window.findAutofillHits(targetWord, typeKey).filter(function (h) { return !(String(h.filename || '').replace(/\\/g, '/') === normFileName && h.rec === rec); })
        : [];

      var targetSet = new Set(selectedKeys);
      var fieldSuggestions = {};
      var sources = new Set();

      localHits.forEach(function (hit) {
        sources.add(hit.filename);
        var r = hit.rec;
        Object.keys(r || {}).forEach(function (k) {
          if (k.startsWith('_') || k === primaryKey || !targetSet.has(k)) return;
          var v = r[k];
          if (v === undefined || v === null || v === '') return;
          if (Array.isArray(v) && v.length === 0) return;
          if (!fieldSuggestions[k]) fieldSuggestions[k] = [];
          var vStr = JSON.stringify(v);
          if (!fieldSuggestions[k].some(function (ex) { return JSON.stringify(ex.val) === vStr; })) {
            fieldSuggestions[k].push({ val: v, filename: hit.filename, isAi: false });
          }
        });
      });

      var stillNeeded = selectedKeys.filter(function (k) { return !fieldSuggestions[k] || fieldSuggestions[k].length === 0; });
      var aiAborted = false;

      if (stillNeeded.length > 0) {
        var recAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        mdbOpenAiProgressPopover({
          title: _t('mdbAiPopTitle', 'AI Autofill'),
          status: _t('mdbAiPopFieldsStatus', 'Generating {count} field(s) with AI…').replace('{count}', stillNeeded.length),
          meta: (_t('mdbAiPopRecordMeta', 'Record: {term}').replace('{term}', targetWord)) + ' • ' + stillNeeded.join(', '),
          indeterminate: true,
          onCancel: function () {
            if (recAbortCtrl) try { recAbortCtrl.abort(); } catch (_) {}
            if (window.SlmService && typeof window.SlmService.abort === 'function') window.SlmService.abort();
          }
        });
        var aiRes = await mdbGenerateAiFields(rec, typeKey, stillNeeded, activeSchema, {
          signal: recAbortCtrl ? recAbortCtrl.signal : null,
          onFieldProgress: function (fp) {
            var pct = Math.round(((fp.index - 1) / Math.max(1, fp.total)) * 100);
            mdbUpdateAiProgressPopover({
              status: '[' + fp.index + ' / ' + fp.total + '] ' + _t('mdbAiPopFieldStatus', 'Generating "{field}"…').replace('{field}', fp.fieldKey),
              percent: pct
            });
          },
          onToken: function (_tok, partial) {
            mdbUpdateAiProgressPopover({ incrementToken: true, partialText: partial });
          }
        });
        if (aiRes && aiRes.aborted) {
          aiAborted = true;
          mdbFinishAiProgressPopover({ status: _t('mdbAiPopCancelled', 'Autofill cancelled.'), isError: false, autoHideMs: 1800 });
        } else if (aiRes && aiRes.ok && aiRes.data) {
          sources.add('Offline AI (SLM)');
          Object.keys(aiRes.data).forEach(function (k) {
            var v = aiRes.data[k];
            if (v !== undefined && v !== null && v !== '') {
              if (!fieldSuggestions[k]) fieldSuggestions[k] = [];
              fieldSuggestions[k].push({ val: v, filename: 'AI Model', isAi: true });
            }
          });
          mdbFinishAiProgressPopover({ status: _t('mdbAiPopDone', 'AI suggestions ready.'), isError: false });
        } else if (aiRes && !aiRes.ok && Object.keys(fieldSuggestions).length === 0) {
          throw new Error(aiRes.error || 'Could not parse AI response');
        } else {
          mdbCloseAiProgressPopover();
        }
      }

      if (Object.keys(fieldSuggestions).length === 0) {
        if (!aiAborted && typeof window.showToast === 'function') {
          window.showToast(_t('mdbAutofillNoMatches', 'No matching data found.'), true);
        }
        return;
      }

      window._autofillPendingSuggestions = fieldSuggestions;
      window._autofillContext = { mode: 'record', fi: fi, ri: ri, rec: rec };
      mdbRenderAutofillModalUi(localHits, sources, fieldSuggestions, rec);
    } catch (err) {
      console.warn('[MdbAiService] Record autofill error:', err);
      var recErrMsg = (err && err.message ? err.message : String(err));
      mdbFinishAiProgressPopover({ status: 'Autofill error: ' + recErrMsg, isError: true });
      if (typeof window.showToast === 'function') {
        window.showToast('Autofill error: ' + recErrMsg, true);
      }
    } finally {
      _isRecordAutofillRunning = false;
    }
  }

  function _mergeUniqueStrings(existing, additions) {
    if (typeof window.mergeTagList === 'function') {
      return window.mergeTagList(existing, additions);
    }
    var out = [];
    var seen = new Set();
    var src = Array.isArray(existing) ? existing : [];
    src.concat(additions || []).forEach(function (v) {
      var trimmed = String(v == null ? '' : v).trim();
      var lo = trimmed.toLowerCase();
      if (trimmed && !seen.has(lo)) {
        seen.add(lo);
        out.push(trimmed);
      }
    });
    return out;
  }

  function _cloneValue(val) {
    if (Array.isArray(val)) return val.slice();
    if (val && typeof val === 'object') return JSON.parse(JSON.stringify(val));
    return val;
  }

  async function _flushBatchModifiedFiles(filesToSave, typeKey) {
    for (var fiIdx of filesToSave) {
      if (typeof window.saveFile === 'function') {
        var savedOk = await window.saveFile(fiIdx);
        if (savedOk && window._gsc && window.S && window.S.files && window.S.files[fiIdx]) {
          var savedFile = window.S.files[fiIdx];
          if (window._gsc[typeKey] && window._gsc[typeKey][savedFile.name]) {
            window._gsc[typeKey][savedFile.name].records = savedFile.records;
          }
        }
      }
    }
    filesToSave.clear();
  }

  /**
   * Execute Batch Autofill across selected records
   */
  async function mdbRunBatchAutofill(targetItems, requestedFields, engineMode, options) {
    if (_isBatchRunning) {
      return { ok: false, updatedCount: 0, skippedCount: 0, failedCount: 0, alreadyRunning: true };
    }
    _isBatchRunning = true;
    _batchCancelRequested = false;
    _batchPauseRequested = false;
    _batchAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;

    options = options || {};
    var onProgress = options.onProgress || function () {};
    var overwriteMode = options.overwriteMode || 'empty'; // 'empty' | 'all'
    var arrayStrategy = options.arrayStrategy || 'merge'; // 'merge' | 'replace' | 'empty_only'
    var fieldFormatModes = options.fieldFormatModes || null;
    var schema = (window.S && window.S.schema) || [];
    var typeKey = options.typeKey || (window.S && window.S.typeKey) || 'wordbanks';
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);

    var total = Array.isArray(targetItems) ? targetItems.length : 0;
    var startIndex = Math.max(0, Math.min(total, Math.floor(Number(options.startIndex) || 0)));
    var updatedRecordCount = Math.max(0, Math.floor(Number(options.initialUpdatedCount) || 0));
    var skippedCount = Math.max(0, Math.floor(Number(options.initialSkippedCount) || 0));
    var failedCount = Math.max(0, Math.floor(Number(options.initialFailedCount) || 0));
    var initialElapsedMs = Math.max(0, Math.floor(Number(options.initialElapsedMs) || 0));
    var runStartedAt = Date.now();
    var createdAt = options.createdAt || new Date().toISOString();
    var serializedItems = Array.isArray(options.serializedItems)
      ? options.serializedItems
      : ((window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.serializeTargetItems === 'function')
        ? window.MdbBatchAutofillStore.serializeTargetItems(targetItems, primaryKey)
        : []);

    var filesToSave = new Set();
    var updatesSinceCheckpoint = 0;
    var CHECKPOINT_INTERVAL = 5;
    var pausedAtIndex = -1;
    var usesAi = (engineMode === 'hybrid' || engineMode === 'ai_only');

    function buildJobState(status, nextIdx) {
      return {
        version: 1,
        status: status,
        typeKey: typeKey,
        engineMode: engineMode,
        scope: options.scope === 'all' ? 'all' : 'selected',
        overwriteMode: overwriteMode,
        arrayStrategy: arrayStrategy,
        requestedFields: requestedFields.slice(),
        fieldFormatModes: fieldFormatModes ? Object.assign({}, fieldFormatModes) : {},
        modelId: options.modelId || '',
        items: serializedItems,
        nextIndex: Math.max(0, Math.min(total, nextIdx)),
        updatedCount: updatedRecordCount,
        skippedCount: skippedCount,
        failedCount: failedCount,
        elapsedMs: initialElapsedMs + Math.max(0, Date.now() - runStartedAt),
        createdAt: createdAt,
        updatedAt: new Date().toISOString()
      };
    }

    if (usesAi) {
      var initialPct = total > 0 ? Math.round((startIndex / total) * 100) : 0;
      mdbOpenAiProgressPopover({
        title: _t('mdbAiPopBatchTitle', 'Batch AI Autofill'),
        status: startIndex > 0
          ? (_t('mdbAiPopBatchResume', 'Resuming batch autofill at {done} / {total}…').replace('{done}', startIndex).replace('{total}', total))
          : _t('mdbAiPopBatchInit', 'Starting batch autofill…'),
        meta: total + ' ' + _t('mdbAiPopRecordsUnit', 'record(s)'),
        indeterminate: false,
        percent: initialPct,
        initialElapsedMs: initialElapsedMs,
        onPause: mdbPauseBatchAutofill,
        onCancel: mdbCancelBatchAutofill
      });
    }

    try {
      if ((engineMode === 'local' || engineMode === 'hybrid') && typeof window.ensureAutofillCacheLoaded === 'function') {
        await window.ensureAutofillCacheLoaded(typeKey);
      }
      for (var i = startIndex; i < total; i++) {
        if (_batchPauseRequested) {
          pausedAtIndex = i;
          break;
        }
        if (_batchCancelRequested) break;

        var item = targetItems[i];
        var rec = item && item.rec;
        var file = item && item.file;
        var fi = item && item.fi;
        if (!rec || !file) {
          skippedCount++;
          continue;
        }

        var pct = Math.round(((i + 1) / Math.max(1, total)) * 100);
        var stepStatus = 'Processing record ' + (i + 1) + ' of ' + total + '...';
        onProgress({
          current: i + 1,
          total: total,
          percent: pct,
          status: stepStatus
        });
        if (usesAi) {
          var recLabel = rec[primaryKey] || rec.word || rec.title || rec.name || rec.role || rec.label || rec.topic || rec.question || ('#' + (i + 1));
          mdbUpdateAiProgressPopover({
            status: '[' + (i + 1) + ' / ' + total + '] ' + pct + '% — ' + recLabel,
            meta: requestedFields.join(', '),
            percent: pct
          });
        }

        var targetFieldsForRec = requestedFields.filter(function (fKey) {
          var v = rec[fKey];
          var isEmpty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
          if (isEmpty) return true;
          if (Array.isArray(v)) {
            if (arrayStrategy === 'empty_only') return false;
            if (arrayStrategy === 'merge') return true;
            return overwriteMode === 'all';
          }
          return overwriteMode === 'all';
        });

        if (targetFieldsForRec.length === 0) {
          skippedCount++;
          continue;
        }

        var fieldValuesToApply = {};
        var primaryVal = rec[primaryKey] || rec.word || rec.title || rec.english || rec.name || rec.sentence || rec.quote || rec.rule || rec.question || rec.code || rec.label || '';

        if (engineMode === 'local' || engineMode === 'hybrid') {
          if (primaryVal && typeof window.findAutofillHits === 'function') {
            var normCurFileName = String(file.name || '').replace(/\\/g, '/');
            var hits = window.findAutofillHits(primaryVal, typeKey).filter(function (h) {
              return !(String(h.filename || '').replace(/\\/g, '/') === normCurFileName && h.rec === rec);
            });
            if (hits.length > 0) {
              var bestCand = hits[0].rec;
              if (typeof window.scoreCandidateRecord === 'function') {
                var bestScore = -1;
                hits.forEach(function (h) {
                  var sc = window.scoreCandidateRecord(h.rec, targetFieldsForRec);
                  if (sc > bestScore) {
                    bestScore = sc;
                    bestCand = h.rec;
                  }
                });
              }
              if (bestCand) {
                targetFieldsForRec.forEach(function (fKey) {
                  var candVal = bestCand[fKey];
                  if (candVal !== undefined && candVal !== null && candVal !== '' && !(Array.isArray(candVal) && candVal.length === 0)) {
                    fieldValuesToApply[fKey] = candVal;
                  }
                });
              }
            }
          }
        }

        var remainingForAi = targetFieldsForRec.filter(function (k) {
          if (fieldValuesToApply[k] !== undefined) return false;
          var cur = rec[k];
          var isEmpty = cur === undefined || cur === null || cur === '' || (Array.isArray(cur) && cur.length === 0);
          if (isEmpty) return true;
          if (overwriteMode === 'all') return true;
          return false;
        });

        if ((engineMode === 'hybrid' || engineMode === 'ai_only') && remainingForAi.length > 0) {
          var hasAnyContext = Boolean(String(primaryVal || '').trim()) || Object.keys(rec).some(function (k) {
            return !k.startsWith('_') && rec[k] !== undefined && rec[k] !== null && rec[k] !== '' && !(Array.isArray(rec[k]) && rec[k].length === 0);
          });

          if (!hasAnyContext) {
            skippedCount++;
          } else {
            try {
              var aiRes = await mdbGenerateAiFields(rec, typeKey, remainingForAi, schema, {
                modelId: options.modelId,
                signal: _batchAbortController ? _batchAbortController.signal : null,
                promptDownloadIfMissing: i === startIndex,
                fieldFormatModes: fieldFormatModes,
                onToken: function (_tok, partial) {
                  mdbUpdateAiProgressPopover({ incrementToken: true, partialText: partial });
                }
              });
              if (aiRes && aiRes.aborted) {
                if (_batchPauseRequested) {
                  pausedAtIndex = i;
                } else {
                  _batchCancelRequested = true;
                }
                break;
              }
              if (aiRes && !aiRes.ok && aiRes.error === 'no-model-installed') {
                throw new Error('No offline AI model is installed.');
              }
              if (aiRes && aiRes.ok && aiRes.data) {
                Object.keys(aiRes.data).forEach(function (k) {
                  fieldValuesToApply[k] = aiRes.data[k];
                });
              } else if (aiRes && !aiRes.ok) {
                failedCount++;
              }
            } catch (aiErr) {
              if (_batchPauseRequested) {
                pausedAtIndex = i;
                break;
              }
              console.warn('[MdbAiBatch] Record AI generation skipped:', aiErr);
              failedCount++;
              if (aiErr && /no offline ai model/i.test(aiErr.message || '')) {
                throw aiErr;
              }
            }
          }
        }

        if (_batchPauseRequested) {
          pausedAtIndex = i;
          break;
        }

        var didUpdate = false;
        Object.keys(fieldValuesToApply).forEach(function (fKey) {
          var newVal = fieldValuesToApply[fKey];
          var curVal = rec[fKey];
          var isCurEmpty = curVal === undefined || curVal === null || curVal === '' || (Array.isArray(curVal) && curVal.length === 0);

          if (isCurEmpty) {
            rec[fKey] = _cloneValue(newVal);
            didUpdate = true;
          } else if (Array.isArray(curVal) && Array.isArray(newVal)) {
            if (arrayStrategy === 'merge') {
              var merged = _mergeUniqueStrings(curVal, newVal);
              if (merged.length > curVal.length) {
                rec[fKey] = merged;
                didUpdate = true;
              }
            } else if (arrayStrategy === 'replace' && overwriteMode === 'all') {
              rec[fKey] = _cloneValue(newVal);
              didUpdate = true;
            }
          } else if (overwriteMode === 'all') {
            rec[fKey] = _cloneValue(newVal);
            didUpdate = true;
          }
        });

        if (didUpdate) {
          updatedRecordCount++;
          updatesSinceCheckpoint++;
          filesToSave.add(fi);
          if (usesAi && updatesSinceCheckpoint >= CHECKPOINT_INTERVAL) {
            updatesSinceCheckpoint = 0;
            await _flushBatchModifiedFiles(filesToSave, typeKey);
            if (window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.save === 'function') {
              await window.MdbBatchAutofillStore.save(buildJobState('paused', i + 1));
            }
          }
        }
      }

      await _flushBatchModifiedFiles(filesToSave, typeKey);

      if (_batchPauseRequested) {
        var safePausedIdx = pausedAtIndex >= 0 ? pausedAtIndex : startIndex;
        var pausedJobState = buildJobState('paused', safePausedIdx);
        if (window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.save === 'function') {
          await window.MdbBatchAutofillStore.save(pausedJobState);
        }
        if (usesAi) {
          mdbShowPausedBatchPopover(pausedJobState);
        }
        return {
          ok: true,
          paused: true,
          cancelled: false,
          nextIndex: safePausedIdx,
          total: total,
          updatedCount: updatedRecordCount,
          skippedCount: skippedCount,
          failedCount: failedCount,
          jobState: pausedJobState
        };
      }

      if (window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.clear === 'function') {
        await window.MdbBatchAutofillStore.clear();
      }

      if (usesAi) {
        if (_batchCancelRequested) {
          mdbFinishAiProgressPopover({
            status: _t('mdbAiPopCancelled', 'Autofill cancelled.') + ' (' + updatedRecordCount + ' saved)',
            isError: false,
            autoHideMs: 2600
          });
        } else {
          mdbFinishAiProgressPopover({
            status: _t('mdbAiPopBatchDone', 'Batch complete: {n} record(s) updated.').replace('{n}', updatedRecordCount),
            isError: false,
            autoHideMs: 2800
          });
        }
      }

      return {
        ok: true,
        paused: false,
        updatedCount: updatedRecordCount,
        skippedCount: skippedCount,
        failedCount: failedCount,
        cancelled: _batchCancelRequested
      };
    } catch (batchErr) {
      await _flushBatchModifiedFiles(filesToSave, typeKey);
      if (usesAi) {
        mdbFinishAiProgressPopover({
          status: 'Batch autofill: ' + (batchErr && batchErr.message ? batchErr.message : String(batchErr)),
          isError: true
        });
      }
      throw batchErr;
    } finally {
      _isBatchRunning = false;
      _batchPauseRequested = false;
      _batchAbortController = null;
    }
  }

  function mdbPauseBatchAutofill() {
    if (!_isBatchRunning) return;
    _batchPauseRequested = true;
    if (_batchAbortController) {
      try { _batchAbortController.abort(); } catch (_) {}
    }
    if (window.SlmService && typeof window.SlmService.abort === 'function') {
      window.SlmService.abort();
    }
  }

  function mdbCancelBatchAutofill() {
    _batchPauseRequested = false;
    _batchCancelRequested = true;
    if (_batchAbortController) {
      try { _batchAbortController.abort(); } catch (_) {}
    }
    if (window.SlmService && typeof window.SlmService.abort === 'function') {
      window.SlmService.abort();
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // PHASE 2: AI GENERATION STUDIO SUITE (GENERATE FROM TOPIC / TEXT)
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * Build prompt for generating N brand new records
   */
  function mdbBuildRecordGenerationPrompt(options) {
    options = options || {};
    var typeKey = options.typeKey || (window.S ? window.S.typeKey : 'wordbanks');
    var mode = options.mode || 'topic'; // 'topic' | 'text'
    var promptText = (options.prompt || '').trim();
    var count = Math.max(1, Math.min(50, Number(options.count) || 5));
    var cefrLevel = options.cefrLevel || 'Any';
    var extraFocus = (options.extraFocus || '').trim();
    var schema = options.schema || (window.S ? window.S.schema : []) || [];
    var selectedFields = Array.isArray(options.selectedFields)
      ? options.selectedFields.filter(function (k) { return typeof k === 'string' && k.trim(); })
      : null;
    var typeCfg = mdbGetTypeConfig(typeKey);
    var typeTitle = (typeCfg && typeCfg.title) || typeKey;

    var promptTemplate = (window.AI_PROMPTS && window.AI_PROMPTS[typeKey]) || '';
    var useCefr = typeCfg.showCefr !== false && cefrLevel && cefrLevel !== 'Any';

    var isWordbank = typeKey === 'wordbanks';
    var systemPrompt = [
      'You are an expert language teacher and educational curriculum designer.',
      'Your task is to generate exactly ' + count + ' structured ' + typeTitle + ' records in valid JSON format.',
      'CRITICAL INSTRUCTIONS:',
      '1. Respond ONLY with a valid JSON array of objects (starting with [ and ending with ]).',
      '2. Do NOT write conversational preamble, commentary, metadata, or markdown fences.',
      isWordbank
        ? '3. Each object represents one real vocabulary word related to the topic. NEVER output the topic title itself as a word.'
        : ('3. Each object must represent one complete, concrete ' + typeTitle + ' entry matching the schema. NEVER echo placeholder examples.'),
      '4. NEVER output field names, language names, or instruction phrases as record values.',
      useCefr ? ('5. Ensure language difficulty and content match CEFR level ' + cefrLevel + '.') : ''
    ].filter(Boolean).join('\n');

    var schemaDescription = '';
    if (typeKey === 'wordbanks') {
      var WB_EXAMPLES = {
        partOfSpeech: ['pos', 'noun'],
        ipa: ['ipa', 'əˈfek.ʃən'],
        level: ['lvl', useCefr ? cefrLevel : 'B1'],
        theme: ['thm', promptText || 'Topic'],
        english: ['en', 'affection'],
        french: ['fr', 'affection'],
        german: ['de', 'Zuneigung'],
        italian: ['it', 'affetto'],
        definition: ['def', 'A gentle feeling of fondness or liking.'],
        exampleSentence: ['ex', 'They showed great tenderness and warmth toward each other.'],
        etymology: ['ety', 'From Latin affectio (disposition, state of mind).'],
        synonyms: ['syn', ['fondness', 'warmth']],
        antonyms: ['ant', ['coldness', 'hostility']],
        otherForms: ['frm', ['affectionate', 'affectionately']],
        collocations: ['col', ['deep affection', 'show affection']],
        hypernym: ['hyper', ['feeling', 'emotion']],
        hyponym: ['hypo', ['tenderness']],
        sense: ['sns', 'warm feeling'],
        root: ['rt', 'affect'],
        register: ['reg', 'neutral'],
        region: ['rgn', 'standard'],
        domain: ['dom', 'general'],
        falseFriends: ['ff', []],
        commonMistakes: ['err', []],
        teachingNotes: ['tn', 'Highlight noun vs adjective form.'],
        keywords: ['kw', ['relationship', 'emotion']]
      };
      var shortMap = (window.WordbankSchema && window.WordbankSchema.CANONICAL_TO_SHORT) || {};
      var activeWbFields = (selectedFields && selectedFields.length > 0)
        ? selectedFields
        : ['partOfSpeech', 'ipa', 'definition', 'exampleSentence', 'synonyms', 'antonyms', 'level'];
      var wbObj = { w: 'affection' };
      var wbKeyList = ['w'];
      activeWbFields.forEach(function (fk) {
        if (!fk || fk === 'word') return;
        var exPair = WB_EXAMPLES[fk];
        var outKey = exPair ? exPair[0] : (shortMap[fk] || fk);
        var outVal = exPair ? exPair[1] : 'example';
        wbObj[outKey] = outVal;
        if (wbKeyList.indexOf(outKey) === -1) wbKeyList.push(outKey);
      });

      schemaDescription = [
        'Format Example (array of compact vocabulary objects):',
        JSON.stringify([wbObj], null, 2),
        '',
        'Rules:',
        '- Include ONLY these keys in each object: ' + wbKeyList.join(', ') + '.',
        '- Generate ' + count + ' DIFFERENT vocabulary words related to "' + (promptText || 'the topic') + '" (never use the topic itself as "w").',
        '- Never use field names or language names as values.',
        activeWbFields.indexOf('exampleSentence') !== -1 ? '- "ex" must be a natural example sentence using the target word.' : ''
      ].filter(Boolean).join('\n');
    } else if (promptTemplate) {
      // Clean up human prompt instructions if present (e.g. "Give me a JSON array of vocabulary entries for: [PASTE WORDS HERE].")
      var cleanedTemplate = promptTemplate
        .replace(/(?:Give me|Generate) (?:a )?JSON (?:array of|for) [^\n]+\n?/i, '')
        .replace(/Return ONLY valid JSON[^\n]+\n?/i, '')
        .replace(/\[PASTE WORDS HERE\]/gi, promptText)
        .trim();
      schemaDescription = cleanedTemplate;
    } else {
      var example = {};
      schema.forEach(function (f) {
        if (!f || !f.key || f.key.startsWith('_')) return;
        example[f.key] = f.type === 'array' ? ['example'] : (f.type === 'number' ? 1 : 'example');
      });
      schemaDescription = 'Format Example:\n' + JSON.stringify([example], null, 2);
    }

    if (typeKey !== 'wordbanks' && typeCfg.schemaInstructions && typeCfg.schemaInstructions.length > 0) {
      schemaDescription += '\n\nType-Specific Schema Requirements:\n- ' + typeCfg.schemaInstructions.join('\n- ');
    }
    if (typeKey !== 'wordbanks' && selectedFields && selectedFields.length > 0) {
      var pk = mdbGetPrimaryFieldKey(typeKey);
      var keepList = pk ? [pk].concat(selectedFields.filter(function (k) { return k !== pk; })) : selectedFields;
      schemaDescription += '\n\nOnly include these fields in each object: ' + keepList.join(', ') + '.';
    }

    var taskInstruction = isWordbank
      ? (mode === 'text'
        ? 'Extract and generate ' + count + ' vocabulary records from the provided passage.'
        : 'Generate ' + count + ' distinct vocabulary words related to the topic "' + promptText + '". (Do NOT use "' + promptText + '" as a word).')
      : (mode === 'text'
        ? 'Extract and generate ' + count + ' structured ' + typeTitle + ' records from the provided source text.'
        : 'Generate ' + count + ' distinct, realistic ' + typeTitle + ' records for the topic "' + promptText + '".');

    var userPrompt = [
      'Target Database: ' + typeTitle,
      'Theme / Topic: ' + promptText,
      'Task: ' + taskInstruction,
      'Number of Records Requested: ' + count,
      useCefr ? ('Target CEFR Level: ' + cefrLevel) : '',
      extraFocus ? ('Special Instructions / Focus: ' + extraFocus) : '',
      mode === 'text' ? ('Source Passage / Notes:\n' + promptText) : ('Topic Seed:\n' + promptText),
      '\nExpected JSON Schema Format:\n' + schemaDescription,
      '\nReturn ONLY the JSON array starting with [ and ending with ]:'
    ].filter(Boolean).join('\n\n');

    return {
      systemPrompt: systemPrompt,
      userPrompt: userPrompt,
      targetTokens: Math.max(160, count * 140)
    };
  }

  /**
   * Execute Generation of N new records via SLM
   */
  async function mdbGenerateRecords(options) {
    if (!window.SlmService) {
      throw new Error('AI Service is unavailable.');
    }

    var typeKey = options.typeKey || (window.S ? window.S.typeKey : 'wordbanks');
    var promptData = mdbBuildRecordGenerationPrompt(options);

    _isStudioGenerating = true;
    var targetTokens = promptData.targetTokens;
    _startTimer(targetTokens, options.timerBarId, options.elapsedId, options.remainId, options.speedId, options.fillId);

    try {
      var res = await window.SlmService.generateJson({
        modelId: _resolveAutofillModelId(options.modelId),
        systemPrompt: promptData.systemPrompt,
        userPrompt: promptData.userPrompt,
        assistantPrefix: '[',
        temperature: 0.2,
        maxNewTokens: Math.min(2048, Math.max(768, targetTokens + 300)),
        stopOnJsonComplete: true,
        onToken: function (token, partialText, metrics) {
          _tokenCount = (metrics && metrics.tokenCount) || (_tokenCount + 1);
          if (!_firstTokenTime) _firstTokenTime = performance.now();
          if (typeof options.onToken === 'function') {
            options.onToken(token, partialText, metrics);
          }
        },
        promptDownloadIfMissing: true
      });

      if (res && res.aborted) {
        _stopTimer(false, options.timerBarId, options.fillId);
        _isStudioGenerating = false;
        return { ok: false, aborted: true };
      }

      if (!res || !res.ok || !res.data) {
        throw new Error((res && res.error) || 'Could not parse generated records as JSON.');
      }

      _stopTimer(true, options.timerBarId, options.fillId);
      _isStudioGenerating = false;

      var rawData = res.data;
      var recordsArray = [];

      if (Array.isArray(rawData)) {
        recordsArray = rawData;
      } else if (rawData && typeof rawData === 'object') {
        // Find first array property if returned inside { items: [...] } or { records: [...] }
        var arrProp = Object.keys(rawData).find(function (k) { return Array.isArray(rawData[k]); });
        if (arrProp) {
          recordsArray = rawData[arrProp];
        } else {
          recordsArray = [rawData];
        }
      }

      if (typeKey === 'wordbanks' && typeof window.WordbankSchema !== 'undefined' && typeof window.WordbankSchema.normalizeWordbankArray === 'function') {
        window.WordbankSchema.normalizeWordbankArray(recordsArray, { inPlace: true });
      }

      var schema = options.schema || (window.S ? window.S.schema : []) || [];
      var primaryKey = mdbGetPrimaryFieldKey(typeKey);
      var LANGUAGE_NAMES = new Set(['english', 'french', 'german', 'italian', 'spanish', 'portuguese', 'russian', 'chinese', 'japanese', 'latin']);
      var promptLower = (options.prompt || '').toLowerCase().trim();

      var selectedFieldSet = (Array.isArray(options.selectedFields) && options.selectedFields.length > 0)
        ? new Set(options.selectedFields.concat(primaryKey ? [primaryKey] : []))
        : null;

      var cleanedRecords = recordsArray.filter(function (r) {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
        var keys = Object.keys(r).filter(function (k) { return !k.startsWith('_'); });
        if (keys.length === 0) return false;

        // Filter out accidental metadata-only objects
        var isMetadataOnly = keys.every(function (k) {
          return ['width', 'height', 'style', 'viewbox', 'version', 'type', 'database'].indexOf(k.toLowerCase()) !== -1;
        });
        if (isMetadataOnly) return false;

        if (primaryKey && r[primaryKey]) {
          var rawWord = String(r[primaryKey]).trim();
          var wordLower = rawWord.toLowerCase();

          // Reject if word is the exact topic name (e.g. "Romantic Relationships")
          if (promptLower && wordLower === promptLower) return false;

          // Reject if word is an instruction or placeholder sentence
          if (typeKey === 'wordbanks' && (rawWord.split(/\s+/).length > 5 || rawWord.length > 45)) return false;
          if (/example\s*sentence|illustrat|target\s*word|equivalent|translation/i.test(rawWord)) return false;

          // Reject if word is a metadata keyword or language name
          if (wordLower === 'title' || wordLower === 'width' || wordLower === 'height' || wordLower === 'database') return false;
          if (LANGUAGE_NAMES.has(wordLower) && (!r.ipa || r.ipa === '...')) return false;

          var defVal = String(r.definition || r.def || '').toLowerCase();
          if (defVal.includes('educational database') || defVal.includes('illustrating the word') || defVal.includes('pedagogical definition')) {
            return false;
          }
        }
        return true;
      }).map(function (rec) {
        var clean = {};
        Object.keys(rec).forEach(function (k) {
          if (k.startsWith('_')) return;
          if (selectedFieldSet && !selectedFieldSet.has(k)) return;
          var val = rec[k];
          var fieldDef = schema.find(function (f) { return f && f.key === k; });
          if (fieldDef && fieldDef.type === 'array' && !Array.isArray(val)) {
            val = String(val).split(/,\s*|\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
          } else if (fieldDef && fieldDef.type === 'number' && typeof val !== 'number') {
            var parsedNum = parseFloat(String(val).replace(/[^\d.-]/g, ''));
            if (Number.isFinite(parsedNum)) val = parsedNum;
          } else if (fieldDef && fieldDef.type === 'boolean' && typeof val !== 'boolean') {
            val = _parseBooleanField(val);
          }
          clean[k] = val;
        });
        return clean;
      });

      return {
        ok: true,
        records: cleanedRecords,
        rawText: res.rawText,
        tokenCount: _tokenCount,
        tokensPerSec: _currentSpeed,
        durationMs: (performance.now() - _genStartTime)
      };
    } catch (err) {
      _stopTimer(false, options.timerBarId, options.fillId);
      _isStudioGenerating = false;
      throw err;
    }
  }

  /**
   * Open AI Generation Studio Modal
   */
  async function mdbOpenAiStudio(options) {
    options = options || {};
    var modal = document.getElementById('ai-studio-bg');
    if (!modal) return;
    var warnHost = document.getElementById('mdb-ai-warn-banner-host');
    if (warnHost && global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      global.AiWarningBanner.mount(warnHost, { taskId: 'mdb-autofill', compact: true });
    }

    var typeKey = (window.S && window.S.typeKey) || 'wordbanks';
    var typeCfg = mdbGetTypeConfig(typeKey);

    var typeTitleEl = document.getElementById('ai-studio-type-title');
    if (typeTitleEl) {
      var typeLabel = typeCfg.title;
      if (!typeLabel && window.getTypeDef) {
        var def = window.getTypeDef(typeKey);
        typeLabel = def ? _t(def.labelKey, def.key) : typeKey;
      }
      typeTitleEl.textContent = typeLabel || typeKey;
    }

    var badgeEl = document.getElementById('ai-studio-type-badge');
    if (badgeEl) {
      badgeEl.textContent = typeCfg.badge || typeKey;
      badgeEl.style.backgroundColor = typeCfg.badgeColor || '#8b7cc2';
      badgeEl.style.display = 'inline-block';
    }

    var guideBannerEl = document.getElementById('ai-studio-guide-banner');
    if (guideBannerEl) {
      if (typeCfg.guide) {
        guideBannerEl.innerHTML = '<span style="font-weight:700;">' + _escapeHtml(typeCfg.title) + ' Guide:</span> ' + _escapeHtml(typeCfg.guide);
        guideBannerEl.style.display = 'block';
      } else {
        guideBannerEl.style.display = 'none';
      }
    }

    var topicLbl = document.getElementById('ai-studio-topic-lbl');
    if (topicLbl && typeCfg.topicLabel) {
      topicLbl.textContent = typeCfg.topicLabel;
    }

    var promptInput = document.getElementById('ai-studio-prompt-input');
    if (promptInput) {
      if (typeCfg.topicPlaceholder) promptInput.placeholder = typeCfg.topicPlaceholder;
      promptInput.value = options.initialPrompt || '';
    }

    var presetsEl = document.getElementById('ai-studio-presets');
    if (presetsEl) {
      if (typeCfg.presets && typeCfg.presets.length > 0) {
        presetsEl.innerHTML = typeCfg.presets.map(function (p) {
          return '<button type="button" class="ai-preset-chip" onclick="MdbAi.applyPreset(' + JSON.stringify(p.val) + ')">' + _escapeHtml(p.label) + '</button>';
        }).join('');
        presetsEl.style.display = 'flex';
      } else {
        presetsEl.innerHTML = '';
        presetsEl.style.display = 'none';
      }
    }

    var textLbl = document.getElementById('ai-studio-text-lbl');
    if (textLbl && typeCfg.textLabel) {
      textLbl.textContent = typeCfg.textLabel;
    }

    var textInput = document.getElementById('ai-studio-text-input');
    if (textInput && typeCfg.textPlaceholder) {
      textInput.placeholder = typeCfg.textPlaceholder;
    }

    var focusInput = document.getElementById('ai-studio-focus');
    if (focusInput && typeCfg.focusPlaceholder) {
      focusInput.placeholder = typeCfg.focusPlaceholder;
    }

    var countSel = document.getElementById('ai-studio-count');
    if (countSel && typeCfg.defaultCount) {
      countSel.value = String(typeCfg.defaultCount);
    }

    var cefrWrap = document.getElementById('ai-studio-cefr-wrap');
    if (cefrWrap) {
      cefrWrap.style.display = (typeCfg.showCefr !== false) ? 'block' : 'none';
    }

    var cefrSel = document.getElementById('ai-studio-cefr');
    if (cefrSel && typeCfg.defaultCefr && typeCfg.showCefr !== false) {
      cefrSel.value = typeCfg.defaultCefr;
    }

    // Populate target file selector
    var targetSel = document.getElementById('ai-studio-target-file');
    if (targetSel && window.S && window.S.files) {
      var activeFi = 0;
      var srcSet = (window.S.filters && window.S.filters._srcMulti instanceof Set) ? window.S.filters._srcMulti : null;
      if (srcSet && srcSet.size > 0) {
        var found = window.S.files.findIndex(function (f) { return srcSet.has(f.name); });
        if (found !== -1) activeFi = found;
      }
      targetSel.innerHTML = window.S.files.map(function (f, i) {
        return '<option value="' + i + '" ' + (i === activeFi ? 'selected' : '') + '>' + _escapeHtml(f.name) + '</option>';
      }).join('');
    }

    // Reset UI state
    _studioMode = options.mode || 'topic';
    mdbSwitchStudioMode(_studioMode);
    _generatedRecords = [];
    mdbRenderStudioPreview([]);

    var timerBar = document.getElementById('ai-studio-timer-bar');
    if (timerBar) timerBar.style.display = 'none';

    mdbRefreshStudioModelChip();
    modal.classList.remove('hidden');

    if (promptInput) setTimeout(function () { promptInput.focus(); }, 50);
  }

  function mdbCloseAiStudio() {
    if (_isStudioGenerating && window.SlmService) {
      window.SlmService.abort();
    }
    _stopTimer(false, 'ai-studio-timer-bar', 'ai-studio-progress-fill');
    _isStudioGenerating = false;

    var modal = document.getElementById('ai-studio-bg');
    if (modal) modal.classList.add('hidden');
  }

  function mdbApplyPreset(val, targetInputId) {
    var id = targetInputId || (_studioMode === 'text' ? 'ai-studio-text-input' : 'ai-studio-prompt-input');
    var inp = document.getElementById(id);
    if (!inp) inp = document.getElementById('ai-studio-prompt-input') || document.getElementById('add-tab-ai-prompt');
    if (inp) {
      inp.value = val;
      inp.focus();
      inp.classList.add('ai-pulsing-input');
      setTimeout(function () {
        inp.classList.remove('ai-pulsing-input');
      }, 1200);
    }
  }

  function mdbSwitchStudioMode(mode) {
    _studioMode = mode === 'text' ? 'text' : 'topic';
    var btnTopic = document.getElementById('ai-tab-topic');
    var btnText = document.getElementById('ai-tab-text');
    var rowTopic = document.getElementById('ai-studio-topic-row');
    var rowText = document.getElementById('ai-studio-text-row');

    if (btnTopic) btnTopic.classList.toggle('active', _studioMode === 'topic');
    if (btnText) btnText.classList.toggle('active', _studioMode === 'text');
    if (rowTopic) rowTopic.style.display = _studioMode === 'topic' ? 'block' : 'none';
    if (rowText) rowText.style.display = _studioMode === 'text' ? 'block' : 'none';
  }

  async function mdbRefreshStudioModelChip() {
    var chip = document.getElementById('ai-studio-model-chip');
    if (!chip) return;
    if (!window.SlmService) {
      chip.textContent = 'No SLM';
      return;
    }
    try {
      var st = await window.SlmService.getStatus();
      var activeId = st.activeModelId || st.activeModel;
      var activeSpec = (st.models || []).find(function (m) { return m.id === activeId; });
      if (activeSpec) {
        var isInstalled = Boolean(activeSpec.isInstalled || activeSpec.installed);
        var shortTier = (activeSpec.hasCustomName || activeSpec.isCustom) && activeSpec.name
          ? activeSpec.name
          : (activeSpec.id === 'slm-ultra' ? '360M Ultra' : (activeSpec.id === 'slm-fast' ? '0.5B Fast' : (activeSpec.id === 'slm-deep' ? '1.8B Deep' : '1.5B Balanced')));
        chip.innerHTML = '<img src="../assets/icons/brain.svg" style="width:12px;height:12px;" alt="" /> ' + shortTier + (isInstalled ? ' (Ready)' : ' (Download)');
      }
    } catch (_) {
      chip.textContent = 'Offline AI';
    }
  }

  /**
   * Run Generation in Studio Modal
   */
  async function mdbRunStudioGeneration() {
    if (_isStudioGenerating) return;

    var promptInput = _studioMode === 'text'
      ? document.getElementById('ai-studio-text-input')
      : document.getElementById('ai-studio-prompt-input');

    var promptVal = (promptInput ? promptInput.value : '').trim();
    if (!promptVal) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiPromptOrTopicRequired', 'Please enter a topic or paste text first.'), true);
      }
      if (promptInput) promptInput.focus();
      return;
    }

    var countSel = document.getElementById('ai-studio-count');
    var count = countSel ? Number(countSel.value) : 5;

    var cefrSel = document.getElementById('ai-studio-cefr');
    var cefrLevel = cefrSel ? cefrSel.value : 'Any';

    var focusInput = document.getElementById('ai-studio-focus');
    var extraFocus = focusInput ? focusInput.value.trim() : '';

    var runBtn = document.getElementById('ai-studio-generate-btn');
    var originalRunBtnHtml = runBtn ? runBtn.innerHTML : '';
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.innerHTML = '<img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" style="animation:spin 1s linear infinite;" alt="" /> ' + _t('mdbAiBtnGenerating', 'Generating…');
    }

    try {
      var result = await mdbGenerateRecords({
        typeKey: window.S ? window.S.typeKey : 'wordbanks',
        mode: _studioMode,
        prompt: promptVal,
        count: count,
        cefrLevel: cefrLevel,
        extraFocus: extraFocus,
        schema: window.S ? window.S.schema : [],
        timerBarId: 'ai-studio-timer-bar',
        elapsedId: 'ai-studio-timer-elapsed',
        remainId: 'ai-studio-timer-remaining',
        speedId: 'ai-studio-timer-speed',
        fillId: 'ai-studio-progress-fill'
      });

      if (result && result.records && result.records.length > 0) {
        _generatedRecords = result.records;
        mdbRenderStudioPreview(_generatedRecords);
        if (typeof window.showToast === 'function') {
          window.showToast('✓ Generated ' + result.records.length + ' record(s). Review and insert below.');
        }
      } else if (!result.aborted) {
        if (typeof window.showToast === 'function') {
          window.showToast('No structured records could be extracted.', true);
        }
      }
    } catch (err) {
      console.warn('[MdbAiStudio] Generation error:', err);
      if (typeof window.showToast === 'function') {
        window.showToast('AI Generation failed: ' + (err && err.message ? err.message : String(err)), true);
      }
    } finally {
      if (runBtn) {
        runBtn.disabled = false;
        runBtn.innerHTML = originalRunBtnHtml;
      }
    }
  }

  /**
   * Render Interactive Review Table in Studio
   */
  function mdbRenderStudioPreview(records) {
    var container = document.getElementById('ai-studio-review-container');
    var body = document.getElementById('ai-studio-review-body');
    var countEl = document.getElementById('ai-studio-review-count');
    var insertBtn = document.getElementById('ai-studio-insert-btn');

    if (!container || !body) return;

    if (!records || records.length === 0) {
      container.style.display = 'none';
      if (insertBtn) insertBtn.disabled = true;
      return;
    }

    container.style.display = 'flex';
    if (countEl) countEl.textContent = '(' + records.length + ' items)';
    if (insertBtn) insertBtn.disabled = false;

    var schema = (window.S && window.S.schema) || [];
    var visibleKeys = [];
    (schema || []).forEach(function (f) {
      if (f && f.key && !f.key.startsWith('_')) {
        if (records.some(function (r) { return r[f.key] !== undefined; })) {
          visibleKeys.push(f.key);
        }
      }
    });
    records.forEach(function (r) {
      Object.keys(r).forEach(function (k) {
        if (!k.startsWith('_') && visibleKeys.indexOf(k) === -1) {
          visibleKeys.push(k);
        }
      });
    });

    var html = [
      '<table class="ai-review-table">',
      '  <thead>',
      '    <tr>',
      '      <th class="ai-review-th" style="width:36px;text-align:center;">',
      '        <input type="checkbox" id="ai-review-check-all" checked onchange="MdbAi.studioSelectAll(this.checked)" style="accent-color:#111;" />',
      '      </th>',
      '      <th class="ai-review-th" style="width:32px;">#</th>'
    ];

    visibleKeys.forEach(function (k) {
      html.push('<th class="ai-review-th">' + _escapeHtml(k) + '</th>');
    });
    html.push('    </tr>', '  </thead>', '  <tbody>');

    records.forEach(function (rec, idx) {
      html.push('  <tr class="ai-review-row" data-idx="' + idx + '">');
      html.push('    <td class="ai-review-td" style="text-align:center;">');
      html.push('      <input type="checkbox" class="ai-item-cb" data-idx="' + idx + '" checked onchange="MdbAi.updateStudioSelectedCount()" style="accent-color:#111;" />');
      html.push('    </td>');
      html.push('    <td class="ai-review-td" style="font-weight:700;color:#888;">' + (idx + 1) + '</td>');

      visibleKeys.forEach(function (k) {
        var v = rec[k];
        var strVal = Array.isArray(v) ? v.join(', ') : (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v == null ? '' : v));
        html.push('    <td class="ai-review-td">');
        html.push('      <input type="text" class="ai-item-field-val" data-idx="' + idx + '" data-field="' + _escapeHtml(k) + '" value="' + _escapeHtml(strVal) + '" />');
        html.push('    </td>');
      });

      html.push('  </tr>');
    });

    html.push('  </tbody>', '</table>');
    body.innerHTML = html.join('\n');

    mdbUpdateStudioSelectedCount();
  }

  function mdbUpdateStudioSelectedCount() {
    var cbs = document.querySelectorAll('.ai-item-cb');
    var selectedCount = 0;
    cbs.forEach(function (cb) { if (cb.checked) selectedCount++; });

    var summaryEl = document.getElementById('ai-studio-selected-summary');
    if (summaryEl) {
      summaryEl.textContent = 'Selected: ' + selectedCount + ' / ' + cbs.length;
    }
    var insertBtn = document.getElementById('ai-studio-insert-btn');
    if (insertBtn) {
      insertBtn.disabled = selectedCount === 0;
    }
  }

  function mdbStudioSelectAll(selectAll) {
    var cbs = document.querySelectorAll('.ai-item-cb');
    cbs.forEach(function (cb) { cb.checked = !!selectAll; });
    mdbUpdateStudioSelectedCount();
  }

  /**
   * Insert checked records into target file and save
   */
  async function mdbInsertStudioRecords() {
    var targetSel = document.getElementById('ai-studio-target-file');
    var fi = targetSel ? Number(targetSel.value) : 0;

    if (!window.S || !window.S.files || !window.S.files[fi]) {
      if (typeof window.showToast === 'function') {
        window.showToast('No target file selected.', true);
      }
      return;
    }

    var targetFile = window.S.files[fi];
    if (targetFile.status === 'pending' && typeof window.loadFileContent === 'function' && window.getTypeDef) {
      await window.loadFileContent(fi, window.getTypeDef(window.S.typeKey));
    }

    // Collect edited values from the preview rows
    var selectedRecords = [];
    var rows = document.querySelectorAll('.ai-review-row');
    rows.forEach(function (row) {
      var cb = row.querySelector('.ai-item-cb');
      if (!cb || !cb.checked) return;

      var recObj = {};
      var fieldInputs = row.querySelectorAll('.ai-item-field-val');
      fieldInputs.forEach(function (inp) {
        var fKey = inp.getAttribute('data-field');
        var val = inp.value.trim();
        var fieldDef = (window.S.schema || []).find(function (f) { return f && f.key === fKey; });
        if (fieldDef && fieldDef.type === 'array') {
          recObj[fKey] = val ? val.split(/,\s*|\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
        } else if (fieldDef && fieldDef.type === 'number') {
          var numVal = Number(val);
          recObj[fKey] = (val !== '' && Number.isFinite(numVal)) ? numVal : 0;
        } else if (fieldDef && fieldDef.type === 'boolean') {
          recObj[fKey] = _parseBooleanField(val);
        } else if (fieldDef && fieldDef.type === 'object') {
          if (val && (val.startsWith('{') || val.startsWith('['))) {
            try { recObj[fKey] = JSON.parse(val); } catch (_) { recObj[fKey] = val; }
          } else {
            recObj[fKey] = val;
          }
        } else {
          recObj[fKey] = val;
        }
      });
      selectedRecords.push(recObj);
    });

    if (selectedRecords.length === 0) {
      if (typeof window.showToast === 'function') {
        window.showToast('No records selected for insertion.', true);
      }
      return;
    }

    var insertBtn = document.getElementById('ai-studio-insert-btn');
    if (insertBtn) insertBtn.disabled = true;

    try {
      if (!Array.isArray(targetFile.records)) targetFile.records = [];
      targetFile.records.push(...selectedRecords);

      if (typeof window.saveFile === 'function') {
        var savedOk = await window.saveFile(fi);
        if (!savedOk) {
          targetFile.records.splice(-selectedRecords.length, selectedRecords.length);
          return;
        }
      }

      if (window._gsc && window.S && window.S.typeKey && window._gsc[window.S.typeKey] && window._gsc[window.S.typeKey][targetFile.name]) {
        window._gsc[window.S.typeKey][targetFile.name].records = targetFile.records;
      }

      mdbCloseAiStudio();

      if (typeof window.buildSchema === 'function' && typeof window.getAllRecords === 'function') {
        window.S.schema = window.buildSchema(window.getAllRecords());
      }
      if (typeof window.renderFilePills === 'function') {
        window.renderFilePills();
      }
      if (typeof window.renderAll === 'function') {
        window.renderAll();
      }

      if (typeof window.showToast === 'function') {
        var msg = _t('mdbAiSuccessInserted', 'Added {count} record(s) to {file}.')
          .replace('{count}', selectedRecords.length)
          .replace('{file}', targetFile.name);
        window.showToast(msg);
      }
    } finally {
      if (insertBtn) insertBtn.disabled = false;
    }
  }

  /**
   * Copy Prompt Template to clipboard
   */
  async function mdbCopyPromptTemplate(btn) {
    var typeKey = (window.S && window.S.typeKey) || 'wordbanks';
    var template = (window.AI_PROMPTS && window.AI_PROMPTS[typeKey]) || '';
    if (!template && window.MdbAi) {
      var pd = mdbBuildRecordGenerationPrompt({ typeKey: typeKey, count: 5, prompt: '[PASTE TOPIC OR WORDS HERE]' });
      template = pd.userPrompt;
    }

    if (!template) {
      if (typeof window.showToast === 'function') {
        window.showToast('No prompt template available for this database type.', true);
      }
      return;
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(template);
      } else {
        var ta = document.createElement('textarea');
        ta.value = template;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (btn) {
        var orig = btn.innerHTML;
        btn.innerHTML = '<img src="../assets/icons/check.svg" class="btn-icon btn-icon-xs" alt="" /> ' + _t('mdbAiCopied', '✓ Copied!');
        setTimeout(function () { btn.innerHTML = orig; }, 1800);
      }
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiCopied', '✓ Copied prompt template to clipboard!'));
      }
    } catch (e) {
      if (typeof window.showToast === 'function') {
        window.showToast('Could not copy to clipboard.', true);
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // ADD RECORD MODAL TAB 3 INTEGRATION ("✨ GENERATE WITH AI")
  // ═════════════════════════════════════════════════════════════════════════

  function mdbRenderAddAiTabContent(container) {
    if (!container) return;
    var typeKey = (window.S && window.S.typeKey) || 'wordbanks';
    var typeCfg = mdbGetTypeConfig(typeKey);
    var def = window.getTypeDef ? window.getTypeDef(typeKey) : null;
    var label = typeCfg.title || (def ? _t(def.labelKey, def.key) : typeKey);

    var presetChipsHtml = '';
    if (typeCfg.presets && typeCfg.presets.length > 0) {
      presetChipsHtml = [
        '<div class="ai-preset-chips" style="margin-top:6px;">',
        typeCfg.presets.map(function (p) {
          return '<button type="button" class="ai-preset-chip" onclick="MdbAi.applyPreset(' + JSON.stringify(p.val) + ', \'add-tab-ai-prompt\')">' + _escapeHtml(p.label) + '</button>';
        }).join(''),
        '</div>'
      ].join('');
    }

    var cefrStyle = (typeCfg.showCefr !== false) ? 'flex:1;min-width:110px;' : 'display:none;';
    var defaultCount = typeCfg.defaultCount || 3;
    var defaultCefr = typeCfg.defaultCefr || 'B1';
    var prefs = window.MdbAiPrefs || null;
    var schemaArr = (window.S && Array.isArray(window.S.schema) && window.S.schema.length)
      ? window.S.schema
      : (typeof window.getDefaultSchema === 'function' ? window.getDefaultSchema(typeKey) : []);
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    var eligibleFields = [];
    var seenKeys = new Set();
    schemaArr.forEach(function (f) {
      if (!f || !f.key || seenKeys.has(f.key)) return;
      var excluded = prefs && typeof prefs.isFieldExcludedFromAutofill === 'function'
        ? prefs.isFieldExcludedFromAutofill(typeKey, f.key)
        : (f.key.charAt(0) === '_' || (typeKey === 'wordbanks' && f.key === 'word'));
      if (excluded || (primaryKey && f.key === primaryKey)) return;
      seenKeys.add(f.key);
      eligibleFields.push({
        key: f.key,
        label: f.customLabel || f.key.replace(/([A-Z])/g, ' $1').replace(/^./, function (c) { return c.toUpperCase(); })
      });
    });
    var availKeys = eligibleFields.map(function (f) { return f.key; });
    var coreSet = new Set(
      prefs && typeof prefs.getDefaultAutofillFields === 'function'
        ? prefs.getDefaultAutofillFields(typeKey, availKeys)
        : availKeys
    );
    var savedAddFields = prefs && typeof prefs.getAddModalAiFields === 'function'
      ? prefs.getAddModalAiFields(typeKey)
      : null;
    var selectedSet = Array.isArray(savedAddFields) ? new Set(savedAddFields) : coreSet;
    var fieldsHtml = eligibleFields.map(function (f) {
      var cls = 'qwl-ai-field-chip' + (coreSet.has(f.key) ? ' is-core' : '');
      var chk = selectedSet.has(f.key) ? ' checked' : '';
      return '<label class="' + cls + '"><input type="checkbox" class="add-tab-ai-field-cb" value="' + _escapeHtml(f.key) + '"' + chk + ' /><span>' + _escapeHtml(f.label) + '</span></label>';
    }).join('');

    var html = [
      '<div class="ai-studio-section" style="margin-top:4px;">',
      '  <div style="font-weight:800;font-size:0.85rem;color:#1e1e1e;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;">',
      '    <span style="display:flex;align-items:center;gap:6px;">',
      '      <img src="../assets/icons/sparkles.svg" style="width:14px;height:14px;" alt="" />',
      '      ' + _t('mdbAiStudioTitle', 'AI Generation') + ' — ' + _escapeHtml(label),
      '      <span class="ai-type-badge-pill" style="background:' + (typeCfg.badgeColor || '#8b7cc2') + ';display:inline-block;">' + _escapeHtml(typeCfg.badge || typeKey) + '</span>',
      '    </span>',
      '    <button type="button" class="btn btn-secondary" style="font-size:0.72rem;padding:3px 7px;" onclick="if(typeof openSlmModelManager===\'function\')openSlmModelManager();">',
      '      <img src="../assets/icons/brain.svg" class="btn-icon btn-icon-xs" alt="" /> Model',
      '    </button>',
      '  </div>',
      typeCfg.guide ? ('  <div class="ai-type-guide-banner" style="display:block;margin-bottom:10px;"><span style="font-weight:700;">' + _escapeHtml(typeCfg.title) + ' Guide:</span> ' + _escapeHtml(typeCfg.guide) + '</div>') : '',
      '  <div class="form-field" style="margin-bottom:10px;">',
      '    <label class="form-lbl">' + _escapeHtml(typeCfg.topicLabel || _t('mdbAiModeTopic', 'Topic or Seed Concept')) + '</label>',
      '    <input type="text" id="add-tab-ai-prompt" placeholder="' + _escapeHtml(typeCfg.topicPlaceholder || _t('mdbAiTopicPlaceholder', 'e.g., Space Exploration, Airport Travel...')) + '" style="font-size:0.85rem;" />',
      presetChipsHtml,
      '  </div>',
      '  <div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap;">',
      '    <div style="flex:1;min-width:110px;">',
      '      <label class="form-lbl" for="add-tab-ai-count">' + _t('mdbAiCountLabel', 'Record Count') + '</label>',
      '      <input type="number" id="add-tab-ai-count" min="1" max="50" step="1" value="' + Math.max(1, Math.min(50, Number(defaultCount) || 3)) + '" style="width:100%;font-size:0.82rem;padding:5px 8px;border:2px solid #111;border-radius:5px;box-sizing:border-box;" />',
      '    </div>',
      '    <div style="' + cefrStyle + '">',
      '      <label class="form-lbl">' + _t('mdbAiCefrLabel', 'Target Level') + '</label>',
      '      <select id="add-tab-ai-cefr" style="width:100%;font-size:0.82rem;padding:5px 8px;border:2px solid #111;border-radius:5px;">',
      '        <option value="Any">' + _t('mdbAiAnyCefr', 'Any / Mixed') + '</option>',
      '        <option value="A1"' + (defaultCefr === 'A1' ? ' selected' : '') + '>A1 (Beginner)</option>',
      '        <option value="A2"' + (defaultCefr === 'A2' ? ' selected' : '') + '>A2 (Elementary)</option>',
      '        <option value="B1"' + (defaultCefr === 'B1' ? ' selected' : '') + '>B1 (Intermediate)</option>',
      '        <option value="B2"' + (defaultCefr === 'B2' ? ' selected' : '') + '>B2 (Upper-Intermediate)</option>',
      '        <option value="C1"' + (defaultCefr === 'C1' ? ' selected' : '') + '>C1 (Advanced)</option>',
      '      </select>',
      '    </div>',
      '  </div>',
      eligibleFields.length ? (
        '  <div class="qwl-ai-fields-box" style="margin-bottom:12px;">' +
        '    <div class="qwl-ai-fields-hd">' +
        '      <span class="form-lbl qwl-ai-fields-lbl">' + _t('mdbQwlAiFieldsLabel', 'Fields to autofill') + '</span>' +
        '      <div class="qwl-ai-fields-actions">' +
        '        <button type="button" class="btn btn-secondary btn-xs" id="add-tab-ai-fields-core-btn">' + _t('mdbQwlAiFieldsCore', 'Core') + '</button>' +
        '        <button type="button" class="btn btn-secondary btn-xs" id="add-tab-ai-fields-all-btn">' + _t('mdbQwlAiFieldsAll', 'All') + '</button>' +
        '        <button type="button" class="btn btn-secondary btn-xs" id="add-tab-ai-fields-none-btn">' + _t('mdbQwlAiFieldsNone', 'None') + '</button>' +
        '      </div>' +
        '    </div>' +
        '    <div id="add-tab-ai-fields-list" class="qwl-ai-fields-list">' + fieldsHtml + '</div>' +
        '  </div>'
      ) : '',
      '  <div id="add-tab-ai-timer-bar" class="ai-timer-bar" style="display:none;margin-bottom:10px;">',
      '    <span id="add-tab-ai-timer-elapsed">00:00</span>',
      '    <div class="ai-progress-track"><div id="add-tab-ai-progress-fill" class="ai-progress-fill"></div></div>',
      '    <span id="add-tab-ai-timer-remaining">~6s</span>',
      '    <span id="add-tab-ai-timer-speed" style="color:#666;font-size:0.72rem;"></span>',
      '    <button type="button" class="btn btn-secondary btn-sm" onclick="if(window.SlmService)window.SlmService.abort();" style="padding:2px 6px;font-size:0.7rem;">⏹ ' + _t('mdbAiStopGeneration', 'Stop') + '</button>',
      '  </div>',
      '  <div style="display:flex;gap:8px;">',
      '    <button type="button" class="btn btn-primary" id="add-tab-ai-gen-btn" onclick="MdbAi.runAddModalAiGeneration()" style="font-weight:800;background:#e2c96e;font-size:0.82rem;padding:6px 14px;">',
      '      <img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" /> ' + _t('mdbAiBtnGenerate', 'Generate Records'),
      '    </button>',
      '    <button type="button" class="btn btn-secondary" onclick="MdbAi.copyPromptTemplate(this)" style="font-size:0.78rem;padding:6px 10px;">',
      '      <img src="../assets/icons/copy.svg" class="btn-icon btn-icon-xs" alt="" /> ' + _t('mdbAiBtnCopyPrompt', 'Copy Prompt'),
      '    </button>',
      '  </div>',
      '</div>',
      '<div id="add-tab-ai-results" class="add-ai-results" style="display:none;">',
      '  <div class="add-ai-results-hd">',
      '    <span class="add-ai-results-title">' + _t('mdbAiPreviewTitle', 'Generated Records Preview') + ' <span id="add-tab-ai-results-count" class="add-ai-results-count">0</span></span>',
      '    <span class="add-ai-results-actions">',
      '      <button type="button" class="add-ai-mini-btn" onclick="MdbAi.addModalSelectAll(true)">' + _t('mdbAiSelectAll', 'Select All') + '</button>',
      '      <button type="button" class="add-ai-mini-btn" onclick="MdbAi.addModalSelectAll(false)">' + _t('mdbAiDeselectAll', 'Deselect All') + '</button>',
      '    </span>',
      '  </div>',
      '  <div id="add-tab-ai-preview-list" class="add-ai-preview-list"></div>',
      '  <div class="add-ai-results-ft">',
      '    <span id="add-tab-ai-selected-summary" class="add-ai-selected-summary">Selected: 0 / 0</span>',
      '  </div>',
      '</div>'
    ];

    container.innerHTML = html.join('\n');

    var fieldsListEl = container.querySelector('#add-tab-ai-fields-list');
    var persistAddAiFields = function () {
      if (!fieldsListEl || !prefs || typeof prefs.saveAddModalAiFields !== 'function') return;
      var checked = [];
      fieldsListEl.querySelectorAll('input.add-tab-ai-field-cb:checked').forEach(function (cb) {
        if (cb.value) checked.push(cb.value);
      });
      prefs.saveAddModalAiFields(typeKey, checked);
    };
    if (fieldsListEl) {
      fieldsListEl.addEventListener('change', function (ev) {
        if (ev.target && ev.target.classList && ev.target.classList.contains('add-tab-ai-field-cb')) {
          persistAddAiFields();
        }
      });
    }
    var applyAddPreset = function (mode) {
      if (!fieldsListEl) return;
      fieldsListEl.querySelectorAll('input.add-tab-ai-field-cb').forEach(function (cb) {
        if (mode === 'core') cb.checked = coreSet.has(cb.value);
        else if (mode === 'all') cb.checked = true;
        else cb.checked = false;
      });
      persistAddAiFields();
    };
    var coreBtn = container.querySelector('#add-tab-ai-fields-core-btn');
    if (coreBtn) coreBtn.addEventListener('click', function () { applyAddPreset('core'); });
    var allBtn = container.querySelector('#add-tab-ai-fields-all-btn');
    if (allBtn) allBtn.addEventListener('click', function () { applyAddPreset('all'); });
    var noneBtn = container.querySelector('#add-tab-ai-fields-none-btn');
    if (noneBtn) noneBtn.addEventListener('click', function () { applyAddPreset('none'); });
  }

  var _addModalPendingRecords = [];

  function _mdbNormalizeChipItems(val) {
    if (Array.isArray(val)) {
      return val.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(Boolean);
    }
    if (val == null || val === '') return [];
    return String(val).split(/\r?\n|,\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function _mdbRenderAddModalChipPillHtml(recIdx, itemIdx, text) {
    return [
      '<span class="add-ai-chip-pill" data-rec-idx="' + recIdx + '" data-item-idx="' + itemIdx + '">',
      '  <span class="add-ai-chip-pill-text">' + _escapeHtml(text) + '</span>',
      '  <button type="button" class="add-ai-chip-pill-rm" title="Remove" aria-label="Remove" onclick="MdbAi.removeAddModalChipItem(' + recIdx + ',' + itemIdx + ')">',
      '    <img src="../assets/icons/close.svg" alt="" />',
      '  </button>',
      '</span>'
    ].join('');
  }

  function _mdbRenderAddModalPreviewCard(r, i, typeKey, primaryKey) {
    var keys = Object.keys(r || {}).filter(function (k) { return !k.startsWith('_'); });

    if (typeKey === 'chips') {
      var catVal = String(r.type || r.category || r.label || ('Category ' + (i + 1)));
      var secVal = String(r.section || 'General Observations');
      var hasColor = r.color !== undefined && r.color !== null && String(r.color).trim() !== '';
      var colorVal = hasColor ? String(r.color).trim() : '';
      var items = _mdbNormalizeChipItems(r.items);
      r.items = items;

      var extraKeys = keys.filter(function (k) {
        return ['type', 'section', 'color', 'items'].indexOf(k) === -1;
      });

      var extraHtml = '';
      if (extraKeys.length > 0) {
        extraHtml = '<div class="add-ai-fields-grid" style="margin-top:6px;">' + extraKeys.map(function (k) {
          var v = r[k];
          var sv = Array.isArray(v) ? v.join(', ') : (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v == null ? '' : v));
          return [
            '<label class="add-ai-field-row">',
            '  <span class="add-ai-field-key">' + _escapeHtml(k) + '</span>',
            '  <input type="text" class="add-ai-field-val" data-field="' + _escapeHtml(k) + '" value="' + _escapeHtml(sv) + '" />',
            '</label>'
          ].join('');
        }).join('') + '</div>';
      }

      var pillsHtml = items.length > 0
        ? items.map(function (item, ii) { return _mdbRenderAddModalChipPillHtml(i, ii, item); }).join('')
        : '<span class="add-ai-empty-items">No items generated</span>';

      return [
        '<div class="add-ai-card" data-idx="' + i + '">',
        '  <div class="add-ai-card-hd">',
        '    <input type="checkbox" class="add-ai-card-cb" data-idx="' + i + '" checked onchange="MdbAi.updateAddModalSelectedCount()" />',
        '    <span class="add-ai-card-idx">#' + (i + 1) + '</span>',
        '    <input type="text" class="add-ai-card-primary" data-field="type" value="' + _escapeHtml(catVal) + '" placeholder="Category (type)" title="type" />',
        '  </div>',
        '  <div class="add-ai-chip-meta">',
        '    <label class="add-ai-chip-section-wrap">section',
        '      <input type="text" class="add-ai-inline-input" data-field="section" value="' + _escapeHtml(secVal) + '" />',
        '    </label>',
        hasColor ? (
          '    <label class="add-ai-chip-section-wrap">color' +
          '      <span class="add-ai-color-swatch" style="background:' + _escapeHtml(colorVal) + ';"></span>' +
          '      <input type="text" class="add-ai-inline-input" data-field="color" value="' + _escapeHtml(colorVal) + '" style="width:76px;" />' +
          '    </label>'
        ) : '',
        '  </div>',
        '  <div class="add-ai-items-label">',
        '    <span>items</span>',
        '    <span id="add-ai-chip-count-' + i + '">' + items.length + ' chip(s)</span>',
        '  </div>',
        '  <div class="add-ai-chip-pills" id="add-ai-chip-pills-' + i + '">' + pillsHtml + '</div>',
        '  <div class="add-ai-chip-add-row">',
        '    <input type="text" class="add-ai-chip-add-input" id="add-ai-chip-add-input-' + i + '" placeholder="Add observation chip phrase..." onkeydown="if(event.key===\'Enter\'){event.preventDefault();MdbAi.addAddModalChipItem(' + i + ');}" />',
        '    <button type="button" class="add-ai-mini-btn" onclick="MdbAi.addAddModalChipItem(' + i + ')">+ Add</button>',
        '  </div>',
        extraHtml,
        '</div>'
      ].join('\n');
    }

    // Generic full-field preview card for all other database types
    var pKey = (primaryKey && r[primaryKey] !== undefined) ? primaryKey : (keys[0] || '');
    var pVal = pKey ? r[pKey] : '';
    var pStr = Array.isArray(pVal) ? pVal.join(', ') : (typeof pVal === 'object' && pVal !== null ? JSON.stringify(pVal) : String(pVal == null ? '' : pVal));
    var otherKeys = keys.filter(function (k) { return k !== pKey; });

    var fieldsHtml = otherKeys.map(function (k) {
      var v = r[k];
      var strVal = Array.isArray(v) ? v.join(', ') : (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v == null ? '' : v));
      var useTextarea = strVal.length > 60 || strVal.indexOf('\n') !== -1;
      var inputHtml = useTextarea
        ? '<textarea class="add-ai-field-val" data-field="' + _escapeHtml(k) + '" rows="2">' + _escapeHtml(strVal) + '</textarea>'
        : '<input type="text" class="add-ai-field-val" data-field="' + _escapeHtml(k) + '" value="' + _escapeHtml(strVal) + '" />';
      return [
        '<label class="add-ai-field-row">',
        '  <span class="add-ai-field-key">' + _escapeHtml(k) + '</span>',
        '  ' + inputHtml,
        '</label>'
      ].join('');
    }).join('\n');

    return [
      '<div class="add-ai-card" data-idx="' + i + '">',
      '  <div class="add-ai-card-hd">',
      '    <input type="checkbox" class="add-ai-card-cb" data-idx="' + i + '" checked onchange="MdbAi.updateAddModalSelectedCount()" />',
      '    <span class="add-ai-card-idx">#' + (i + 1) + '</span>',
      pKey
        ? ('    <input type="text" class="add-ai-card-primary" data-field="' + _escapeHtml(pKey) + '" value="' + _escapeHtml(pStr) + '" placeholder="' + _escapeHtml(pKey) + '" title="' + _escapeHtml(pKey) + '" />')
        : ('    <span style="font-weight:800;font-size:0.82rem;">Item ' + (i + 1) + '</span>'),
      '  </div>',
      fieldsHtml ? ('  <div class="add-ai-fields-grid">' + fieldsHtml + '</div>') : '',
      '</div>'
    ].join('\n');
  }

  function mdbRenderAddModalPreview(records) {
    var resWrap = document.getElementById('add-tab-ai-results');
    var listEl = document.getElementById('add-tab-ai-preview-list');
    var countEl = document.getElementById('add-tab-ai-results-count');
    if (!resWrap || !listEl) return;

    if (!records || records.length === 0) {
      resWrap.style.display = 'none';
      listEl.innerHTML = '';
      if (countEl) countEl.textContent = '0';
      mdbUpdateAddModalSelectedCount();
      return;
    }

    var typeKey = window.S ? window.S.typeKey : 'wordbanks';
    var primaryKey = mdbGetPrimaryFieldKey(typeKey);
    resWrap.style.display = 'block';
    if (countEl) countEl.textContent = String(records.length);
    listEl.innerHTML = records.map(function (r, i) {
      return _mdbRenderAddModalPreviewCard(r, i, typeKey, primaryKey);
    }).join('\n');
    mdbUpdateAddModalSelectedCount();
  }

  function mdbGetAddModalSelectedCount() {
    var cbs = document.querySelectorAll('#add-tab-ai-preview-list .add-ai-card-cb');
    var selectedCount = 0;
    cbs.forEach(function (cb) {
      if (cb.checked) selectedCount++;
    });
    return selectedCount;
  }

  function mdbUpdateAddModalSelectedCount() {
    var cbs = document.querySelectorAll('#add-tab-ai-preview-list .add-ai-card-cb');
    var selectedCount = 0;
    cbs.forEach(function (cb) {
      var card = cb.closest('.add-ai-card');
      if (cb.checked) {
        selectedCount++;
        if (card) card.classList.remove('is-excluded');
      } else if (card) {
        card.classList.add('is-excluded');
      }
    });
    var summaryEl = document.getElementById('add-tab-ai-selected-summary');
    if (summaryEl) {
      summaryEl.textContent = 'Selected: ' + selectedCount + ' / ' + cbs.length;
    }
    var insertBtn = document.getElementById('add-tab-ai-insert-btn');
    if (insertBtn) {
      insertBtn.disabled = selectedCount === 0;
    }
    var aiTabEl = document.getElementById('tab-ai-content');
    var editSaveBtn = document.getElementById('edit-save-btn');
    if (editSaveBtn && aiTabEl && !aiTabEl.classList.contains('hidden')) {
      editSaveBtn.disabled = selectedCount === 0;
    }
  }

  function mdbAddModalSelectAll(selectAll) {
    var cbs = document.querySelectorAll('#add-tab-ai-preview-list .add-ai-card-cb');
    cbs.forEach(function (cb) { cb.checked = !!selectAll; });
    mdbUpdateAddModalSelectedCount();
  }

  function mdbRemoveAddModalChipItem(recIdx, itemIdx) {
    var rec = _addModalPendingRecords[recIdx];
    if (!rec || !Array.isArray(rec.items)) return;
    rec.items[itemIdx] = null;
    var pillsWrap = document.getElementById('add-ai-chip-pills-' + recIdx);
    if (pillsWrap) {
      var pill = pillsWrap.querySelector('.add-ai-chip-pill[data-item-idx="' + itemIdx + '"]');
      if (pill && pill.parentNode) pill.parentNode.removeChild(pill);
      var remaining = rec.items.filter(function (x) { return x !== null; });
      if (remaining.length === 0 && !pillsWrap.querySelector('.add-ai-empty-items')) {
        var emptyEl = document.createElement('span');
        emptyEl.className = 'add-ai-empty-items';
        emptyEl.textContent = 'No items remaining';
        pillsWrap.appendChild(emptyEl);
      }
      var countEl = document.getElementById('add-ai-chip-count-' + recIdx);
      if (countEl) countEl.textContent = remaining.length + ' chip(s)';
    }
  }

  function mdbAddAddModalChipItem(recIdx) {
    var rec = _addModalPendingRecords[recIdx];
    var inp = document.getElementById('add-ai-chip-add-input-' + recIdx);
    if (!rec || !inp) return;
    var text = inp.value.trim();
    if (!text) return;
    if (!Array.isArray(rec.items)) rec.items = [];
    var newIdx = rec.items.length;
    rec.items.push(text);
    inp.value = '';
    var pillsWrap = document.getElementById('add-ai-chip-pills-' + recIdx);
    if (pillsWrap) {
      var emptyEl = pillsWrap.querySelector('.add-ai-empty-items');
      if (emptyEl && emptyEl.parentNode) emptyEl.parentNode.removeChild(emptyEl);
      var temp = document.createElement('div');
      temp.innerHTML = _mdbRenderAddModalChipPillHtml(recIdx, newIdx, text);
      if (temp.firstElementChild) pillsWrap.appendChild(temp.firstElementChild);
      var remaining = rec.items.filter(function (x) { return x !== null && String(x).trim() !== ''; });
      var countEl = document.getElementById('add-ai-chip-count-' + recIdx);
      if (countEl) countEl.textContent = remaining.length + ' chip(s)';
    }
    inp.focus();
  }

  function mdbResetAddModalState() {
    if (_isStudioGenerating && window.SlmService && typeof window.SlmService.abort === 'function') {
      window.SlmService.abort();
    }
    _stopTimer(false, 'add-tab-ai-timer-bar', 'add-tab-ai-progress-fill');
    _isStudioGenerating = false;
    _addModalPendingRecords = [];
  }

  async function mdbRunAddModalAiGeneration() {
    if (_isStudioGenerating) return;
    var promptEl = document.getElementById('add-tab-ai-prompt');
    var promptVal = (promptEl ? promptEl.value : '').trim();
    if (!promptVal) {
      if (typeof window.showToast === 'function') {
        window.showToast(_t('mdbAiPromptOrTopicRequired', 'Please enter a topic first.'), true);
      }
      if (promptEl) promptEl.focus();
      return;
    }

    var typeKey = window.S ? window.S.typeKey : 'wordbanks';
    var typeCfg = mdbGetTypeConfig(typeKey);
    var rawCount = Number(document.getElementById('add-tab-ai-count')?.value || typeCfg.defaultCount || 3);
    var count = Number.isFinite(rawCount) ? Math.max(1, Math.min(50, Math.round(rawCount))) : Math.max(1, Number(typeCfg.defaultCount) || 3);
    var countInput = document.getElementById('add-tab-ai-count');
    if (countInput && String(count) !== String(countInput.value).trim()) {
      countInput.value = String(count);
    }
    var cefrEl = document.getElementById('add-tab-ai-cefr');
    var cefr = (typeCfg.showCefr !== false && cefrEl) ? cefrEl.value : 'Any';
    var fieldCbs = document.querySelectorAll('#add-tab-ai-fields-list input.add-tab-ai-field-cb');
    var selectedFields = null;
    if (fieldCbs && fieldCbs.length > 0) {
      selectedFields = [];
      fieldCbs.forEach(function (cb) {
        if (cb.checked && cb.value) selectedFields.push(cb.value);
      });
      if (selectedFields.length === 0) {
        if (typeof window.showToast === 'function') {
          window.showToast(_t('mdbQwlErrNoAiFields', 'Select at least one field for AI Autofill.'), true);
        }
        return;
      }
    }

    var btn = document.getElementById('add-tab-ai-gen-btn');
    var origHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" style="animation:spin 1s linear infinite;" alt="" /> ' + _t('mdbAiBtnGenerating', 'Generating…');
    }

    try {
      var res = await mdbGenerateRecords({
        typeKey: window.S ? window.S.typeKey : 'wordbanks',
        mode: 'topic',
        prompt: promptVal,
        count: count,
        cefrLevel: cefr,
        selectedFields: selectedFields,
        schema: window.S ? window.S.schema : [],
        timerBarId: 'add-tab-ai-timer-bar',
        elapsedId: 'add-tab-ai-timer-elapsed',
        remainId: 'add-tab-ai-timer-remaining',
        speedId: 'add-tab-ai-timer-speed',
        fillId: 'add-tab-ai-progress-fill'
      });

      if (res && res.aborted) {
        return;
      } else if (res && res.records && res.records.length > 0) {
        _addModalPendingRecords = res.records;
        mdbRenderAddModalPreview(res.records);
        if (typeof window.showToast === 'function') {
          window.showToast('Generated ' + res.records.length + ' record(s). Ready to insert.');
        }
      } else {
        mdbRenderAddModalPreview([]);
        if (typeof window.showToast === 'function') {
          window.showToast('No structured records could be extracted.', true);
        }
      }
    } catch (err) {
      console.warn('[MdbAiAddTab] Generation error:', err);
      if (typeof window.showToast === 'function') {
        window.showToast('Generation failed: ' + (err && err.message ? err.message : String(err)), true);
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    }
  }

  async function mdbInsertAddModalAiRecords() {
    if (!_addModalPendingRecords || _addModalPendingRecords.length === 0) return;

    var targetEl = document.getElementById('ff-_target');
    var fi = targetEl ? Number(targetEl.value) : 0;
    var targetFile = window.S && window.S.files && window.S.files[fi];
    if (!targetFile) return;

    var typeKey = window.S ? window.S.typeKey : 'wordbanks';
    var schema = (window.S && window.S.schema) || [];
    var selectedRecords = [];
    var cards = document.querySelectorAll('#add-tab-ai-preview-list .add-ai-card');

    if (cards.length > 0) {
      cards.forEach(function (card) {
        var cb = card.querySelector('.add-ai-card-cb');
        if (!cb || !cb.checked) return;
        var idx = Number(card.getAttribute('data-idx'));
        var baseRec = _addModalPendingRecords[idx] || {};
        var recObj = Object.assign({}, baseRec);

        var fieldInputs = card.querySelectorAll('[data-field]');
        fieldInputs.forEach(function (inp) {
          var fKey = inp.getAttribute('data-field');
          var val = inp.value.trim();
          var fieldDef = schema.find(function (f) { return f && f.key === fKey; });
          if (fieldDef && fieldDef.type === 'array') {
            recObj[fKey] = val ? val.split(/,\s*|\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
          } else if (fieldDef && fieldDef.type === 'number') {
            var numVal = Number(val);
            recObj[fKey] = (val !== '' && Number.isFinite(numVal)) ? numVal : 0;
          } else if (fieldDef && fieldDef.type === 'boolean') {
            recObj[fKey] = _parseBooleanField(val);
          } else if (fieldDef && fieldDef.type === 'object') {
            if (val && (val.startsWith('{') || val.startsWith('['))) {
              try { recObj[fKey] = JSON.parse(val); } catch (_) { recObj[fKey] = val; }
            } else {
              recObj[fKey] = val;
            }
          } else {
            recObj[fKey] = val;
          }
        });

        if (typeKey === 'chips') {
          recObj.items = (Array.isArray(baseRec.items) ? baseRec.items : _mdbNormalizeChipItems(baseRec.items))
            .filter(function (x) { return x !== null && String(x).trim() !== ''; })
            .map(function (x) { return String(x).trim(); });
        }

        selectedRecords.push(recObj);
      });
    } else {
      selectedRecords = _addModalPendingRecords.slice();
    }

    if (selectedRecords.length === 0) {
      if (typeof window.showToast === 'function') {
        window.showToast('No records selected for insertion.', true);
      }
      return;
    }

    var insertBtn = document.getElementById('add-tab-ai-insert-btn');
    var editSaveBtn = document.getElementById('edit-save-btn');
    var aiTabEl = document.getElementById('tab-ai-content');
    var isAiTabVisible = !!(aiTabEl && !aiTabEl.classList.contains('hidden'));
    if (insertBtn) insertBtn.disabled = true;
    if (editSaveBtn && isAiTabVisible) editSaveBtn.disabled = true;

    try {
      if (targetFile.status === 'pending' && typeof window.loadFileContent === 'function' && window.getTypeDef) {
        await window.loadFileContent(fi, window.getTypeDef(window.S.typeKey));
      }

      var insertedCount = selectedRecords.length;
      if (!Array.isArray(targetFile.records)) targetFile.records = [];
      targetFile.records.push(...selectedRecords);
      if (typeof window.saveFile === 'function') {
        var savedOk = await window.saveFile(fi);
        if (!savedOk) {
          targetFile.records.splice(-insertedCount, insertedCount);
          return;
        }
      }

      if (window._gsc && window.S && window.S.typeKey && window._gsc[window.S.typeKey] && window._gsc[window.S.typeKey][targetFile.name]) {
        window._gsc[window.S.typeKey][targetFile.name].records = targetFile.records;
      }

      _addModalPendingRecords = [];
      if (typeof window.closeEdit === 'function') {
        window.closeEdit();
      }
      if (typeof window.buildSchema === 'function' && typeof window.getAllRecords === 'function') {
        window.S.schema = window.buildSchema(window.getAllRecords());
      }
      if (typeof window.renderFilePills === 'function') {
        window.renderFilePills();
      }
      if (typeof window.renderAll === 'function') {
        window.renderAll();
      }

      if (typeof window.showToast === 'function') {
        var msg = _t('mdbAiSuccessInserted', 'Added {count} record(s) to {file}.')
          .replace('{count}', insertedCount)
          .replace('{file}', targetFile.name);
        window.showToast(msg);
      }
    } finally {
      if (insertBtn) insertBtn.disabled = false;
      if (editSaveBtn && isAiTabVisible && window.S && window.S.editMode === 'add') {
        editSaveBtn.disabled = mdbGetAddModalSelectedCount() === 0;
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // GLOBAL EXPORTS
  // ═════════════════════════════════════════════════════════════════════════

  global.MdbAi = {
    getPrimaryFieldKey: mdbGetPrimaryFieldKey,
    buildPrompt: mdbBuildPrompt,
    generateAiFields: mdbGenerateAiFields,
    generateSingleField: mdbGenerateSingleField,
    triggerFieldAiAutofill: mdbTriggerFieldAiAutofill,
    triggerCellAiAutofill: mdbTriggerCellAiAutofill,
    triggerFormAiAutofill: mdbTriggerFormAiAutofill,
    triggerRecordAutofill: mdbTriggerRecordAutofill,
    closeAiFieldPicker: mdbCloseAiFieldPicker,
    buildRecordGenerationPrompt: mdbBuildRecordGenerationPrompt,
    generateRecords: mdbGenerateRecords,
    openAiStudio: mdbOpenAiStudio,
    closeAiStudio: mdbCloseAiStudio,
    applyPreset: mdbApplyPreset,
    getTypeConfig: mdbGetTypeConfig,
    TYPE_CONFIGS: MDB_AI_TYPE_CONFIGS,
    switchStudioMode: mdbSwitchStudioMode,
    runStudioGeneration: mdbRunStudioGeneration,
    studioSelectAll: mdbStudioSelectAll,
    updateStudioSelectedCount: mdbUpdateStudioSelectedCount,
    insertStudioRecords: mdbInsertStudioRecords,
    copyPromptTemplate: mdbCopyPromptTemplate,
    runBatchAutofill: mdbRunBatchAutofill,
    pauseBatchAutofill: mdbPauseBatchAutofill,
    cancelBatchAutofill: mdbCancelBatchAutofill,
    isBatchRunning: function () { return _isBatchRunning; },
    isBatchPauseRequested: function () { return _batchPauseRequested; },
    showPausedBatchPopover: mdbShowPausedBatchPopover,
    isStudioGenerating: function () { return _isStudioGenerating; },
    renderAddAiTabContent: mdbRenderAddAiTabContent,
    renderAddModalPreview: mdbRenderAddModalPreview,
    addModalSelectAll: mdbAddModalSelectAll,
    getAddModalSelectedCount: mdbGetAddModalSelectedCount,
    updateAddModalSelectedCount: mdbUpdateAddModalSelectedCount,
    removeAddModalChipItem: mdbRemoveAddModalChipItem,
    addAddModalChipItem: mdbAddAddModalChipItem,
    runAddModalAiGeneration: mdbRunAddModalAiGeneration,
    insertAddModalAiRecords: mdbInsertAddModalAiRecords,
    resetAddModalState: mdbResetAddModalState,
    shouldAppendArrayField: _shouldAppendArrayField,
    mergeUniqueStrings: _mergeUniqueStrings,
    parseChipPhraseList: _parseChipPhraseList,
    openProgressPopover: mdbOpenAiProgressPopover,
    updateProgressPopover: mdbUpdateAiProgressPopover,
    finishProgressPopover: mdbFinishAiProgressPopover,
    closeProgressPopover: mdbCloseAiProgressPopover,
    pauseProgressPopover: mdbPauseAiProgressPopover,
    cancelProgressPopover: mdbCancelAiProgressPopover,
    setProgressPopoverMinimized: mdbSetAiProgressPopoverMinimized,
    toggleProgressPopoverMinimized: mdbToggleAiProgressPopoverMinimized,
    isProgressPopoverMinimized: function () { return Boolean(_aiPopState.minimized); }
  };

  global.mdbTriggerFormAiAutofill = mdbTriggerFormAiAutofill;
  global.mdbTriggerFieldAiAutofill = mdbTriggerFieldAiAutofill;
  global.mdbTriggerCellAiAutofill = mdbTriggerCellAiAutofill;
  global.mdbTriggerRecordAutofill = mdbTriggerRecordAutofill;
  global.closeAiFieldPicker = mdbCloseAiFieldPicker;
  global.openMdbAiStudio = mdbOpenAiStudio;
  global.closeMdbAiStudio = mdbCloseAiStudio;
  global.mdbApplyAiPreset = mdbApplyPreset;

})(typeof window !== 'undefined' ? window : this);
