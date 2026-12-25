/**
 * js/reference-builder/rb-ai.js
 * Structured AI Generator adapter for Reference Builder.
 * Gated behind DevFeatures.isEnabled('aiReferenceBuilder').
 */
(function (global) {
  'use strict';

  var AI_ITEM_TYPES = ['definition', 'rule', 'example', 'tip', 'warning', 'procedure', 'table', 'summary', 'custom_block'];

  function _getCustomTypes() {
    var app = global.RbApp;
    return (app && app.state && app.state.index && Array.isArray(app.state.index.customItemTypes))
      ? app.state.index.customItemTypes
      : [];
  }

  function _describeFieldSchema(f) {
    if (!f) return 'string';
    if (f.kind === 'list') return '[string]';
    if (f.kind === 'keyvalue') return '[{left,right}]';
    if (f.kind === 'table') return '{headers:[],rows:[[]]}';
    if (f.kind === 'select' && Array.isArray(f.options) && f.options.length) {
      return f.options.map(function (o) { return '"' + o + '"'; }).join('|');
    }
    return 'string';
  }

  function _formatTypeSchemaHint(typeDef) {
    if (!typeDef || !Array.isArray(typeDef.fields) || !typeDef.fields.length) return '';
    return typeDef.id + ':{' + typeDef.fields.map(function (f) {
      var lbl = f.defaultLabel ? (' /* ' + f.defaultLabel + ' */') : '';
      return '"' + f.key + '":' + _describeFieldSchema(f) + lbl;
    }).join(', ') + '}';
  }

  function _t(key, fallback) {
    if (global.RbTerminology && typeof global.RbTerminology.t === 'function') {
      return global.RbTerminology.t(key, fallback);
    }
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

  function _normalizeTypeId(raw, allTypes) {
    var val = String(raw || '').trim().toLowerCase();
    var slug = val.replace(/[\s-]+/g, '_');
    var ids = allTypes.map(function (t) { return t.id; });
    if (ids.indexOf(val) !== -1) return val;
    if (ids.indexOf(slug) !== -1) return slug;
    // Match custom module types by display name
    for (var i = 0; i < allTypes.length; i++) {
      var t = allTypes[i];
      if (t && t.isCustom && t.defaultName) {
        var nameLow = String(t.defaultName).trim().toLowerCase();
        if (nameLow && (val === nameLow || slug === nameLow.replace(/[\s-]+/g, '_'))) {
          return t.id;
        }
      }
    }
    if (val.indexOf('custom') !== -1 || val.indexOf('html') !== -1 || val.indexOf('block') !== -1) return 'custom_block';
    if (val.indexOf('def') !== -1) return 'definition';
    if (val.indexOf('rul') !== -1 || val.indexOf('form') !== -1) return 'rule';
    if (val.indexOf('ex') !== -1) return 'example';
    if (val.indexOf('tip') !== -1 || val.indexOf('hint') !== -1) return 'tip';
    if (val.indexOf('warn') !== -1 || val.indexOf('pit') !== -1) return 'warning';
    if (val.indexOf('proc') !== -1 || val.indexOf('step') !== -1) return 'procedure';
    if (val.indexOf('tab') !== -1) return 'table';
    if (val.indexOf('sum') !== -1) return 'summary';
    return 'definition';
  }

  function _buildItemFromAi(raw, depth, customTypes) {
    var allTypes = global.RbItemTypes.getAllTypes(customTypes || []);
    var typeId = _normalizeTypeId(raw && (raw.typeId || raw.type), allTypes);
    var typeDef = global.RbItemTypes.getTypeById(typeId, customTypes || []);
    var data = global.RbItemTypes.createDefaultDataForType(typeDef);
    var itemTitle = String((raw && raw.title) || typeDef.defaultName || 'Item').trim();

    if (depth !== 'structure') {
      var src = (raw && raw.data && typeof raw.data === 'object') ? raw.data : (raw || {});
      var fields = Array.isArray(typeDef.fields) ? typeDef.fields : [];
      var matchedSrcKeys = { id: true, type: true, typeId: true, title: true, data: true };

      function _assignFieldValue(f, val) {
        if (val === undefined || val === null) return false;
        if (f.kind === 'list') {
          if (Array.isArray(val)) {
            var arr = val.map(String).map(function (s) { return s.trim(); }).filter(Boolean);
            if (!arr.length) return false;
            data[f.key] = arr;
            return true;
          }
          if (typeof val === 'string' && val.trim()) {
            var lines = val.split(/\r?\n/).map(function (s) { return s.replace(/^[-*•\d.)\s]+/, '').trim(); }).filter(Boolean);
            if (!lines.length) return false;
            data[f.key] = lines;
            return true;
          }
          return false;
        }
        if (f.kind === 'keyvalue') {
          if (Array.isArray(val) && val.length) {
            data[f.key] = val.map(function (p) {
              return { left: String((p && (p.left || p.key || p.prompt)) || ''), right: String((p && (p.right || p.value || p.analysis)) || '') };
            });
            return true;
          }
          return false;
        }
        if (f.kind === 'table') {
          if (val && Array.isArray(val.headers) && Array.isArray(val.rows)) {
            data[f.key] = {
              headers: val.headers.map(String),
              rows: val.rows.map(function (r) { return Array.isArray(r) ? r.map(String) : []; })
            };
            return true;
          }
          return false;
        }
        if (typeof val === 'string') {
          if (!val.trim()) return false;
          data[f.key] = val;
          return true;
        }
        if (typeof val === 'number' || typeof val === 'boolean') {
          data[f.key] = String(val);
          return true;
        }
        if (Array.isArray(val)) {
          var joined = val.map(function (x) { return typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x); }).filter(Boolean).join('\n');
          if (!joined.trim()) return false;
          data[f.key] = joined;
          return true;
        }
        return false;
      }

      // Pass 1: exact key match
      fields.forEach(function (f) {
        if (src[f.key] !== undefined && _assignFieldValue(f, src[f.key])) {
          matchedSrcKeys[f.key] = true;
        }
      });

      // Pass 2: case-insensitive match by field defaultLabel or normalized key (for custom types)
      var srcKeys = Object.keys(src);
      fields.forEach(function (f) {
        if (matchedSrcKeys[f.key]) return;
        var normLabel = String(f.defaultLabel || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
        if (!normLabel) return;
        for (var i = 0; i < srcKeys.length; i++) {
          var sk = srcKeys[i];
          if (matchedSrcKeys[sk]) continue;
          var normSk = sk.toLowerCase().replace(/[^a-z0-9]+/g, '');
          if (normSk === normLabel || normLabel.indexOf(normSk) === 0 || normSk.indexOf(normLabel) === 0) {
            if (_assignFieldValue(f, src[sk])) {
              matchedSrcKeys[sk] = true;
              break;
            }
          }
        }
      });

      // Pass 3: fallback common text keys -> primary text/richtext field if still empty
      var primaryTextField = fields.find(function (f) {
        return (f.kind === 'richtext' || f.kind === 'code_richtext' || f.kind === 'text') && !String(data[f.key] || '').trim();
      });
      if (primaryTextField) {
        var fallbackKeys = ['body', 'content', 'text', 'explanation', 'description', 'summary', 'definition', 'answer', 'value', 'output', 'details', 'notes'];
        var filled = false;
        for (var fi = 0; fi < fallbackKeys.length; fi++) {
          var fk = fallbackKeys[fi];
          if (!matchedSrcKeys[fk] && src[fk] !== undefined && _assignFieldValue(primaryTextField, src[fk])) {
            matchedSrcKeys[fk] = true;
            filled = true;
            break;
          }
        }
        // Pass 4: any remaining unmatched non-empty string in src (never silently drop AI output)
        if (!filled) {
          for (var ui = 0; ui < srcKeys.length; ui++) {
            var uk = srcKeys[ui];
            if (matchedSrcKeys[uk] || uk === 'mode' || uk === 'css') continue;
            if (typeof src[uk] === 'string' && src[uk].trim()) {
              if (_assignFieldValue(primaryTextField, src[uk])) {
                matchedSrcKeys[uk] = true;
                break;
              }
            }
          }
        }
      }

      if (!fields.length && typeof src.body === 'string') {
        data.body = src.body;
      } else if (!fields.length && typeof src.content === 'string') {
        data.body = src.content;
      }

      if (typeDef.id === 'custom_block') {
        var modeVal = String(data.mode || '').trim().toLowerCase();
        if (modeVal !== 'html' && modeVal !== 'markdown') {
          data.mode = /<\s*[a-z][\s\S]*>/i.test(String(data.body || '')) ? 'html' : 'markdown';
        } else {
          data.mode = modeVal;
        }
        if (data.css == null) data.css = '';
      }
    }

    return {
      id: global.RbStore.uuid(),
      typeId: typeDef.id,
      title: itemTitle,
      accentColor: typeDef.color || '#5b8fcc',
      layoutStyle: typeDef.styleVariant || 'callout',
      data: data
    };
  }

  function _getContext(targetUnitId) {
    var app = global.RbApp;
    if (!app || !app.state) return {};
    var st = app.state;
    var subj = st.activeSubjectId && typeof app._getSubjectById === 'function' ? app._getSubjectById(st.activeSubjectId) : null;
    var man = st.activeManual;
    var unit = null;
    if (man && targetUnitId && Array.isArray(man.units)) {
      unit = man.units.find(function (c) { return c.id === targetUnitId; }) || null;
    }
    if (!unit && man && typeof app._getActiveUnit === 'function') {
      unit = app._getActiveUnit();
    }
    return {
      inEditor: Boolean(man),
      subjectId: st.activeSubjectId || (man && man.subjectId) || '',
      subjectName: subj ? subj.name : '',
      manualTitle: man ? man.title : '',
      level: man ? man.level : '',
      year: man ? man.year : '',
      subDiscipline: man ? man.subDiscipline : '',
      unitTitle: unit ? unit.title : '',
      existingItems: (unit && Array.isArray(unit.items)) ? unit.items.map(function (m) {
        return { typeId: m.typeId, title: m.title };
      }) : []
    };
  }

  function openAiGenerator(initialMode, opts) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiReferenceBuilder')) {
      return;
    }
    if (!global.AiGeneratorModal || typeof global.AiGeneratorModal.open !== 'function') {
      if (typeof global.showToast === 'function') global.showToast('AI Generator Modal not loaded.', true);
      return;
    }

    opts = opts || {};
    var reqUnitId = opts.targetUnitId || opts.targetChapterId || '';
    var reqItemId = opts.targetItemId || opts.targetModuleId || '';
    var ctx = _getContext(reqUnitId);
    var fromLibrary = Boolean(opts.fromLibrary || !ctx.inEditor);
    var app = global.RbApp;
    var man = app && app.state && app.state.activeManual;
    var targetUnit = null;
    var targetItem = null;
    if (!fromLibrary && man && Array.isArray(man.units)) {
      if (reqUnitId) {
        targetUnit = man.units.find(function (c) { return c.id === reqUnitId; }) || null;
      }
      if (reqItemId) {
        var activeUnit = typeof app._getActiveUnit === 'function' ? app._getActiveUnit() : null;
        if (activeUnit && Array.isArray(activeUnit.items)) {
          targetItem = activeUnit.items.find(function (m) { return m.id === reqItemId; }) || null;
          if (targetItem) targetUnit = activeUnit;
        }
      }
    }
    var targetUnitId = targetUnit ? targetUnit.id : reqUnitId;
    var isTargetingExisting = Boolean(targetItem || targetUnit);
    var customTypes = _getCustomTypes();
    var allTypes = global.RbItemTypes.getAllTypes(customTypes);
    var typeOptions = allTypes
      .filter(function (t) { return AI_ITEM_TYPES.indexOf(t.id) !== -1 || t.isCustom; })
      .map(function (t) { return { value: t.id, label: _t(t.nameKey, t.defaultName) }; });

    var modes = fromLibrary
      ? [{ id: 'full', label: _t('rbAiModeManual', 'Full Reference Manual') }]
      : [
          { id: 'full', label: _t('rbAiModeUnit', 'Full {Unit}') },
          { id: 'block', label: _t('rbAiModeItem', 'Single {Item}') }
        ];

    var modalTitle = _t('rbAiModalTitle', 'AI Reference Generator');
    if (targetItem) modalTitle = _t('rbAiFillItemModalTitle', 'Fill {Item} with AI');
    else if (targetUnit) modalTitle = _t('rbAiFillUnitModalTitle', 'Fill {Unit} with AI');

    var initialTopic = fromLibrary ? '' : (ctx.unitTitle || ctx.manualTitle || '');
    if (targetItem) initialTopic = targetItem.title || (targetUnit && targetUnit.title) || ctx.manualTitle || '';
    else if (targetUnit) initialTopic = targetUnit.title || ctx.manualTitle || '';

    global.AiGeneratorModal.open({
      toolId: 'reference-builder',
      title: modalTitle,
      initialMode: (!fromLibrary && (initialMode === 'block' || targetItem)) ? 'block' : 'full',
      modes: modes,
      lockMode: isTargetingExisting,
      hideAppend: isTargetingExisting,
      allowReplace: !fromLibrary,
      allowReplaceInBlock: Boolean(targetItem),
      replaceLabel: function () {
        if (targetItem) return _t('rbAiFillItemApply', 'Fill This {Item}');
        if (targetUnit) return _t('rbAiFillUnitApply', 'Fill This {Unit}');
        return _t('aiGenModalReplace', 'Replace Current');
      },
      initialValues: {
        topic: initialTopic,
        level: (targetUnit && targetUnit.level) || ctx.level || '',
        language: (global.i18n && global.i18n.getCurrentLanguage) ? global.i18n.getCurrentLanguage() : 'en',
        itemCount: 5,
        itemType: (targetItem && targetItem.typeId) || 'definition',
        sourceText: (targetUnit && !targetItem && targetUnit.summary) ? targetUnit.summary : ''
      },
      getContextSummary: function () {
        var c = _getContext(targetUnitId);
        var pills = [];
        if (c.subjectName) pills.push('Subject: ' + c.subjectName);
        if (c.manualTitle) pills.push('Manual: ' + c.manualTitle);
        if (c.level) pills.push('Level: ' + c.level);
        if (c.existingItems && c.existingItems.length) {
          var itemsLbl = (global.RbTerminology ? global.RbTerminology.getTerms().Items : 'Items');
          pills.push(itemsLbl + ': ' + c.existingItems.length);
        }
        return { pills: pills, hasContext: pills.length > 0 };
      },
      fields: [
        {
          id: 'topic',
          label: _t('rbAiTopicLabel', 'Reference Topic / Title'),
          type: 'text',
          fullWidth: true,
          placeholder: _t('rbAiTopicPh', 'e.g. Modal Verbs, Photosynthesis, Quadratic Formula...')
        },
        {
          id: 'level',
          label: _t('rbAiLevelLabel', 'Level / Grade'),
          type: 'text',
          placeholder: 'e.g. B1, Grade 10'
        },
        {
          id: 'language',
          label: _t('rbAiLangLabel', 'Output Language'),
          type: 'select',
          options: [
            { value: 'en', label: 'English' },
            { value: 'fr', label: 'Français' },
            { value: 'de', label: 'Deutsch' },
            { value: 'it', label: 'Italiano' }
          ]
        },
        {
          id: 'itemCount',
          label: _t('rbAiItemCountLabel', 'Number of {Items}'),
          type: 'number',
          min: 2,
          max: 10,
          step: 1,
          showWhen: function (st) { return st.mode === 'full'; }
        },
        {
          id: 'itemType',
          label: _t('rbAiItemTypeLabel', '{Item} Type'),
          type: 'select',
          options: typeOptions,
          showWhen: function (st) { return st.mode === 'block'; }
        },
        {
          id: 'sourceText',
          label: _t('rbAiSourceLabel', 'Notes / Definitions / Reference Text (optional)'),
          type: 'textarea',
          placeholder: _t('rbAiSourcePh', 'Paste notes, rules, or examples to structure into reference {items}...')
        }
      ],
      validate: function (values) {
        if (!String(values.topic || '').trim() && !String(values.sourceText || '').trim()) {
          return _t('rbAiNeedTopic', 'Please enter a topic or reference notes.');
        }
        return null;
      },
      buildPrompt: function (values, mode, depth, useContext) {
        var c = useContext ? _getContext(targetUnitId) : {};
        var isStructure = depth === 'structure';
        var langNames = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
        var langName = langNames[values.language] || 'English';
        var validTypes = typeOptions.map(function (o) { return o.value; }).join(', ');

        var ctxLines = [];
        if (useContext) {
          if (c.subjectName) ctxLines.push('Subject: ' + c.subjectName);
          if (c.manualTitle) ctxLines.push('Manual: ' + c.manualTitle);
          if (c.subDiscipline) ctxLines.push('Sub-discipline: ' + c.subDiscipline);
          if (c.existingItems && c.existingItems.length) {
            ctxLines.push('Existing items in unit: ' + c.existingItems.map(function (m) { return m.title + ' (' + m.typeId + ')'; }).join(', '));
          }
        }

        var systemPrompt = 'You are an expert textbook and reference guide author. Output strictly valid JSON in ' + langName + '. Keep all JSON keys in English exactly as specified. Use only facts supported by the topic or provided notes; do not invent citations or references.';
        if (global.SlmService && typeof global.SlmService.resolveSystemPrompt === 'function') {
          var customSys = String(global.SlmService.resolveSystemPrompt('reference-builder') || '').trim();
          if (customSys) systemPrompt += '\n\nAdditional teacher instructions:\n' + customSys;
        }
        var rawSource = String(values.sourceText || '');
        var trimmedSource = rawSource.slice(0, 1400);
        var truncNotice = rawSource.length > 1400 ? _t('aiGenSourceTrimmed', 'Source text trimmed to 1400 chars') : '';

        if (mode === 'block') {
          var liveCustomTypes = _getCustomTypes();
          var iType = values.itemType || 'definition';
          var iDef = global.RbItemTypes.getTypeById(iType, liveCustomTypes);
          var blockSchemaLine = '';
          if (iDef && Array.isArray(iDef.fields) && iDef.fields.length) {
            blockSchemaLine = 'Return JSON object { "typeId": "' + iType + '", "title": string, "data": { ' + iDef.fields.map(function (f) {
              var lbl = f.defaultLabel ? (' (' + f.defaultLabel + ')') : '';
              return '"' + f.key + '": ' + _describeFieldSchema(f) + lbl;
            }).join(', ') + ' } }.';
          } else {
            blockSchemaLine = 'Return JSON object { "typeId": "' + iType + '", "title": string, "data": object }.';
          }
          if (iType === 'custom_block') {
            blockSchemaLine += ' Set data.mode to "markdown" or "html", put the content in data.body, and optional scoped styles in data.css.';
          }
          var userPromptBlock = [
            'Generate 1 reference item of typeId "' + iType + '" (' + ((iDef && iDef.defaultName) || iType) + ') in ' + langName + ' on topic: "' + (values.topic || 'Concept') + '".',
            values.level ? ('Target level: ' + values.level) : '',
            ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
            trimmedSource ? ('Notes (ground content strictly in these notes):\n"""\n' + trimmedSource + '\n"""') : '',
            isStructure
              ? 'STRUCTURE ONLY: Return JSON object { "typeId": "' + iType + '", "title": string }. Leave data empty.'
              : blockSchemaLine
          ].filter(Boolean).join('\n');
          return { systemPrompt: systemPrompt, userPrompt: userPromptBlock, expectObject: true, maxNewTokens: isStructure ? 200 : 750, truncationNotice: truncNotice };
        }

        var fullCustomTypes = _getCustomTypes();
        var fullCustomHints = fullCustomTypes.map(function (ct) {
          return (ct.defaultName || ct.id) + ' -> ' + _formatTypeSchemaHint(ct);
        });
        fullCustomHints.push('custom_block -> custom_block:{mode:"markdown"|"html",body,css}');
        var itemCnt = Math.max(2, Math.min(10, Number(values.itemCount) || 5));
        var userPromptFull = [
          'Generate a reference ' + (fromLibrary ? 'manual' : 'unit') + ' in ' + langName + ' on: "' + (values.topic || 'Reference') + '".',
          values.level ? ('Target level: ' + values.level) : '',
          'Include ' + itemCnt + ' well-structured items using typeId from: ' + validTypes + '.',
          (!isStructure && fullCustomHints.length) ? ('Custom item data schemas: ' + fullCustomHints.join('; ') + '.') : '',
          ctxLines.length ? ('Context:\n' + ctxLines.join('\n')) : '',
          trimmedSource ? ('Notes (ground content strictly in these notes):\n"""\n' + trimmedSource + '\n"""') : '',
          isStructure
            ? 'STRUCTURE ONLY: Return JSON object { "title": string, "subtitle": string, "summary": string, "items": [ { "typeId": string, "title": string } ] }. Do NOT fill item body or data.'
            : 'Return JSON object { "title": string, "subtitle": string, "summary": string, "items": [ { "typeId": string, "title": string, "data": object } ] } where data matches typeId (definition:{term,body}, rule:{body,exceptions:[]}, example:{body,pairs:[{left,right}]}, procedure:{steps:[],body}, table:{table:{headers:[],rows:[[]]},caption}, tip/warning/summary:{body}, custom_block:{mode:"markdown"|"html",body,css}).'
        ].filter(Boolean).join('\n');

        return { systemPrompt: systemPrompt, userPrompt: userPromptFull, expectObject: true, maxNewTokens: isStructure ? 550 : 1500, truncationNotice: truncNotice };
      },
      normalizeResult: function (data, values, mode, depth) {
        if (!data || typeof data !== 'object') return null;
        if (mode === 'block') {
          var rawItem = Array.isArray(data.items) ? data.items[0] : (Array.isArray(data.modules) ? data.modules[0] : data);
          if (!rawItem || typeof rawItem !== 'object') return null;
          if (values.itemType) rawItem.typeId = values.itemType;
          return { mode: 'block', depth: depth, items: [_buildItemFromAi(rawItem, depth, customTypes)] };
        }
        var rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data.modules) ? data.modules : []);
        if (!rawItems.length && Array.isArray(data.units) && data.units[0] && Array.isArray(data.units[0].items)) {
          rawItems = data.units[0].items;
        }
        if (!rawItems.length && Array.isArray(data.chapters) && data.chapters[0] && Array.isArray(data.chapters[0].modules)) {
          rawItems = data.chapters[0].modules;
        }
        if (!rawItems.length) return null;
        return {
          mode: 'full',
          depth: depth,
          fromLibrary: fromLibrary,
          title: String(data.title || values.topic || 'Reference').trim(),
          subtitle: String(data.subtitle || '').trim(),
          summary: String(data.summary || '').trim(),
          level: String(values.level || '').trim(),
          items: rawItems.map(function (m) { return _buildItemFromAi(m, depth, customTypes); })
        };
      },
      renderPreview: function (norm, container, mode, depth) {
        var liveCustomTypes = _getCustomTypes();
        function _renderFieldValue(val, kind) {
          if (val == null) return '';
          if (kind === 'list' || (Array.isArray(val) && (val.length === 0 || typeof val[0] === 'string'))) {
            var listItems = Array.isArray(val) ? val.filter(function (x) { return String(x == null ? '' : x).trim(); }) : [];
            if (!listItems.length) return '';
            return '<ul class="cmt-aigen-preview-list rb-ai-prev-list">' + listItems.map(function (it) {
              var txt = typeof it === 'object' && it !== null ? (it.text || JSON.stringify(it)) : String(it);
              return '<li>' + _esc(txt) + '</li>';
            }).join('') + '</ul>';
          }
          if (kind === 'keyvalue' || (Array.isArray(val) && val[0] && typeof val[0] === 'object' && ('left' in val[0] || 'right' in val[0]))) {
            var pairs = Array.isArray(val) ? val.filter(function (p) { return p && (String(p.left || '').trim() || String(p.right || '').trim()); }) : [];
            if (!pairs.length) return '';
            return '<div class="rb-ai-prev-pairs">' + pairs.map(function (p) {
              return '<div class="rb-ai-prev-pair"><span class="rb-ai-prev-pair-left">' + _esc(p.left || '') + '</span><span class="rb-ai-prev-pair-right">' + _esc(p.right || '') + '</span></div>';
            }).join('') + '</div>';
          }
          if (kind === 'table' || (val && typeof val === 'object' && Array.isArray(val.headers) && Array.isArray(val.rows))) {
            var headers = Array.isArray(val.headers) ? val.headers : [];
            var rows = Array.isArray(val.rows) ? val.rows : [];
            if (!headers.length && !rows.length) return '';
            var tHtml = ['<table class="rb-ai-prev-table">'];
            if (headers.length) {
              tHtml.push('<thead><tr>' + headers.map(function (h) { return '<th>' + _esc(h) + '</th>'; }).join('') + '</tr></thead>');
            }
            if (rows.length) {
              tHtml.push('<tbody>' + rows.map(function (r) {
                var cells = Array.isArray(r) ? r : [r];
                return '<tr>' + cells.map(function (c) { return '<td>' + _esc(c) + '</td>'; }).join('') + '</tr>';
              }).join('') + '</tbody>');
            }
            tHtml.push('</table>');
            return tHtml.join('');
          }
          if (typeof val === 'string') {
            return val.trim() ? ('<div class="cmt-aigen-preview-text rb-ai-prev-text">' + _esc(val) + '</div>') : '';
          }
          if (typeof val === 'object') {
            var rawJson = JSON.stringify(val, null, 2);
            return rawJson ? ('<pre class="rb-ai-prev-pre">' + _esc(rawJson) + '</pre>') : '';
          }
          return '<div class="cmt-aigen-preview-text rb-ai-prev-text">' + _esc(String(val)) + '</div>';
        }

        var html = [];
        if (norm.mode === 'full') {
          html.push('<div class="cmt-aigen-preview-title">' + _esc(norm.title) + '</div>');
          if (norm.subtitle) {
            html.push('<div class="cmt-aigen-preview-sub">' + _esc(norm.subtitle) + '</div>');
          }
          if (norm.summary && norm.summary !== norm.subtitle) {
            html.push('<div class="cmt-aigen-preview-text rb-ai-prev-text">' + _esc(norm.summary) + '</div>');
          }
        }
        norm.items.forEach(function (m, idx) {
          var tDef = global.RbItemTypes ? global.RbItemTypes.getTypeById(m.typeId, liveCustomTypes) : null;
          var typeLabel = tDef ? _t(tDef.nameKey, tDef.defaultName) : m.typeId;
          html.push('<div class="cmt-aigen-preview-card rb-ai-prev-card">');
          html.push('<div class="cmt-aigen-preview-row"><span>' + (idx + 1) + '. ' + _esc(m.title) + '</span><span class="cmt-aigen-preview-meta">' + _esc(typeLabel) + '</span></div>');
          if (depth !== 'structure' && m.data) {
            var renderedKeys = {};
            var fieldBlocks = [];
            var fields = (tDef && Array.isArray(tDef.fields)) ? tDef.fields : [];
            fields.forEach(function (f) {
              if (!f || !f.key) return;
              renderedKeys[f.key] = true;
              if (f.key === 'mode' && m.typeId === 'custom_block') return;
              var valHtml = _renderFieldValue(m.data[f.key], f.kind);
              if (!valHtml) return;
              var fLabel = f.defaultLabel || f.key;
              if (f.key === 'css' && m.typeId === 'custom_block') {
                valHtml = '<pre class="rb-ai-prev-pre">' + _esc(String(m.data[f.key] || '')) + '</pre>';
              }
              fieldBlocks.push('<div class="rb-ai-prev-field"><div class="rb-ai-prev-field-label">' + _esc(fLabel) + '</div>' + valHtml + '</div>');
            });
            Object.keys(m.data).forEach(function (k) {
              if (renderedKeys[k] || (k === 'mode' && m.typeId === 'custom_block')) return;
              var valHtml = _renderFieldValue(m.data[k], '');
              if (!valHtml) return;
              fieldBlocks.push('<div class="rb-ai-prev-field"><div class="rb-ai-prev-field-label">' + _esc(k) + '</div>' + valHtml + '</div>');
            });
            if (fieldBlocks.length) {
              html.push('<div class="rb-ai-prev-fields">' + fieldBlocks.join('') + '</div>');
            } else {
              html.push('<div class="cmt-aigen-preview-hint">' + _esc(_t('rbAiEmptyPreviewHint', 'No text generated for this item.')) + '</div>');
            }
          } else if (depth === 'structure') {
            html.push('<div class="cmt-aigen-preview-hint">' + _esc(_t('rbAiSkeletonHint', 'Outline only — fill in {item} content after inserting.')) + '</div>');
          }
          html.push('</div>');
        });
        container.innerHTML = html.join('');
      },
      onApply: async function (norm, applyMode) {
        if (!app || !app.state) return false;
        if (!norm.fromLibrary) {
          var activeUnit = (app.state.activeManual && typeof app._getActiveUnit === 'function') ? app._getActiveUnit() : null;
          var willOverwrite = Boolean(targetItem) || (applyMode === 'replace' && norm.mode === 'full' && activeUnit && Array.isArray(activeUnit.items) && activeUnit.items.length > 0);
          if (willOverwrite && typeof global.showConfirm === 'function') {
            var ok = await global.showConfirm(_t('rbAiConfirmReplace', 'Replace existing {item}/{unit} content with the generated AI content?'));
            if (!ok) return false;
          }
        }
        if (norm.fromLibrary) {
          var manualObj = global.RbStore.createManualObj({
            subjectId: app.state.activeSubjectId || '',
            title: norm.title,
            subtitle: norm.subtitle,
            level: norm.level,
            units: [
              {
                id: global.RbStore.uuid(),
                title: norm.title,
                level: norm.level,
                year: '',
                subDiscipline: '',
                summary: norm.summary || '',
                items: norm.items.slice()
              }
            ]
          });
          var saved = await global.RbStore.saveManual(manualObj, app.state.index);
          app.state.index = saved.index;
          app.renderReferenceCards();
          await app.openManual(manualObj.id);
          if (typeof global.showToast === 'function') {
            global.showToast(_t('rbAiAppliedToast', 'AI reference content created.'));
          }
          return true;
        }

        var man = app.state.activeManual;
        var unit = targetUnit || (typeof app._getActiveUnit === 'function' ? app._getActiveUnit() : null);
        if (!man || !unit) return false;

        if (targetItem && norm.items && norm.items[0]) {
          var genItem = norm.items[0];
          targetItem.typeId = genItem.typeId || targetItem.typeId;
          if (genItem.title) targetItem.title = genItem.title;
          targetItem.data = genItem.data || {};
        } else if (applyMode === 'replace' && norm.mode === 'full') {
          if (norm.title) unit.title = norm.title;
          if (norm.summary) unit.summary = norm.summary;
          unit.items = norm.items.slice();
          if (targetUnit) app.state.activeUnitId = targetUnit.id;
        } else {
          if (!Array.isArray(unit.items)) unit.items = [];
          norm.items.forEach(function (m) { unit.items.push(m); });
        }
        app.state.dirty = true;
        app.renderEditorAll();
        app.schedulePreviewUpdate();
        if (typeof global.showToast === 'function') {
          global.showToast(_t('rbAiAppliedToast', 'AI reference content inserted.'));
        }
        return true;
      }
    });
  }

  global.rbOpenAiGenerator = openAiGenerator;
})(typeof window !== 'undefined' ? window : this);
