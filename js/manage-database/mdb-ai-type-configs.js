/**
 * js/manage-database/mdb-ai-type-configs.js
 * Type-specific AI generation configurations & presets for Manage Database.
 */
(function (global) {
  'use strict';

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

  global.MDB_AI_TYPE_CONFIGS = MDB_AI_TYPE_CONFIGS;
  global.mdbGetAiTypeConfig = mdbGetTypeConfig;
})(typeof window !== 'undefined' ? window : globalThis);
