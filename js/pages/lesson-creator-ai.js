/**
 * js/pages/lesson-creator-ai.js
 * Structured AI Generator adapter for Lesson Creator.
 * Gated behind DevFeatures.isEnabled('aiLessonCreator').
 */
(function (global) {
  'use strict';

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

  function _getValidActivityIds() {
    var list = (global.LessonCreatorService && global.LessonCreatorService.DEFAULT_ACTIVITY_TYPES) || [];
    return list.map(function (a) { return a.id; });
  }

  function _getValidInteractionIds() {
    var list = (global.LessonCreatorService && global.LessonCreatorService.DEFAULT_INTERACTION_TYPES) || [];
    return list.map(function (i) { return i.id; });
  }

  function _normalizeActivityId(raw) {
    var ids = _getValidActivityIds();
    var val = String(raw || '').trim().toLowerCase();
    if (ids.indexOf(val) !== -1) return val;
    if (val.indexOf('warm') !== -1) return 'warm_up';
    if (val.indexOf('direct') !== -1 || val.indexOf('mini') !== -1) return 'direct_instruction';
    if (val.indexOf('guide') !== -1) return 'guided_practice';
    if (val.indexOf('indep') !== -1) return 'independent_work';
    if (val.indexOf('group') !== -1 || val.indexOf('coop') !== -1) return 'group_activity';
    if (val.indexOf('disc') !== -1 || val.indexOf('debat') !== -1) return 'discussion';
    if (val.indexOf('quiz') !== -1 || val.indexOf('assess') !== -1 || val.indexOf('check') !== -1) return 'assessment';
    if (val.indexOf('plen') !== -1 || val.indexOf('exit') !== -1 || val.indexOf('clos') !== -1) return 'plenary';
    return ids[0] || 'direct_instruction';
  }

  function _normalizeInteractionId(raw) {
    var ids = _getValidInteractionIds();
    var val = String(raw || '').trim().toLowerCase();
    if (ids.indexOf(val) !== -1) return val;
    if (val.indexOf('pair') !== -1) return 'pairs';
    if (val.indexOf('group') !== -1 || val.indexOf('team') !== -1) return 'small_groups';
    if (val.indexOf('indiv') !== -1 || val.indexOf('solo') !== -1) return 'individual';
    if (val.indexOf('whole') !== -1 || val.indexOf('class') !== -1) return 'whole_class';
    return ids[0] || 'teacher_led';
  }

  function _makeSection(raw, depth) {
    var id = (global.LessonCreatorService && global.LessonCreatorService.generateId)
      ? global.LessonCreatorService.generateId('sec')
      : ('sec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
    var isStructure = depth === 'structure';
    return {
      id: id,
      title: String((raw && raw.title) || 'Lesson Phase').trim(),
      duration: Math.max(2, Math.min(180, Number(raw && raw.duration) || 10)),
      activityTypeId: _normalizeActivityId(raw && (raw.activityTypeId || raw.activityType)),
      interactionTypeId: _normalizeInteractionId(raw && (raw.interactionTypeId || raw.interactionType)),
      objective: String((raw && raw.objective) || '').trim(),
      teacherAction: isStructure ? '' : String((raw && raw.teacherAction) || '').trim(),
      studentAction: isStructure ? '' : String((raw && raw.studentAction) || '').trim(),
      descriptorIds: [],
      resources: isStructure ? '' : String((raw && raw.resources) || '').trim(),
      assessmentStrategy: isStructure ? '' : String((raw && raw.assessmentStrategy) || '').trim(),
      differentiation: isStructure ? '' : String((raw && raw.differentiation) || '').trim()
    };
  }

  function _getContext() {
    if (typeof global.lcGetAiContext === 'function') {
      return global.lcGetAiContext() || {};
    }
    return {};
  }

  function openAiGenerator(initialMode, opts) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiLessonCreator')) {
      return;
    }
    if (!global.AiGeneratorModal || typeof global.AiGeneratorModal.open !== 'function') {
      if (typeof global.showToast === 'function') global.showToast('AI Generator Modal not loaded.', true);
      return;
    }

    opts = opts || {};
    var ctx = _getContext();
    var hasTargetPhase = typeof opts.targetPhaseIdx === 'number' && Array.isArray(ctx.sections) && ctx.sections[opts.targetPhaseIdx];
    var targetSec = hasTargetPhase ? ctx.sections[opts.targetPhaseIdx] : null;
    var actOptions = [{ value: 'auto', label: _t('lcAiActivityAuto', 'Auto (AI chooses)') }];
    ((global.LessonCreatorService && global.LessonCreatorService.DEFAULT_ACTIVITY_TYPES) || []).forEach(function (a) {
      actOptions.push({ value: a.id, label: a.shortName || a.name });
    });

    global.AiGeneratorModal.open({
      toolId: 'lesson-creator',
      title: targetSec ? _t('lcAiFillPhaseModalTitle', 'Fill Phase with AI') : _t('lcAiModalTitle', 'AI Lesson Generator'),
      initialMode: (initialMode === 'block' || targetSec) ? 'block' : 'full',
      modes: [
        { id: 'full', label: _t('lcAiModeFull', 'Full Lesson Plan') },
        { id: 'block', label: _t('lcAiModePhase', 'Single Phase') }
      ],
      lockMode: Boolean(targetSec),
      hideAppend: Boolean(targetSec),
      allowReplaceInBlock: Boolean(targetSec),
      replaceLabel: function () {
        return targetSec ? _t('lcAiFillPhaseApply', 'Fill This Phase') : _t('aiGenModalReplace', 'Replace Current');
      },
      initialValues: {
        topic: targetSec ? (targetSec.title || ctx.title || ctx.unitTopic || '') : (ctx.title || ctx.unitTopic || ''),
        level: ctx.yearLevel && ctx.yearLevel !== 'all' ? ctx.yearLevel : '',
        duration: ctx.targetDuration || 60,
        phaseCount: 4,
        phaseDuration: targetSec ? (Number(targetSec.duration) || 15) : 15,
        activityType: (targetSec && targetSec.activityTypeId) ? targetSec.activityTypeId : 'auto',
        language: (global.i18n && global.i18n.getCurrentLanguage) ? global.i18n.getCurrentLanguage() : 'en',
        sourceText: targetSec ? (targetSec.objective || '') : ''
      },
      getContextSummary: function () {
        var c = _getContext();
        var pills = [];
        if (c.subjectId) pills.push('Subject: ' + c.subjectId);
        if (c.yearLevel && c.yearLevel !== 'all') pills.push('Level: ' + c.yearLevel);
        if (c.competences && c.competences.length) pills.push('Competences: ' + c.competences.length);
        if (c.existingPhases && c.existingPhases.length) pills.push('Existing phases: ' + c.existingPhases.length);
        return { pills: pills, hasContext: pills.length > 0 };
      },
      fields: [
        {
          id: 'topic',
          label: _t('lcAiTopicLabel', 'Lesson Topic / Goal'),
          type: 'text',
          fullWidth: true,
          placeholder: _t('lcAiTopicPh', 'e.g. Past Simple vs Present Perfect, Photosynthesis, Quadratic Equations...')
        },
        {
          id: 'level',
          label: _t('lcAiLevelLabel', 'Level / Grade'),
          type: 'text',
          placeholder: 'e.g. B1, Grade 8, 10th'
        },
        {
          id: 'language',
          label: _t('lcAiLangLabel', 'Output Language'),
          type: 'select',
          options: [
            { value: 'en', label: 'English' },
            { value: 'fr', label: 'Français' },
            { value: 'de', label: 'Deutsch' },
            { value: 'it', label: 'Italiano' }
          ]
        },
        {
          id: 'duration',
          label: _t('lcAiTotalDuration', 'Total Duration (min)'),
          type: 'number',
          min: 10,
          max: 240,
          step: 5,
          showWhen: function (st) { return st.mode === 'full'; }
        },
        {
          id: 'phaseCount',
          label: _t('lcAiPhaseCount', 'Number of Phases'),
          type: 'number',
          min: 2,
          max: 8,
          step: 1,
          showWhen: function (st) { return st.mode === 'full'; }
        },
        {
          id: 'phaseDuration',
          label: _t('lcAiPhaseDuration', 'Phase Duration (min)'),
          type: 'number',
          min: 5,
          max: 120,
          step: 5,
          showWhen: function (st) { return st.mode === 'block'; }
        },
        {
          id: 'activityType',
          label: _t('lcAiActivityType', 'Activity Type'),
          type: 'select',
          options: actOptions,
          showWhen: function (st) { return st.mode === 'block'; }
        },
        {
          id: 'sourceText',
          label: _t('lcAiSourceLabel', 'Notes / Reference Material (optional)'),
          type: 'textarea',
          placeholder: _t('lcAiSourcePh', 'Paste curriculum notes, key vocabulary, or instructions to incorporate...')
        }
      ],
      validate: function (values) {
        if (!String(values.topic || '').trim() && !String(values.sourceText || '').trim()) {
          return _t('lcAiNeedTopic', 'Please enter a lesson topic or reference notes.');
        }
        return null;
      },
      buildPrompt: function (values, mode, depth, useContext) {
        var c = useContext ? _getContext() : {};
        var isStructure = depth === 'structure';
        var validActs = _getValidActivityIds().join(', ');
        var validInts = _getValidInteractionIds().join(', ');
        var langNames = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
        var langName = langNames[values.language] || 'English';

        var ctxLines = [];
        if (useContext) {
          if (c.subjectId) ctxLines.push('Subject: ' + c.subjectId);
          if (c.yearLevel) ctxLines.push('Year / Level: ' + c.yearLevel);
          if (c.unitTopic) ctxLines.push('Unit Topic: ' + c.unitTopic);
          if (c.bigIdea) ctxLines.push('Big Idea: ' + c.bigIdea);
          if (c.learningObjectives && c.learningObjectives.length) {
            ctxLines.push('Learning Objectives:\n- ' + c.learningObjectives.slice(0, 6).join('\n- '));
          }
          if (c.competences && c.competences.length) {
            ctxLines.push('Linked Competences:\n- ' + c.competences.slice(0, 6).join('\n- '));
          }
          if (c.existingPhases && c.existingPhases.length) {
            ctxLines.push('Existing Phases: ' + c.existingPhases.map(function (p) { return p.title + ' (' + p.duration + 'm)'; }).join(', '));
          }
        }

        var systemPrompt = 'You are an expert pedagogical lesson planner. Output strictly valid JSON in ' + langName + '. Keep all JSON keys in English exactly as specified. Do not invent facts or citations not supported by the prompt or reference material.';
        if (global.SlmService && typeof global.SlmService.resolveSystemPrompt === 'function') {
          var customSys = String(global.SlmService.resolveSystemPrompt('lesson-creator') || '').trim();
          if (customSys) systemPrompt += '\n\nAdditional teacher instructions:\n' + customSys;
        }
        var userPrompt = '';
        var rawSource = String(values.sourceText || '');

        if (mode === 'block') {
          var actHint = (values.activityType && values.activityType !== 'auto') ? values.activityType : 'one of: ' + validActs;
          var blockTrunc = rawSource.length > 1200 ? _t('aiGenSourceTrimmed', 'Source text trimmed to 1200 chars') : '';
          userPrompt = [
            'Generate 1 lesson phase in ' + langName + ' for topic: "' + (values.topic || 'Lesson') + '".',
            values.level ? ('Target level: ' + values.level) : '',
            'Duration: ' + (Number(values.phaseDuration) || 15) + ' minutes.',
            'activityTypeId must be ' + actHint + '.',
            'interactionTypeId must be one of: ' + validInts + '.',
            ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
            rawSource ? ('Reference material (use only facts supported here):\n"""\n' + rawSource.slice(0, 1200) + '\n"""') : '',
            isStructure
              ? 'STRUCTURE ONLY: Return JSON object with keys: title, duration (number), activityTypeId, interactionTypeId, objective (1 short sentence). Leave teacherAction, studentAction, resources, assessmentStrategy, differentiation as empty strings "".'
              : 'Return JSON object with keys: title, duration (number), activityTypeId, interactionTypeId, objective, teacherAction, studentAction, resources, assessmentStrategy, differentiation.'
          ].filter(Boolean).join('\n');
          return { systemPrompt: systemPrompt, userPrompt: userPrompt, expectObject: true, maxNewTokens: isStructure ? 320 : 650, truncationNotice: blockTrunc };
        }

        var count = Math.max(2, Math.min(8, Number(values.phaseCount) || 4));
        var totalMin = Math.max(10, Math.min(240, Number(values.duration) || 60));
        var fullTrunc = rawSource.length > 1400 ? _t('aiGenSourceTrimmed', 'Source text trimmed to 1400 chars') : '';
        userPrompt = [
          'Generate a lesson plan in ' + langName + ' for topic: "' + (values.topic || 'Lesson') + '".',
          values.level ? ('Target level: ' + values.level) : '',
          'Total duration: ' + totalMin + ' minutes across ' + count + ' sequential phases.',
          'Each phase activityTypeId must be one of: ' + validActs + '.',
          'Each phase interactionTypeId must be one of: ' + validInts + '.',
          ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
          rawSource ? ('Reference material (use only facts supported here):\n"""\n' + rawSource.slice(0, 1400) + '\n"""') : '',
          isStructure
            ? 'STRUCTURE ONLY: Return JSON object { "title": string, "unitTopic": string, "bigIdea": string, "learningObjectives": [string], "sections": [ { "title": string, "duration": number, "activityTypeId": string, "interactionTypeId": string, "objective": string } ] }. Do NOT fill teacherAction, studentAction, resources, or differentiation.'
            : 'Return JSON object { "title": string, "unitTopic": string, "bigIdea": string, "learningObjectives": [string], "materials": [string], "homework": string, "senAccommodations": string, "sections": [ { "title": string, "duration": number, "activityTypeId": string, "interactionTypeId": string, "objective": string, "teacherAction": string, "studentAction": string, "resources": string, "assessmentStrategy": string, "differentiation": string } ] }.'
        ].filter(Boolean).join('\n');

        return { systemPrompt: systemPrompt, userPrompt: userPrompt, expectObject: true, maxNewTokens: isStructure ? 700 : 1400, truncationNotice: fullTrunc };
      },
      normalizeResult: function (data, values, mode, depth) {
        if (!data || typeof data !== 'object') return null;
        if (mode === 'block') {
          var rawSec = Array.isArray(data.sections) ? data.sections[0] : data;
          if (!rawSec || typeof rawSec !== 'object') return null;
          return { mode: 'block', depth: depth, sections: [_makeSection(rawSec, depth)] };
        }
        var rawSections = Array.isArray(data.sections) ? data.sections : (Array.isArray(data.phases) ? data.phases : []);
        if (!rawSections.length) return null;
        var sections = rawSections.map(function (s) { return _makeSection(s, depth); });
        return {
          mode: 'full',
          depth: depth,
          title: String(data.title || values.topic || '').trim(),
          unitTopic: String(data.unitTopic || '').trim(),
          bigIdea: String(data.bigIdea || '').trim(),
          learningObjectives: Array.isArray(data.learningObjectives) ? data.learningObjectives.map(String).filter(Boolean) : [],
          materials: depth === 'structure' ? [] : (Array.isArray(data.materials) ? data.materials.map(String).filter(Boolean) : []),
          homework: depth === 'structure' ? '' : String(data.homework || '').trim(),
          senAccommodations: depth === 'structure' ? '' : String(data.senAccommodations || '').trim(),
          sections: sections
        };
      },
      renderPreview: function (norm, container, mode, depth) {
        var html = [];
        if (norm.mode === 'full') {
          html.push('<div class="cmt-aigen-preview-title">' + _esc(norm.title) + '</div>');
          if (norm.unitTopic || norm.bigIdea) {
            html.push('<div class="cmt-aigen-preview-sub">' + _esc(norm.unitTopic || norm.bigIdea) + '</div>');
          }
          if (norm.learningObjectives && norm.learningObjectives.length) {
            html.push('<ul class="cmt-aigen-preview-list">' + norm.learningObjectives.map(function (o) { return '<li>' + _esc(o) + '</li>'; }).join('') + '</ul>');
          }
        }
        norm.sections.forEach(function (sec, idx) {
          html.push('<div class="cmt-aigen-preview-card">');
          html.push('<div class="cmt-aigen-preview-row"><span>' + (idx + 1) + '. ' + _esc(sec.title) + '</span><span class="cmt-aigen-preview-meta">' + sec.duration + ' min · ' + _esc(sec.activityTypeId) + '</span></div>');
          if (sec.objective) html.push('<div class="cmt-aigen-preview-text">' + _esc(sec.objective) + '</div>');
          if (depth !== 'structure') {
            var details = [];
            if (sec.teacherAction) details.push('Teacher: ' + sec.teacherAction);
            if (sec.studentAction) details.push('Students: ' + sec.studentAction);
            if (sec.resources) details.push('Resources: ' + sec.resources);
            if (sec.assessmentStrategy) details.push('Assessment: ' + sec.assessmentStrategy);
            if (sec.differentiation) details.push('Differentiation: ' + sec.differentiation);
            if (details.length) {
              html.push('<div class="cmt-aigen-preview-muted">' + details.map(_esc).join('<br>') + '</div>');
            }
          } else {
            html.push('<div class="cmt-aigen-preview-hint">' + _esc(_t('lcAiSkeletonHint', 'Outline only — fill in phase details after inserting.')) + '</div>');
          }
          html.push('</div>');
        });
        container.innerHTML = html.join('');
      },
      onApply: async function (norm, applyMode) {
        if (typeof global.lcApplyAiPlan === 'function') {
          var willOverwrite = Boolean(targetSec) || (applyMode === 'replace' && norm.mode === 'full' && ctx.existingPhases && ctx.existingPhases.length > 0);
          if (willOverwrite && typeof global.showConfirm === 'function') {
            var ok = await global.showConfirm(_t('lcAiConfirmReplace', 'Replace existing phase/lesson content with the generated AI content?'));
            if (!ok) return false;
          }
          global.lcApplyAiPlan(norm, applyMode, targetSec ? { targetPhaseIdx: opts.targetPhaseIdx } : undefined);
          if (typeof global.showToast === 'function') {
            global.showToast(_t('lcAiAppliedToast', 'AI lesson content inserted.'));
          }
          return true;
        }
        return false;
      }
    });
  }

  global.lcOpenAiGenerator = openAiGenerator;
})(typeof window !== 'undefined' ? window : this);
