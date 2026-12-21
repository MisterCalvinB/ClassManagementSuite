/**
 * js/css-studio/css-studio-ai.js
 * Local AI CSS Generator modal for CSS Studio (powered by SlmService).
 * Supports Full Theme generation (structured JSON -> validated --exp-* CSS)
 * and Modify / Add Rules mode (targeted CSS rules for the active theme).
 */
(function (global) {
  'use strict';

  var _overlay = null;
  var _statusUnsub = null;
  var _isGenerating = false;
  var _abortController = null;
  var _mode = 'full'; // 'full' | 'modify'
  var _useSampleCtx = true;
  var _lastGeneratedCss = '';
  var _lastSuggestedName = '';

  var SAMPLE_SELECTORS = {
    gradeSheet: '.report-page, .report-header, .kpi-card, .report-table, .report-table th, .badge',
    testCreator: '.exam-header, .exercise-card, .tc-points-badge, .question-block, .answer-lines',
    lessonCreator: '.plan-hero, .phase-export-card, .objectives-box, .badge',
    scheduleMaker: '.schedule-table, .sm-sen-badge, .slot-card',
    classPlan: '.cp-print-grid, .cp-print-seat, .cp-teacher-desk',
    planner: '.exp-week, .exp-day-card, .exp-footer',
    participation: '.stat-box, .ag-kpi-card, .report-table',
    referenceBuilder: '.rb-module, .rb-callout, .badge'
  };

  var PRESET_PROMPTS = {
    dyslexia: {
      labelKey: 'csAiPresetDyslexia',
      fallbackLabel: 'Dyslexia-Friendly',
      prompt: 'Dyslexia-friendly accessible worksheet theme using OpenDyslexic font, warm soft cream page (#fdfbf5), generous line-height (1.75), slightly wider letter-spacing (0.03em), dark charcoal text (#1e293b), and calm muted sage/blue accents.'
    },
    inksaver: {
      labelKey: 'csAiPresetInkSaver',
      fallbackLabel: 'Ink-Saver Print',
      prompt: 'Ink-saver print-friendly theme with pure white backgrounds (#ffffff), crisp thin 1px borders (#444444), zero box-shadows, light gray table headers (#f4f4f4), and high-readability dark text for economical black-and-white printing.'
    },
    pastel: {
      labelKey: 'csAiPresetPastel',
      fallbackLabel: 'Pastel Classroom',
      prompt: 'Soft pastel classroom theme with warm off-white page (#fafaf5), rounded 8px cards, muted sage green (#6abf8e), warm amber (#e2c96e), and soft sky blue (#5b8fcc) accents with gentle charcoal borders.'
    },
    highcontrast: {
      labelKey: 'csAiPresetHighContrast',
      fallbackLabel: 'High Contrast',
      prompt: 'High-contrast accessible theme with pure white background (#ffffff), deep near-black text (#111111), bold 2px solid borders (#222222), strong visual hierarchy, and vivid clear badge accents.'
    },
    academic: {
      labelKey: 'csAiPresetAcademic',
      fallbackLabel: 'Minimalist Academic',
      prompt: 'Minimalist academic theme using Georgia serif typography, clean 1px hairline borders (#cbd5e1), zero shadows, subtle slate-blue headers, and compact 12mm A4 print margins.'
    }
  };

  function tr(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var v = global.i18n.t(key);
      if (v && v !== key) return v;
    }
    if (typeof global.t === 'function') {
      var v2 = global.t(key);
      if (v2 && v2 !== key) return v2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function isFeatureEnabled() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('aiCssStudio');
    }
    return false;
  }

  function sanitizeCssValue(val, fallback) {
    var s = String(val == null ? '' : val).trim();
    if (!s || /[;{}<>]/.test(s) || /expression\s*\(/i.test(s) || /javascript:/i.test(s)) {
      return fallback;
    }
    return s;
  }

  function sanitizeHexOrColor(val, fallback) {
    var s = sanitizeCssValue(val, '');
    if (!s) return fallback;
    if (/^#[0-9a-fA-F]{3,8}$/.test(s) || /^rgba?\([^)]+\)$/i.test(s) || /^[a-zA-Z]{3,20}$/.test(s)) {
      return s;
    }
    return fallback;
  }

  function sanitizeExtraCss(rawCss) {
    var s = String(rawCss || '').trim();
    if (!s) return '';
    // Strip markdown code fences if present
    s = s.replace(/^```(?:css)?\s*/i, '').replace(/\s*```$/i, '').trim();
    // Remove dangerous patterns and external network fetches (offline-first suite)
    s = s.replace(/<\/?style[^>]*>/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/expression\s*\(/gi, '')
      .replace(/@import\b[^;]*;?/gi, '')
      .replace(/url\s*\(\s*['"]?\s*(?:https?:)?\/\/[^)]*\)/gi, 'none');
    // Verify balanced braces roughly
    var opens = (s.match(/\{/g) || []).length;
    var closes = (s.match(/\}/g) || []).length;
    if (opens === 0 || opens !== closes) return '';
    return s;
  }

  function getSampleContextInfo() {
    var app = global.CssStudioApp;
    var sampleId = (app && typeof app.getCurrentSampleId === 'function') ? app.getCurrentSampleId() : 'gradeSheet';
    var label = sampleId;
    if (global.CssStudioSamples && typeof global.CssStudioSamples.list === 'function') {
      var list = global.CssStudioSamples.list();
      var found = list.find(function (x) { return x.id === sampleId; });
      if (found) label = tr(found.labelKey, found.fallbackLabel);
    }
    return {
      id: sampleId,
      label: label,
      selectors: SAMPLE_SELECTORS[sampleId] || '.report-card, .report-table, .badge, h1, h2'
    };
  }

  function buildFullThemeCss(data) {
    var parser = global.CssStudioParser;
    if (!parser) return '';
    var defaults = parser.DEFAULT_VARS || {};
    var name = String((data && data.name) || 'AI Custom Theme').replace(/[\r\n*\/]+/g, ' ').trim().slice(0, 60) || 'AI Custom Theme';
    var desc = String((data && data.description) || 'Generated with local AI in CSS Studio.').replace(/[\r\n*\/]+/g, ' ').trim().slice(0, 140);
    var tags = Array.isArray(data && data.tags) ? data.tags.join(', ') : String((data && data.tags) || 'ai, custom');
    tags = tags.replace(/[\r\n*\/]+/g, ' ').trim().slice(0, 80) || 'ai, custom';

    var rawVars = (data && data.vars && typeof data.vars === 'object') ? data.vars : {};
    var nextVars = {};
    var colorKeys = [
      '--exp-bg-page', '--exp-bg-surface', '--exp-bg-alt', '--exp-text-color', '--exp-text-muted',
      '--exp-border-color', '--exp-accent-yellow', '--exp-accent-green', '--exp-accent-blue',
      '--exp-accent-coral', '--exp-accent-purple', '--exp-table-th-bg', '--exp-table-row-even'
    ];
    colorKeys.forEach(function (k) {
      if (rawVars[k]) nextVars[k] = sanitizeHexOrColor(rawVars[k], defaults[k]);
    });

    var otherKeys = [
      '--exp-font-family', '--exp-font-size', '--exp-line-height', '--exp-letter-spacing',
      '--exp-border-width', '--exp-border-radius', '--exp-border-radius-sm',
      '--exp-shadow', '--exp-shadow-sm', '--exp-table-shadow', '--exp-table-border-collapse'
    ];
    otherKeys.forEach(function (k) {
      if (rawVars[k]) nextVars[k] = sanitizeCssValue(rawVars[k], defaults[k]);
    });

    var css = parser.buildStarterCss(name);
    css = parser.updateHeader(css, {
      name: name,
      description: desc,
      category: 'Custom',
      tags: tags
    });
    css = parser.updateRootVars(css, nextVars);

    if (data && data.page && typeof data.page === 'object') {
      var size = /^(A4|Letter|auto)$/i.test(String(data.page.size || '')) ? String(data.page.size) : 'A4';
      var orientation = /^(portrait|landscape)$/i.test(String(data.page.orientation || '')) ? String(data.page.orientation).toLowerCase() : 'portrait';
      var margin = sanitizeCssValue(data.page.margin, '14mm');
      css = parser.updatePageRule(css, { size: size, orientation: orientation, margin: margin });
    }

    var extra = sanitizeExtraCss(data && data.extraCss);
    if (extra) {
      css = css.trimEnd() + '\n\n/* AI Custom Rules */\n' + extra + '\n';
    }
    return css;
  }

  function extractRuleCss(rawText) {
    var s = String(rawText || '').trim();
    if (!s) return '';
    var fence = s.match(/```(?:css)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) s = fence[1].trim();
    s = s.replace(/<\/?style[^>]*>/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/expression\s*\(/gi, '')
      .replace(/@import\b[^;]*;?/gi, '')
      .replace(/url\s*\(\s*['"]?\s*(?:https?:)?\/\/[^)]*\)/gi, 'none')
      .trim();
    var opens = (s.match(/\{/g) || []).length;
    var closes = (s.match(/\}/g) || []).length;
    if (opens === 0 || opens !== closes) return '';
    return s;
  }

  function buildPromptSpec(promptText) {
    var sample = getSampleContextInfo();
    if (_mode === 'full') {
      var sys = [
        'You are a CSS theme designer for an offline classroom export suite.',
        'Generate a cohesive, accessible print & screen CSS theme as a single JSON object.',
        'JSON schema:',
        '{',
        '  "name": "Short Theme Name",',
        '  "description": "One-sentence description",',
        '  "tags": "tag1, tag2",',
        '  "vars": {',
        '    "--exp-font-family": "CSS font-family",',
        '    "--exp-font-size": "13px",',
        '    "--exp-line-height": "1.5",',
        '    "--exp-letter-spacing": "normal",',
        '    "--exp-bg-page": "#ffffff",',
        '    "--exp-bg-surface": "#ffffff",',
        '    "--exp-bg-alt": "#f8fafc",',
        '    "--exp-text-color": "#1e293b",',
        '    "--exp-text-muted": "#64748b",',
        '    "--exp-border-color": "#333333",',
        '    "--exp-border-width": "1.5px",',
        '    "--exp-border-radius": "6px",',
        '    "--exp-border-radius-sm": "4px",',
        '    "--exp-shadow": "3px 3px 0 #555555",',
        '    "--exp-shadow-sm": "2px 2px 0 #555555",',
        '    "--exp-table-shadow": "2px 2px 0 #555555",',
        '    "--exp-table-border-collapse": "collapse",',
        '    "--exp-accent-yellow": "#e2c96e",',
        '    "--exp-accent-green": "#6abf8e",',
        '    "--exp-accent-blue": "#5b8fcc",',
        '    "--exp-accent-coral": "#c96b6b",',
        '    "--exp-accent-purple": "#8b7cc2",',
        '    "--exp-table-th-bg": "#f1f5f9",',
        '    "--exp-table-row-even": "#f8fafc"',
        '  },',
        '  "page": { "size": "A4", "orientation": "portrait", "margin": "14mm" },',
        '  "extraCss": ""',
        '}',
        'Ensure strong contrast between text and background colors.'
      ].join('\n');
      var usr = 'Design a theme matching this request: ' + promptText;
      if (_useSampleCtx) {
        usr += '\nTarget export layout: ' + sample.label + ' (key selectors: ' + sample.selectors + ').';
      }
      return { systemPrompt: sys, userPrompt: usr };
    }

    var currentCss = (global.CssStudioApp && global.CssStudioApp.getCurrentCss) ? global.CssStudioApp.getCurrentCss() : '';
    var rootSnippet = '';
    if (global.CssStudioParser) {
      var vars = global.CssStudioParser.parseExistingRootVars(currentCss);
      var keys = Object.keys(vars);
      if (keys.length) {
        rootSnippet = keys.map(function (k) { return k + ': ' + vars[k] + ';'; }).join(' ');
      }
    }
    var modSys = [
      'You are a CSS assistant for Class Management Tools.',
      'Respond ONLY with valid CSS rules (no markdown prose, no explanations outside CSS comments).',
      'Use only the provided :root CSS variables; do NOT invent nonexistent --exp-* variable names or use @import or external URLs.'
    ].join('\n');
    var modUsr = 'Write CSS rules to accomplish:\n"""\n' + promptText + '\n"""';
    if (_useSampleCtx) {
      modUsr += '\nRelevant selectors for ' + sample.label + ': ' + sample.selectors;
    }
    if (rootSnippet) {
      modUsr += '\nCurrent :root variables: ' + rootSnippet;
    }
    return { systemPrompt: modSys, userPrompt: modUsr };
  }

  function refreshModelChip() {
    if (!_overlay) return;
    var chip = _overlay.querySelector('[data-cs-ai-model]');
    if (!chip) return;
    var label = tr('csAiModelNone', 'No AI Model');
    if (global.SlmService && typeof global.SlmService.getActiveModel === 'function') {
      var id = global.SlmService.getActiveModel();
      if (id) {
        var info = global.SlmService.getModelInfo ? global.SlmService.getModelInfo(id) : null;
        label = (info && info.name) ? info.name : id;
        if (global.SlmService.isLoading && global.SlmService.isLoading()) {
          label += ' (' + tr('csAiLoading', 'Loading...') + ')';
        }
      }
    }
    chip.textContent = label;
  }

  function setStatus(msg, isErr) {
    if (!_overlay) return;
    var el = _overlay.querySelector('[data-cs-ai-status]');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-error', !!isErr);
  }

  function renderModeTabs() {
    if (!_overlay) return;
    var btns = _overlay.querySelectorAll('[data-cs-ai-mode]');
    btns.forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-cs-ai-mode') === _mode);
    });
  }

  function renderPreview() {
    if (!_overlay) return;
    var wrap = _overlay.querySelector('[data-cs-ai-preview-wrap]');
    var swatchesEl = _overlay.querySelector('[data-cs-ai-swatches]');
    var codeEl = _overlay.querySelector('[data-cs-ai-code]');
    var applyBtn = _overlay.querySelector('[data-cs-ai-apply]');
    var saveNewBtn = _overlay.querySelector('[data-cs-ai-save-new]');

    var hasCss = Boolean(_lastGeneratedCss);
    if (wrap) wrap.hidden = !hasCss;
    if (applyBtn) applyBtn.hidden = !hasCss;
    if (saveNewBtn) saveNewBtn.hidden = !hasCss;

    if (!hasCss) return;

    if (codeEl) codeEl.textContent = _lastGeneratedCss;

    if (swatchesEl && global.CssStudioParser) {
      var vars = global.CssStudioParser.parseExistingRootVars(_lastGeneratedCss);
      var swatchKeys = [
        '--exp-bg-page', '--exp-bg-surface', '--exp-text-color',
        '--exp-border-color', '--exp-accent-yellow', '--exp-accent-green',
        '--exp-accent-blue', '--exp-accent-coral', '--exp-accent-purple'
      ];
      var pills = swatchKeys.filter(function (k) { return Boolean(vars[k]); }).map(function (k) {
        return '<span class="cs-ai-swatch" title="' + esc(k + ': ' + vars[k]) + '">' +
          '<i class="cs-ai-swatch-dot" style="background:' + esc(vars[k]) + '"></i>' +
          '<span>' + esc(vars[k]) + '</span></span>';
      }).join('');
      swatchesEl.innerHTML = pills;
      swatchesEl.hidden = !pills;
    }
  }

  function updateGeneratingUi(generating) {
    _isGenerating = !!generating;
    if (!_overlay) return;
    var genBtn = _overlay.querySelector('[data-cs-ai-generate]');
    var stopBtn = _overlay.querySelector('[data-cs-ai-stop]');
    if (genBtn) genBtn.disabled = _isGenerating;
    if (stopBtn) stopBtn.hidden = !_isGenerating;
  }

  async function handleGenerate() {
    if (_isGenerating) return;
    if (!global.SlmService) {
      setStatus(tr('csAiSlmMissing', 'Local AI service is not available.'), true);
      return;
    }
    var promptEl = _overlay.querySelector('[data-cs-ai-prompt]');
    var promptText = promptEl ? promptEl.value.trim() : '';
    if (!promptText) {
      setStatus(tr('csAiPromptRequired', 'Please describe the CSS style or change you want.'), true);
      if (promptEl) promptEl.focus();
      return;
    }

    updateGeneratingUi(true);
    _lastGeneratedCss = '';
    _lastSuggestedName = '';
    renderPreview();
    setStatus(tr('csAiGenerating', 'Generating CSS with local AI...'), false);

    try {
      var spec = buildPromptSpec(promptText);
      var tokCount = 0;
      _abortController = typeof AbortController === 'function' ? new AbortController() : null;

      if (_mode === 'full') {
        var resJson = await global.SlmService.generateJson({
          systemPrompt: spec.systemPrompt,
          userPrompt: spec.userPrompt,
          expectObject: true,
          maxNewTokens: 700,
          temperature: 0.3,
          doSample: true,
          promptDownloadIfMissing: true,
          signal: _abortController ? _abortController.signal : undefined,
          onToken: function () {
            tokCount += 1;
            if (tokCount % 6 === 0) {
              setStatus(tr('csAiGenerating', 'Generating CSS with local AI...') + ' (' + tokCount + ' tok)', false);
            }
          }
        });
        if (!resJson || !resJson.ok || !resJson.data) {
          var errMsg = (resJson && resJson.aborted)
            ? tr('csAiStopped', 'Generation stopped.')
            : ((resJson && resJson.error) || tr('csAiParseError', 'Could not generate a valid theme. Try simplifying your prompt.'));
          setStatus(errMsg, !(resJson && resJson.aborted));
          return;
        }
        _lastSuggestedName = String(resJson.data.name || 'AI Custom Theme').trim();
        _lastGeneratedCss = buildFullThemeCss(resJson.data);
      } else {
        var resText = await global.SlmService.generateText({
          systemPrompt: spec.systemPrompt,
          userPrompt: spec.userPrompt,
          maxNewTokens: 450,
          temperature: 0.25,
          doSample: true,
          promptDownloadIfMissing: true,
          signal: _abortController ? _abortController.signal : undefined,
          onToken: function () {
            tokCount += 1;
            if (tokCount % 6 === 0) {
              setStatus(tr('csAiGenerating', 'Generating CSS with local AI...') + ' (' + tokCount + ' tok)', false);
            }
          }
        });
        if (!resText || !resText.ok) {
          var errMsg2 = (resText && resText.aborted)
            ? tr('csAiStopped', 'Generation stopped.')
            : ((resText && resText.error) || tr('csAiParseError', 'Could not generate valid CSS rules. Try simplifying your prompt.'));
          setStatus(errMsg2, !(resText && resText.aborted));
          return;
        }
        var extracted = extractRuleCss(resText.text);
        if (!extracted) {
          setStatus(tr('csAiParseError', 'Could not extract valid CSS rules. Try again or rephrase.'), true);
          return;
        }
        _lastSuggestedName = 'AI Tweaked Theme';
        _lastGeneratedCss = extracted;
      }

      renderPreview();
      setStatus(tr('csAiReady', 'CSS generated. Review below and apply or save as a new theme.'), false);
    } catch (err) {
      setStatus(String((err && err.message) || err || 'Generation failed'), true);
    } finally {
      _abortController = null;
      updateGeneratingUi(false);
    }
  }

  function composeNextCssForCurrent() {
    var app = global.CssStudioApp;
    var currentCss = (app && app.getCurrentCss) ? app.getCurrentCss() : '';
    if (_mode === 'full') {
      return _lastGeneratedCss;
    }
    return String(currentCss || '').trimEnd() + '\n\n/* AI Added Rules */\n' + _lastGeneratedCss + '\n';
  }

  async function handleApplyToCurrent() {
    if (!_lastGeneratedCss || !global.CssStudioApp) return;
    var nextCss = composeNextCssForCurrent();
    if (global.CssStudioApp.isCustom()) {
      global.CssStudioApp.applyCssChange(nextCss, 'ai');
      toast(tr('csAiApplied', 'AI CSS applied to current theme'));
      close();
      return;
    }
    var baseName = _lastSuggestedName || 'AI Custom Theme';
    var ok = await global.CssStudioApp.forkWithCss(baseName, nextCss);
    if (ok) close();
  }

  async function handleSaveAsNew() {
    if (!_lastGeneratedCss || !global.CssStudioApp) return;
    var defaultName = _lastSuggestedName || 'AI Custom Theme';
    var name = await (global.showPrompt
      ? global.showPrompt(tr('csPromptNewName', 'Enter a name for your new export style:'), defaultName)
      : Promise.resolve(prompt('Enter a name for your new export style:', defaultName)));
    if (!name || !name.trim()) return;

    var nextCss = composeNextCssForCurrent();
    if (global.CssStudioParser) {
      var meta = global.CssStudioParser.parseHeader(nextCss);
      nextCss = global.CssStudioParser.updateHeader(nextCss, {
        name: name.trim(),
        description: meta.description || 'Generated with local AI in CSS Studio.',
        category: 'Custom',
        tags: meta.tags || 'ai, custom'
      });
    }
    var ok = await global.CssStudioApp.forkWithCss(name.trim(), nextCss);
    if (ok) close();
  }

  function ensureOverlay() {
    if (_overlay) return _overlay;
    var el = document.createElement('div');
    el.className = 'modal-overlay cs-ai-overlay';
    el.id = 'csAiGenModal';
    el.hidden = true;

    var chipsHtml = Object.keys(PRESET_PROMPTS).map(function (key) {
      var p = PRESET_PROMPTS[key];
      return '<button type="button" class="cs-btn cs-btn-sm cs-ai-chip" data-cs-ai-preset="' + esc(key) + '">' +
        esc(tr(p.labelKey, p.fallbackLabel)) + '</button>';
    }).join('');

    el.innerHTML = [
      '<div class="cs-ai-dialog" role="dialog" aria-modal="true" aria-labelledby="csAiModalTitle">',
      '  <div class="cs-ai-hd">',
      '    <div class="cs-ai-title-wrap">',
      '      <span class="cs-ai-badge"><img src="../assets/icons/sparkles.svg" alt="" /></span>',
      '      <span id="csAiModalTitle" data-i18n="csAiModalTitle">' + esc(tr('csAiModalTitle', 'AI CSS Generator')) + '</span>',
      '    </div>',
      '    <div class="cs-ai-hd-right">',
      '      <button type="button" class="cs-btn cs-btn-sm" data-cs-ai-model></button>',
      '      <button type="button" class="cs-btn cs-btn-sm" data-cs-ai-close aria-label="Close"><img src="../assets/icons/close.svg" alt="" /></button>',
      '    </div>',
      '  </div>',
      '  <div class="cs-ai-body">',
      '    <div data-cs-ai-warn-host></div>',
      '    <div class="cs-ai-controls-row">',
      '      <div class="cs-mode-tabs">',
      '        <button type="button" class="cs-tab-btn active" data-cs-ai-mode="full">' + esc(tr('csAiModeFull', 'Full Theme')) + '</button>',
      '        <button type="button" class="cs-tab-btn" data-cs-ai-mode="modify">' + esc(tr('csAiModeModify', 'Modify / Add Rules')) + '</button>',
      '      </div>',
      '      <label class="cs-ai-ctx-toggle">',
      '        <input type="checkbox" data-cs-ai-use-ctx checked />',
      '        <span data-cs-ai-ctx-label></span>',
      '      </label>',
      '    </div>',
      '    <div class="cs-ai-presets-wrap">',
      '      <span class="cs-ai-presets-lbl">' + esc(tr('csAiPresetsLabel', 'Quick Styles:')) + '</span>',
      '      <div class="cs-ai-chips">' + chipsHtml + '</div>',
      '    </div>',
      '    <div class="cs-field">',
      '      <label for="csAiPromptInput">' + esc(tr('csAiPromptLabel', 'Describe the look or CSS rules you want')) + '</label>',
      '      <textarea id="csAiPromptInput" class="cs-input cs-ai-prompt" rows="3" data-cs-ai-prompt placeholder="' + esc(tr('csAiPromptPlaceholder', 'e.g. Warm autumn worksheet with soft amber accents, readable serif headings, and clean print borders...')) + '"></textarea>',
      '    </div>',
      '    <div class="cs-ai-preview-wrap" data-cs-ai-preview-wrap hidden>',
      '      <div class="cs-ai-swatches" data-cs-ai-swatches></div>',
      '      <pre class="cs-ai-code-preview" data-cs-ai-code></pre>',
      '    </div>',
      '  </div>',
      '  <div class="cs-ai-footer">',
      '    <div class="cs-ai-status" data-cs-ai-status></div>',
      '    <div class="cs-ai-actions">',
      '      <button type="button" class="cs-btn cs-btn-danger" data-cs-ai-stop hidden>' + esc(tr('csAiStop', 'Stop')) + '</button>',
      '      <button type="button" class="cs-btn cs-btn-accent" data-cs-ai-generate>',
      '        <img src="../assets/icons/sparkles.svg" alt="" />',
      '        <span>' + esc(tr('csAiGenerateBtn', 'Generate CSS')) + '</span>',
      '      </button>',
      '      <button type="button" class="cs-btn cs-btn-primary" data-cs-ai-apply hidden>' + esc(tr('csAiApplyCurrent', 'Apply to Current')) + '</button>',
      '      <button type="button" class="cs-btn" data-cs-ai-save-new hidden>' + esc(tr('csAiSaveNew', 'Save as New Theme')) + '</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    el.addEventListener('click', function (e) {
      if (e.target === el && !_isGenerating) { close(); return; }
      if (e.target.closest('[data-cs-ai-close]')) { close(); return; }
      if (e.target.closest('[data-cs-ai-model]') && typeof global.openSlmModelManager === 'function') {
        global.openSlmModelManager({ onClose: refreshModelChip, onModelChanged: refreshModelChip });
        return;
      }
      var modeBtn = e.target.closest('[data-cs-ai-mode]');
      if (modeBtn && !_isGenerating) {
        _mode = modeBtn.getAttribute('data-cs-ai-mode') || 'full';
        renderModeTabs();
        return;
      }
      var presetBtn = e.target.closest('[data-cs-ai-preset]');
      if (presetBtn && !_isGenerating) {
        var pKey = presetBtn.getAttribute('data-cs-ai-preset');
        var preset = PRESET_PROMPTS[pKey];
        if (preset) {
          _mode = 'full';
          renderModeTabs();
          var inp = el.querySelector('[data-cs-ai-prompt]');
          if (inp) { inp.value = preset.prompt; inp.focus(); }
        }
        return;
      }
      if (e.target.closest('[data-cs-ai-generate]')) { handleGenerate(); return; }
      if (e.target.closest('[data-cs-ai-stop]')) {
        if (_abortController) _abortController.abort();
        else if (global.SlmService && global.SlmService.abort) global.SlmService.abort();
        return;
      }
      if (e.target.closest('[data-cs-ai-apply]')) { handleApplyToCurrent(); return; }
      if (e.target.closest('[data-cs-ai-save-new]')) { handleSaveAsNew(); return; }
    });

    el.addEventListener('change', function (e) {
      if (e.target && e.target.hasAttribute('data-cs-ai-use-ctx')) {
        _useSampleCtx = !!e.target.checked;
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && _overlay && !_overlay.hidden && !_isGenerating) {
        close();
      }
    });

    document.body.appendChild(el);
    _overlay = el;

    if (global.AiWarningBanner && typeof global.AiWarningBanner.mount === 'function') {
      var warnHost = el.querySelector('[data-cs-ai-warn-host]');
      if (warnHost) global.AiWarningBanner.mount(warnHost, { taskId: 'css-studio-ai' });
    }
    return el;
  }

  function open() {
    if (!isFeatureEnabled()) return;
    var el = ensureOverlay();
    var ctxLbl = el.querySelector('[data-cs-ai-ctx-label]');
    if (ctxLbl) {
      var info = getSampleContextInfo();
      ctxLbl.textContent = tr('csAiUseSampleCtx', 'Use active sample context') + ' (' + info.label + ')';
    }
    refreshModelChip();
    renderModeTabs();
    renderPreview();
    setStatus('');
    el.hidden = false;

    if (!_statusUnsub && global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
      _statusUnsub = global.SlmService.onStatusChange(refreshModelChip);
    }
    var inp = el.querySelector('[data-cs-ai-prompt]');
    if (inp) setTimeout(function () { inp.focus(); }, 30);
  }

  function close() {
    if (_isGenerating) return;
    if (_overlay) _overlay.hidden = true;
  }

  global.CssStudioAi = {
    open: open,
    close: close,
    isOpen: function () { return Boolean(_overlay && !_overlay.hidden); }
  };
})(window);
