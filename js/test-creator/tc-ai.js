/**
 * js/test-creator/tc-ai.js
 * Structured AI Generator adapter for Test Creator.
 * Gated behind DevFeatures.isEnabled('aiTestCreator').
 */
(function (global) {
  'use strict';

  var SUPPORTED_TYPES = [
    'mcq',
    'cloze',
    'open_question',
    'matching',
    'transformation',
    'translation',
    'table_completion',
    'odd_one_out',
    'reading_comprehension',
    'composition',
    'picture_description'
  ];

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _uuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'tcai-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function _normalizeType(raw) {
    var val = String(raw || '').trim().toLowerCase();
    if (val === 'sentence_transformation') return 'transformation';
    if (SUPPORTED_TYPES.indexOf(val) !== -1) return val;
    if (val.indexOf('mcq') !== -1 || val.indexOf('choice') !== -1) return 'mcq';
    if (val.indexOf('cloze') !== -1 || val.indexOf('gap') !== -1 || val.indexOf('blank') !== -1) return 'cloze';
    if (val.indexOf('match') !== -1 || val.indexOf('pair') !== -1) return 'matching';
    if (val.indexOf('transfor') !== -1) return 'transformation';
    if (val.indexOf('translat') !== -1) return 'translation';
    if (val.indexOf('table') !== -1) return 'table_completion';
    if (val.indexOf('odd') !== -1 || val.indexOf('intrud') !== -1) return 'odd_one_out';
    if (val.indexOf('read') !== -1 || val.indexOf('compreh') !== -1) return 'reading_comprehension';
    if (val.indexOf('comp') !== -1 || val.indexOf('essay') !== -1 || val.indexOf('writ') !== -1) return 'composition';
    if (val.indexOf('pict') !== -1 || val.indexOf('image') !== -1 || val.indexOf('visual') !== -1) return 'picture_description';
    return 'open_question';
  }

  function _clearExerciseItemsForSkeleton(ex) {
    if (!ex || !ex.content) return;
    switch (ex.type) {
      case 'cloze':
        ex.content.items = [];
        ex.content.text = '';
        break;
      case 'mcq':
        ex.content.questions = [];
        break;
      case 'open_question':
        ex.content.items = [];
        ex.content.prompt = '';
        ex.content.sampleAnswer = '';
        break;
      case 'composition':
        ex.content.items = [];
        ex.content.prompt = '';
        break;
      case 'matching':
        ex.content.pairs = [];
        break;
      case 'transformation':
        ex.content.items = [];
        break;
      case 'translation':
        ex.content.items = [];
        break;
      case 'table_completion':
        ex.content.rows = [];
        break;
      case 'odd_one_out':
        ex.content.items = [];
        break;
      case 'reading_comprehension':
        ex.content.passageTitle = '';
        ex.content.passageText = '';
        ex.content.subQuestions = [];
        break;
      case 'picture_description':
        ex.content.items = [];
        break;
      default:
        break;
    }
  }

  function _buildExerciseFromAi(raw, depth) {
    var type = _normalizeType(raw && raw.type);
    var ex = global.TestCreatorService.createEmptyExercise(type);
    if (raw && raw.title) ex.title = String(raw.title).trim();
    if (raw && raw.instructions !== undefined) ex.instructions = String(raw.instructions || '').trim();
    var pts = Math.max(1, Number(raw && raw.points) || ex.points || 2);
    ex.points = pts;

    if (depth === 'structure') {
      _clearExerciseItemsForSkeleton(ex);
      return ex;
    }

    var c = (raw && raw.content && typeof raw.content === 'object') ? raw.content : (raw || {});
    if (type === 'cloze') {
      var rawItems = Array.isArray(c.items) ? c.items : (c.text ? [{ text: c.text }] : []);
      if (rawItems.length) {
        ex.content.items = rawItems.map(function (it) {
          return { id: _uuid(), text: typeof it === 'string' ? it : String((it && it.text) || '') };
        }).filter(function (it) { return it.text; });
        if (ex.content.items.length) {
          ex.content.text = ex.content.items.map(function (it) { return it.text; }).join('\n');
        }
      }
      ex.content.showWordBank = c.showWordBank !== false;
    } else if (type === 'mcq') {
      var qs = Array.isArray(c.questions) ? c.questions : (Array.isArray(c.items) ? c.items : []);
      if (qs.length) {
        ex.content.questions = qs.map(function (q) {
          var opts = Array.isArray(q.options) && q.options.length ? q.options.map(String) : ['Option A', 'Option B', 'Option C', 'Option D'];
          var idx = Array.isArray(q.correctIndices) ? q.correctIndices : [Number(q.correctIndex) || 0];
          return {
            id: _uuid(),
            prompt: String(q.prompt || q.question || '').trim(),
            options: opts,
            correctIndices: idx,
            points: Math.max(1, Number(q.points) || 1)
          };
        });
        ex.points = ex.content.questions.reduce(function (s, q) { return s + (Number(q.points) || 1); }, 0);
      }
    } else if (type === 'open_question') {
      var oqs = Array.isArray(c.items) ? c.items : (c.prompt ? [{ prompt: c.prompt, sampleAnswer: c.sampleAnswer }] : []);
      if (oqs.length) {
        ex.content.items = oqs.map(function (it) {
          return {
            id: _uuid(),
            prompt: String((it && (it.prompt || it.question)) || it || '').trim(),
            lineStyle: 'lines',
            lineCount: Math.max(2, Number(it && it.lineCount) || 4),
            sampleAnswer: String((it && (it.sampleAnswer || it.answer)) || '').trim(),
            points: Math.max(1, Number(it && it.points) || 2)
          };
        });
        ex.content.prompt = ex.content.items[0].prompt;
        ex.content.sampleAnswer = ex.content.items[0].sampleAnswer;
        ex.points = ex.content.items.reduce(function (s, it) { return s + (Number(it.points) || 1); }, 0);
      }
    } else if (type === 'picture_description') {
      var pds = Array.isArray(c.items) ? c.items : (c.prompt ? [{ prompt: c.prompt, imageCaption: c.imageCaption }] : []);
      if (pds.length) {
        ex.content.items = pds.map(function (it) {
          return {
            id: _uuid(),
            prompt: String((it && (it.prompt || it.question)) || it || '').trim(),
            lineCount: Math.max(3, Number(it && it.lineCount) || 6),
            imageCaption: String((it && (it.imageCaption || it.caption)) || '').trim(),
            points: Math.max(1, Number(it && it.points) || 4)
          };
        });
        ex.points = ex.content.items.reduce(function (s, it) { return s + (Number(it.points) || 1); }, 0);
      }
    } else if (type === 'matching') {
      var pairs = Array.isArray(c.pairs) ? c.pairs : [];
      if (pairs.length) {
        ex.content.pairs = pairs.map(function (p) {
          return { id: _uuid(), left: String(p.left || p.a || '').trim(), right: String(p.right || p.b || '').trim() };
        }).filter(function (p) { return p.left && p.right; });
        ex.points = ex.content.pairs.length * (Number(ex.pointsPerItem) || 1);
      }
    } else if (type === 'transformation') {
      var trs = Array.isArray(c.items) ? c.items : [];
      if (trs.length) {
        ex.content.items = trs.map(function (it) {
          return {
            id: _uuid(),
            original: String(it.original || '').trim(),
            keyword: String(it.keyword || '').trim().toUpperCase(),
            targetPrefix: String(it.targetPrefix || '').trim(),
            targetSuffix: String(it.targetSuffix || '').trim(),
            solution: String(it.solution || '').trim()
          };
        });
        ex.points = ex.content.items.length * (Number(ex.pointsPerItem) || 1);
      }
    } else if (type === 'translation') {
      var tls = Array.isArray(c.items) ? c.items : [];
      if (tls.length) {
        ex.content.items = tls.map(function (it) {
          return {
            id: _uuid(),
            sourceText: String(it.sourceText || it.source || '').trim(),
            modelTranslation: String(it.modelTranslation || it.target || '').trim(),
            allocatedLines: Math.max(1, Number(it.allocatedLines) || 2)
          };
        });
        ex.points = ex.content.items.length * (Number(ex.pointsPerItem) || 2);
      }
    } else if (type === 'table_completion') {
      if (Array.isArray(c.headers) && c.headers.length) ex.content.headers = c.headers.map(String);
      if (Array.isArray(c.rows) && c.rows.length) {
        ex.content.rows = c.rows.map(function (row) {
          if (!Array.isArray(row)) return [];
          return row.map(function (cell) {
            if (cell && typeof cell === 'object') {
              return { text: String(cell.text || ''), isBlank: Boolean(cell.isBlank) };
            }
            return { text: String(cell || ''), isBlank: false };
          });
        });
      }
    } else if (type === 'odd_one_out') {
      var ooo = Array.isArray(c.items) ? c.items : [];
      if (ooo.length) {
        ex.content.items = ooo.map(function (it) {
          return {
            id: _uuid(),
            words: Array.isArray(it.words) ? it.words.map(String) : ['A', 'B', 'C', 'D'],
            intruder: String(it.intruder || '').trim(),
            justificationKey: String(it.justificationKey || it.reason || '').trim(),
            pointsIntruder: 1,
            pointsJustification: 1
          };
        });
        ex.points = ex.content.items.length * 2;
      }
    } else if (type === 'reading_comprehension') {
      if (c.passageTitle) ex.content.passageTitle = String(c.passageTitle).trim();
      if (c.passageText) ex.content.passageText = String(c.passageText).trim();
      if (Array.isArray(c.subQuestions) && c.subQuestions.length) {
        ex.content.subQuestions = c.subQuestions.map(function (sq) {
          return {
            id: _uuid(),
            prompt: String(sq.prompt || sq.question || '').trim(),
            answerType: sq.answerType || 'short',
            solution: String(sq.solution || sq.answer || '').trim(),
            points: Math.max(1, Number(sq.points) || 1)
          };
        });
        ex.points = ex.content.subQuestions.reduce(function (s, q) { return s + (Number(q.points) || 1); }, 0);
      }
    } else if (type === 'composition') {
      var promptTxt = String(c.prompt || (c.items && c.items[0] && c.items[0].prompt) || '').trim();
      if (promptTxt) {
        ex.content.prompt = promptTxt;
        if (ex.content.items && ex.content.items[0]) {
          ex.content.items[0].prompt = promptTxt;
          if (c.targetWordCount) {
            ex.content.targetWordCount = Number(c.targetWordCount);
            ex.content.items[0].targetWordCount = Number(c.targetWordCount);
          }
        }
      }
    }

    return ex;
  }

  function _getContext() {
    if (typeof currentTest === 'undefined' || !currentTest) return {};
    return {
      title: currentTest.title || '',
      subject: currentTest.subject || '',
      scope: currentTest.scope || '',
      targetPoints: currentTest.targetPoints || 20,
      durationMinutes: currentTest.durationMinutes || 45,
      competences: Array.isArray(currentTest.linkedCompetences) ? currentTest.linkedCompetences.map(function (c) {
        return (c.code ? c.code + ': ' : '') + (c.title || c.description || c.id || '');
      }) : [],
      existingExercises: Array.isArray(currentTest.exercises) ? currentTest.exercises.map(function (e) {
        return { type: e.type, title: e.title, points: e.points };
      }) : []
    };
  }

  function openAiGenerator(initialMode, opts) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiTestCreator')) {
      return;
    }
    if (!global.AiGeneratorModal || typeof global.AiGeneratorModal.open !== 'function') {
      if (typeof global.showToast === 'function') global.showToast('AI Generator Modal not loaded.', true);
      return;
    }

    opts = opts || {};
    var ctx = _getContext();
    var targetEx = null;
    if (opts.targetExerciseId && typeof currentTest !== 'undefined' && currentTest && Array.isArray(currentTest.exercises)) {
      targetEx = currentTest.exercises.find(function (e) { return e.id === opts.targetExerciseId; }) || null;
    }
    var typeOptions = [
      { value: 'mcq', label: _t('tcTypeMcq', 'Multiple Choice (MCQ)') },
      { value: 'cloze', label: _t('tcTypeCloze', 'Cloze / Gap Fill') },
      { value: 'open_question', label: _t('tcTypeOpenQuestion', 'Open Question') },
      { value: 'matching', label: _t('tcTypeMatching', 'Matching / Pairing') },
      { value: 'transformation', label: _t('tcTypeTransformation', 'Sentence Transformation') },
      { value: 'translation', label: _t('tcTypeTranslation', 'Translation') },
      { value: 'table_completion', label: _t('tcTypeTable', 'Table Completion') },
      { value: 'odd_one_out', label: _t('tcTypeOddOneOut', 'Odd One Out') },
      { value: 'reading_comprehension', label: _t('tcTypeReading', 'Reading Comprehension') },
      { value: 'composition', label: _t('tcTypeComposition', 'Composition / Essay') },
      { value: 'picture_description', label: _t('tcTypePictureDesc', 'Picture Description') }
    ];

    global.AiGeneratorModal.open({
      toolId: 'test-creator',
      title: targetEx ? _t('tcAiFillExModalTitle', 'Fill Exercise with AI') : _t('tcAiModalTitle', 'AI Test Generator'),
      initialMode: (initialMode === 'block' || targetEx) ? 'block' : 'full',
      modes: [
        { id: 'full', label: _t('tcAiModeFull', 'Full Test') },
        { id: 'block', label: _t('tcAiModeExercise', 'Single Exercise') }
      ],
      lockMode: Boolean(targetEx),
      hideAppend: Boolean(targetEx),
      allowReplaceInBlock: Boolean(targetEx),
      replaceLabel: function () {
        return targetEx ? _t('tcAiFillExApply', 'Fill This Exercise') : _t('aiGenModalReplace', 'Replace Current');
      },
      initialValues: {
        topic: targetEx ? (targetEx.title || ctx.scope || ctx.title || '') : (ctx.scope || ctx.title || ''),
        level: '',
        language: (global.i18n && global.i18n.getCurrentLanguage) ? global.i18n.getCurrentLanguage() : 'en',
        exerciseCount: 4,
        targetPoints: ctx.targetPoints || 20,
        exerciseType: (targetEx && SUPPORTED_TYPES.indexOf(targetEx.type) !== -1) ? targetEx.type : 'mcq',
        itemCount: 4,
        sourceText: targetEx ? (targetEx.instructions || '') : ''
      },
      getContextSummary: function () {
        var c = _getContext();
        var pills = [];
        if (c.subject) pills.push('Subject: ' + c.subject);
        if (c.targetPoints) pills.push('Target: ' + c.targetPoints + ' pts');
        if (c.competences && c.competences.length) pills.push('Competences: ' + c.competences.length);
        if (c.existingExercises && c.existingExercises.length) pills.push('Existing exercises: ' + c.existingExercises.length);
        return { pills: pills, hasContext: pills.length > 0 };
      },
      fields: [
        {
          id: 'topic',
          label: _t('tcAiTopicLabel', 'Test Topic / Scope'),
          type: 'text',
          fullWidth: true,
          placeholder: _t('tcAiTopicPh', 'e.g. Irregular Verbs, Cell Biology, French Revolution...')
        },
        {
          id: 'level',
          label: _t('tcAiLevelLabel', 'Level / Grade'),
          type: 'text',
          placeholder: 'e.g. B1, Grade 9'
        },
        {
          id: 'language',
          label: _t('tcAiLangLabel', 'Output Language'),
          type: 'select',
          options: [
            { value: 'en', label: 'English' },
            { value: 'fr', label: 'Français' },
            { value: 'de', label: 'Deutsch' },
            { value: 'it', label: 'Italiano' }
          ]
        },
        {
          id: 'exerciseCount',
          label: _t('tcAiExCountLabel', 'Number of Exercises'),
          type: 'number',
          min: 1,
          max: 10,
          step: 1,
          showWhen: function (st) { return st.mode === 'full'; }
        },
        {
          id: 'targetPoints',
          label: _t('tcAiTargetPtsLabel', 'Target Total Points'),
          type: 'number',
          min: 5,
          max: 100,
          step: 1,
          showWhen: function (st) { return st.mode === 'full'; }
        },
        {
          id: 'exerciseType',
          label: _t('tcAiExTypeLabel', 'Exercise Type'),
          type: 'select',
          options: typeOptions,
          showWhen: function (st) { return st.mode === 'block'; }
        },
        {
          id: 'itemCount',
          label: _t('tcAiItemCountLabel', 'Number of Items / Questions'),
          type: 'number',
          min: 1,
          max: 12,
          step: 1,
          showWhen: function (st) { return st.mode === 'block'; }
        },
        {
          id: 'sourceText',
          label: _t('tcAiSourceLabel', 'Source Text / Passage / Notes (optional)'),
          type: 'textarea',
          placeholder: _t('tcAiSourcePh', 'Paste reading passage, vocabulary list, or specific instructions...')
        }
      ],
      validate: function (values) {
        if (!String(values.topic || '').trim() && !String(values.sourceText || '').trim()) {
          return _t('tcAiNeedTopic', 'Please enter a test topic or source text.');
        }
        return null;
      },
      buildPrompt: function (values, mode, depth, useContext) {
        var c = useContext ? _getContext() : {};
        var isStructure = depth === 'structure';
        var langNames = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
        var langName = langNames[values.language] || 'English';

        var ctxLines = [];
        if (useContext) {
          if (c.subject) ctxLines.push('Subject: ' + c.subject);
          if (c.scope) ctxLines.push('Scope: ' + c.scope);
          if (c.durationMinutes) ctxLines.push('Duration: ' + c.durationMinutes + ' min');
          if (c.competences && c.competences.length) ctxLines.push('Competences:\n- ' + c.competences.slice(0, 6).join('\n- '));
          if (c.existingExercises && c.existingExercises.length) {
            ctxLines.push('Existing exercises: ' + c.existingExercises.map(function (e) { return e.title + ' (' + e.type + ', ' + e.points + 'pts)'; }).join(', '));
          }
        }
        var rawSource = String(values.sourceText || '');
        var trimmedSource = rawSource.slice(0, 1400);
        var truncNotice = rawSource.length > 1400 ? _t('aiGenSourceTrimmed', 'Source text trimmed to 1400 chars') : '';

        var schemaByType = {
          mcq: '{questions:[{prompt,options,correctIndices,points}]}',
          cloze: '{items:[{text:"word [blank]"}]}',
          open_question: '{items:[{prompt,sampleAnswer,points}]}',
          matching: '{pairs:[{left,right}]}',
          transformation: '{items:[{original,keyword,targetPrefix,targetSuffix,solution}]}',
          translation: '{items:[{sourceText,modelTranslation,allocatedLines}]}',
          table_completion: '{headers:[],rows:[[]]}',
          odd_one_out: '{items:[{words:[],intruder,justificationKey}]}',
          reading_comprehension: '{passageTitle,passageText,subQuestions:[{prompt,solution,points}]}',
          composition: '{prompt,targetWordCount}',
          picture_description: '{items:[{prompt,imageCaption,lineCount,points}]}'
        };

        var systemPrompt = 'You are an expert educational assessment designer. Output strictly valid JSON in ' + langName + '. Keep all JSON keys in English exactly as specified. Base comprehension questions ONLY on the provided source material; do not invent facts.';
        if (global.SlmService && typeof global.SlmService.resolveSystemPrompt === 'function') {
          var customSys = String(global.SlmService.resolveSystemPrompt('test-creator') || '').trim();
          if (customSys) systemPrompt += '\n\nAdditional teacher instructions:\n' + customSys;
        }
        if (mode === 'block') {
          var exType = values.exerciseType || 'mcq';
          var itemCnt = Math.max(1, Math.min(12, Number(values.itemCount) || 4));
          var typeSchema = schemaByType[exType] || '{items:[{prompt,sampleAnswer}]}';
          var userPromptBlock = [
            'Generate 1 test exercise of type "' + exType + '" in ' + langName + ' on topic: "' + (values.topic || 'Assessment') + '".',
            values.level ? ('Target level: ' + values.level) : '',
            ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
            trimmedSource ? ('Source material (base questions only on this text):\n"""\n' + trimmedSource + '\n"""') : '',
            isStructure
              ? 'STRUCTURE ONLY: Return JSON object { "type": "' + exType + '", "title": string, "instructions": string, "points": number }. Do NOT generate questions or items.'
              : 'Include ' + itemCnt + ' items inside "content" matching "' + exType + '": ' + typeSchema + '. Return JSON { "type": "' + exType + '", "title": string, "instructions": string, "points": number, "content": object }.'
          ].filter(Boolean).join('\n');
          return { systemPrompt: systemPrompt, userPrompt: userPromptBlock, expectObject: true, maxNewTokens: isStructure ? 280 : 950, truncationNotice: truncNotice };
        }

        var exCnt = Math.max(1, Math.min(10, Number(values.exerciseCount) || 4));
        var ptsTotal = Math.max(5, Math.min(100, Number(values.targetPoints) || 20));
        var userPromptFull = [
          'Generate a test in ' + langName + ' on topic: "' + (values.topic || 'Exam') + '".',
          values.level ? ('Target level: ' + values.level) : '',
          'Create ' + exCnt + ' varied exercises whose points sum to ' + ptsTotal + '.',
          'Allowed exercise types: ' + SUPPORTED_TYPES.join(', ') + '.',
          ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
          trimmedSource ? ('Source material (base questions only on this text):\n"""\n' + trimmedSource + '\n"""') : '',
          isStructure
            ? 'STRUCTURE ONLY: Return JSON object { "title": string, "scope": string, "exercises": [ { "type": string, "title": string, "instructions": string, "points": number } ] }. Do NOT generate individual questions or items.'
            : 'Return JSON object { "title": string, "scope": string, "exercises": [ { "type": string, "title": string, "instructions": string, "points": number, "content": object } ] } with 2-4 items per exercise. Content schemas: mcq:{questions:[{prompt,options,correctIndices,points}]}, cloze:{items:[{text}]}, open_question:{items:[{prompt,sampleAnswer}]}, matching:{pairs:[{left,right}]}, transformation:{items:[{original,keyword,targetPrefix,targetSuffix,solution}]}, translation:{items:[{sourceText,modelTranslation,allocatedLines}]}, table_completion:{headers:[],rows:[[]]}, odd_one_out:{items:[{words,intruder,justificationKey}]}, reading_comprehension:{passageTitle,passageText,subQuestions:[{prompt,solution,points}]}, composition:{prompt,targetWordCount}, picture_description:{items:[{prompt,imageCaption,lineCount,points}]}.'
        ].filter(Boolean).join('\n');

        return { systemPrompt: systemPrompt, userPrompt: userPromptFull, expectObject: true, maxNewTokens: isStructure ? 600 : 1500, truncationNotice: truncNotice };
      },
      normalizeResult: function (data, values, mode, depth) {
        if (!data || typeof data !== 'object') return null;
        if (mode === 'block') {
          var rawEx = Array.isArray(data.exercises) ? data.exercises[0] : data;
          if (!rawEx || typeof rawEx !== 'object') return null;
          if (values.exerciseType && !rawEx.type) rawEx.type = values.exerciseType;
          return { mode: 'block', depth: depth, exercises: [_buildExerciseFromAi(rawEx, depth)] };
        }
        var rawList = Array.isArray(data.exercises) ? data.exercises : [];
        if (!rawList.length) return null;
        return {
          mode: 'full',
          depth: depth,
          title: String(data.title || values.topic || '').trim(),
          scope: String(data.scope || values.topic || '').trim(),
          exercises: rawList.map(function (ex) { return _buildExerciseFromAi(ex, depth); })
        };
      },
      renderPreview: function (norm, container, mode, depth) {
        var html = [];
        if (norm.mode === 'full' && norm.title) {
          html.push('<div class="cmt-aigen-preview-title">' + _esc(norm.title) + '</div>');
          if (norm.scope) html.push('<div class="cmt-aigen-preview-sub">' + _esc(norm.scope) + '</div>');
        }
        norm.exercises.forEach(function (ex, idx) {
          html.push('<div class="cmt-aigen-preview-card">');
          html.push('<div class="cmt-aigen-preview-row"><span>' + (idx + 1) + '. ' + _esc(ex.title) + '</span><span class="cmt-aigen-preview-meta">' + _esc(ex.type) + ' · ' + ex.points + ' pts</span></div>');
          if (ex.instructions) html.push('<div class="cmt-aigen-preview-text">' + _esc(ex.instructions) + '</div>');
          if (depth === 'structure') {
            html.push('<div class="cmt-aigen-preview-hint">' + _esc(_t('tcAiSkeletonHint', 'Outline only — add your own items after inserting.')) + '</div>');
          } else if (ex.content) {
            var c = ex.content;
            var snippets = [];
            if (Array.isArray(c.questions) && c.questions.length) {
              snippets = c.questions.slice(0, 3).map(function (q, qi) { return (qi + 1) + ') ' + q.prompt; });
            } else if (Array.isArray(c.items) && c.items.length) {
              snippets = c.items.slice(0, 3).map(function (it, ii) {
                if (Array.isArray(it.words)) return (ii + 1) + ') ' + it.words.join(', ') + (it.intruder ? ' [' + it.intruder + ']' : '');
                return (ii + 1) + ') ' + (it.prompt || it.text || it.source || '');
              });
            } else if (Array.isArray(c.pairs) && c.pairs.length) {
              snippets = c.pairs.slice(0, 3).map(function (p) { return p.left + ' -> ' + p.right; });
            } else if (c.passageTitle || c.passageText) {
              snippets = [(c.passageTitle ? c.passageTitle + ': ' : '') + String(c.passageText || '').slice(0, 120)];
              if (Array.isArray(c.subQuestions)) snippets.push('(' + c.subQuestions.length + ' sub-questions)');
            } else if (c.prompt) {
              snippets = [String(c.prompt).slice(0, 140)];
            } else if (Array.isArray(c.headers) && c.headers.length) {
              snippets = [c.headers.join(' | ') + ' (' + ((c.rows && c.rows.length) || 0) + ' rows)'];
            }
            if (snippets.length) {
              html.push('<div class="cmt-aigen-preview-muted">' + snippets.map(_esc).join('<br>') + '</div>');
            }
          }
          html.push('</div>');
        });
        container.innerHTML = html.join('');
      },
      onApply: async function (norm, applyMode) {
        if (typeof currentTest === 'undefined' || !currentTest) return false;
        var willOverwrite = (targetEx && norm.exercises && norm.exercises[0])
          || (applyMode === 'replace' && norm.mode === 'full' && Array.isArray(currentTest.exercises) && currentTest.exercises.length > 0);
        if (willOverwrite && typeof global.showConfirm === 'function') {
          var ok = await global.showConfirm(_t('tcAiConfirmReplace', 'Replace existing exercise/test content with the generated AI content?'));
          if (!ok) return false;
        }
        if (targetEx && norm.exercises && norm.exercises[0]) {
          var genEx = norm.exercises[0];
          targetEx.type = genEx.type || targetEx.type;
          if (genEx.title) targetEx.title = genEx.title;
          if (genEx.instructions !== undefined) targetEx.instructions = genEx.instructions;
          if (genEx.points) targetEx.points = genEx.points;
          targetEx.content = genEx.content || {};
        } else if (applyMode === 'replace' && norm.mode === 'full') {
          if (norm.title) currentTest.title = norm.title;
          if (norm.scope) currentTest.scope = norm.scope;
          currentTest.exercises = norm.exercises.slice();
        } else {
          if (!currentTest.title && norm.title) currentTest.title = norm.title;
          if (!currentTest.scope && norm.scope) currentTest.scope = norm.scope;
          if (!Array.isArray(currentTest.exercises)) currentTest.exercises = [];
          norm.exercises.forEach(function (ex) {
            currentTest.exercises.push(ex);
          });
        }
        if (typeof renderTestMeta === 'function') renderTestMeta();
        if (typeof renderExerciseCards === 'function') renderExerciseCards();
        if (typeof updatePointsBadge === 'function') updatePointsBadge();
        if (typeof global.showToast === 'function') {
          global.showToast(_t('tcAiAppliedToast', 'AI test content inserted.'));
        }
        return true;
      }
    });
  }

  global.tcOpenAiGenerator = openAiGenerator;
  global.tcOpenAiForExercise = function (exerciseId) {
    openAiGenerator('block', { targetExerciseId: exerciseId });
  };
})(typeof window !== 'undefined' ? window : this);
