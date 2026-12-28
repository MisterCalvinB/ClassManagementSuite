/**
 * js/pages/reference-builder.js
 * Page orchestrator for Reference Builder: Library, Subject/Manual/Module editors,
 * Custom Module Type Builder, Live Preview (rAF-throttled), and Tutorial tour.
 */
(function (root) {
  'use strict';

  var RB_WYSIWYG_KEY = 'rb_wysiwyg_enabled';

  function isWysiwygEnabled() {
    try {
      return localStorage.getItem(RB_WYSIWYG_KEY) === 'true';
    } catch (_) {
      return false;
    }
  }

  function setWysiwygEnabled(enabled) {
    var val = Boolean(enabled);
    try {
      localStorage.setItem(RB_WYSIWYG_KEY, val ? 'true' : 'false');
    } catch (_) {}
    return val;
  }

  function autoResizeTextarea(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    var borderH = el.offsetHeight - el.clientHeight;
    el.style.height = (el.scrollHeight + (borderH > 0 ? borderH : 0)) + 'px';
  }

  function autoResizeAllTextareas(container) {
    var scope = container || _el('rb-modules-list');
    if (!scope) return;
    var tas = scope.querySelectorAll('textarea.rb-textarea');
    for (var i = 0; i < tas.length; i++) {
      autoResizeTextarea(tas[i]);
    }
  }

  function applyWysiwygToArea(ta, enabled) {
    if (!ta || !root.WysiwygHelper) return;
    if (enabled) {
      if (typeof root.WysiwygHelper.attach === 'function') {
        root.WysiwygHelper.attach(ta, {
          preset: 'full',
          remove: ['blank', 'pagebreak'],
          syntax: 'mixed',
          mode: 'both',
          compact: true,
          tabIndents: true
        });
      }
    } else if (typeof root.WysiwygHelper.detach === 'function') {
      root.WysiwygHelper.detach(ta);
    }
    autoResizeTextarea(ta);
  }

  function syncWysiwygUI() {
    var on = isWysiwygEnabled();
    var btn = _el('rb-btn-toggle-wysiwyg');
    if (btn) {
      btn.classList.toggle('rb-btn-amber', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var items = document.querySelectorAll('[data-rb-action="toggle-wysiwyg"]');
    for (var i = 0; i < items.length; i++) {
      items[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function toggleWysiwyg() {
    var next = setWysiwygEnabled(!isWysiwygEnabled());
    syncWysiwygUI();
    if (!next && root.WysiwygModules && root.WysiwygModules.toolbar && typeof root.WysiwygModules.toolbar.hideFloatingBar === 'function') {
      root.WysiwygModules.toolbar.hideFloatingBar();
    }
    var listEl = _el('rb-modules-list');
    if (listEl) {
      var richAreas = listEl.querySelectorAll('textarea[data-wy-richtext="1"]');
      for (var i = 0; i < richAreas.length; i++) {
        applyWysiwygToArea(richAreas[i], next);
      }
    }
  }

  var state = {
    index: null,
    activeSubjectId: '',
    activeManual: null,
    activeChapterId: '',
    editingSubjectId: '',
    subjColor: '#5b8fcc',
    ctypeColor: '#e2c96e',
    ctypeFields: [{ key: 'body', defaultLabel: 'Content', kind: 'richtext' }],
    previewVisible: true,
    previewMode: 'html',
    previewPdfUrl: '',
    previewRaf: 0,
    previewFocusTarget: '',
    previewScrollPending: false,
    autosaveTimer: 0,
    isSaving: false,
    pendingAutosave: false,
    dirty: false,
    expandedModStyles: {},
    expandedFieldOpts: {}
  };

  function _t(key, fallback) {
    if (root.RbTerminology && typeof root.RbTerminology.t === 'function') {
      return root.RbTerminology.t(key, fallback);
    }
    if (root.i18n && typeof root.i18n.t === 'function') {
      return root.i18n.t(key, fallback);
    }
    return fallback || key;
  }

  function _terms() {
    if (root.RbTerminology && typeof root.RbTerminology.getTerms === 'function') {
      return root.RbTerminology.getTerms();
    }
    return { Unit: 'Unit', unit: 'unit', Units: 'Units', units: 'units', Item: 'Item', item: 'item', Items: 'Items', items: 'items' };
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _el(id) { return document.getElementById(id); }

  function _getActiveChapter() {
    if (!state.activeManual || !Array.isArray(state.activeManual.units)) return null;
    for (var i = 0; i < state.activeManual.units.length; i++) {
      if (state.activeManual.units[i].id === state.activeChapterId) {
        return state.activeManual.units[i];
      }
    }
    return state.activeManual.units[0] || null;
  }

  function _getSubjectById(subjId) {
    var list = (state.index && state.index.subjects) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === subjId) return list[i];
    }
    return null;
  }

  function _allTypes() {
    return root.RbItemTypes.getAllTypes((state.index && state.index.customItemTypes) || []);
  }

  // ── Library Rendering ────────────────────────────────────────────────────

  function renderSubjectsSidebar() {
    var listEl = _el('rb-subjects-list');
    if (!listEl || !state.index) return;
    var subjects = state.index.subjects || [];
    var html = [
      '<div class="rb-subject-item ' + (!state.activeSubjectId ? 'is-active' : '') + '" data-rb-select-subject="">' +
        '<span>' + _esc(_t('rbAllSubjects', 'All Subjects')) + '</span>' +
        '<span class="rb-chip">' + (state.index.manualSummaries || []).length + '</span>' +
      '</div>'
    ];
    subjects.forEach(function (s) {
      var count = (state.index.manualSummaries || []).filter(function (m) { return m.subjectId === s.id; }).length;
      html.push(
        '<div class="rb-subject-item ' + (state.activeSubjectId === s.id ? 'is-active' : '') + '" data-rb-select-subject="' + _esc(s.id) + '">' +
          '<span style="display:flex;align-items:center;gap:8px;">' +
            '<span class="rb-subject-dot" style="background:' + _esc(s.color || '#5b8fcc') + '"></span>' +
            '<span>' + _esc(s.name) + '</span>' +
          '</span>' +
          '<span style="display:flex;align-items:center;gap:4px;">' +
            '<span class="rb-chip">' + count + '</span>' +
            '<button type="button" class="rb-btn rb-btn-sm" data-rb-edit-subject="' + _esc(s.id) + '" title="Edit">…</button>' +
          '</span>' +
        '</div>'
      );
    });
    listEl.innerHTML = html.join('');
  }

  function renderReferenceCards() {
    var grid = _el('rb-cards-grid');
    if (!grid || !state.index) return;
    var filtered = root.RbStore.filterSummaries(state.index.manualSummaries, {
      subjectId: state.activeSubjectId,
      query: (_el('rb-search-input') || {}).value || '',
      level: (_el('rb-filter-level') || {}).value || '',
      year: (_el('rb-filter-year') || {}).value || '',
      subDiscipline: (_el('rb-filter-subdisc') || {}).value || ''
    });

    if (!filtered.length) {
      grid.innerHTML = '<div class="rb-empty-state">' + _esc(_t('rbNoManualsFound', 'No reference manuals yet. Create a subject and add your first reference card!')) + '</div>';
      return;
    }

    grid.innerHTML = filtered.map(function (m) {
      var subj = _getSubjectById(m.subjectId);
      var chips = [
        subj ? subj.name : '',
        m.level,
        m.year,
        m.subDiscipline
      ].filter(Boolean).map(function (c) {
        return '<span class="rb-chip">' + _esc(c) + '</span>';
      }).join('');
      return (
        '<article class="rb-ref-card" data-rb-open-manual="' + _esc(m.id) + '">' +
          '<div class="rb-ref-card-strip" style="background:' + _esc((subj && subj.color) || m.coverColor || '#e2c96e') + '"></div>' +
          '<h3 class="rb-ref-card-title">' + _esc(m.title) + '</h3>' +
          (m.subtitle ? '<p class="rb-ref-card-sub">' + _esc(m.subtitle) + '</p>' : '') +
          '<div class="rb-chip-row">' + chips + '<span class="rb-chip">' + (m.unitCount || 0) + ' ' + _esc(_terms().units) + ' · ' + (m.itemCount || 0) + ' ' + _esc(_terms().items) + '</span></div>' +
          '<div class="rb-ref-card-actions">' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-delete-manual="' + _esc(m.id) + '">' + _esc(_t('btnDelete', 'Delete')) + '</button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-amber" data-rb-open-manual="' + _esc(m.id) + '">' + _esc(_t('rbOpenBtn', 'Open')) + '</button>' +
          '</div>' +
        '</article>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(grid);
    }
  }

  function showLibraryView() {
    flushPendingAutosave();
    _el('rb-library-view').classList.remove('is-hidden');
    _el('rb-editor-view').classList.add('is-hidden');
    renderSubjectsSidebar();
    renderReferenceCards();
  }

  // ── Editor View Rendering ────────────────────────────────────────────────

  function showEditorView() {
    _el('rb-library-view').classList.add('is-hidden');
    _el('rb-editor-view').classList.remove('is-hidden');
    if (root.RbTerminology && typeof root.RbTerminology.applyToDom === 'function') {
      root.RbTerminology.applyToDom(document);
    }
    renderEditorAll({ skipAutosave: true });
  }

  function renderPalette() {
    var tipTpl = _t('rbTipPaletteAdd', 'Click to add a new {type} {item}. Right-click for more options.');
    var btnsHtml = _allTypes().map(function (t) {
      var typeName = _t(t.nameKey, t.defaultName);
      var tipText = tipTpl.replace(/\{type\}/g, typeName);
      var fieldLabels = Array.isArray(t.fields)
        ? t.fields.map(function (f) { return f.defaultLabel || f.key; }).filter(Boolean)
        : [];
      if (fieldLabels.length) {
        tipText += '\n' + fieldLabels.join(' · ');
      }
      var accentAttr = t.color ? (' data-hover-help-accent="' + _esc(t.color) + '"') : '';
      return (
        '<button type="button" class="rb-palette-btn" data-rb-add-module="' + _esc(t.id) + '" data-hover-help-title="' + _esc(typeName) + '" data-hover-help="' + _esc(tipText) + '"' + accentAttr + '>' +
          '<img src="../assets/icons/' + _esc(t.icon || 'reference-builder.svg') + '" alt="" />' +
          '<span>+ ' + _esc(typeName) + '</span>' +
        '</button>'
      );
    }).join('');
    var pal = _el('rb-module-palette');
    if (pal) pal.innerHTML = btnsHtml;
    var bottomBar = _el('rb-add-module-bar');
    if (bottomBar) {
      bottomBar.innerHTML =
        '<span class="rb-add-bar-label" data-i18n="rbAddModulePrompt">' +
          _esc(_t('rbAddModulePrompt', '+ Add Module:')) +
        '</span>' +
        btnsHtml;
    }
  }

  function renderOutline() {
    var m = state.activeManual;
    if (!m) return;
    _el('rb-manual-title').value = m.title || '';
    _el('rb-manual-subtitle').value = m.subtitle || '';
    _el('rb-manual-level').value = m.level || '';
    _el('rb-manual-year').value = m.year || '';
    _el('rb-manual-subdisc').value = m.subDiscipline || '';
    _el('rb-manual-tags').value = (m.tags || []).join(', ');

    var list = _el('rb-outline-list');
    var totalChs = (m.units || []).length;
    var terms = _terms();
    list.innerHTML = (m.units || []).map(function (ch, idx) {
      var active = ch.id === state.activeChapterId ? 'is-active' : '';
      var demoteBtn = totalChs > 1
        ? '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn" data-rb-ch-demote="' + idx + '" title="' + _esc(_t('rbDemoteTopicTitle', 'Demote {unit} into adjacent {unit} as {items}')) + '">↓M</button>'
        : '';
      return (
        '<div class="rb-outline-item ' + active + '" data-rb-select-chapter="' + _esc(ch.id) + '" draggable="true" data-rb-ch-idx="' + idx + '">' +
          '<span class="rb-outline-label">' + (idx + 1) + '. ' + _esc(ch.title || terms.Unit) + '</span>' +
          '<span class="rb-outline-actions">' +
            '<span class="rb-chip">' + (ch.items ? ch.items.length : 0) + '</span>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn rb-btn-amber" data-rb-ch-ai="' + _esc(ch.id) + '" data-dev-feature="aiReferenceBuilder" title="' + _esc(_t('rbAiFillTopicBtnTitle', 'Fill {unit} with AI')) + '"><img src="../assets/icons/sparkles.svg" class="rb-btn-icon" alt="" /></button>' +
            demoteBtn +
            '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn" data-rb-ch-up="' + idx + '" title="Move ' + _esc(terms.unit) + ' up">↑</button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn" data-rb-ch-down="' + idx + '" title="Move ' + _esc(terms.unit) + ' down">↓</button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose rb-outline-btn" data-rb-ch-del="' + idx + '" title="Delete ' + _esc(terms.unit) + '">×</button>' +
          '</span>' +
        '</div>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(list);
    }
  }

  function _renderQuizFieldHtml(modId, fieldKey, quizObj) {
    var qs = (quizObj && Array.isArray(quizObj.questions)) ? quizObj.questions : [];
    var qCards = qs.map(function (q, qi) {
      var optsHtml = '';
      if (q.kind !== 'short') {
        optsHtml = (q.options || []).map(function (opt, oi) {
          var checked = (q.correctIndex || 0) === oi ? 'checked' : '';
          return (
            '<div class="rb-list-row">' +
              '<input type="radio" name="rb-q-ans-' + _esc(modId + '-' + q.id) + '" value="' + oi + '" ' + checked + ' data-rb-q-correct="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '|' + oi + '" />' +
              '<input type="text" class="rb-input" value="' + _esc(opt) + '" data-rb-q-opt="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '|' + oi + '" />' +
            '</div>'
          );
        }).join('');
      } else {
        optsHtml = '<input type="text" class="rb-input" placeholder="Expected answer" value="' + _esc(q.answerText || '') + '" data-rb-q-anstext="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '" />';
      }
      return (
        '<div class="rb-quiz-q-card">' +
          '<div class="rb-list-row">' +
            '<strong>Q' + (qi + 1) + ' (' + _esc(q.kind || 'mcq') + ')</strong>' +
            '<span style="flex:1"></span>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-q-del="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '" title="' + _esc(_t('rbCtxDelQuestion', 'Delete Question')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
          '</div>' +
          '<input type="text" class="rb-input" placeholder="Question prompt" value="' + _esc(q.prompt || '') + '" data-rb-q-prompt="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '" />' +
          optsHtml +
          '<input type="text" class="rb-input" placeholder="Explanation (optional)" value="' + _esc(q.explanation || '') + '" data-rb-q-exp="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + qi + '" />' +
        '</div>'
      );
    }).join('');

    return (
      qCards +
      '<div class="rb-list-row">' +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-q-add="' + _esc(modId) + '|' + _esc(fieldKey) + '|mcq">+ MCQ</button>' +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-q-add="' + _esc(modId) + '|' + _esc(fieldKey) + '|tf">+ True/False</button>' +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-q-add="' + _esc(modId) + '|' + _esc(fieldKey) + '|short">+ Short Answer</button>' +
        '<button type="button" class="rb-btn rb-btn-sm rb-btn-amber" data-rb-q-import="' + _esc(modId) + '|' + _esc(fieldKey) + '">Import CMT Quiz Bank…</button>' +
      '</div>'
    );
  }

  function _renderModuleField(mod, field, isSingleField) {
    var val = (mod.data && mod.data[field.key] != null) ? mod.data[field.key] : '';
    var fov = (mod.fieldOverrides && mod.fieldOverrides[field.key]) || {};
    var defLabel = _t(field.labelKey, field.defaultLabel || field.key);
    var curLabel = (fov.label != null && fov.label !== '') ? fov.label : defLabel;
    var showLbl = fov.showLabel !== undefined ? fov.showLabel : (field.kind === 'text');
    var curStyle = fov.style || 'default';
    var fieldKeyId = mod.id + '|' + field.key;
    var isOptsOpen = !!(state.expandedFieldOpts && state.expandedFieldOpts[fieldKeyId]);
    var hasOverride = !!(fov.hidden || curStyle !== 'default' || fov.label || fov.customClass);
    var isSingleQuiet = !!isSingleField && !hasOverride && !isOptsOpen;
    var supportsPhrases = field.kind === 'text' || field.kind === 'richtext' || field.kind === 'code_richtext';
    var metaTags =
      '<span class="rb-field-meta-tag rb-field-hidden-tag' + (fov.hidden ? '' : ' is-hidden') + '">' + _esc(_t('rbHiddenTag', 'Hidden')) + '</span>' +
      (curStyle !== 'default' ? '<span class="rb-field-meta-tag rb-field-style-tag">' + _esc(curStyle) + '</span>' : '');
    var fieldHead =
      '<div class="rb-field-head' + (isSingleQuiet ? ' is-single-field-quiet' : '') + '">' +
        '<span class="rb-field-name" data-rb-default-label="' + _esc(defLabel) + '">' + _esc(curLabel) + '</span>' +
        metaTags +
        '<span class="rb-field-head-actions">' +
          '<button type="button" class="rb-btn rb-btn-sm rb-field-opt-btn' + ((isOptsOpen || hasOverride) ? ' rb-btn-amber' : '') + '" data-rb-toggle-field-opts="' + _esc(fieldKeyId) + '" title="' + _esc(_t('rbFieldOptsTitle', 'Field label, style & phrases')) + '"><img src="../assets/icons/settings.svg" class="rb-btn-icon" alt="" /></button>' +
        '</span>' +
      '</div>';
    var phraseLabelBtns = supportsPhrases
      ? '<button type="button" class="rb-btn rb-btn-sm" data-rb-phrase-save="' + _esc(fieldKeyId) + '|label" title="' + _esc(_t('rbSaveLabelPhraseTitle', 'Save label phrase')) + '">+Lbl</button>' +
        '<button type="button" class="rb-btn rb-btn-sm rb-btn-amber" data-rb-phrase-pick="' + _esc(fieldKeyId) + '|label" title="' + _esc(_t('rbReuseLabelPhraseTitle', 'Reuse saved label')) + '"><img src="../assets/icons/chevron-down.svg" class="rb-btn-icon" alt="" /></button>'
      : '';
    var phraseValueBtns = supportsPhrases
      ? '<button type="button" class="rb-btn rb-btn-sm" data-rb-phrase-save="' + _esc(fieldKeyId) + '|value" title="' + _esc(_t('rbSavePhraseTitle', 'Save phrase from this field')) + '">+Phrase</button>' +
        '<button type="button" class="rb-btn rb-btn-sm rb-btn-sage" data-rb-phrase-pick="' + _esc(fieldKeyId) + '|value" title="' + _esc(_t('rbInsertPhraseTitle', 'Insert saved phrase')) + '">' + _esc(_t('rbPhrasesBtn', 'Phrases')) + '</button>'
      : '';
    var fieldHeader =
      fieldHead +
      '<div class="rb-field-cust-bar' + (isOptsOpen ? '' : ' is-hidden') + '">' +
        '<input type="text" class="rb-input rb-field-lbl-input" value="' + _esc(curLabel) + '" placeholder="' + _esc(defLabel) + '" data-rb-fov-label="' + _esc(fieldKeyId) + '" />' +
        phraseLabelBtns +
        '<select class="rb-input rb-field-style-sel" data-rb-fov-style="' + _esc(fieldKeyId) + '">' +
          '<option value="default" ' + (curStyle === 'default' ? 'selected' : '') + '>' + _esc(_t('rbStyleDefault', 'Style: Default')) + '</option>' +
          '<option value="highlight" ' + (curStyle === 'highlight' ? 'selected' : '') + '>' + _esc(_t('rbStyleHighlight', 'Style: Highlight')) + '</option>' +
          '<option value="badge" ' + (curStyle === 'badge' ? 'selected' : '') + '>' + _esc(_t('rbStyleBadge', 'Style: Badge')) + '</option>' +
          '<option value="boxed" ' + (curStyle === 'boxed' ? 'selected' : '') + '>' + _esc(_t('rbStyleBoxed', 'Style: Boxed')) + '</option>' +
          '<option value="muted" ' + (curStyle === 'muted' ? 'selected' : '') + '>' + _esc(_t('rbStyleMuted', 'Style: Muted')) + '</option>' +
        '</select>' +
        '<input type="text" class="rb-input rb-field-cls-input" value="' + _esc(fov.customClass || '') + '" placeholder="' + _esc(_t('rbCssClassPh', 'CSS class')) + '" data-rb-fov-cls="' + _esc(fieldKeyId) + '" />' +
        '<label class="rb-inline-check"><input type="checkbox" ' + (showLbl ? 'checked' : '') + ' data-rb-fov-showlbl="' + _esc(fieldKeyId) + '" /> ' + _esc(_t('rbFieldShowLabelLbl', 'Label')) + '</label>' +
        '<label class="rb-inline-check"><input type="checkbox" ' + (fov.hidden ? 'checked' : '') + ' data-rb-fov-hide="' + _esc(fieldKeyId) + '" /> ' + _esc(_t('rbFieldHideLbl', 'Hide')) + '</label>' +
        phraseValueBtns +
      '</div>';
    var label = fieldHeader;
    var blockCls = 'rb-field-block' + (fov.hidden ? ' is-field-hidden' : '');

    var innerHtml = '';
    if (field.kind === 'select') {
      var opts = Array.isArray(field.options) ? field.options : ['markdown', 'html'];
      innerHtml =
        '<select class="rb-input" data-rb-field="' + _esc(fieldKeyId) + '">' +
          opts.map(function (o) {
            var lbl = o === 'html' ? 'Raw HTML' : (o === 'markdown' ? 'Markdown / KaTeX' : o);
            return '<option value="' + _esc(o) + '" ' + (val === o ? 'selected' : '') + '>' + _esc(lbl) + '</option>';
          }).join('') +
        '</select>';
    } else if (field.kind === 'text') {
      innerHtml = '<input type="text" class="rb-input" value="' + _esc(val) + '" data-rb-field="' + _esc(fieldKeyId) + '" />';
    } else if (field.kind === 'richtext') {
      innerHtml = '<textarea class="rb-input rb-textarea" data-rb-field="' + _esc(fieldKeyId) + '" data-wy-richtext="1">' + _esc(val) + '</textarea>';
    } else if (field.kind === 'code_richtext' || field.kind === 'code_css') {
      var ph = field.kind === 'code_css'
        ? '/* .custom-box { background: #fef08a; padding: 10px; } */'
        : '<div>...</div> or **Markdown**';
      var wyAttr = field.kind === 'code_richtext' ? ' data-wy-richtext="1"' : '';
      innerHtml = '<textarea class="rb-input rb-textarea rb-code-textarea" placeholder="' + _esc(ph) + '" data-rb-field="' + _esc(fieldKeyId) + '"' + wyAttr + '>' + _esc(val) + '</textarea>';
    } else if (field.kind === 'list') {
      var arr = Array.isArray(val) ? val : [''];
      innerHtml =
        arr.map(function (rawItem, idx) {
          var itemText = typeof rawItem === 'object' && rawItem !== null ? (rawItem.text || '') : (rawItem || '');
          var itemIndent = (typeof rawItem === 'object' && rawItem !== null && typeof rawItem.indent === 'number') ? Math.max(0, Math.min(8, rawItem.indent)) : 0;
          return '<div class="rb-list-row" style="padding-left:' + (itemIndent * 22) + 'px">' +
            '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn" data-rb-list-outdent="' + _esc(fieldKeyId) + '|' + idx + '" title="Outdent (Shift+Tab)"><img src="../assets/icons/arrow-left.svg" class="rb-btn-icon" alt="" /></button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-outline-btn" data-rb-list-indent="' + _esc(fieldKeyId) + '|' + idx + '" title="Indent (Tab)"><img src="../assets/icons/arrow-right.svg" class="rb-btn-icon" alt="" /></button>' +
            '<input type="text" class="rb-input" value="' + _esc(itemText) + '" data-rb-list-item="' + _esc(fieldKeyId) + '|' + idx + '" />' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-list-del="' + _esc(fieldKeyId) + '|' + idx + '" title="' + _esc(_t('rbCtxDelItem', 'Delete Item')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
          '</div>';
        }).join('') +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-list-add="' + _esc(fieldKeyId) + '">+ Item</button>';
    } else if (field.kind === 'keyvalue') {
      var pairs = Array.isArray(val) ? val : [{ left: '', right: '' }];
      innerHtml =
        pairs.map(function (p, idx) {
          return '<div class="rb-kv-row">' +
            '<input type="text" class="rb-input" placeholder="Key / Prompt" value="' + _esc(p.left || '') + '" data-rb-kv="' + _esc(fieldKeyId) + '|' + idx + '|left" />' +
            '<input type="text" class="rb-input" placeholder="Value / Analysis" value="' + _esc(p.right || '') + '" data-rb-kv="' + _esc(fieldKeyId) + '|' + idx + '|right" />' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-kv-del="' + _esc(fieldKeyId) + '|' + idx + '" title="' + _esc(_t('rbCtxDelRow', 'Delete Row')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
          '</div>';
        }).join('') +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-kv-add="' + _esc(fieldKeyId) + '">+ Row</button>';
    } else if (field.kind === 'table') {
      var tbl = (val && Array.isArray(val.headers)) ? val : { headers: ['Col 1', 'Col 2'], rows: [['', '']] };
      innerHtml =
        '<div class="rb-list-row">' +
          '<input type="text" class="rb-input" value="' + _esc(tbl.headers.join(' | ')) + '" data-rb-tbl-headers="' + _esc(fieldKeyId) + '" placeholder="Headers separated by |" />' +
        '</div>' +
        (tbl.rows || []).map(function (r, ri) {
          return '<div class="rb-list-row">' +
            '<input type="text" class="rb-input" value="' + _esc((r || []).join(' | ')) + '" data-rb-tbl-row="' + _esc(fieldKeyId) + '|' + ri + '" placeholder="Cells separated by |" />' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-tbl-del="' + _esc(fieldKeyId) + '|' + ri + '" title="' + _esc(_t('rbCtxDelRow', 'Delete Row')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
          '</div>';
        }).join('') +
        '<button type="button" class="rb-btn rb-btn-sm" data-rb-tbl-add="' + _esc(fieldKeyId) + '">+ Row</button>';
    } else if (field.kind === 'media') {
      var mObj = (val && typeof val === 'object') ? val : { src: '' };
      var preview = '';
      if (mObj.src || mObj.dataUrl) {
        preview = field.mediaKind === 'video'
          ? '<video class="rb-media-preview" controls src="' + _esc(mObj.src || mObj.dataUrl) + '"></video>'
          : '<img class="rb-media-preview" src="' + _esc(mObj.src || mObj.dataUrl) + '" alt="" />';
      }
      innerHtml =
        '<div class="rb-list-row">' +
          '<input type="text" class="rb-input" placeholder="URL or local file" value="' + _esc(mObj.fileName || mObj.src || '') + '" data-rb-media-src="' + _esc(fieldKeyId) + '" />' +
          '<button type="button" class="rb-btn rb-btn-sm rb-btn-amber" data-rb-media-pick="' + _esc(fieldKeyId) + '|' + _esc(field.mediaKind || 'image') + '">Browse…</button>' +
        '</div>' + preview;
    } else if (field.kind === 'quiz') {
      innerHtml = _renderQuizFieldHtml(mod.id, field.key, val);
    } else if (field.kind === 'tool_link') {
      var links = Array.isArray(val) ? val : [];
      innerHtml =
        '<div class="rb-chip-row">' +
          links.map(function (lnk, li) {
            return '<span class="rb-chip">' +
              '<a href="#" data-rb-open-urn="' + _esc(lnk.urn) + '">' + _esc(lnk.label || lnk.urn) + '</a> ' +
              '<button type="button" class="rb-btn rb-btn-sm" data-rb-link-del="' + _esc(fieldKeyId) + '|' + li + '" title="' + _esc(_t('rbCtxDelItem', 'Delete Item')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
            '</span>';
          }).join('') +
        '</div>' +
        '<div class="rb-list-row">' +
          '<button type="button" class="rb-btn rb-btn-sm rb-btn-slate" data-rb-link-pick="' + _esc(fieldKeyId) + '">+ Link CMT Tool / Resource</button>' +
        '</div>';
    }
    return innerHtml ? ('<div class="' + blockCls + '">' + label + innerHtml + '</div>') : '';
  }

  function renderChapterWorkspace() {
    var ch = _getActiveChapter();
    var listEl = _el('rb-modules-list');
    if (!ch || !listEl) return;
    _el('rb-chapter-title').value = ch.title || '';
    _el('rb-chapter-prefix').value = ch.prefix || '';
    _el('rb-chapter-title-style').value = ch.titleStyle || 'default';
    _el('rb-chapter-show-num').checked = ch.showNumber !== false;
    var showBadgesEl = _el('rb-chapter-show-badges');
    if (showBadgesEl) showBadgesEl.checked = ch.showBadges !== false;
    _el('rb-chapter-level').value = ch.level || '';
    _el('rb-chapter-year').value = ch.year || '';
    _el('rb-chapter-subdisc').value = ch.subDiscipline || '';

    var mods = Array.isArray(ch.items) ? ch.items : [];
    if (!mods.length) {
      listEl.innerHTML = '<div class="rb-empty-state">' + _esc(_t('rbNoModulesYet', 'Click an {item} type above to add content, pictures, videos, quizzes, or CMT tool links.')) + '</div>';
      return;
    }

    var customTypes = (state.index && state.index.customItemTypes) || [];
    var allTypes = _allTypes();
    var chapters = (state.activeManual && state.activeManual.units) || [];
    var chIdx = chapters.findIndex(function (c) { return c.id === ch.id; });
    listEl.innerHTML = mods.map(function (mod, idx) {
      var tDef = root.RbItemTypes.getTypeById(mod.typeId, customTypes);
      var modFields = Array.isArray(tDef.fields) ? tDef.fields : [];
      var isSingleField = modFields.length === 1;
      var fieldsHtml = modFields.map(function (f) {
        return _renderModuleField(mod, f, isSingleField);
      }).join('');
      var modLayout = mod.layoutStyle || tDef.styleVariant || 'callout';
      var modColor = mod.accentColor || tDef.color || '#5b8fcc';
      var isModStyleOpen = !!(state.expandedModStyles && state.expandedModStyles[mod.id]);
      var showHeader = mod.showHeader !== false;
      var showBadge = mod.showTypeBadge !== false;
      var showHeaderSub = showHeader;
      var typeName = _t(tDef.nameKey, tDef.defaultName);
      var typeOptionsHtml = allTypes.map(function (t) {
        var sel = t.id === mod.typeId ? 'selected' : '';
        return '<option value="' + _esc(t.id) + '" ' + sel + '>' + _esc(_t(t.nameKey, t.defaultName)) + '</option>';
      }).join('');
      var hierOptionsHtml =
        '<option value="__promote_to_chapter__">' + _esc(_t('rbPromoteToTopic', '↑ Promote to Topic')) + '</option>' +
        (chIdx > 0 ? '<option value="__move_prev_chapter__">' + _esc(_t('rbMoveToPrevTopic', 'Move to Previous Topic')) + '</option>' : '') +
        (chIdx >= 0 && chIdx < chapters.length - 1 ? '<option value="__move_next_chapter__">' + _esc(_t('rbMoveToNextTopic', '→ Move to Next Topic')) + '</option>' : '');
      return (
        '<section class="rb-mod-card' + (showHeader ? '' : ' is-header-hidden') + '" id="rb-editor-mod-' + _esc(mod.id) + '" style="border-left:6px solid ' + _esc(modColor) + '">' +
          '<div class="rb-mod-head">' +
            '<select class="rb-input rb-mod-type-select" data-rb-mod-type-change="' + _esc(mod.id) + '" title="' + _esc(_t('rbChangeModuleTypeTitle', 'Change module type or hierarchy')) + '">' +
              '<optgroup label="' + _esc(_t('rbOptGroupTypes', 'Module Type')) + '">' + typeOptionsHtml + '</optgroup>' +
              '<optgroup label="' + _esc(_t('rbOptGroupHierarchy', 'Hierarchy')) + '">' + hierOptionsHtml + '</optgroup>' +
            '</select>' +
            '<input type="text" class="rb-input rb-mod-title-input" value="' + _esc(mod.title || '') + '" placeholder="' + _esc(typeName) + '" data-rb-mod-title="' + _esc(mod.id) + '" />' +
            '<span class="rb-field-meta-tag rb-mod-noheader-tag' + (showHeader ? ' is-hidden' : '') + '">' + _esc(_t('rbNoHeaderTag', 'No Header')) + '</span>' +
            '<div class="rb-mod-head-actions">' +
              '<button type="button" class="rb-btn rb-btn-sm rb-btn-amber rb-mod-action-subtle" data-rb-mod-ai="' + _esc(mod.id) + '" data-dev-feature="aiReferenceBuilder" title="' + _esc(_t('rbAiFillModuleBtnTitle', 'Fill module with AI')) + '"><img src="../assets/icons/sparkles.svg" class="rb-btn-icon" alt="" /></button>' +
              '<button type="button" class="rb-btn rb-btn-sm' + (isModStyleOpen ? ' rb-btn-amber' : ' rb-mod-action-subtle') + '" data-rb-toggle-mod-style="' + _esc(mod.id) + '" title="' + _esc(_t('rbModStyleToggleTitle', 'Module layout & style options')) + '"><img src="../assets/icons/palette.svg" class="rb-btn-icon" alt="" /></button>' +
              '<button type="button" class="rb-btn rb-btn-sm rb-mod-action-subtle" data-rb-mod-dup="' + idx + '" title="' + _esc(_t('rbDuplicateModuleTitle', 'Duplicate module')) + '"><img src="../assets/icons/copy.svg" class="rb-btn-icon" alt="" /></button>' +
              '<button type="button" class="rb-btn rb-btn-sm rb-mod-action-subtle" data-rb-mod-up="' + idx + '" title="' + _esc(_t('rbCtxMoveUp', 'Move Up')) + '"><img src="../assets/icons/arrow-up.svg" class="rb-btn-icon" alt="" /></button>' +
              '<button type="button" class="rb-btn rb-btn-sm rb-mod-action-subtle" data-rb-mod-down="' + idx + '" title="' + _esc(_t('rbCtxMoveDown', 'Move Down')) + '"><img src="../assets/icons/arrow-down.svg" class="rb-btn-icon" alt="" /></button>' +
              '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose rb-mod-action-subtle" data-rb-mod-del="' + idx + '" title="' + _esc(_t('rbCtxDelModule', 'Delete Module')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
            '</div>' +
          '</div>' +
          '<div class="rb-mod-style-bar' + (isModStyleOpen ? '' : ' is-hidden') + '">' +
            '<input type="text" class="rb-input rb-mod-badge-input' + ((showHeaderSub && showBadge) ? '' : ' is-hidden') + '" value="' + _esc(mod.customTypeLabel || '') + '" placeholder="' + _esc(_t('rbCustomBadgePh', 'Custom badge label')) + '" data-rb-mod-style-badge="' + _esc(mod.id) + '"' + ((showHeaderSub && showBadge) ? '' : ' disabled') + ' />' +
            '<select class="rb-input" data-rb-mod-style-layout="' + _esc(mod.id) + '">' +
              '<option value="callout" ' + (modLayout === 'callout' ? 'selected' : '') + '>' + _esc(_t('rbLayoutCallout', 'Layout: Callout')) + '</option>' +
              '<option value="card" ' + (modLayout === 'card' ? 'selected' : '') + '>' + _esc(_t('rbLayoutCard', 'Layout: Card')) + '</option>' +
              '<option value="banner" ' + (modLayout === 'banner' ? 'selected' : '') + '>' + _esc(_t('rbLayoutBanner', 'Layout: Banner')) + '</option>' +
              '<option value="minimal" ' + (modLayout === 'minimal' ? 'selected' : '') + '>' + _esc(_t('rbLayoutMinimal', 'Layout: Minimal')) + '</option>' +
              '<option value="plain" ' + (modLayout === 'plain' ? 'selected' : '') + '>' + _esc(_t('rbLayoutPlain', 'Layout: Plain')) + '</option>' +
            '</select>' +
            '<input type="text" class="rb-input" value="' + _esc(mod.customClass || '') + '" placeholder="' + _esc(_t('rbCssClassPh', 'CSS class')) + '" data-rb-mod-style-cls="' + _esc(mod.id) + '" />' +
            '<input type="color" value="' + _esc(modColor) + '" title="' + _esc(_t('rbAccentColorTitle', 'Accent color')) + '" data-rb-mod-style-color="' + _esc(mod.id) + '" />' +
            '<label class="rb-inline-check"><input type="checkbox" ' + (showHeader ? 'checked' : '') + ' data-rb-mod-style-showheader="' + _esc(mod.id) + '" /> ' + _esc(_t('rbShowHeaderLbl', 'Header')) + '</label>' +
            '<label class="rb-inline-check rb-mod-header-subopt' + (showHeaderSub ? '' : ' is-hidden') + '"><input type="checkbox" ' + (mod.showTitle !== false ? 'checked' : '') + ' data-rb-mod-style-showtitle="' + _esc(mod.id) + '"' + (showHeaderSub ? '' : ' disabled') + ' /> ' + _esc(_t('rbShowTitleLbl', 'Title')) + '</label>' +
            '<label class="rb-inline-check rb-mod-header-subopt' + (showHeaderSub ? '' : ' is-hidden') + '"><input type="checkbox" ' + (showBadge ? 'checked' : '') + ' data-rb-mod-style-showbadge="' + _esc(mod.id) + '"' + (showHeaderSub ? '' : ' disabled') + ' /> ' + _esc(_t('rbShowBadgeLbl', 'Badge')) + '</label>' +
          '</div>' +
          fieldsHtml +
        '</section>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(listEl);
    }
    if (isWysiwygEnabled() && root.WysiwygHelper && typeof root.WysiwygHelper.attach === 'function') {
      var richAreas = listEl.querySelectorAll('textarea[data-wy-richtext="1"]');
      for (var ri = 0; ri < richAreas.length; ri++) {
        applyWysiwygToArea(richAreas[ri], true);
      }
    }
    autoResizeAllTextareas(listEl);
  }

  async function _buildExportPreviewHtml() {
    if (!state.activeManual) return '';
    var subj = _getSubjectById(state.activeManual.subjectId);
    if (typeof root.RbExporter.buildPdfHtml === 'function') {
      return await root.RbExporter.buildPdfHtml(
        state.activeManual,
        subj,
        (state.index && state.index.customItemTypes) || []
      );
    }
    return root.RbExporter.compileHtml(
      state.activeManual,
      subj,
      (state.index && state.index.customItemTypes) || [],
      { interactive: false, forPdf: true }
    );
  }

  async function refreshExportPreviewModal() {
    var ifr = _el('rb-export-preview-iframe');
    if (!ifr) return;
    ifr.srcdoc = await _buildExportPreviewHtml();
  }

  async function openExportPreviewModal() {
    if (!state.activeManual) return;
    closeAllModals();
    if (root.ExportStylesService) {
      var wrap = _el('rb-modal-preview-style-selector-wrap');
      if (wrap) {
        root.ExportStylesService.renderStyleSelector(wrap, {
          toolKey: 'referenceBuilder',
          className: 'rb-input',
          onChange: function () {
            refreshExportPreviewModal();
          }
        });
      }
    }
    _el('rb-export-preview-modal').classList.remove('is-hidden');
    await refreshExportPreviewModal();
  }

  async function openPreviewInExternalBrowser() {
    var html = await _buildExportPreviewHtml();
    if (!html) return;
    if (root.Desktop && typeof root.Desktop.openTempHtml === 'function') {
      await root.Desktop.openTempHtml({ html: html, filename: 'reference-preview.html' });
      return;
    }
    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  }

  function printExportPreviewIframe() {
    var ifr = _el('rb-export-preview-iframe');
    if (ifr && ifr.contentWindow) {
      ifr.contentWindow.focus();
      ifr.contentWindow.print();
    }
  }

  function setPreviewMode(mode) {
    state.previewMode = mode === 'pdf' ? 'pdf' : 'html';
    var htmlBtn = _el('rb-preview-mode-html');
    var pdfBtn = _el('rb-preview-mode-pdf');
    var htmlFrame = _el('rb-preview-frame');
    var pdfFrame = _el('rb-preview-pdf-frame');
    if (htmlBtn) htmlBtn.classList.toggle('rb-btn-amber', state.previewMode === 'html');
    if (pdfBtn) pdfBtn.classList.toggle('rb-btn-amber', state.previewMode === 'pdf');
    if (htmlFrame) htmlFrame.classList.toggle('is-hidden', state.previewMode !== 'html');
    if (pdfFrame) pdfFrame.classList.toggle('is-hidden', state.previewMode !== 'pdf');
    if (state.previewMode === 'pdf') {
      _buildExportPreviewHtml().then(function (html) {
        if (pdfFrame) pdfFrame.srcdoc = html;
      });
    } else {
      schedulePreviewUpdate('', { skipAutosave: true });
    }
  }

  function _getPreviewFrame() {
    return state.previewMode === 'pdf' ? _el('rb-preview-pdf-frame') : _el('rb-preview-frame');
  }

  function _scrollIframeToElement(frame, targetId, options) {
    if (!frame || !targetId) return false;
    var opts = options || {};
    var doc = null;
    var win = null;
    try {
      doc = frame.contentDocument;
      win = frame.contentWindow;
    } catch (_) {
      return false;
    }
    if (!doc || !win) return false;
    var targetEl = doc.getElementById(targetId);
    if (!targetEl) return false;
    var rect = targetEl.getBoundingClientRect();
    var viewH = win.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 0;
    if (opts.onlyIfOutOfView && viewH > 0) {
      var fullyOrMostlyVisible = rect.top >= 0 && rect.top < viewH * 0.85 && rect.bottom > viewH * 0.1;
      if (fullyOrMostlyVisible) return true;
    }
    try {
      targetEl.scrollIntoView({
        behavior: opts.instant ? 'auto' : 'smooth',
        block: opts.block || 'nearest'
      });
    } catch (_) {
      targetEl.scrollIntoView(true);
    }
    return true;
  }

  function scrollPreviewToTarget(targetId, options) {
    if (!targetId) return;
    state.previewFocusTarget = targetId;
    if (!state.previewVisible || !state.activeManual) return;
    var frame = _getPreviewFrame();
    if (!frame) return;
    _scrollIframeToElement(frame, targetId, options);
  }

  var AUTOSAVE_DEBOUNCE_MS = 450;

  function scheduleAutosave() {
    if (!state.activeManual) return;
    state.dirty = true;
    if (state.autosaveTimer) {
      clearTimeout(state.autosaveTimer);
    }
    state.autosaveTimer = setTimeout(function () {
      state.autosaveTimer = 0;
      saveCurrentManual(true);
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  function flushPendingAutosave() {
    if (state.autosaveTimer) {
      clearTimeout(state.autosaveTimer);
      state.autosaveTimer = 0;
    }
    if (state.dirty && state.activeManual) {
      return saveCurrentManual(true);
    }
    return Promise.resolve();
  }

  function _highlightWorkspaceEl(el) {
    if (!el) return;
    el.classList.remove('rb-workspace-jump-highlight');
    void el.offsetWidth;
    el.classList.add('rb-workspace-jump-highlight');
    setTimeout(function () {
      el.classList.remove('rb-workspace-jump-highlight');
    }, 900);
  }

  function revealInWorkspace(targetId) {
    if (!targetId || !state.activeManual || !Array.isArray(state.activeManual.units)) return;
    if (targetId.indexOf('mod-') === 0) {
      var modId = targetId.slice(4);
      var foundUnit = null;
      for (var i = 0; i < state.activeManual.units.length; i++) {
        var u = state.activeManual.units[i];
        var items = Array.isArray(u && u.items) ? u.items : [];
        if (items.some(function (it) { return it && it.id === modId; })) {
          foundUnit = u;
          break;
        }
      }
      if (!foundUnit) return;
      state.previewFocusTarget = targetId;
      if (state.activeChapterId !== foundUnit.id) {
        state.activeChapterId = foundUnit.id;
        renderOutline();
        renderChapterWorkspace();
      }
      var modEl = _el('rb-editor-mod-' + modId);
      if (modEl) {
        modEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        _highlightWorkspaceEl(modEl);
      }
      return;
    }
    if (targetId.indexOf('ch-') === 0) {
      var chId = targetId.slice(3);
      var chExists = state.activeManual.units.some(function (u) { return u && u.id === chId; });
      if (!chExists) return;
      state.previewFocusTarget = targetId;
      if (state.activeChapterId !== chId) {
        state.activeChapterId = chId;
        renderOutline();
        renderChapterWorkspace();
      }
      var chTitleEl = _el('rb-chapter-title');
      if (chTitleEl) {
        chTitleEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        _highlightWorkspaceEl(chTitleEl);
      }
    }
  }

  function _bindPreviewClickJump(frame) {
    if (!frame) return;
    var doc = null;
    try {
      doc = frame.contentDocument;
    } catch (_) {
      return;
    }
    if (!doc) return;
    doc.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || typeof t.closest !== 'function') return;
      if (t.closest('a, button, input, select, textarea, label, summary, audio, video')) return;
      var modEl = t.closest('.rb-module[id^="mod-"]');
      if (modEl && modEl.id) {
        revealInWorkspace(modEl.id);
        return;
      }
      var chEl = t.closest('.rb-chapter[id^="ch-"]');
      if (chEl && chEl.id) {
        revealInWorkspace(chEl.id);
      }
    });
  }

  function schedulePreviewUpdate(targetId, scrollOptions) {
    var sOpts = scrollOptions || {};
    if (!sOpts.skipAutosave) {
      scheduleAutosave();
    }
    if (targetId) {
      state.previewFocusTarget = targetId;
      state.previewScrollPending = true;
    }
    if (!state.previewVisible || !state.activeManual) return;
    if (state.previewMode === 'pdf') return;
    if (state.previewRaf) cancelAnimationFrame(state.previewRaf);
    state.previewRaf = requestAnimationFrame(async function () {
      state.previewRaf = 0;
      var frame = _el('rb-preview-frame');
      if (!frame) return;
      var prevScrollY = 0;
      try {
        if (frame.contentWindow) prevScrollY = frame.contentWindow.scrollY || 0;
      } catch (_) {}
      var subj = _getSubjectById(state.activeManual.subjectId);
      var html = root.RbExporter.compileHtml(
        state.activeManual,
        subj,
        (state.index && state.index.customItemTypes) || [],
        { interactive: true, forPdf: false }
      );
      if (root.ExportStylesService) {
        var sId = root.ExportStylesService.getSelectedStyle('referenceBuilder');
        html = await root.ExportStylesService.injectStyleIntoHtml(html, sId, 'referenceBuilder');
      }
      var htmlPreserve = '<style id="rb-html-layout-preserve">.rb-doc { max-width: 920px; margin: 0 auto !important; padding: 2rem 2.5rem !important; }</style>';
      if (html.indexOf('</head>') !== -1) {
        html = html.replace('</head>', htmlPreserve + '\n</head>');
      }
      var focusTarget = state.previewFocusTarget;
      var shouldForceScroll = state.previewScrollPending;
      state.previewScrollPending = false;
      frame.onload = function () {
        frame.onload = null;
        _bindPreviewClickJump(frame);
        try {
          if (frame.contentWindow && prevScrollY > 0) {
            frame.contentWindow.scrollTo(0, prevScrollY);
          }
        } catch (_) {}
        if (focusTarget) {
          _scrollIframeToElement(frame, focusTarget, {
            instant: true,
            block: sOpts.block || 'nearest',
            onlyIfOutOfView: !shouldForceScroll
          });
        }
      };
      frame.srcdoc = html;
    });
  }

  function renderPreviewStyleSelector() {
    if (!root.ExportStylesService) return;
    var wrap = _el('rb-preview-style-selector-wrap');
    if (!wrap) return;
    root.ExportStylesService.renderStyleSelector(wrap, {
      toolKey: 'referenceBuilder',
      className: 'rb-input',
      onChange: function () {
        schedulePreviewUpdate('', { skipAutosave: true });
      }
    });
  }

  function renderEditorAll(options) {
    renderPalette();
    renderOutline();
    renderChapterWorkspace();
    renderPreviewStyleSelector();
    schedulePreviewUpdate('', options);
  }

  // ── Actions ──────────────────────────────────────────────────────────────

  async function openManual(manualId, targetChapterId, targetModuleId) {
    var manual = await root.RbStore.loadManual(manualId);
    if (!manual) {
      if (typeof root.showToast === 'function') root.showToast('Reference manual not found.', true);
      return;
    }
    state.activeManual = manual;
    state.activeChapterId = targetChapterId || (manual.units[0] && manual.units[0].id) || '';
    showEditorView();
    if (targetModuleId) {
      var modEl = _el('rb-editor-mod-' + targetModuleId);
      if (modEl) modEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function saveCurrentManual(silent) {
    if (state.autosaveTimer) {
      clearTimeout(state.autosaveTimer);
      state.autosaveTimer = 0;
    }
    if (!state.activeManual) return;
    if (state.isSaving) {
      state.pendingAutosave = true;
      return;
    }
    state.isSaving = true;
    try {
      var res = await root.RbStore.saveManual(state.activeManual, state.index);
      state.index = res.index;
      state.dirty = false;
      if (!silent && typeof root.showToast === 'function') {
        root.showToast(_t('rbSavedToast', 'Reference manual saved.'));
      }
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast(String((err && err.message) || err || 'Failed to save reference manual.'), true);
      }
    } finally {
      state.isSaving = false;
      if (state.pendingAutosave) {
        state.pendingAutosave = false;
        saveCurrentManual(true);
      }
    }
  }

  function openSubjectModal(subjectId) {
    state.editingSubjectId = subjectId || '';
    var subj = subjectId ? _getSubjectById(subjectId) : null;
    _el('rb-subj-name').value = subj ? subj.name : '';
    _el('rb-subj-desc').value = subj ? subj.description : '';
    state.subjColor = subj ? subj.color : '#5b8fcc';
    _el('rb-subj-delete-btn').classList.toggle('is-hidden', !subj);
    _renderColorRow('rb-subj-colors', state.subjColor, 'subj');
    _el('rb-subject-modal').classList.remove('is-hidden');
  }

  function _renderColorRow(containerId, selected, kind) {
    var wrap = _el(containerId);
    if (!wrap) return;
    var normSel = String(selected || '#5b8fcc').toLowerCase();
    var inPalette = root.RbItemTypes.ACCENT_PALETTE.some(function (c) { return c.toLowerCase() === normSel; });
    wrap.innerHTML = root.RbItemTypes.ACCENT_PALETTE.map(function (c) {
      var cls = c.toLowerCase() === normSel ? 'rb-color-swatch is-selected' : 'rb-color-swatch';
      return '<button type="button" class="' + cls + '" style="background:' + c + '" data-rb-pick-color="' + kind + '|' + c + '" title="' + _esc(c) + '"></button>';
    }).join('') +
      '<input type="color" class="rb-color-picker' + (inPalette ? '' : ' is-selected') + '" value="' + _esc(/^#[0-9a-f]{6}$/i.test(normSel) ? normSel : '#5b8fcc') + '" data-rb-custom-color="' + _esc(kind) + '" title="' + _esc(_t('rbAccentColorTitle', 'Accent color')) + '" />';
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(wrap);
    }
  }

  function openNewManualModal() {
    var sel = _el('rb-new-manual-subject');
    var subjects = (state.index && state.index.subjects) || [];
    if (!subjects.length) {
      if (typeof root.showToast === 'function') root.showToast(_t('rbCreateSubjectFirst', 'Please create a subject first.'), true);
      openSubjectModal('');
      return;
    }
    sel.innerHTML = subjects.map(function (s) {
      var selected = s.id === state.activeSubjectId ? 'selected' : '';
      return '<option value="' + _esc(s.id) + '" ' + selected + '>' + _esc(s.name) + '</option>';
    }).join('');
    _el('rb-new-manual-title').value = '';
    _el('rb-new-manual-level').value = '';
    _el('rb-new-manual-year').value = '';
    _el('rb-new-manual-subdisc').value = '';
    _el('rb-manual-modal').classList.remove('is-hidden');
  }

  function resetCtypeForm() {
    state.editingCtypeId = '';
    state.ctypeColor = '#e2c96e';
    state.ctypeFields = [{ key: 'body', defaultLabel: 'Content', kind: 'richtext' }];
    var nameEl = _el('rb-ctype-name');
    if (nameEl) nameEl.value = '';
  }

  function loadCustomTypeForEdit(ctypeId) {
    var customs = (state.index && state.index.customItemTypes) || [];
    var ct = customs.find(function (c) { return c.id === ctypeId; });
    if (!ct) return;
    state.editingCtypeId = ct.id;
    state.ctypeColor = ct.color || '#e2c96e';
    state.ctypeFields = Array.isArray(ct.fields) && ct.fields.length
      ? ct.fields.map(function (f) {
          return { key: f.key, defaultLabel: f.defaultLabel || f.key, kind: f.kind || 'richtext', mediaKind: f.mediaKind || undefined };
        })
      : [{ key: 'body', defaultLabel: 'Content', kind: 'richtext' }];
    var nameEl = _el('rb-ctype-name');
    if (nameEl) nameEl.value = ct.defaultName || '';
    openTypeBuilderModal(true);
    if (nameEl) nameEl.focus();
  }

  function openTypeBuilderModal(preserveEdit) {
    if (!preserveEdit) resetCtypeForm();
    var list = _el('rb-custom-types-list');
    var customs = (state.index && state.index.customItemTypes) || [];
    var isEditing = Boolean(state.editingCtypeId);
    list.innerHTML = customs.length
      ? customs.map(function (ct) {
          var activeCls = state.editingCtypeId === ct.id ? ' rb-btn-amber' : '';
          return '<div class="rb-list-row">' +
            '<span class="rb-chip" style="border-left:5px solid ' + _esc(ct.color) + ';flex:1;">' + _esc(ct.defaultName) + '</span>' +
            '<button type="button" class="rb-btn rb-btn-sm' + activeCls + '" data-rb-edit-ctype="' + _esc(ct.id) + '" title="' + _esc(_t('rbEditBtnTitle', 'Edit')) + '"><img src="../assets/icons/edit.svg" class="rb-btn-icon" alt="" /></button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-del-ctype="' + _esc(ct.id) + '" title="' + _esc(_t('rbCtxDelModule', 'Delete')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' +
          '</div>';
        }).join('')
      : '<p class="rb-ref-card-sub">' + _esc(_t('rbNoCustomTypes', 'No custom module types created yet.')) + '</p>';
    var formTitle = _el('rb-ctype-form-title');
    if (formTitle) {
      formTitle.textContent = isEditing
        ? _t('rbEditCustomTypeTitle', 'Edit Module Type')
        : _t('rbCreateCustomTypeTitle', 'Create New Module Type');
    }
    var saveBtn = _el('rb-ctype-save-btn');
    if (saveBtn) {
      saveBtn.textContent = isEditing
        ? _t('rbUpdateCustomTypeBtn', 'Update Module Type')
        : _t('rbSaveCustomTypeBtn', 'Save Module Type');
    }
    var cancelBtn = _el('rb-ctype-cancel-edit');
    if (cancelBtn) cancelBtn.classList.toggle('is-hidden', !isEditing);
    _renderColorRow('rb-ctype-colors', state.ctypeColor, 'ctype');
    renderCtypeFields();
    _el('rb-type-modal').classList.remove('is-hidden');
  }

  function renderCtypeFields() {
    var wrap = _el('rb-ctype-fields');
    if (!wrap) return;
    var canDel = state.ctypeFields.length > 1;
    wrap.innerHTML = state.ctypeFields.map(function (f, i) {
      return (
        '<div class="rb-list-row">' +
          '<input type="text" class="rb-input" value="' + _esc(f.defaultLabel) + '" data-rb-ctype-flabel="' + i + '" placeholder="Field Label" />' +
          '<select class="rb-input" data-rb-ctype-fkind="' + i + '">' +
            '<option value="richtext" ' + (f.kind === 'richtext' ? 'selected' : '') + '>Markdown / KaTeX</option>' +
            '<option value="text" ' + (f.kind === 'text' ? 'selected' : '') + '>Short Text</option>' +
            '<option value="list" ' + (f.kind === 'list' ? 'selected' : '') + '>Bullet List</option>' +
            '<option value="keyvalue" ' + (f.kind === 'keyvalue' ? 'selected' : '') + '>Key-Value Pairs</option>' +
            '<option value="table" ' + (f.kind === 'table' ? 'selected' : '') + '>Table</option>' +
          '</select>' +
          (canDel ? '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-ctype-fdel="' + i + '" title="' + _esc(_t('rbCtxDelItem', 'Delete')) + '"><img src="../assets/icons/close.svg" class="rb-btn-icon" alt="" /></button>' : '') +
        '</div>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(wrap);
    }
  }

  function openExportModal() {
    if (!state.activeManual) {
      if (typeof root.showToast === 'function') root.showToast(_t('rbOpenManualToExport', 'Open a reference manual first to export.'), true);
      return;
    }
    if (root.ExportStylesService) {
      var wrap = _el('rb-export-style-selector-wrap');
      if (wrap) {
        root.ExportStylesService.renderStyleSelector(wrap, {
          toolKey: 'referenceBuilder',
          className: 'rb-input'
        });
      }
    }
    var es = state.activeManual.exportSettings || {};
    var gc = (root.Desktop && typeof root.Desktop.getPdfExportSettings === 'function')
      ? root.Desktop.getPdfExportSettings()
      : { pageSize: 'A4', orientation: 'portrait', margin: '16mm 14mm' };
    _el('rb-exp-pagesize').value = es.pageSize || 'general';
    _el('rb-exp-orientation').value = es.orientation || 'general';
    _el('rb-exp-margin').value = es.margin || '';
    _el('rb-exp-margin').placeholder = gc.margin || '16mm 14mm';
    _el('rb-exp-fontsize').value = es.fontSize || '';
    _el('rb-exp-cover').checked = es.showCover !== false;
    _el('rb-exp-toc').checked = es.showToc !== undefined ? es.showToc : (state.activeManual.showToc !== false);
    _el('rb-exp-anskey').checked = es.includeAnswerKey !== false;
    _el('rb-exp-pagebreak').checked = !!(es.pageBreakUnits !== undefined ? es.pageBreakUnits : es.pageBreakChapters);
    _el('rb-export-modal').classList.remove('is-hidden');
  }

  function openCssModal() {
    if (!state.activeManual) {
      if (typeof root.showToast === 'function') root.showToast(_t('rbOpenManualFirst', 'Open a reference manual first.'), true);
      return;
    }
    renderCssSheetsList();
    _el('rb-css-modal').classList.remove('is-hidden');
  }

  function renderCssSheetsList() {
    var listEl = _el('rb-css-sheets-list');
    if (!listEl || !state.activeManual) return;
    var sheets = Array.isArray(state.activeManual.customCssList) ? state.activeManual.customCssList : [];
    if (!sheets.length) {
      listEl.innerHTML = '<p class="rb-ref-card-sub">' + _esc(_t('rbNoCustomCss', 'No custom CSS sheets yet. Click "+ Add Custom CSS Sheet" to layer custom styles.')) + '</p>';
      return;
    }
    listEl.innerHTML = sheets.map(function (sh, idx) {
      return (
        '<div class="rb-css-sheet-card">' +
          '<div class="rb-list-row">' +
            '<label class="rb-inline-check"><input type="checkbox" ' + (sh.enabled !== false ? 'checked' : '') + ' data-rb-css-toggle="' + idx + '" /> Active</label>' +
            '<input type="text" class="rb-input" value="' + _esc(sh.name || '') + '" placeholder="Stylesheet name" data-rb-css-name="' + idx + '" />' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-css-del="' + idx + '">×</button>' +
          '</div>' +
          '<textarea class="rb-input rb-css-code" placeholder=".rb-module { ... }" data-rb-css-code="' + idx + '">' + _esc(sh.css || '') + '</textarea>' +
        '</div>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(listEl);
    }
  }

  function closeAllModals() {
    ['rb-subject-modal', 'rb-manual-modal', 'rb-type-modal', 'rb-css-modal', 'rb-export-modal', 'rb-export-preview-modal', 'rb-saved-topics-modal'].forEach(function (id) {
      var m = _el(id);
      if (m) m.classList.add('is-hidden');
    });
    closePhrasePopover();
    closeTopicContextMenu();
  }

  function closeTopicContextMenu() {
    var menu = _el('rb-topic-context-menu');
    if (menu) menu.classList.add('is-hidden');
  }

  function _showContextMenuAt(x, y, html) {
    var menu = _el('rb-topic-context-menu');
    if (!menu) return;
    closePhrasePopover();
    menu.innerHTML = html;
    menu.classList.remove('is-hidden');
    var rect = menu.getBoundingClientRect();
    var left = Math.max(8, Math.min(x, window.innerWidth - Math.max(rect.width, 230) - 8));
    var top = Math.max(8, Math.min(y, window.innerHeight - Math.max(rect.height, 180) - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function openTopicContextMenu(x, y, chIdx) {
    var chs = state.activeManual && state.activeManual.units;
    if (!chs || chIdx < 0 || chIdx >= chs.length) return;
    var canRemove = chs.length > 1;
    var aiEnabled = !(root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function' && !root.DevFeatures.isEnabled('aiReferenceBuilder'));
    _showContextMenuAt(x, y,
      (aiEnabled ? '<button type="button" class="rb-context-item" data-rb-ctx-topic-ai="' + chIdx + '">' + _esc(_t('rbCtxAiFillTopic', 'Fill Topic with AI…')) + '</button><hr class="rb-context-sep" />' : '') +
      '<button type="button" class="rb-context-item" data-rb-ctx-save-topic="' + chIdx + '">' + _esc(_t('rbCtxSaveTopicDb', 'Save Topic to Database')) + '</button>' +
      '<button type="button" class="rb-context-item" data-rb-ctx-insert-topic="' + chIdx + '">' + _esc(_t('rbCtxInsertTopicDb', 'Insert Topic from Database…')) + '</button>' +
      '<hr class="rb-context-sep" />' +
      '<button type="button" class="rb-context-item" data-rb-ctx-dup-topic="' + chIdx + '">' + _esc(_t('rbCtxDupTopic', 'Duplicate Topic')) + '</button>' +
      (canRemove ? '<button type="button" class="rb-context-item" data-rb-ctx-demote-topic="' + chIdx + '">' + _esc(_t('rbDemoteTopicTitle', 'Demote topic into adjacent topic as modules')) + '</button>' : '') +
      (canRemove ? '<button type="button" class="rb-context-item is-danger" data-rb-ctx-del-topic="' + chIdx + '">' + _esc(_t('rbCtxDelTopic', 'Delete Topic')) + '</button>' : '')
    );
  }

  function openModuleContextMenu(x, y, modId, modIdx) {
    var ch = _getActiveChapter();
    var chs = (state.activeManual && state.activeManual.units) || [];
    var chIdx = ch ? chs.indexOf(ch) : -1;
    if (!ch || !Array.isArray(ch.items) || !ch.items[modIdx]) return;
    var mod = ch.items[modIdx];
    var totalMods = ch.items.length;
    var typeItems = _allTypes().map(function (t) {
      var active = t.id === mod.typeId ? ' is-active-opt' : '';
      return '<button type="button" class="rb-context-item' + active + '" data-rb-ctx-mod-type="' + _esc(mod.id) + '|' + _esc(t.id) + '">' + _esc(_t(t.nameKey, t.defaultName)) + '</button>';
    }).join('');
    var aiEnabled = !(root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function' && !root.DevFeatures.isEnabled('aiReferenceBuilder'));
    _showContextMenuAt(x, y,
      (aiEnabled ? '<button type="button" class="rb-context-item" data-rb-ctx-mod-ai="' + _esc(mod.id) + '">' + _esc(_t('rbCtxAiFillModule', 'Fill Module with AI…')) + '</button><hr class="rb-context-sep" />' : '') +
      '<button type="button" class="rb-context-item" data-rb-ctx-mod-dup="' + modIdx + '">' + _esc(_t('rbDuplicateModuleTitle', 'Duplicate module')) + '</button>' +
      '<div class="rb-context-submenu-wrap">' +
        '<button type="button" class="rb-context-item rb-context-sub-trigger">' + _esc(_t('rbCtxChangeType', 'Change Type')) + ' ›</button>' +
        '<div class="rb-context-submenu">' + typeItems + '</div>' +
      '</div>' +
      '<button type="button" class="rb-context-item" data-rb-ctx-mod-style="' + _esc(mod.id) + '">' + _esc(_t('rbModStyleToggleTitle', 'Module layout & style options')) + '</button>' +
      '<button type="button" class="rb-context-item" data-rb-ctx-mod-header="' + _esc(mod.id) + '">' + _esc(_t('rbCtxToggleHeader', 'Toggle Module Header')) + '</button>' +
      '<button type="button" class="rb-context-item" data-rb-ctx-mod-badge="' + _esc(mod.id) + '">' + _esc(_t('rbCtxToggleBadge', 'Toggle Type Badge')) + '</button>' +
      '<hr class="rb-context-sep" />' +
      (modIdx > 0 ? '<button type="button" class="rb-context-item" data-rb-ctx-mod-up="' + modIdx + '">' + _esc(_t('rbCtxMoveUp', 'Move Up')) + '</button>' : '') +
      (modIdx < totalMods - 1 ? '<button type="button" class="rb-context-item" data-rb-ctx-mod-down="' + modIdx + '">' + _esc(_t('rbCtxMoveDown', 'Move Down')) + '</button>' : '') +
      '<button type="button" class="rb-context-item" data-rb-ctx-mod-promote="' + _esc(mod.id) + '">' + _esc(_t('rbPromoteToTopic', '↑ Promote to Topic')) + '</button>' +
      (chIdx > 0 ? '<button type="button" class="rb-context-item" data-rb-ctx-mod-move-ch="' + _esc(mod.id) + '|-1">' + _esc(_t('rbMoveToPrevTopic', 'Move to Previous Topic')) + '</button>' : '') +
      (chIdx >= 0 && chIdx < chs.length - 1 ? '<button type="button" class="rb-context-item" data-rb-ctx-mod-move-ch="' + _esc(mod.id) + '|1">' + _esc(_t('rbMoveToNextTopic', '→ Move to Next Topic')) + '</button>' : '') +
      '<hr class="rb-context-sep" />' +
      '<button type="button" class="rb-context-item is-danger" data-rb-ctx-mod-del="' + modIdx + '">' + _esc(_t('rbCtxDelModule', 'Delete Module')) + '</button>'
    );
  }

  function openElementContextMenu(x, y, info) {
    if (!info) return;
    var ch = _getActiveChapter();
    var mods = (ch && ch.items) || [];
    var modIdx = mods.findIndex(function (m) { return m.id === info.modId; });
    var hasPrevMod = modIdx > 0;
    var hasNextMod = modIdx >= 0 && modIdx < mods.length - 1;
    var html = '';
    if (info.kind === 'list') {
      html =
        '<button type="button" class="rb-context-item" data-rb-ctx-list-dup="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDupItem', 'Duplicate Item')) + '</button>' +
        '<button type="button" class="rb-context-item" data-rb-ctx-list-indent="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxIndentItem', 'Indent Item')) + '</button>' +
        '<button type="button" class="rb-context-item" data-rb-ctx-list-outdent="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxOutdentItem', 'Outdent Item')) + '</button>' +
        (hasPrevMod ? '<button type="button" class="rb-context-item" data-rb-ctx-list-move-mod="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '|-1">' + _esc(_t('rbMoveItemPrevMod', 'Move item to previous module')) + '</button>' : '') +
        (hasNextMod ? '<button type="button" class="rb-context-item" data-rb-ctx-list-move-mod="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '|1">' + _esc(_t('rbMoveItemNextMod', 'Move item to next module')) + '</button>' : '') +
        '<hr class="rb-context-sep" />' +
        '<button type="button" class="rb-context-item is-danger" data-rb-ctx-list-del="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDelItem', 'Delete Item')) + '</button>';
    } else if (info.kind === 'kv') {
      html =
        '<button type="button" class="rb-context-item" data-rb-ctx-kv-dup="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDupRow', 'Duplicate Row')) + '</button>' +
        (hasPrevMod ? '<button type="button" class="rb-context-item" data-rb-ctx-kv-move-mod="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '|-1">' + _esc(_t('rbMoveItemPrevMod', 'Move item to previous module')) + '</button>' : '') +
        (hasNextMod ? '<button type="button" class="rb-context-item" data-rb-ctx-kv-move-mod="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '|1">' + _esc(_t('rbMoveItemNextMod', 'Move item to next module')) + '</button>' : '') +
        '<hr class="rb-context-sep" />' +
        '<button type="button" class="rb-context-item is-danger" data-rb-ctx-kv-del="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDelRow', 'Delete Row')) + '</button>';
    } else if (info.kind === 'quiz') {
      html =
        '<button type="button" class="rb-context-item" data-rb-ctx-q-dup="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDupQuestion', 'Duplicate Question')) + '</button>' +
        '<button type="button" class="rb-context-item is-danger" data-rb-ctx-q-del="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '|' + info.idx + '">' + _esc(_t('rbCtxDelQuestion', 'Delete Question')) + '</button>';
    } else if (info.kind === 'field') {
      html =
        (info.isRichText
          ? '<button type="button" class="rb-context-item' + (isWysiwygEnabled() ? ' is-active-opt' : '') + '" data-rb-ctx-toggle-wysiwyg="1">' + _esc(_t('rbToggleWysiwyg', 'Toggle Formatting Toolbar')) + '</button><hr class="rb-context-sep" />'
          : '') +
        '<button type="button" class="rb-context-item" data-rb-ctx-field-opts="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '">' + _esc(_t('rbFieldOptsTitle', 'Field label, style & phrases')) + '</button>' +
        '<button type="button" class="rb-context-item" data-rb-ctx-field-hide="' + _esc(info.modId) + '|' + _esc(info.fieldKey) + '">' + _esc(_t('rbCtxToggleHideField', 'Toggle Hide Field')) + '</button>';
    }
    if (html) _showContextMenuAt(x, y, html);
  }

  function openTypeButtonContextMenu(x, y, typeId) {
    var ch = _getActiveChapter();
    var hasLastMod = ch && Array.isArray(ch.items) && ch.items.length > 0;
    _showContextMenuAt(x, y,
      '<button type="button" class="rb-context-item" data-rb-ctx-palette-add="' + _esc(typeId) + '">' + _esc(_t('rbCtxAddModuleHere', 'Add Module to Topic')) + '</button>' +
      '<button type="button" class="rb-context-item" data-rb-ctx-palette-add-topic="' + _esc(typeId) + '">' + _esc(_t('rbCtxAddAsNewTopic', 'Add as New Topic')) + '</button>' +
      (hasLastMod ? '<button type="button" class="rb-context-item" data-rb-ctx-palette-convert="' + _esc(typeId) + '">' + _esc(_t('rbCtxConvertLastMod', 'Convert Last Module to This Type')) + '</button>' : '')
    );
  }

  function renderSavedTopicsList() {
    var listEl = _el('rb-saved-topics-list');
    if (!listEl || !state.index) return;
    var terms = _terms();
    var topics = Array.isArray(state.index.savedUnits) ? state.index.savedUnits : [];
    if (!topics.length) {
      listEl.innerHTML = '<p class="rb-ref-card-sub">' + _esc(_t('rbNoSavedTopics', 'No {units} saved to database yet. Right-click any {unit} in the outline to save it.')) + '</p>';
      return;
    }
    listEl.innerHTML = topics.map(function (tp, idx) {
      var modCount = Array.isArray(tp.items) ? tp.items.length : 0;
      var meta = [tp.sourceManualTitle, tp.level, tp.year, modCount + ' ' + terms.items].filter(Boolean).join(' · ');
      return (
        '<div class="rb-list-row">' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-weight:800;">' + _esc(tp.title || terms.Unit) + '</div>' +
            '<div class="rb-ref-card-sub">' + _esc(meta) + '</div>' +
          '</div>' +
          '<button type="button" class="rb-btn rb-btn-sm rb-btn-sage" data-rb-insert-saved-topic="' + idx + '">' + _esc(_t('rbInsertTopicBtn', 'Insert')) + '</button>' +
          '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-del-saved-topic="' + _esc(tp.id) + '">×</button>' +
        '</div>'
      );
    }).join('');
    if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
      root.DevFeatures.applyVisibility(listEl);
    }
  }

  function renderTerminologyList() {
    var listEl = _el('rb-terminology-list');
    if (!listEl || !root.RbTerminology) return;
    var currentId = root.RbTerminology.getCurrentId();
    listEl.innerHTML = root.RbTerminology.PRESETS.map(function (preset) {
      var active = preset.id === currentId;
      var terms = root.RbTerminology.getTerms(preset.id);
      var label = _t(preset.labelKey, preset.defaultLabel);
      var desc = _t(preset.descKey, preset.defaultDesc);
      return (
        '<label class="rb-terminology-option' + (active ? ' is-active' : '') + '" data-rb-term-preset="' + _esc(preset.id) + '">' +
          '<input type="radio" name="rb-terminology-preset" value="' + _esc(preset.id) + '"' + (active ? ' checked' : '') + ' />' +
          '<div class="rb-terminology-option-body">' +
            '<div class="rb-terminology-option-title">' + _esc(label) + '</div>' +
            '<div class="rb-terminology-option-desc">' + _esc(desc) + '</div>' +
            '<div class="rb-terminology-hierarchy">Subject → Manual → ' + _esc(terms.Unit) + ' → ' + _esc(terms.Item) + ' → Field</div>' +
          '</div>' +
        '</label>'
      );
    }).join('');
  }

  function openTerminologyModal() {
    renderTerminologyList();
    var modal = _el('rb-terminology-modal');
    if (modal) modal.classList.remove('is-hidden');
  }

  async function setTerminologyPreset(presetId) {
    if (!root.RbTerminology) return;
    var nextId = root.RbTerminology.setCurrentId(presetId);
    if (state.index) {
      state.index.terminology = nextId;
      try {
        await root.RbStore.saveIndex(state.index);
      } catch (_) {}
    }
    root.RbTerminology.applyToDom(document, nextId);
    renderTerminologyList();
    renderReferenceCards();
    if (state.activeManual) {
      renderEditorAll();
      schedulePreviewUpdate();
    }
  }

  function openSavedTopicsModal() {
    if (!state.activeManual) return;
    renderSavedTopicsList();
    _el('rb-saved-topics-modal').classList.remove('is-hidden');
  }

  function closePhrasePopover() {
    var pop = _el('rb-phrase-popover');
    if (pop) pop.classList.add('is-hidden');
  }

  function openPhrasePopover(anchorEl, modId, fieldKey, targetKind) {
    var pop = _el('rb-phrase-popover');
    if (!pop || !state.index) return;
    var phrases = Array.isArray(state.index.savedPhrases) ? state.index.savedPhrases : [];
    if (!phrases.length) {
      pop.innerHTML = '<div class="rb-ref-card-sub">No saved phrases yet. Use +Lbl or +Phrase to save one.</div>';
    } else {
      pop.innerHTML = phrases.map(function (p, idx) {
        return (
          '<div class="rb-phrase-row">' +
            '<button type="button" class="rb-btn rb-btn-sm rb-phrase-apply-btn" data-rb-phrase-apply="' + _esc(modId) + '|' + _esc(fieldKey) + '|' + _esc(targetKind) + '|' + idx + '">' + _esc(p.text) + '</button>' +
            '<button type="button" class="rb-btn rb-btn-sm rb-btn-rose" data-rb-phrase-del="' + idx + '">×</button>' +
          '</div>'
        );
      }).join('');
    }
    var rect = anchorEl.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 260, Math.max(8, rect.left)) + 'px';
    pop.style.top = Math.min(window.innerHeight - 220, rect.bottom + 4) + 'px';
    pop.classList.remove('is-hidden');
  }

  function startTour() {
    if (!root.Tutorial || typeof root.Tutorial.start !== 'function') return;
    var steps = [
      { selector: '#rb-subjects-list', title: _t('tutRbSubjectsTitle', 'Subjects & Categories'), text: _t('tutRbSubjectsText', 'Create subjects (English, Biology, History, etc.) to organize your reference manuals.') },
      { selector: '#rb-search-input', title: _t('tutRbSearchTitle', 'Search & Filter'), text: _t('tutRbSearchText', 'Filter references by keyword, level, year, or sub-discipline.') },
      { selector: '#rb-btn-library', title: _t('tutRbLibraryTitle', 'Library & Editor'), text: _t('tutRbLibraryText', 'Switch between your subject library and the modular reference manual editor.') }
    ].filter(function (s) {
      if (!s || !s.selector) return false;
      var el = null;
      try { el = document.querySelector(s.selector); } catch (e) {}
      if (!el) return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    if (steps.length) {
      root.Tutorial.start(steps, {
        next: _t('tutNext', 'Next'),
        prev: _t('tutPrev', 'Back'),
        skip: _t('tutSkip', 'Skip'),
        done: _t('tutDone', 'Done')
      });
    }
  }

  async function init() {
    state.index = await root.RbStore.loadIndex();
    syncWysiwygUI();
    if (root.RbTerminology && typeof root.RbTerminology.applyToDom === 'function') {
      root.RbTerminology.applyToDom(document);
      if (root.i18n && typeof root.i18n.applyTranslations === 'function' && !root.i18n._rbTermWrapped) {
        var origApply = root.i18n.applyTranslations;
        root.i18n.applyTranslations = function () {
          origApply.apply(this, arguments);
          if (root.RbTerminology && typeof root.RbTerminology.applyToDom === 'function') {
            root.RbTerminology.applyToDom(document);
          }
        };
        root.i18n._rbTermWrapped = true;
      }
    }
    var params = new URLSearchParams(location.search || '');
    var manualId = params.get('manual');
    var chapterId = params.get('unit') || params.get('chapter');
    var moduleId = params.get('item') || params.get('module');
    if (manualId) {
      await openManual(manualId, chapterId, moduleId);
    } else {
      showLibraryView();
    }
    if (typeof root.initHamburger === 'function') {
      root.initHamburger('app-hamburger');
    }
    try {
      var tourKey = 'cmt_tour_seen_reference_builder';
      if (!localStorage.getItem(tourKey)) {
        localStorage.setItem(tourKey, '1');
        setTimeout(function () { startTour(); }, 600);
      }
    } catch (e) {}
  }

  root.RbApp = {
    state: state,
    init: init,
    _getActiveUnit: _getActiveChapter,
    _getActiveChapter: _getActiveChapter,
    _getSubjectById: _getSubjectById,
    _allTypes: _allTypes,
    openTerminologyModal: openTerminologyModal,
    setTerminologyPreset: setTerminologyPreset,
    renderSubjectsSidebar: renderSubjectsSidebar,
    renderReferenceCards: renderReferenceCards,
    showLibraryView: showLibraryView,
    showEditorView: showEditorView,
    renderOutline: renderOutline,
    renderChapterWorkspace: renderChapterWorkspace,
    renderEditorAll: renderEditorAll,
    setPreviewMode: setPreviewMode,
    openExportPreviewModal: openExportPreviewModal,
    openPreviewInExternalBrowser: openPreviewInExternalBrowser,
    printExportPreviewIframe: printExportPreviewIframe,
    scrollPreviewToTarget: scrollPreviewToTarget,
    revealInWorkspace: revealInWorkspace,
    schedulePreviewUpdate: schedulePreviewUpdate,
    scheduleAutosave: scheduleAutosave,
    flushPendingAutosave: flushPendingAutosave,
    openManual: openManual,
    saveCurrentManual: saveCurrentManual,
    openSubjectModal: openSubjectModal,
    openNewManualModal: openNewManualModal,
    openTypeBuilderModal: openTypeBuilderModal,
    loadCustomTypeForEdit: loadCustomTypeForEdit,
    resetCtypeForm: resetCtypeForm,
    renderCtypeFields: renderCtypeFields,
    openCssModal: openCssModal,
    renderCssSheetsList: renderCssSheetsList,
    openExportModal: openExportModal,
    closeAllModals: closeAllModals,
    closePhrasePopover: closePhrasePopover,
    openPhrasePopover: openPhrasePopover,
    closeTopicContextMenu: closeTopicContextMenu,
    openTopicContextMenu: openTopicContextMenu,
    openModuleContextMenu: openModuleContextMenu,
    openElementContextMenu: openElementContextMenu,
    openTypeButtonContextMenu: openTypeButtonContextMenu,
    openSavedTopicsModal: openSavedTopicsModal,
    renderSavedTopicsList: renderSavedTopicsList,
    isWysiwygEnabled: isWysiwygEnabled,
    toggleWysiwyg: toggleWysiwyg,
    autoResizeTextarea: autoResizeTextarea,
    autoResizeAllTextareas: autoResizeAllTextareas,
    startTour: startTour
  };

  document.addEventListener('DOMContentLoaded', init);
  window.addEventListener('beforeunload', function () {
    flushPendingAutosave();
  });
})(typeof window !== 'undefined' ? window : globalThis);
